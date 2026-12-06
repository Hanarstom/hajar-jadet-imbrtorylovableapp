import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/button';
import { useSession } from '@/hooks/useSession';
import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { CALL_DISCONNECT_GRACE_MS, CALL_RING_TIMEOUT_MS, callEndedRemotely, canStartCall, isCallSignalKind } from '@/lib/call-rules';
import { type Friendship } from '@/lib/chat';
import { usePrivateSpace } from './PrivateSpace';
import { useRouterState } from '@tanstack/react-router';

export type CallPeer = Pick<Friendship, 'peer_id' | 'display_name' | 'username' | 'avatar_url'>;
type CallStatus = 'ringing' | 'connecting' | 'active';
type CallState = {
  id: string;
  peerId: string;
  name: string;
  avatarUrl: string | null;
  direction: 'incoming' | 'outgoing';
  status: CallStatus;
  muted: boolean;
};
type Signal = Database['public']['Tables']['call_signals']['Row'];
type VoiceCallContextValue = {
  call: CallState | null;
  starting: boolean;
  startCall: (peer: CallPeer) => Promise<void>;
};

const VoiceCallContext = createContext<VoiceCallContextValue | null>(null);

export function useVoiceCall() {
  const value = useContext(VoiceCallContext);
  if (!value) throw new Error('useVoiceCall must be used inside VoiceCallProvider');
  return value;
}

function descriptionFromPayload(signal: Signal): RTCSessionDescriptionInit | null {
  const payload = signal.payload as { sdp?: RTCSessionDescriptionInit };
  return payload.sdp?.type && payload.sdp.sdp ? payload.sdp : null;
}

function candidateFromPayload(signal: Signal): RTCIceCandidateInit | null {
  const payload = signal.payload as { candidate?: RTCIceCandidateInit };
  return payload.candidate ?? null;
}

export function VoiceCallProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const { token } = usePrivateSpace();
  const privateOpen = useRouterState({ select: s => s.location.pathname === '/chat' && s.location.search['private'] === true });
  const [call, setCallState] = useState<CallState | null>(null);
  const [starting, setStarting] = useState(false);
  const callRef = useRef<CallState | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const offerRef = useRef<Signal | null>(null);
  const candidatesRef = useRef(new Map<string, RTCIceCandidateInit[]>());
  const ringTimerRef = useRef<number | undefined>(undefined);
  const disconnectTimerRef = useRef<number | undefined>(undefined);
  const ringAudioRef = useRef<{ context: AudioContext; interval: number } | null>(null);
  const handledOffersRef = useRef(new Set<string>());
  const endSentRef = useRef(false);
  const friendsRef = useRef<Friendship[]>([]);

  const setCall = useCallback((next: CallState | null) => {
    callRef.current = next;
    setCallState(next);
  }, []);

  const stopRing = useCallback(() => {
    if (ringAudioRef.current) {
      window.clearInterval(ringAudioRef.current.interval);
      void ringAudioRef.current.context.close().catch(() => {});
      ringAudioRef.current = null;
    }
  }, []);

  const startRing = useCallback((frequency: number) => {
    stopRing();
    try {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const context = new AudioContextClass();
      const beep = () => {
        if (context.state !== 'running') return;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.08, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.32);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start();
        oscillator.stop(context.currentTime + 0.34);
      };
      void context.resume().then(beep).catch(() => {});
      ringAudioRef.current = { context, interval: window.setInterval(beep, 1100) };
    } catch {
      // Browsers may require a user gesture before playing the ring tone.
    }
  }, [stopRing]);

  const sendSignal = useCallback(async (to: string, callId: string, kind: string, payload: Json = {}) => {
    const { error } = await supabase.rpc('send_call_signal', { _to: to, _call: callId, _kind: kind, _payload: payload });
    if (error) throw new Error(error.message);
  }, []);

  const cleanup = useCallback(() => {
    if (ringTimerRef.current) window.clearTimeout(ringTimerRef.current);
    if (disconnectTimerRef.current) window.clearTimeout(disconnectTimerRef.current);
    ringTimerRef.current = undefined;
    disconnectTimerRef.current = undefined;
    stopRing();
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    localStreamRef.current = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    offerRef.current = null;
    endSentRef.current = false;
    setCall(null);
  }, [setCall, stopRing]);

  const finishWithSignal = useCallback(async (kind: 'end' | 'reject' | 'busy', message?: string) => {
    const current = callRef.current;
    if (current && !endSentRef.current) {
      endSentRef.current = true;
      try { await sendSignal(current.peerId, current.id, kind, {}); } catch { /* the local call still closes */ }
    }
    cleanup();
    if (message) toast.message(message);
  }, [cleanup, sendSignal]);

  const drainCandidates = useCallback(async (callId: string) => {
    const pc = pcRef.current;
    if (!pc?.remoteDescription) return;
    const pending = candidatesRef.current.get(callId) ?? [];
    candidatesRef.current.delete(callId);
    for (const candidate of pending) await pc.addIceCandidate(candidate);
  }, []);

  const createConnection = useCallback(async (peerId: string, callId: string) => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('المتصفح لا يدعم الاتصال الصوتي');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    const connection = new RTCPeerConnection({
      iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
    });
    localStreamRef.current = stream;
    pcRef.current = connection;
    stream.getTracks().forEach(track => connection.addTrack(track, stream));
    connection.onicecandidate = event => {
      if (event.candidate) void sendSignal(peerId, callId, 'ice', { candidate: event.candidate.toJSON() } as unknown as Json).catch(() => {});
    };
    connection.ontrack = event => {
      const audio = remoteAudioRef.current;
      if (!audio) return;
      audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
      void audio.play().catch(() => {});
    };
    connection.onconnectionstatechange = () => {
      const current = callRef.current;
      if (!current || current.id !== callId) return;
      if (connection.connectionState === 'connected') {
        if (disconnectTimerRef.current) window.clearTimeout(disconnectTimerRef.current);
        disconnectTimerRef.current = undefined;
        stopRing();
        setCall({ ...current, status: 'active' });
      } else if (connection.connectionState === 'disconnected') {
        setCall({ ...current, status: 'connecting' });
        if (disconnectTimerRef.current) window.clearTimeout(disconnectTimerRef.current);
        disconnectTimerRef.current = window.setTimeout(() => {
          if (pcRef.current === connection && connection.connectionState !== 'connected') void finishWithSignal('end', 'انقطع الاتصال بالشبكة');
        }, CALL_DISCONNECT_GRACE_MS);
      } else if (connection.connectionState === 'failed') {
        void finishWithSignal('end', 'تعذر إكمال الاتصال على هذه الشبكة');
      }
    };
    return connection;
  }, [finishWithSignal, sendSignal, setCall, stopRing]);

  const handleSignal = useCallback(async (signal: Signal) => {
    if (!user || signal.to_id !== user.id || !isCallSignalKind(signal.kind)) return;
    const current = callRef.current;
    if (signal.kind === 'offer') {
      if (handledOffersRef.current.has(signal.id)) return;
      handledOffersRef.current.add(signal.id);
      if (Date.now() - Date.parse(signal.created_at) > CALL_RING_TIMEOUT_MS) return;
      if (current) {
        await sendSignal(signal.from_id, signal.call_id, 'busy', {}).catch(() => {});
        return;
      }
      const { data: links, error: linksError } = await supabase.from('chat_friendships').select('id').eq('status', 'accepted').or(`and(requester_id.eq.${user.id},recipient_id.eq.${signal.from_id}),and(requester_id.eq.${signal.from_id},recipient_id.eq.${user.id})`);
      if (linksError || !links?.[0]) return;
      const { data: hidden, error: hiddenError } = await supabase.rpc('chat_is_hidden', { _friendship: links[0].id });
      if (hiddenError) return;
      if (hidden && (!token || !privateOpen)) { toast.message('لديك تنبيه خاص جديد'); return; }
      let peer = friendsRef.current.find(friend => friend.peer_id === signal.from_id);
      if (!peer) {
        const { data } = await supabase.from('profiles').select('id,username,display_name,avatar_url').eq('id', signal.from_id).maybeSingle();
        if (data) peer = { peer_id: data.id, username: data.username, display_name: data.display_name, avatar_url: data.avatar_url } as Friendship;
      }
      if (!peer) return;
      offerRef.current = signal;
      setCall({
        id: signal.call_id,
        peerId: signal.from_id,
        name: peer.display_name || peer.username,
        avatarUrl: peer.avatar_url,
        direction: 'incoming',
        status: 'ringing',
        muted: false,
      });
      startRing(740);
      ringTimerRef.current = window.setTimeout(() => void finishWithSignal('end'), CALL_RING_TIMEOUT_MS);
      return;
    }
    if (!current || current.id !== signal.call_id || signal.from_id !== current.peerId) return;
    if (signal.kind === 'answer') {
      const description = descriptionFromPayload(signal);
      const pc = pcRef.current;
      if (!description || !pc || current.direction !== 'outgoing') return;
      if (ringTimerRef.current) window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = undefined;
      stopRing();
      setCall({ ...current, status: 'connecting' });
      try {
        await pc.setRemoteDescription(description);
        await drainCandidates(signal.call_id);
      } catch {
        await finishWithSignal('end', 'تعذر بدء الصوت');
      }
      return;
    }
    if (signal.kind === 'ice') {
      const candidate = candidateFromPayload(signal);
      if (!candidate) return;
      const pc = pcRef.current;
      if (pc?.remoteDescription) {
        try { await pc.addIceCandidate(candidate); } catch { /* an obsolete candidate is ignored */ }
      } else {
        const pending = candidatesRef.current.get(signal.call_id) ?? [];
        pending.push(candidate);
        candidatesRef.current.set(signal.call_id, pending);
      }
      return;
    }
    if (callEndedRemotely(signal.kind)) {
      cleanup();
      toast.message(signal.kind === 'busy' ? 'الطرف الآخر مشغول بمكالمة' : signal.kind === 'reject' ? 'تم رفض المكالمة' : 'انتهت المكالمة');
    }
  }, [cleanup, drainCandidates, finishWithSignal, sendSignal, setCall, startRing, stopRing, user, token, privateOpen]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') cleanup(); });
    return () => { data.subscription.unsubscribe(); cleanup(); };
  }, [cleanup]);

  useEffect(() => {
    if (!user) {
      friendsRef.current = [];
      return;
    }
    let active = true;
    supabase.rpc('chat_state').then(({ data, error }) => {
      if (active && !error) friendsRef.current = (data as unknown as { friendships: Friendship[] }).friendships;
    });
    return () => { active = false; };
  }, [user, call?.id]);

  useEffect(() => {
    if (!user) return;
    const loadOffers = async () => {
      const since = new Date(Date.now() - CALL_RING_TIMEOUT_MS).toISOString();
      const { data } = await supabase.from('call_signals').select('*').eq('to_id', user.id).eq('kind', 'offer').gte('created_at', since).order('created_at', { ascending: false }).limit(5);
      const latest = data?.[0];
      if (latest) await handleSignal(latest);
    };
    const channel = supabase.channel(`call-signals-${user.id}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `to_id=eq.${user.id}` }, payload => {
        void handleSignal(payload.new as Signal);
      });
    void supabase.realtime.setAuth().then(() => channel.subscribe(status => { if (status === 'SUBSCRIBED') void loadOffers(); }));
    return () => { void supabase.removeChannel(channel); };
  }, [handleSignal, user]);

  const startCall = useCallback(async (peer: CallPeer) => {
    if (!user) return;
    if (!canStartCall({ accepted: true, blocked: false, alreadyCalling: !!callRef.current })) {
      toast.error('أنهِ المكالمة الحالية أولًا');
      return;
    }
    setStarting(true);
    const id = crypto.randomUUID();
    try {
      setCall({ id, peerId: peer.peer_id, name: peer.display_name || peer.username, avatarUrl: peer.avatar_url, direction: 'outgoing', status: 'ringing', muted: false });
      const connection = await createConnection(peer.peer_id, id);
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      if (!connection.localDescription) throw new Error('تعذر تجهيز الاتصال');
      await sendSignal(peer.peer_id, id, 'offer', { sdp: connection.localDescription } as unknown as Json);
      startRing(520);
      ringTimerRef.current = window.setTimeout(() => void finishWithSignal('end', 'لم يرد الطرف الآخر'), CALL_RING_TIMEOUT_MS);
    } catch (error) {
      cleanup();
      toast.error(error instanceof Error && error.name === 'NotAllowedError' ? 'اسمح بالوصول إلى الميكروفون لبدء الاتصال' : error instanceof Error ? error.message : 'تعذر بدء الاتصال');
    } finally {
      setStarting(false);
    }
  }, [cleanup, createConnection, finishWithSignal, sendSignal, setCall, startRing, user]);

  const acceptCall = useCallback(async () => {
    const current = callRef.current;
    const offer = offerRef.current;
    const description = offer ? descriptionFromPayload(offer) : null;
    if (!current || current.direction !== 'incoming' || !offer || !description) return;
    setCall({ ...current, status: 'connecting' });
    stopRing();
    if (ringTimerRef.current) window.clearTimeout(ringTimerRef.current);
    try {
      const connection = await createConnection(current.peerId, current.id);
      await connection.setRemoteDescription(description);
      await drainCandidates(current.id);
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      if (!connection.localDescription) throw new Error('تعذر تجهيز الاتصال');
      await sendSignal(current.peerId, current.id, 'answer', { sdp: connection.localDescription } as unknown as Json);
    } catch (error) {
      await finishWithSignal('end');
      toast.error(error instanceof Error && error.name === 'NotAllowedError' ? 'اسمح بالوصول إلى الميكروفون لقبول الاتصال' : 'تعذر قبول المكالمة');
    }
  }, [createConnection, drainCandidates, finishWithSignal, sendSignal, setCall, stopRing]);

  const toggleMute = useCallback(() => {
    const current = callRef.current;
    if (!current) return;
    const muted = !current.muted;
    localStreamRef.current?.getAudioTracks().forEach(track => { track.enabled = !muted; });
    setCall({ ...current, muted });
  }, [setCall]);

  return <VoiceCallContext.Provider value={{ call, starting, startCall }}>
    {children}
    <audio ref={remoteAudioRef} autoPlay className="hidden" aria-label="صوت المكالمة" />
    {call && <div dir="rtl" role="dialog" aria-modal="false" aria-label={call.direction === 'incoming' && call.status === 'ringing' ? 'مكالمة واردة' : 'المكالمة الصوتية'} className="fixed inset-x-4 top-4 z-[70] mx-auto max-w-sm rounded-2xl border border-border bg-background/95 p-4 text-foreground shadow-neon backdrop-blur-md">
      <div className="flex items-center gap-3">
        <Avatar src={call.avatarUrl} name={call.name} className="h-12 w-12 shrink-0" />
        <div className="min-w-0 flex-1"><p className="truncate font-bold">{call.name}</p><p className="text-sm text-muted-foreground" role="status">{call.status === 'active' ? 'متصل صوتيًا الآن' : call.status === 'connecting' ? 'جارٍ توصيل الصوت…' : call.direction === 'incoming' ? 'مكالمة صوتية واردة…' : 'جارٍ الرنين…'}</p></div>
        <Phone className={call.status === 'active' ? 'h-5 w-5 text-primary' : 'h-5 w-5 animate-pulse text-primary'} />
      </div>
      <div className="mt-4 flex items-center justify-center gap-3">
        {call.direction === 'incoming' && call.status === 'ringing' ? <>
          <Button onClick={() => void acceptCall()} aria-label="قبول المكالمة"><Phone className="h-5 w-5" />قبول</Button>
          <Button variant="destructive" onClick={() => void finishWithSignal('reject')} aria-label="رفض المكالمة"><PhoneOff className="h-5 w-5" />رفض</Button>
        </> : <>
          {(call.status === 'active' || call.status === 'connecting') && <Button variant={call.muted ? 'destructive' : 'outline'} size="icon" onClick={toggleMute} aria-label={call.muted ? 'تشغيل الميكروفون' : 'كتم الميكروفون'}>{call.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}</Button>}
          <Button variant="destructive" onClick={() => void finishWithSignal('end')} aria-label="إنهاء المكالمة"><PhoneOff className="h-5 w-5" />إنهاء</Button>
        </>}
      </div>
    </div>}
  </VoiceCallContext.Provider>;
}
