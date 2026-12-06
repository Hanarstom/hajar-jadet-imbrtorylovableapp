import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/button';
import { isOnline } from '@/hooks/usePresence';
import { becameOnline } from '@/lib/chat-retention';
import { ONLINE_ALERT_MS } from '@/lib/chat-space-rules';
import { playNotificationSound } from '@/lib/feedback';
import type { Friendship } from '@/lib/chat';
export function OnlineChatAlerts({friends,sound,onOpen}:{friends:Friendship[];sound:boolean;onOpen:(id:string)=>void}) {
  const previous=useRef(new Map<string,boolean>()); const [queue,setQueue]=useState<Friendship[]>([]); const [now,tick]=useState(0); const soundRef=useRef(sound); soundRef.current=sound;
  useEffect(()=>{const timer=window.setInterval(()=>tick(v=>v+1),5000);return()=>window.clearInterval(timer);},[]);
  const signature=friends.map(f=>`${f.id}:${f.is_online}:${f.last_seen_at}:${f.presence_hidden}`).join('|');
  useEffect(()=>{const allowed = new Set(friends.filter(f => !f.presence_hidden && !f.blocked_by_me && !f.blocked_by_peer && f.status==='accepted').map(f => f.id)); setQueue(q => q.filter(f => allowed.has(f.id))); const fresh:Friendship[]=[]; for(const f of friends){const online=!f.presence_hidden && !f.blocked_by_me && !f.blocked_by_peer && f.status==='accepted' && isOnline(f.last_seen_at,f.is_online);if(becameOnline(previous.current.get(f.id),online))fresh.push(f);previous.current.set(f.id,online);} if(fresh.length && document.visibilityState==='visible')setQueue(q=>[...q,...fresh]);},[signature,now]);
  const current=queue[0];
  useEffect(()=>{if(!current)return;if(soundRef.current)playNotificationSound();const timer=window.setTimeout(()=>setQueue(q=>q.slice(1)),ONLINE_ALERT_MS);return()=>window.clearTimeout(timer);},[current]);
  if(!current)return null;
  return <div role="status" className="absolute inset-x-3 top-2 z-30 mx-auto max-w-sm"><Button variant="secondary" onClick={()=>onOpen(current.id)} className="h-auto w-full justify-start gap-3 border border-border bg-background/95 p-2 text-foreground shadow-neon backdrop-blur"><Avatar src={current.avatar_url} name={current.display_name} className="h-9 w-9 shrink-0"/><span className="min-w-0 text-start"><span className="block truncate text-sm font-bold">{current.display_name || current.username}</span><span className="block text-xs text-primary">● متصل الآن</span></span></Button></div>;
}
