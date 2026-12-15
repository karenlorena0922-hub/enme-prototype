import { openSessionSocket, sendSessionEvent, type CreatedSession } from '../session/client';

export const MIN_GENERATING_MS = 1200;

/** Anonymous browser performance entries: no session IDs, URLs or credentials. */
export function recordInvitationTime(part: string, start: number, attemptId: string, outcome: string) {
  performance.measure(`enme.invitation.${part}`, { start, end: performance.now(), detail: { attemptId, outcome } });
}

export function presentationDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cancel = () => { clearTimeout(timer); reject(new DOMException('Cancelled', 'AbortError')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, Math.max(0, ms));
    if (signal.aborted) cancel(); else signal.addEventListener('abort', cancel, { once: true });
  });
}

/** Existing authenticated End event revokes the invite; closing a socket alone does not. */
export function endUnusedInvitation(created: CreatedSession): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = openSessionSocket(created.deafToken, event => {
      if (event.type === 'ready') sendSessionEvent(socket, { type: 'end' });
      if (event.type === 'ended') finish();
      if (event.type === 'error') finish(new Error('Session cleanup was rejected.'));
    }, () => finish(new Error('Session cleanup was not confirmed.')));
    const timeout = setTimeout(() => finish(new Error('Session cleanup timed out.')), 8000);
    let finished = false;
    function finish(error?: Error) {
      if (finished) return; finished = true; clearTimeout(timeout); socket.close();
      if (error) reject(error); else resolve();
    }
  });
}
