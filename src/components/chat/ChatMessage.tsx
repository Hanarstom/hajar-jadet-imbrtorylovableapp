import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCheck, Eye, Play, Pause, Pencil, Reply, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { openChatImage } from '@/lib/chat-media.functions';
import { CHAT_REACTIONS, receiptStatus, canOpenOnce, durationLabel } from '@/lib/chat-message-rules';
import { extractYouTubeId, detectPlatform } from '@/lib/neon';
import { PlatformIcon } from '@/components/PlatformIcons';
import { usePrivateSpace } from './PrivateSpace';
import { toast } from 'sonner';
export type ChatRow = Database['public']['Tables']['chat_messages']['Row'];

function AudioMessage({ message }: { message: ChatRow }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [busy, setBusy] = useState(false);
  const duration = Number(message.duration_seconds ?? 0);
  useEffect(() => () => { audio.current?.pause(); }, []);
  async function toggle() {
    const el = audio.current; if (!el || !message.media_path) return;
    if (playing) { el.pause(); setPlaying(false); return; }
    setBusy(true);
    try {
      if (!el.getAttribute('src') || el.error) {
        const { data, error } = await supabase.storage.from('chat-attachments').createSignedUrl(message.media_path, 60);
        if (error) throw error;
        el.src = data.signedUrl;
      }
      await el.play(); setPlaying(true);
    } catch { toast.error('تعذر تشغيل الصوت؛ حاول مجددًا'); } finally { setBusy(false); }
  }
  return <div className="flex w-56 max-w-full items-center gap-2" onClick={e => e.stopPropagation()}>
    <audio ref={audio} preload="none" onTimeUpdate={() => setPosition(audio.current?.currentTime ?? 0)} onEnded={() => { setPlaying(false); setPosition(0); }} onPause={() => setPlaying(false)} />
    <Button type="button" size="icon" variant="ghost" className="shrink-0" aria-label={playing ? 'إيقاف الصوت' : 'تشغيل الصوت'} disabled={busy} onClick={() => void toggle()}>{playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</Button>
    <div className="min-w-0 flex-1"><input aria-label="تقدم الصوت" type="range" min={0} max={duration || 1} step={0.1} value={position} className="w-full accent-chat-read" onChange={e => { const value = Number(e.target.value); if (audio.current) audio.current.currentTime = value; setPosition(value); }} /><span dir="ltr" className="block text-xs text-chat-meta">{durationLabel(position)} / {durationLabel(duration)}</span></div>
  </div>;
}

function ViewOnceImage({ message, userId }: { message: ChatRow; userId: string }) {
  const consume = useServerFn(openChatImage);
  const qc = useQueryClient();
  const [image, setImage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const visible = useRef(true);
  useEffect(() => {
    const hide = () => { visible.current = document.visibilityState === 'visible'; if (!visible.current) setImage(undefined); };
    document.addEventListener('visibilitychange', hide);
    return () => { alive.current = false; document.removeEventListener('visibilitychange', hide); };
  }, []);
  async function open() {
    if (busy) return; setBusy(true);
    try { const data = await consume({ data: { message: message.id } }); if (alive.current && visible.current) setImage(data.image); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'تعذر فتح الصورة'); }
    finally { if (alive.current) setBusy(false); void qc.invalidateQueries({ queryKey: ['chat-messages'] }); }
  }
  return <><Button variant="ghost" className="h-auto gap-2 whitespace-normal px-1 py-2 text-start" disabled={busy || !canOpenOnce(message, userId)} onClick={e => { e.stopPropagation(); void open(); }}><Eye className="h-5 w-5 shrink-0" /><span>{busy ? 'جارٍ فتح الصورة…' : message.opened_at ? 'تم فتح الصورة' : message.sender_id === userId ? 'صورة للمشاهدة مرة واحدة' : 'فتح الصورة مرة واحدة'}</span></Button><Dialog open={!!image} onOpenChange={open => { if (!open) setImage(undefined); }}><DialogContent dir="rtl" className="max-w-xl bg-chat text-chat-foreground" onContextMenu={e => e.preventDefault()}><DialogTitle>مشاهدة واحدة</DialogTitle><DialogDescription>بعد الإغلاق لا يمكن فتح الصورة مجددًا.</DialogDescription>{image && <img src={image} alt="صورة خاصة للمشاهدة مرة واحدة" draggable={false} onContextMenu={e => e.preventDefault()} className="max-h-[70dvh] w-full select-none object-contain" />}</DialogContent></Dialog></>;
}

export function ChatReelCard({ id }: { id: string }) {
  const reel = useQuery({ queryKey: ['chat-reel', id], queryFn: async () => { const { data, error } = await supabase.from('posts').select('id,content,video_url,platform').eq('id', id).maybeSingle(); if (error) throw error; return data; } });
  if (!reel.data) return <p className="text-sm text-chat-meta">{reel.isPending ? 'جارٍ تحميل الريل…' : 'الريل غير متاح'}</p>;
  const video = extractYouTubeId(reel.data.video_url); const platform = detectPlatform(reel.data.video_url);
  return <Link to="/r/$postId" params={{ postId: id }} className="block w-60 max-w-full overflow-hidden rounded-lg" onClick={e => e.stopPropagation()}><span className="relative grid aspect-video place-items-center bg-chat-incoming">{video ? <img src={`https://i.ytimg.com/vi/${video}/hqdefault.jpg`} alt={reel.data.content || 'معاينة الريل'} loading="lazy" className="h-full w-full object-cover" /> : platform ? <PlatformIcon platform={platform} className="h-8 w-8" /> : <Play className="h-8 w-8" />}<span className="absolute bottom-2 end-2 rounded-full bg-background p-2 text-foreground"><Play className="h-4 w-4" /></span></span><span className="mt-2 block line-clamp-2 text-base font-semibold">{reel.data.content || 'ريل مشترك'}</span></Link>;
}

export function ChatMessage({ message: m, rows, userId, blocked, selected, onSelect, onReply, onEdit, onDelete, onReact, onJump }: { message: ChatRow; rows: ChatRow[]; userId: string; blocked: boolean; selected: boolean; onSelect: () => void; onReply: () => void; onEdit: () => void; onDelete: () => void; onReact: (emoji: string | null) => void; onJump: (message: ChatRow) => void }) {
  const { token } = usePrivateSpace();
  const mine = m.sender_id === userId;
  const knownQuote = rows.find(row => row.id === m.reply_to);
  const quote = useQuery({ queryKey: ['chat-quote', m.reply_to, token], enabled: !!m.reply_to && !knownQuote && !m.deleted_at, queryFn: async () => { if (!m.reply_to) return null; if (token) { const { data, error } = await supabase.rpc('chat_private_message', { _token: token, _message: m.reply_to }); if (error) throw new Error(error.message); if (data?.[0]) return data[0]; } const { data } = await supabase.from('chat_messages').select('*').eq('id', m.reply_to).maybeSingle(); return data; } });
  const quoted = knownQuote ?? quote.data;
  const reacts = Object.values((m.reactions ?? {}) as Record<string, string>);
  const myReact = ((m.reactions ?? {}) as Record<string, string>)[userId];
  const status = receiptStatus(m);
  const receiptLabel = status === 'read' ? 'قرأ الطرف الآخر الرسالة' : status === 'delivered' ? 'وصلت الرسالة إلى الطرف الآخر' : 'تم إرسال الرسالة';
  return <div id={`message-${m.id}`} className={`mb-4 flex scroll-mt-4 flex-col ${mine ? 'items-start' : 'items-end'}`}>
    <div data-mine={mine} className="chat-bubble relative max-w-[88%] px-3.5 py-2 sm:max-w-[75%]" onClick={e => { e.stopPropagation(); if (!m.deleted_at) onSelect(); }}>
      {m.reply_to && !m.deleted_at && <Button variant="ghost" className="mb-2 h-auto w-full justify-start whitespace-normal border-s-2 border-chat-meta/50 px-2 py-1 text-start text-xs text-chat-meta" disabled={!quoted || !!quoted.deleted_at} aria-label="الانتقال إلى الرسالة الأصلية" onClick={e => { e.stopPropagation(); if (quoted) onJump(quoted); }}><span className="line-clamp-2">{quoted ? quoted.deleted_at ? 'تم حذف الرسالة الأصلية' : quoted.body : 'الرسالة الأصلية غير متاحة'}</span></Button>}
      {m.deleted_at ? <p className="text-base italic text-chat-meta">تم حذف الرسالة</p> : m.kind === 'audio' ? <AudioMessage message={m} /> : m.kind === 'view_once' ? <ViewOnceImage message={m} userId={userId} /> : m.kind === 'reel' && m.reel_id ? <ChatReelCard id={m.reel_id} /> : <p className="whitespace-pre-wrap break-words text-[18px] font-medium leading-relaxed [overflow-wrap:anywhere]">{m.body}</p>}
      <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5 text-[11px] text-chat-meta">{m.edited_at && !m.deleted_at && <span>تم التعديل</span>}<time dateTime={m.created_at}>{new Date(m.created_at).toLocaleString('ar', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>{mine && !m.deleted_at && <span title={receiptLabel} aria-label={receiptLabel} data-receipt={status} className={status === 'read' ? 'text-chat-read' : 'text-chat-meta'}>{status === 'sent' ? <Check className="h-4 w-4" /> : <CheckCheck className="h-4 w-4" />}</span>}</div>
      {reacts.length > 0 && !m.deleted_at && <span className="absolute -bottom-3 end-2 rounded-full border border-border bg-chat px-2 text-sm text-chat-foreground">{[...new Set(reacts)].join(' ')}{reacts.length > 1 ? ` ${reacts.length}` : ''}</span>}
    </div>
    {selected && !blocked && !m.deleted_at && <div className="mt-4 flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1 text-foreground" onClick={e => e.stopPropagation()}>{CHAT_REACTIONS.map(emoji => <Button key={emoji} type="button" size="icon" variant={myReact === emoji ? 'secondary' : 'ghost'} className="h-8 w-8 text-lg" aria-label={`تفاعل ${emoji}`} onClick={() => onReact(myReact === emoji ? null : emoji)}>{emoji}</Button>)}<Button size="icon" variant="ghost" className="h-8 w-8" title="رد" aria-label="رد" onClick={onReply}><Reply className="h-4 w-4" /></Button>{mine && <>{m.kind === 'text' && <Button size="icon" variant="ghost" className="h-8 w-8" title="تعديل" aria-label="تعديل" onClick={onEdit}><Pencil className="h-4 w-4" /></Button>}<Button size="icon" variant="ghost" className="h-8 w-8" title="حذف الرسالة لدى الطرفين" aria-label="حذف الرسالة لدى الطرفين" onClick={onDelete}><Trash2 className="h-4 w-4" /></Button></>}</div>}
  </div>;
}
