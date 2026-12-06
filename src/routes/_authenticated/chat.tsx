import { useEffect, useRef, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useInfiniteQuery, useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRight, Search, Send, Check, ShieldBan, Copy, MessageCircle, UserPlus, Eye, X, Pencil, Reply, Eraser, Phone, MoreHorizontal } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { ChatMessage } from '@/components/chat/ChatMessage';
import { ChatMediaComposer } from '@/components/chat/ChatMediaComposer';
import { ChatSettings, useChatPreferences, useChatSettings } from '@/components/chat/ChatSettings';
import { useVoiceCall } from '@/components/chat/VoiceCall';
import { sendChatMessage } from '@/lib/chat-media';
import { isOnline, leftAgoLabel, usePresenceHeartbeat } from '@/hooks/usePresence';
import { OnlineChatAlerts } from '@/components/chat/OnlineChatAlerts';
import { usePrivateSpace } from '@/components/chat/PrivateSpace';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { SEARCH_HOLD_MS } from '@/lib/chat-space-rules';
import type { ChatRow } from '@/components/chat/ChatMessage';
import type { Friendship } from '@/lib/chat';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/Avatar';
import { supabase } from '@/integrations/supabase/client';
import { useSession } from '@/hooks/useSession';
import { chatAction, chatStateOptions, type Peer } from '@/lib/chat';
import { toast } from 'sonner';

export const Route = createFileRoute('/_authenticated/chat')({
  validateSearch: z.object({ conversation: z.string().uuid().optional(), private: z.boolean().optional() }),
  loader: ({ context }) => context.queryClient.ensureQueryData(chatStateOptions),
  head: () => ({ meta: [
    { title: 'المحادثات الخاصة — حجر الجاديت الإمبراطوري' },
    { name: 'description', content: 'المحادثات النصية الخاصة وطلبات الصداقة في منصة حجر الجاديت الإمبراطوري.' },
    { property: 'og:title', content: 'المحادثات الخاصة — حجر الجاديت الإمبراطوري' },
    { property: 'og:description', content: 'رسائلك وطلبات الصداقة الخاصة.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }),
  component: Chat,
});

function Chat() {
  const { user } = useSession();
  usePresenceHeartbeat();
  const { conversation, private: privateMode = false } = Route.useSearch();
  const { token, openGate, lock } = usePrivateSpace();
  const [toolsOpen, setToolsOpen] = useState(false);
  const searchHold = useRef<number | undefined>(undefined);
  const cancelSearchHold = () => window.clearTimeout(searchHold.current);
  useEffect(() => () => window.clearTimeout(searchHold.current), []);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const state = useSuspenseQuery({ ...chatStateOptions, refetchInterval: 15000 });
  const [tab, setTab] = useState<'accepted' | 'requests' | 'blocked'>('accepted');
  const [code, setCode] = useState('');
  const [ownCode, setOwnCode] = useState<string>();
  const [peer, setPeer] = useState<Peer>();
  const [draft, setDraft] = useState('');
  const [finding, setFinding] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [replyTo, setReplyTo] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [mediaBusy, setMediaBusy] = useState(false);
  const lastTypingSent = useRef(0);
  const pressTimer = useRef<number | undefined>(undefined);
  const end = useRef<HTMLDivElement>(null);
  const privateState = useQuery({ queryKey: ['private-space', user?.id, token], enabled: privateMode && !!token, refetchInterval: 15000, queryFn: async () => {
    if (!token) return [];
    const { data, error } = await supabase.rpc('chat_private_state', { _token: token });
    if (error) throw new Error(error.message);
    return (data as unknown as { friendships: Friendship[] }).friendships;
  } });
  const friendships = privateMode ? (token ? privateState.data ?? [] : []) : state.data;
  const active = friendships.find(f => f.id === conversation);
  const blocked = active?.blocked_by_me || active?.blocked_by_peer;
  const peerOnline = !!active && !active.presence_hidden && isOnline(active.last_seen_at, active.is_online);
  const prefs = useChatPreferences(user?.id);
  const settings = useChatSettings(user?.id);
  const { call, starting: callStarting, startCall } = useVoiceCall();
  const mySettings = settings.data?.find(x => x.friendship_id === conversation);
  const nameOf = (f: { id: string; display_name: string; username: string }) => settings.data?.find(x => x.friendship_id === f.id)?.nickname || f.display_name || f.username;
  const typing = useQuery({ queryKey: ['chat-typing', conversation], enabled: !!conversation && active?.status === 'accepted' && !blocked, refetchInterval: 2000, queryFn: async () => { if (!conversation) return false; const { data } = await supabase.rpc('chat_typing_state', { _friendship: conversation }); return !!data; } });
  const peerTyping = !!typing.data;
  const sendTyping = () => {
    const now = Date.now();
    if (!conversation || now - lastTypingSent.current < 2500) return;
    lastTypingSent.current = now;
    void supabase.rpc('chat_typing', { _friendship: conversation, _typing: true });
  };
  const extra = async (action: string, message: string, body?: string | null, friendship?: string) => {
    const { error } = await supabase.rpc('chat_message_extra', { _action: action, _message: message, ...(body !== undefined && body !== null ? { _body: body } : {}), ...(friendship ? { _friendship: friendship } : {}) });
    if (error) throw new Error(error.message);
    void qc.invalidateQueries({ queryKey: ['chat-messages'] });
  };
  const clearHistory = async (id: string, both: boolean) => {
    const { error } = await supabase.rpc('clear_chat_history', { _friendship: id, _both: both });
    if (error) { toast.error(error.message); return; }
    toast.success(both ? 'تم حذف الرسائل لدى الطرفين مع بقاء الصداقة' : 'تم مسح الرسائل لديك مع بقاء الصداقة');
    void qc.invalidateQueries({ queryKey: ['private-space'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] }); void qc.invalidateQueries({ queryKey: ['chat-messages'] });

  };
  const change = useMutation({
    mutationFn: ({ action, target, body }: { action: string; target?: string; body?: string }) => chatAction(action, target, action === 'request' ? code : undefined, body),
    onSuccess: (_, vars) => {
      if (vars.action === 'request') { setPeer(undefined); toast.success('تم إرسال طلب الصداقة'); }
      void qc.invalidateQueries({ queryKey: ['private-space'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] });
      void qc.invalidateQueries({ queryKey: ['chat-messages'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const messages = useInfiniteQuery({
    queryKey: ['chat-messages', conversation, privateMode, token], enabled: !!active && (!privateMode || !!token),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      if (!conversation) return [];
      if (privateMode) {
        if (!token) return [];
        const { data, error } = await supabase.rpc('chat_private_messages', { _token: token, _friendship: conversation, ...(pageParam ? { _before: pageParam } : {}) });
        if (error) throw new Error(error.message);
        return (data ?? []) as ChatRow[];
      }
      let query = supabase.from('chat_messages').select('*').eq('friendship_id', conversation).order('created_at', { ascending: false }).limit(40);
      if (pageParam) query = query.lt('created_at', pageParam);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    getNextPageParam: (last) => last.length === 40 ? last[last.length - 1]?.created_at : undefined,
    refetchInterval: 15000,
  });
  const rows = messages.data?.pages.flat().slice().reverse() ?? [];
  const lastId = rows[rows.length - 1]?.id;
  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel(`private-chat-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_friendships' }, () => { void qc.invalidateQueries({ queryKey: ['private-space'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] }); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, () => {
        void qc.invalidateQueries({ queryKey: ['private-space'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] });
        void qc.invalidateQueries({ queryKey: ['chat-messages'] });
      }).subscribe();
    const bell = supabase.channel(`chat-user-${user.id}`, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, () => { void qc.invalidateQueries({ queryKey: ['private-space'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] }); void qc.invalidateQueries({ queryKey: ['chat-messages'] }); void qc.invalidateQueries({ queryKey: ['chat-typing'] }); void qc.invalidateQueries({ queryKey: ['chat-settings'] }); });
    void supabase.realtime.setAuth().then(() => bell.subscribe());
    void supabase.rpc('chat_ack', {});
    const clear = () => { qc.removeQueries({ queryKey: ['private-chat'] }); qc.removeQueries({ queryKey: ['chat-messages'] }); };
    const { data: auth } = supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') clear(); });
    return () => { void supabase.removeChannel(channel); void supabase.removeChannel(bell); auth.subscription.unsubscribe(); clear(); };
  }, [user?.id, qc]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [lastId, conversation]);
  useEffect(() => {
    if (!rows.some(m => m.sender_id !== user?.id && !m.deleted_at && !m.delivered_at)) { /* all delivered */ } else void supabase.rpc('chat_ack', {});
    if (!conversation || !rows.some(m => m.sender_id !== user?.id && !m.read_at && !m.deleted_at)) return;
    const mark = () => { if (document.visibilityState === 'visible') void supabase.rpc('chat_ack', { _friendship: conversation, _read: true }).then(() => qc.invalidateQueries({ queryKey: ['chat-messages', conversation] })).then(undefined, () => {}); };
    mark(); document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [conversation, rows.filter(m => !m.read_at).map(m => m.id).join(','), user?.id, qc]);
  async function lookup(e: React.FormEvent) {
    e.preventDefault(); setFinding(true); setPeer(undefined);
    try { setPeer(await chatAction('lookup', undefined, code)); } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر البحث'); } finally { setFinding(false); }
  }
  const open = (id?: string) => { setDraft(''); setSelected(undefined); setEditing(undefined); setReplyTo(undefined); void navigate({ to: '/chat', search: { ...(id ? { conversation: id } : {}), ...(privateMode ? { private: true } : {}) } }); };
  useEffect(() => { if (privateMode && !token) { setDraft(''); setEditing(undefined); setReplyTo(undefined); } }, [privateMode, token]);
  const moveToNormal = async () => { if (!token || !active) return; const { error } = await supabase.rpc('chat_private_move', { _token: token, _friendship: active.id, _hidden: false }); if (error) { toast.error(error.message); return; } setToolsOpen(false); qc.removeQueries({ queryKey: ['chat-messages'] }); void qc.invalidateQueries({ queryKey: ['private-space'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] }); void navigate({ to: '/chat', search: { conversation: active.id } }); };
  const list = friendships.filter(f => tab === 'blocked' ? f.blocked_by_me : tab === 'requests' ? f.status !== 'accepted' && !f.blocked_by_me : f.status === 'accepted' && !f.blocked_by_me).sort((a,b) => new Date(b.last_message_at || b.updated_at).getTime() - new Date(a.last_message_at || a.updated_at).getTime());
  return <div dir="rtl" className="relative flex h-dvh flex-col bg-background text-foreground">
    <OnlineChatAlerts key={`${user?.id}-${privateMode}`} friends={friendships} sound={prefs.data?.sound_enabled !== false} onOpen={open} />
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
      <div className="flex items-center gap-3"><Button asChild variant="ghost" size="icon"><Link to="/" aria-label="العودة للمنصة"><ArrowRight className="h-5 w-5" /></Link></Button><h1 className="text-lg font-bold">المحادثات الخاصة</h1></div>
      <Button variant="outline" size="sm" onClick={async () => { try { if (ownCode) { setOwnCode(undefined); return; } setOwnCode((await chatAction('my_id')).code); } catch { toast.error('تعذر عرض ID'); } }}><Eye className="h-4 w-4" />{ownCode ? 'إخفاء ID' : 'ID الخاص بي'}</Button>
    </header>
    {ownCode && <div className="flex shrink-0 items-center justify-center gap-3 border-b border-border py-2"><span dir="ltr" className="font-mono text-xl">{ownCode}</span><Button size="icon" variant="ghost" aria-label="نسخ ID" onClick={() => void navigator.clipboard.writeText(ownCode).then(() => toast.success('تم نسخ ID'))}><Copy className="h-4 w-4" /></Button></div>}
    {privateMode && !token && <div className="flex flex-1 items-center justify-center"><Button variant="outline" onClick={() => openGate()}>رمز الدخول</Button></div>}
    {(!privateMode || token) && <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1">
      <aside className={`${conversation ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-e border-border md:w-80`}>
        <form onSubmit={lookup} className="relative flex gap-2 p-3"><span aria-hidden="true" className="absolute inset-y-3 left-3 z-10 w-8 touch-none" onPointerDown={e => { e.preventDefault(); searchHold.current = window.setTimeout(() => openGate(), SEARCH_HOLD_MS); }} onPointerUp={cancelSearchHold} onPointerLeave={cancelSearchHold} onPointerCancel={cancelSearchHold} onContextMenu={e => e.preventDefault()} /><Input aria-label="ID المستخدم" placeholder="ID المستخدم — 6 أرقام" inputMode="numeric" maxLength={6} value={code} onChange={e => { setCode(e.target.value.replace(/\D/g,'')); setPeer(undefined); }} /><Button type="submit" size="icon" disabled={finding || code.length !== 6} aria-label="البحث عن ID"><Search className="h-4 w-4" /></Button></form>
        {peer && <div className="border-b border-border px-3 pb-3"><div className="mb-2 flex items-center gap-2"><Avatar src={peer.avatar_url} name={peer.display_name || peer.username} className="h-10 w-10" /><Link to="/u/$username" params={{ username: peer.username }} className="min-w-0 truncate font-semibold">{peer.display_name || peer.username}</Link></div><Button className="w-full" disabled={change.isPending} onClick={() => change.mutate({ action: 'request' })}><UserPlus className="h-4 w-4" />إرسال طلب صداقة</Button></div>}
        <div className="flex border-b border-border px-2 pb-2" role="tablist" aria-label="أقسام الشات">{(['accepted','requests','blocked'] as const).map(t => <Button key={t} role="tab" aria-selected={tab===t} variant={tab===t?'secondary':'ghost'} size="sm" onClick={() => setTab(t)} className="flex-1">{t==='accepted'?'المحادثات':t==='requests'?'الطلبات':'المحظورون'}</Button>)}</div>
        <div className="min-h-0 flex-1 overflow-y-auto">{list.map(f => <div key={f.id} onContextMenu={e => { e.preventDefault(); if (window.confirm('مسح الرسائل لديك فقط دون إلغاء الصداقة؟')) void clearHistory(f.id, false); }} onTouchStart={() => { pressTimer.current = window.setTimeout(() => { if (window.confirm('مسح الرسائل لديك فقط دون إلغاء الصداقة؟')) void clearHistory(f.id, false); }, 600); }} onTouchEnd={() => window.clearTimeout(pressTimer.current)} onTouchMove={() => window.clearTimeout(pressTimer.current)} className={`select-none border-b border-border p-3 ${f.id===conversation?'bg-secondary':''}`}><Button variant="ghost" className="h-auto w-full justify-start gap-3 px-0 text-right" onClick={() => open(f.id)}><Avatar src={f.avatar_url} name={f.display_name || f.username} className="h-11 w-11 shrink-0" /><span className="min-w-0 flex-1"><span className="block truncate font-bold">{nameOf(f)}</span><span className="block truncate text-xs text-muted-foreground">{f.status==='pending' ? f.requester_id===user?.id?'طلب صادر • قيد الانتظار':'طلب وارد' : f.status==='rejected'?'طلب مرفوض':f.last_body || 'لا توجد رسائل'}</span></span>{Number(f.unread)>0 && <span className="text-xs font-bold text-primary">{f.unread}</span>}</Button>{f.status==='pending' && f.recipient_id===user?.id && !f.blocked_by_me && !f.blocked_by_peer && <div className="mt-2 flex gap-2"><Button size="sm" disabled={change.isPending} onClick={() => change.mutate({ action:'accept',target:f.id })}><Check className="h-4 w-4" />قبول</Button><Button size="sm" variant="outline" disabled={change.isPending} onClick={() => change.mutate({ action:'reject',target:f.id })}><X className="h-4 w-4" />رفض</Button></div>}</div>)}{!list.length && <p className="p-6 text-center text-sm text-muted-foreground">{tab==='requests'?'لا توجد طلبات':tab==='blocked'?'لا يوجد مستخدمون محظورون':'لا توجد محادثات بعد'}</p>}</div>
      </aside>
      <section className={`${conversation?'flex':'hidden md:flex'} min-w-0 flex-1 flex-col`}>
      {active ? <>
        <div className="chat-compact-header flex shrink-0 items-center border-b border-border"><Button variant="ghost" size="icon" aria-label="قائمة المحادثات" onClick={() => open()} className="md:hidden"><ArrowRight className="h-4 w-4" /></Button><Avatar src={active.avatar_url} name={active.display_name || active.username} className="h-10 w-10 shrink-0" /><span className="min-w-0 flex-1"><span className="block truncate font-bold">{nameOf(active)}</span><span className={`block truncate text-xs ${peerTyping ? 'text-primary' : peerOnline ? 'text-emerald-500' : 'text-muted-foreground'}`}>{peerTyping ? <span className="inline-flex items-center gap-1">يكتب الآن<span className="chat-typing-dot" /><span className="chat-typing-dot" /><span className="chat-typing-dot" /></span> : active.presence_hidden ? '' : peerOnline ? '● متصل الآن' : leftAgoLabel(active.last_seen_at)}</span></span>{active.status === 'accepted' && !blocked && <Button variant="ghost" size="sm" disabled={callStarting || !!call} onClick={() => void startCall(active)} aria-label="اتصال صوتي"><Phone className="h-4 w-4" /><span className="hidden sm:inline">اتصال</span></Button>}{user && active.status === 'accepted' && <ChatSettings key={active.id} userId={user.id} friendship={active.id} initialNickname={mySettings?.nickname ?? ''} initialTheme={mySettings?.theme ?? 'white'} initialBubble={mySettings?.bubble ?? 'mint'} />}<Button variant="ghost" size="icon" aria-label="خيارات المحادثة" title="خيارات المحادثة" onClick={() => setToolsOpen(true)}><MoreHorizontal className="h-4 w-4" /></Button></div>
        <Dialog open={toolsOpen} onOpenChange={setToolsOpen}><DialogContent dir="rtl" className="max-w-sm"><DialogTitle>خيارات المحادثة</DialogTitle><Button variant="outline" onClick={() => { setToolsOpen(false); if (window.confirm('حذف جميع الرسائل لدى الطرفين فقط مع بقاء الصداقة والمحادثة؟')) void clearHistory(active.id, true); }}><Eraser className="h-4 w-4" />مسح الرسائل لدى الطرفين</Button><Button variant="outline" disabled={change.isPending} onClick={() => { if (active.blocked_by_me || window.confirm('حظر هذا المستخدم ومنع التواصل معه؟')) change.mutate({ action: active.blocked_by_me ? 'unblock' : 'block', target: active.id }); setToolsOpen(false); }}><ShieldBan className="h-4 w-4" />{active.blocked_by_me ? 'إلغاء الحظر' : 'حظر'}</Button>{privateMode ? <><Button variant="outline" onClick={() => void moveToNormal()}>إعادة إلى المحادثات العادية</Button><Button variant="outline" onClick={() => { setToolsOpen(false); lock(); void navigate({ to: '/chat', search: {} }); }}>إغلاق</Button></> : <Button variant="outline" onClick={() => { setToolsOpen(false); openGate(active.id); }}>نقل إلى مساحة خاصة</Button>}</DialogContent></Dialog>
        <div className="chat-surface min-h-0 flex-1 overflow-y-auto px-4 py-5" data-theme={mySettings?.theme ?? 'white'} data-bubble={mySettings?.bubble ?? 'mint'} aria-label="الرسائل" onClick={() => setSelected(undefined)}>
          {messages.hasNextPage && <Button variant="ghost" className="mb-3 w-full" disabled={messages.isFetchingNextPage} onClick={() => void messages.fetchNextPage()}>رسائل أقدم</Button>}
          {messages.isError && <p className="text-destructive">تعذر تحميل الرسائل</p>}
          {user && rows.map(m => <ChatMessage key={m.id} message={m} rows={rows} userId={user.id} blocked={!!blocked || active.status !== 'accepted'} selected={selected === m.id} onSelect={() => setSelected(selected === m.id ? undefined : m.id)} onReply={() => { setReplyTo(m.id); setEditing(undefined); setSelected(undefined); }} onEdit={() => { setEditing(m.id); setReplyTo(undefined); setDraft(m.body ?? ''); setSelected(undefined); }} onDelete={() => { setSelected(undefined); if (window.confirm('حذف الرسالة لدى الطرفين؟')) change.mutate({ action: 'delete', target: m.id }); }} onReact={emoji => { setSelected(undefined); void extra('react', m.id, emoji).catch(e => toast.error(e.message)); }} onJump={q => document.getElementById(`message-${q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />)}
          {!rows.length && !messages.isPending && <p className="py-8 text-center text-sm text-muted-foreground">{active.status==='accepted'?'لا توجد رسائل بعد':'بانتظار قبول طلب الصداقة'}</p>}<div ref={end} />
        </div>
        {blocked ? <p className="border-t border-border p-4 text-center text-sm text-muted-foreground">التواصل محظور</p> : active.status==='accepted' ? <form className="relative flex shrink-0 items-end gap-2 border-t border-border bg-background p-3 pb-[max(12px,env(safe-area-inset-bottom))]" onSubmit={e => { e.preventDefault(); if(!draft.trim()) return; if (editing) { const id = editing; void extra('edit', id, draft.trim()).then(() => { setEditing(undefined); setDraft(''); }).catch(err => toast.error(err.message)); return; } const body = draft.trim(); const reply = replyTo; setDraft(''); setReplyTo(undefined); void sendChatMessage({ friendship: active.id, body, ...(reply ? { reply } : {}) }).then(() => { void qc.invalidateQueries({ queryKey: ['chat-messages'] }); void qc.invalidateQueries({ queryKey: ['private-space'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] }); }).catch(err => { setDraft(body); toast.error(err.message); }); }}>{(replyTo || editing) && <div className="absolute inset-x-0 bottom-full flex items-center gap-2 border-t border-border bg-background px-3 py-2 text-xs">{editing ? <Pencil className="h-3.5 w-3.5" /> : <Reply className="h-3.5 w-3.5" />}<span className="min-w-0 flex-1 truncate">{editing ? 'تعديل الرسالة' : `رد على: ${rows.find(x=>x.id===replyTo)?.body ?? ''}`}</span><Button type="button" size="icon" variant="ghost" className="h-6 w-6" aria-label="إلغاء" onClick={() => { if (editing) setDraft(''); setEditing(undefined); setReplyTo(undefined); }}><X className="h-3.5 w-3.5" /></Button></div>}{user && !editing && <ChatMediaComposer userId={user.id} friendship={active.id} reply={replyTo} onBusy={setMediaBusy} onSent={() => { setReplyTo(undefined); void qc.invalidateQueries({ queryKey: ['chat-messages'] }); void qc.invalidateQueries({ queryKey: ['private-space'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] }); }} />}<textarea disabled={mediaBusy} aria-label="اكتب رسالة" placeholder="اكتب رسالة…" rows={2} maxLength={4000} value={draft} onChange={e => { setDraft(e.target.value); sendTyping(); }} className="max-h-32 min-h-12 flex-1 resize-none rounded-2xl border border-input bg-secondary px-3 py-2 text-lg outline-none focus-visible:ring-2 focus-visible:ring-ring" /><Button size="icon" type="submit" aria-label="إرسال الرسالة" disabled={!draft.trim() || change.isPending}><Send className="h-5 w-5" /></Button></form> : <div className="border-t border-border p-3 text-center text-sm text-muted-foreground">{active.status==='rejected'?'تم رفض الطلب':active.recipient_id===user?.id?<div className="flex justify-center gap-2"><Button disabled={change.isPending} onClick={() => change.mutate({action:'accept',target:active.id})}>قبول الطلب</Button><Button variant="outline" disabled={change.isPending} onClick={() => change.mutate({action:'reject',target:active.id})}>رفض</Button></div>:'طلبك قيد الانتظار'}</div>}
      </> : <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground"><MessageCircle className="h-12 w-12" /><p>{conversation?'المحادثة غير متاحة':'المحادثات الخاصة'}</p></div>}
      </section>
    </div>}
  </div>;
}
