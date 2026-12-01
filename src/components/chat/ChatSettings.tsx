import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Palette, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export function useChatSettings(userId: string | undefined) {
  return useQuery({ queryKey: ['chat-settings', userId], enabled: !!userId, queryFn: async () => { if (!userId) return []; const { data, error } = await supabase.from('chat_contact_settings').select('*').eq('user_id', userId); if (error) throw error; return data ?? []; } });
}
export function useChatPreferences(userId: string | undefined) {
  return useQuery({ queryKey: ['chat-preferences', userId], enabled: !!userId, queryFn: async () => { if (!userId) return null; const { data, error } = await supabase.from('chat_preferences').select('*').eq('user_id', userId).maybeSingle(); if (error) throw error; return data; } });
}
export function ChatSettings({ userId, friendship, initialNickname, initialTheme, initialBubble }: { userId: string; friendship: string; initialNickname: string; initialTheme: string; initialBubble: string }) {
  const qc = useQueryClient();
  const prefs = useChatPreferences(userId);
  const [open, setOpen] = useState(false);
  const [nickname, setNickname] = useState(initialNickname);
  const [theme, setTheme] = useState(initialTheme);
  const [bubble, setBubble] = useState(initialBubble);
  const save = useMutation({ mutationFn: async () => { const { error } = await supabase.from('chat_contact_settings').upsert({ user_id: userId, friendship_id: friendship, nickname: nickname.trim(), theme, bubble }, { onConflict: 'user_id,friendship_id' }); if (error) throw error; }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ['chat-settings'] }); setOpen(false); toast.success('تم حفظ تخصيص المحادثة'); }, onError: () => toast.error('تعذر حفظ التخصيص') });
  const preference = useMutation({ mutationFn: async (values: { sound_enabled?: boolean; hide_presence?: boolean }) => { const { error } = await supabase.from('chat_preferences').upsert({ user_id: userId, ...values }, { onConflict: 'user_id' }); if (error) throw error; }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ['chat-preferences'] }); void qc.invalidateQueries({ queryKey: ['private-chat'] }); }, onError: () => toast.error('تعذر حفظ الإعداد') });
  const names: Record<string, string> = { white: 'أبيض', mint: 'نعناعي', sky: 'سماوي', rose: 'وردي', neutral: 'رمادي' };
  function swatches(value: string, options: string[], change: (value: string) => void) { return <div className="flex gap-3">{options.map(tone => <Button key={tone} size="icon" variant="outline" className={`chat-swatch rounded-full ${value === tone ? 'ring-2 ring-ring ring-offset-2 ring-offset-background' : ''}`} data-tone={tone} aria-label={names[tone]} aria-pressed={value === tone} title={names[tone]} onClick={() => change(tone)}>{value === tone && <Check className="h-4 w-4 text-chat-foreground" />}</Button>)}</div>; }
  return <><Button variant="ghost" size="icon" aria-label="تخصيص المحادثة" title="تخصيص المحادثة" onClick={() => { setNickname(initialNickname); setTheme(initialTheme); setBubble(initialBubble); setOpen(true); }}><Palette className="h-5 w-5" /></Button><Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-w-sm"><DialogTitle>تخصيص المحادثة</DialogTitle><DialogDescription>الاسم والألوان خاصة بك ولا تغيّر حساب الطرف الآخر.</DialogDescription><label className="space-y-2 text-sm">اسم جهة الاتصال<Input aria-label="اسم جهة الاتصال الخاص" maxLength={60} value={nickname} onChange={e => setNickname(e.target.value)} placeholder="الاسم الأصلي" /></label><fieldset className="space-y-2"><legend className="mb-2 text-sm">خلفية المحادثة</legend>{swatches(theme, ['white', 'mint', 'sky', 'rose'], setTheme)}</fieldset><fieldset className="space-y-2"><legend className="mb-2 text-sm">لون رسائلك</legend>{swatches(bubble, ['mint', 'sky', 'rose', 'neutral'], setBubble)}</fieldset><label className="flex items-center justify-between gap-3 text-sm">صوت تنبيه الاتصال<Switch aria-label="صوت تنبيه الاتصال" checked={prefs.data?.sound_enabled ?? false} disabled={preference.isPending} onCheckedChange={sound_enabled => preference.mutate({ sound_enabled })} /></label><label className="flex items-center justify-between gap-3 text-sm">إخفاء الاتصال وآخر ظهور<Switch aria-label="إخفاء الاتصال وآخر ظهور" checked={prefs.data?.hide_presence ?? false} disabled={preference.isPending} onCheckedChange={hide_presence => preference.mutate({ hide_presence })} /></label><Button disabled={save.isPending} onClick={() => save.mutate()}>حفظ</Button></DialogContent></Dialog></>;
}
