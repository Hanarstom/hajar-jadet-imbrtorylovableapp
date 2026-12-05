import { describe, expect, it } from 'vitest';
import { ONLINE_ALERT_MS, privateNotice, visibleInSpace } from './chat-space-rules';
import { becameOnline } from './chat-retention';
describe('requested chat space rules',()=>{
  it('shows an online alert for five seconds',()=>expect(ONLINE_ALERT_MS).toBe(5000));
  it('alerts only for a real offline-to-online transition',()=>{expect(becameOnline(undefined,true)).toBe(false);expect(becameOnline(false,true)).toBe(true);expect(becameOnline(true,true)).toBe(false);});
  it('removes sender and conversation destination from hidden alerts',()=>{expect(privateNotice(true,'أحمد: رسالة','/chat?conversation=123')).toEqual({body:'لديك تنبيه خاص جديد',url:'/'});expect(privateNotice(false,'أحمد: رسالة','/chat?conversation=123')).toEqual({body:'أحمد: رسالة',url:'/chat?conversation=123'});});
  it('shows hidden conversations only in the private space',()=>{expect(visibleInSpace(true,false)).toBe(false);expect(visibleInSpace(true,true)).toBe(true);expect(visibleInSpace(false,true)).toBe(false);expect(visibleInSpace(false,false)).toBe(true);});
});
