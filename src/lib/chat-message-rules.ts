export const CHAT_REACTIONS = ['❤️', '😂', '👍', '😮', '😢', '🔥', '🙏'] as const;
export const MAX_VOICE_SECONDS = 120;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export function receiptStatus(message: { read_at: string | null; delivered_at: string | null }) {
  return message.read_at ? 'read' : message.delivered_at ? 'delivered' : 'sent';
}
export function canOpenOnce(message: { kind: string; sender_id: string; opened_at: string | null; deleted_at: string | null }, userId: string) {
  return message.kind === 'view_once' && message.sender_id !== userId && !message.opened_at && !message.deleted_at;
}
export function durationLabel(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}