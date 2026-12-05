export const ONLINE_ALERT_MS = 5_000;
export const PRIVATE_ACCESS_MS = 15 * 60_000;
export const SEARCH_HOLD_MS = 700;
export function privateNotice(hidden: boolean, body: string, url: string) {
  return hidden ? { body: 'لديك تنبيه خاص جديد', url: '/' } : { body, url };
}
export function visibleInSpace(hidden: boolean, privateMode: boolean) { return hidden === privateMode; }
