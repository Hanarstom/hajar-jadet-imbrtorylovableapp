export const CALL_RING_TIMEOUT_MS = 45_000;
export const CALL_DISCONNECT_GRACE_MS = 10_000;

export type CallSignalKind = 'offer' | 'answer' | 'ice' | 'end' | 'reject' | 'busy';

export function isCallSignalKind(value: string): value is CallSignalKind {
  return ['offer', 'answer', 'ice', 'end', 'reject', 'busy'].includes(value);
}

export function callEndedRemotely(kind: CallSignalKind) {
  return kind === 'end' || kind === 'reject' || kind === 'busy';
}

export function canStartCall(input: { accepted: boolean; blocked: boolean; alreadyCalling: boolean }) {
  return input.accepted && !input.blocked && !input.alreadyCalling;
}
