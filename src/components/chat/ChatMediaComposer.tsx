import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, Send, Trash2, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { compressChatImage, sendChatMessage, uploadChatAttachment } from '@/lib/chat-media';
import { durationLabel, MAX_VOICE_SECONDS } from '@/lib/chat-message-rules';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export function ChatMediaComposer({ userId, friendship, reply, onSent, onBusy }: { userId: string; friendship: string; reply?: string | undefined; onSent: () => void; onBusy: (busy: boolean) => void }) {
  const [mode, setMode] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [voice, setVoice] = useState<Blob>();
  const [voiceUrl, setVoiceUrl] = useState<string>();
  const [image, setImage] = useState<Blob>();
  const [imageUrl, setImageUrl] = useState<string>();
  const [sending, setSending] = useState(false);
  const recorder = useRef<MediaRecorder | undefined>(undefined);
  const stream = useRef<MediaStream | undefined>(undefined);
  const chunks = useRef<Blob[]>([]);
  const cancelled = useRef(false);
  const alive = useRef(true);
  const elapsed = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { alive.current = false; cancelled.current = true; if (recorder.current?.state !== 'inactive') recorder.current?.stop(); stream.current?.getTracks().forEach(t => t.stop()); }, []);
  useEffect(() => { if (!voice) { setVoiceUrl(undefined); return; } const url = URL.createObjectURL(voice); setVoiceUrl(url); return () => URL.revokeObjectURL(url); }, [voice]);
  useEffect(() => { if (!image) { setImageUrl(undefined); return; } const url = URL.createObjectURL(image); setImageUrl(url); return () => URL.revokeObjectURL(url); }, [image]);
  useEffect(() => { onBusy(sending || mode !== 'idle'); }, [sending, mode, onBusy]);
  useEffect(() => {
    if (mode !== 'recording') return;
    const timer = window.setInterval(() => { elapsed.current += 1; setSeconds(elapsed.current); if (elapsed.current >= MAX_VOICE_SECONDS) recorder.current?.stop(); }, 1000);
    return () => window.clearInterval(timer);
  }, [mode]);
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast.error('التسجيل غير مدعوم في هذا المتصفح'); return; }
    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) { audioStream.getTracks().forEach(t => t.stop()); return; }
      stream.current = audioStream;
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mime) { audioStream.getTracks().forEach(t => t.stop()); throw new Error('التسجيل غير مدعوم'); }
      const rec = new MediaRecorder(audioStream, { mimeType: mime, audioBitsPerSecond: 24000 });
      recorder.current = rec; chunks.current = []; cancelled.current = false; elapsed.current = 0; setSeconds(0);
      rec.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data); };
      rec.onstop = () => { audioStream.getTracks().forEach(t => t.stop()); if (!cancelled.current && alive.current) { setVoice(new Blob(chunks.current, { type: mime })); setSeconds(Math.max(1, elapsed.current)); setMode('ready'); } };
      rec.onerror = () => { cancelled.current = true; audioStream.getTracks().forEach(t => t.stop()); setMode('idle'); toast.error('تعذر إكمال التسجيل'); };
      rec.start(250); setMode('recording');
    } catch { toast.error('تعذر التسجيل؛ اسمح باستخدام الميكروفون'); }
  }
  function discard() { cancelled.current = true; if (recorder.current?.state !== 'inactive') recorder.current?.stop(); stream.current?.getTracks().forEach(t => t.stop()); setMode('idle'); setVoice(undefined); setSeconds(0); }
  async function send(blob: Blob, kind: 'audio' | 'view_once') {
    setSending(true); let path: string | undefined;
    try {
      path = await uploadChatAttachment(userId, friendship, blob);
      await sendChatMessage({ friendship, kind, path, ...(kind === 'audio' ? { duration: seconds } : {}), ...(reply ? { reply } : {}) });
      discard(); setImage(undefined); onSent();
    } catch (error) {
      if (path) await supabase.storage.from('chat-attachments').remove([path]);
      toast.error(error instanceof Error ? error.message : 'تعذر إرسال الملف');
    } finally { if (alive.current) setSending(false); }
  }
  return <>
    <input ref={input} type="file" accept="image/*" className="hidden" aria-label="اختر صورة للمشاهدة مرة واحدة" onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { setImage(await compressChatImage(file)); } catch (error) { toast.error(error instanceof Error ? error.message : 'تعذر اختيار الصورة'); } }} />
    <Button type="button" variant="ghost" size="icon" aria-label="صورة لمرة واحدة" title="صورة لمرة واحدة" disabled={sending || mode !== 'idle'} onClick={() => input.current?.click()}><ImagePlus className="h-5 w-5" /></Button>
    <Button type="button" variant="ghost" size="icon" aria-label="تسجيل صوت" title="تسجيل صوت" disabled={sending || mode !== 'idle'} onClick={() => void start()}><Mic className="h-5 w-5" /></Button>
    {mode !== 'idle' && <div className="absolute inset-x-0 bottom-full flex flex-wrap items-center gap-2 border-t border-border bg-background p-3" role="group" aria-label="التسجيل الصوتي">
      <Mic className={`h-4 w-4 ${mode === 'recording' ? 'text-destructive' : 'text-muted-foreground'}`} />
      <span dir="ltr" className="text-sm tabular-nums">{durationLabel(seconds)}</span>
      {mode === 'ready' && voiceUrl ? <audio src={voiceUrl} controls controlsList="nodownload" className="h-9 min-w-0 flex-1" /> : <span className="min-w-0 flex-1 text-sm">{mode === 'recording' ? 'جارٍ التسجيل' : 'التسجيل متوقف مؤقتًا'}</span>}
      {mode !== 'ready' && <><Button type="button" size="icon" variant="ghost" aria-label={mode === 'paused' ? 'متابعة التسجيل' : 'إيقاف مؤقت للتسجيل'} onClick={() => { if (mode === 'paused') { recorder.current?.resume(); setMode('recording'); } else { recorder.current?.pause(); setMode('paused'); } }}>{mode === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</Button><Button type="button" size="icon" variant="ghost" aria-label="إنهاء التسجيل" onClick={() => recorder.current?.stop()}><Square className="h-4 w-4" /></Button></>}
      <Button type="button" size="icon" variant="ghost" disabled={sending} aria-label="إلغاء التسجيل" onClick={discard}><Trash2 className="h-4 w-4" /></Button>
      {mode === 'ready' && <Button type="button" size="icon" disabled={sending || !voice} aria-label="إرسال الصوت" onClick={() => { if (voice) void send(voice, 'audio'); }}><Send className="h-4 w-4" /></Button>}
    </div>}
    <Dialog open={!!image} onOpenChange={open => { if (!open && !sending) setImage(undefined); }}><DialogContent dir="rtl" className="max-w-md"><DialogTitle>صورة للمشاهدة مرة واحدة</DialogTitle><DialogDescription>تختفي بعد فتحها. لا يمكن منع تصوير الشاشة أو التصوير بجهاز آخر بشكل مضمون.</DialogDescription>{imageUrl && <img src={imageUrl} alt="معاينة الصورة قبل إرسالها" className="max-h-80 w-full object-contain" />}<Button type="button" disabled={sending} onClick={() => { if (image) void send(image, 'view_once'); }}><Send className="h-4 w-4" />{sending ? 'جارٍ الإرسال…' : 'إرسال للمشاهدة مرة واحدة'}</Button></DialogContent></Dialog>
  </>;
}
