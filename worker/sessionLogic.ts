export const INVITE_TTL_MS = 10 * 60_000;
export const IDLE_TTL_MS = 30 * 60_000;
export const MAX_SESSION_MS = 90 * 60_000;
export const MAX_MESSAGE_LENGTH = 2_000;
export const MAX_MESSAGES = 50;

const TOKEN_PATTERN = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const MESSAGE_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export type EndReason = 'idle_timeout' | 'max_duration';

export function splitToken(token: unknown): { sessionId: string; secret: string } | null {
  if (typeof token !== 'string') return null;
  const match = TOKEN_PATTERN.exec(token);
  return match ? { sessionId: match[1], secret: match[2] } : null;
}

export function expirationReason(
  createdAt: number,
  lastActivityAt: number,
  now: number
): EndReason | null {
  if (now >= createdAt + MAX_SESSION_MS) return 'max_duration';
  if (now >= lastActivityAt + IDLE_TTL_MS) return 'idle_timeout';
  return null;
}

export function nextAlarmAt(createdAt: number, lastActivityAt: number): number {
  return Math.min(createdAt + MAX_SESSION_MS, lastActivityAt + IDLE_TTL_MS);
}

export function inviteExpired(inviteExpiresAt: number, now: number): boolean {
  return now >= inviteExpiresAt;
}

export function validClientMessageId(value: unknown): value is string {
  return typeof value === 'string' && MESSAGE_ID_PATTERN.test(value);
}

export function validMessageText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 &&
    value.length <= MAX_MESSAGE_LENGTH && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value);
}
