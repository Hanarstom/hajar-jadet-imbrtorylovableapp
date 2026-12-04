import { describe, expect, it } from 'vitest';
import { CALL_DISCONNECT_GRACE_MS, CALL_RING_TIMEOUT_MS, callEndedRemotely, canStartCall, isCallSignalKind } from './call-rules';

describe('voice call rules', () => {
  it('stops an unanswered call after 45 seconds', () => {
    expect(CALL_RING_TIMEOUT_MS).toBe(45_000);
  });

  it('allows ten seconds for a temporarily disconnected network', () => {
    expect(CALL_DISCONNECT_GRACE_MS).toBe(10_000);
  });

  it('allows calls only for accepted, unblocked friends when no other call is active', () => {
    expect(canStartCall({ accepted: true, blocked: false, alreadyCalling: false })).toBe(true);
    expect(canStartCall({ accepted: false, blocked: false, alreadyCalling: false })).toBe(false);
    expect(canStartCall({ accepted: true, blocked: true, alreadyCalling: false })).toBe(false);
    expect(canStartCall({ accepted: true, blocked: false, alreadyCalling: true })).toBe(false);
  });

  it('recognizes only the signaling kinds authorized by the backend', () => {
    for (const kind of ['offer', 'answer', 'ice', 'end', 'reject', 'busy']) expect(isCallSignalKind(kind)).toBe(true);
    expect(isCallSignalKind('delete')).toBe(false);
    expect(callEndedRemotely('busy')).toBe(true);
    expect(callEndedRemotely('ice')).toBe(false);
  });
});
