import { createContext, useContext, useEffect, useRef, useCallback, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useSession } from '@/hooks/useSession';
import { PRIVATE_ACCESS_MS } from '@/lib/chat-space-rules';
import { toast } from 'sonner';
const Context = createContext<{ token: string | undefined; openGate: (move?: string) => void; lock: () => void } | null>(null);
export function usePrivateSpace() { const value=useContext(Context); if(!value) throw new Error('PrivateSpaceProvider required'); return value; }
export function PrivateSpaceProvider({ children }: { children: ReactNode }) {
  const {user}=useSession(); const navigate=useNavigate(); const qc=useQueryClient();
  const [token,setToken]=useState<string>(); const [open,setOpen]=useState(false); const [exists,setExists]=useState<boolean>();
  const [pin,setPin]=useState(''); const [confirmation,setConfirmation]=useState(''); const [busy,setBusy]=useState(false); const move=useRef<string | undefined>(undefined);
  const tokenRef=useRef<string | undefined>(undefined);
  tokenRef.current=token;
  const lock=useCallback(() => { const previous=tokenRef.current; tokenRef.current=undefined; setToken(undefined); if(previous) void supabase.rpc('chat_private_lock',{_token:previous}); for(const key of ['private-space','chat-messages','chat-quote','floating-chat-messages']) { void qc.cancelQueries({queryKey:[key]}); qc.removeQueries({queryKey:[key]}); } },[qc]);
  useEffect(()=>{ lock(); setOpen(false); setPin(''); },[user?.id,lock]);
  useEffect(()=>{ if(!token)return; const timer=window.setTimeout(lock,PRIVATE_ACCESS_MS); const hide=()=>{if(document.visibilityState==='hidden')lock();}; document.addEventListener('visibilitychange',hide);return()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',hide);}; },[token,lock]);
  function openGate(friendship?:string) {
    if(!user){void navigate({to:'/auth'});return;}
    move.current=friendship;setPin('');setConfirmation('');setExists(undefined);setOpen(true);
    void supabase.rpc('chat_private_status').then(({data,error})=>{if(error){toast.error('تعذر فتح المساحة');setOpen(false);return;}setExists(!!data);});
  }
  async function unlock() {
    if(busy || exists===undefined)return;
    if(!exists && pin!==confirmation){toast.error('الرمزان غير متطابقين');return;}
    setBusy(true);
    try {
      const {data,error}=await supabase.rpc('chat_private_unlock',{_pin:pin});if(error)throw error;
      const result=data as {token?:string;error?:string};if(!result.token)throw new Error(result.error || 'تعذر الفتح');
      if(move.current){const changed=await supabase.rpc('chat_private_move',{_token:result.token,_friendship:move.current,_hidden:true});if(changed.error)throw changed.error;}
      setToken(result.token);setPin('');setConfirmation('');setOpen(false);
      await qc.cancelQueries({queryKey:['private-chat']});qc.removeQueries({queryKey:['private-chat']});qc.removeQueries({queryKey:['floating-chat-messages']});qc.removeQueries({queryKey:['notifications']});qc.removeQueries({queryKey:['notif-actors']});qc.removeQueries({queryKey:['chat-quote']});
      void qc.invalidateQueries({queryKey:['private-space']});
      await navigate({to:'/chat',search:{private:true}});
    } catch(error){toast.error(error instanceof Error?error.message:'تعذر الفتح');}finally{setBusy(false);}
  }
  return <Context.Provider value={{token,openGate,lock}}>{children}<Dialog open={open} onOpenChange={value=>{setOpen(value);if(!value){setPin('');setConfirmation('');}}}><DialogContent dir="rtl" className="max-w-sm"><DialogTitle>{exists===false?'تعيين رمز خاص':'رمز الدخول'}</DialogTitle><DialogDescription>{exists===false?'اختر رمزًا من 6 إلى 12 رقمًا واحفظه؛ لا يمكن عرض الرمز لاحقًا.':'أدخل رمزك للمتابعة.'}</DialogDescription><form onSubmit={e=>{e.preventDefault();void unlock();}} className="space-y-3"><Input type="password" inputMode="numeric" autoComplete="off" aria-label="الرمز الخاص" minLength={6} maxLength={12} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))}/>{exists===false && <Input type="password" inputMode="numeric" autoComplete="off" aria-label="تأكيد الرمز" minLength={6} maxLength={12} value={confirmation} onChange={e=>setConfirmation(e.target.value.replace(/\D/g,''))}/>}<Button type="submit" className="w-full" disabled={busy || exists===undefined || pin.length<6}>فتح</Button></form></DialogContent></Dialog></Context.Provider>;
}
