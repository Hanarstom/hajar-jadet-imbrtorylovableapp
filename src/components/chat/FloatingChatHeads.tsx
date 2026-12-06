import { useEffect, useRef, useState } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar } from '@/components/Avatar';
import { ChatMessage, type ChatRow } from '@/components/chat/ChatMessage';
import { Button } from '@/components/ui/button';
import { useSession } from '@/hooks/useSession';
import { supabase } from '@/integrations/supabase/client';
import { chatStateOptions, type Friendship } from '@/lib/chat';
import { sendChatMessage } from '@/lib/chat-media';

function ChatHead({ friendship, onOpen, onDismiss }: { friendship: Friendship; onOpen: () => void; onDismiss: () => void }) {
  const startX = useRef(0);
  const moved = useRef(false);
  const [offset, setOffset] = useState(0);
  return <div
    role="button"
    tabIndex={0}
    aria-label={`فتح محادثة ${friendship.display_name || friendship.username}، ${friendship.unread} رسائل غير مقروءة`}
    className="relative h-14 w-14 shrink-0 cursor-pointer touch-pan-y select-none rounded-full outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ring"
    style={{ transform: `translateX(${offset}px)`, opacity: Math.max(0.35, 1 - Math.abs(offset) / 140) }}
    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') onOpen(); }}
    onPointerDown={event => { startX.current = event.clientX; moved.current = false; event.currentTarget.setPointerCapture(event.pointerId); }}
    onPointerMove={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; const delta = event.clientX - startX.current; if (Math.abs(delta) > 8) moved.current = true; setOffset(delta); }}
    onPointerUp={event => { event.currentTarget.releasePointerCapture(event.pointerId); if (Math.abs(offset) > 64) onDismiss(); else if (!moved.current) onOpen(); setOffset(0); }}
    onPointerCancel={() => setOffset(0)}
  >
    <Avatar src={friendship.avatar_url} name={friendship.display_name || friendship.username} className="h-14 w-14 border-2 border-background shadow-neon" />
    <span className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{friendship.unread}</span>
  </div>;
}

export function FloatingChatHeads() {
  const { user } = useSession();
  const pathname = useRouterState({ select: state => state.location.pathname });
  const qc = useQueryClient();
  const [openId, setOpenId] = useState<string>();
  const [dismissed, setDismissed] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const state = useQuery({ ...chatStateOptions, enabled: !!user, refetchInterval: 15_000 });
  const openFriendship = state.data?.find(friend => friend.id === openId);
  const messages = useQuery({
    queryKey: ['floating-chat-messages', openId],
    enabled: !!openId && !!openFriendship && pathname !== '/chat',
    refetchInterval: 5_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('chat_messages').select('*').eq('friendship_id', openId ?? '').order('created_at', { ascending: false }).limit(30);
      if (error) throw new Error(error.message);
      return (data ?? []).reverse() as ChatRow[];
    },
  });

  useEffect(() => {
    if (!user) return;
    const bell = supabase.channel(`chat-user-${user.id}`, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, () => {
        void qc.invalidateQueries({ queryKey: ['private-chat'] });
        void qc.invalidateQueries({ queryKey: ['floating-chat-messages'] });
      });
    void supabase.realtime.setAuth().then(() => bell.subscribe());
    return () => { void supabase.removeChannel(bell); };
  }, [qc, user]);

  const rows = messages.data ?? [];
  const lastId = rows[rows.length - 1]?.id;
  useEffect(() => {
    if (!openId || !lastId || pathname === '/chat') return;
    void supabase.rpc('chat_ack', { _friendship: openId, _read: true }).then(() => {
      void qc.invalidateQueries({ queryKey: ['private-chat'] });
      void qc.invalidateQueries({ queryKey: ['chat-messages', openId] });
    });
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [lastId, openId, pathname, qc]);

  if (!user || pathname === '/chat' || pathname === '/auth') return null;
  const friendships = (state.data ?? []).filter(friend => friend.status === 'accepted' && !friend.blocked_by_me && !friend.blocked_by_peer && Number(friend.unread) > 0 && dismissed[friend.id] !== (friend.last_message_at ?? friend.updated_at));

  async function send() {
    const body = draft.trim();
    if (!body || !openId || sending) return;
    setSending(true);
    setDraft('');
    try {
      await sendChatMessage({ friendship: openId, body });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['floating-chat-messages', openId] }),
        qc.invalidateQueries({ queryKey: ['chat-messages', openId] }),
        qc.invalidateQueries({ queryKey: ['private-chat'] }),
      ]);
    } catch (error) {
      setDraft(body);
      toast.error(error instanceof Error ? error.message : 'تعذر إرسال الرسالة');
    } finally { setSending(false); }
  }

  return <>
    <div className="fixed bottom-28 left-3 z-40 flex max-w-[72px] flex-col gap-3 sm:bottom-24 sm:left-5" aria-label="المحادثات العائمة">
      {friendships.map(friend => <ChatHead key={friend.id} friendship={friend} onOpen={() => setOpenId(friend.id)} onDismiss={() => setDismissed(current => ({ ...current, [friend.id]: friend.last_message_at ?? friend.updated_at }))} />)}
    </div>
    {openFriendship && <section dir="rtl" aria-label={`محادثة عائمة مع ${openFriendship.display_name || openFriendship.username}`} className="fixed inset-x-3 bottom-28 z-50 mx-auto flex h-[min(62dvh,480px)] max-w-sm flex-col overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-neon sm:left-6 sm:right-auto sm:bottom-24 sm:mx-0 sm:w-[360px]">
      <header className="flex shrink-0 items-center gap-2 border-b border-border p-3">
        <Avatar src={openFriendship.avatar_url} name={openFriendship.display_name || openFriendship.username} className="h-9 w-9" />
        <div className="min-w-0 flex-1"><p className="truncate font-bold">{openFriendship.display_name || openFriendship.username}</p><p className="text-xs text-muted-foreground">محادثة سريعة دون مغادرة الصفحة</p></div>
        <Button variant="ghost" size="icon" aria-label="إغلاق المحادثة العائمة" onClick={() => setOpenId(undefined)}><X className="h-5 w-5" /></Button>
      </header>
      <div className="chat-surface min-h-0 flex-1 overflow-y-auto p-3" data-theme="white" data-bubble="mint">
        {messages.isPending && <p className="py-8 text-center text-sm text-chat-meta">جارٍ تحميل الرسائل…</p>}
        {user && rows.map(message => <ChatMessage key={message.id} message={message} rows={rows} userId={user.id} blocked={false} selected={false} onSelect={() => {}} onReply={() => {}} onEdit={() => {}} onDelete={() => {}} onReact={() => {}} onJump={quoted => document.getElementById(`message-${quoted.id}`)?.scrollIntoView({ block: 'center' })} />)}
        {!rows.length && !messages.isPending && <p className="py-8 text-center text-sm text-chat-meta">لا توجد رسائل بعد</p>}
        <div ref={endRef} />
      </div>
      <form className="flex shrink-0 items-end gap-2 border-t border-border p-3 pb-[max(12px,env(safe-area-inset-bottom))]" onSubmit={event => { event.preventDefault(); void send(); }}>
        <textarea aria-label="رد سريع" placeholder="اكتب ردًا…" rows={1} maxLength={4000} value={draft} onChange={event => setDraft(event.target.value)} className="max-h-24 min-h-11 flex-1 resize-none rounded-2xl border border-input bg-secondary px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        <Button type="submit" size="icon" aria-label="إرسال الرد" disabled={!draft.trim() || sending}><Send className="h-5 w-5" /></Button>
      </form>
    </section>}
  </>;
}
