import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Send } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/Avatar';
import { chatStateOptions } from '@/lib/chat';
import { sendChatMessage } from '@/lib/chat-media';
import { useChatSettings } from './ChatSettings';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export function ShareReelDialog({ reelId, userId, open, onOpenChange }: { reelId: string; userId?: string | undefined; open: boolean; onOpenChange: (open: boolean) => void }) {
  const state = useQuery({ ...chatStateOptions, enabled: open && !!userId });
  const settings = useChatSettings(open ? userId : undefined);
  const qc = useQueryClient();
  const [sending, setSending] = useState<string>();
  const friends = state.data?.filter(f => f.status === 'accepted' && !f.blocked_by_me && !f.blocked_by_peer) ?? [];
  async function send(friendship: string) {
    setSending(friendship);
    try { await sendChatMessage({ friendship, kind: 'reel', reel: reelId }); await supabase.rpc('record_post_share', { _post: reelId }); void qc.invalidateQueries({ queryKey: ['share-count', reelId] }); toast.success('تم إرسال الريل في المحادثة'); void qc.invalidateQueries({ queryKey: ['private-chat'] }); void qc.invalidateQueries({ queryKey: ['chat-messages'] }); onOpenChange(false); } catch (error) { toast.error(error instanceof Error ? error.message : 'تعذر إرسال الريل'); } finally { setSending(undefined); }
  }
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-w-sm"><DialogTitle>مشاركة الريل في الدردشة</DialogTitle><DialogDescription>أصدقاؤك في المحادثات الخاصة</DialogDescription>{!userId ? <Button asChild><Link to="/auth">سجّل الدخول للمشاركة</Link></Button> : state.isPending ? <p className="text-sm">جارٍ التحميل…</p> : state.isError ? <p className="text-sm text-destructive">تعذر تحميل المحادثات</p> : !friends.length ? <p className="text-sm text-muted-foreground">لا توجد صداقات مقبولة بعد</p> : <div className="max-h-80 overflow-y-auto">{friends.map(friend => <Button key={friend.id} variant="ghost" className="h-auto w-full justify-start gap-3 py-3" disabled={!!sending} onClick={() => void send(friend.id)}><Avatar name={friend.display_name} src={friend.avatar_url} className="h-10 w-10 shrink-0" /><span className="min-w-0 flex-1 truncate text-start">{settings.data?.find(s => s.friendship_id === friend.id)?.nickname || friend.display_name || friend.username}</span><Send className="h-4 w-4" /></Button>)}</div>}</DialogContent></Dialog>;
}
