import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { createSession, type CreatedSession } from '../session/client';
import { endUnusedInvitation, MIN_GENERATING_MS, presentationDelay, recordInvitationTime } from './invitationLifecycle';
import { hybridInvitationUrl, localRunId } from './hybridInvitation';

type InvitationState = { phase: 'idle' | 'generating' | 'error'; error?: string }
  | { phase: 'ready'; created: CreatedSession; qrDataUrl: string };
interface Attempt {
  id: string; started: number; cancelled: boolean; signal: AbortController;
  created?: CreatedSession; cleanup?: Promise<void>; presented: boolean;
}

/** Single flight, late-result isolation and explicit presentation/service measurements. */
export function useInvitationCreation(runId:string) {
  const [state, setState] = useState<InvitationState>({ phase: 'idle' });
  const active = useRef<Attempt | null>(null);
  const mounted = useRef(true);
  const cleanup = (attempt: Attempt) => {
    if (!attempt.created || attempt.cleanup) return;
    const start = performance.now();
    attempt.cleanup = endUnusedInvitation(attempt.created).then(
      () => recordInvitationTime('cleanup', start, attempt.id, 'ended'),
      () => recordInvitationTime('cleanup', start, attempt.id, 'unconfirmed')
    );
  };
  const stop = useCallback(() => {
    const attempt = active.current;
    if (!attempt) return;
    attempt.cancelled = true; attempt.signal.abort(); cleanup(attempt);
    if (!attempt.presented) recordInvitationTime('total-presentation', attempt.started, attempt.id, 'cancelled');
    active.current = null;
  }, []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; stop(); }; }, [stop]);
  const cancel = useCallback(() => { stop(); setState({ phase: 'idle' }); }, [stop]);
  const start = useCallback(async () => {
    if (active.current) return;
    const attempt: Attempt = { id: localRunId(), started: performance.now(), cancelled: false, signal: new AbortController(), presented: false };
    active.current = attempt; setState({ phase: 'generating' });
    const serviceStarted = performance.now(); let serviceRecorded = false;
    try {
      // Do not abort the response: the existing API has no revoke-by-request-ID endpoint.
      // A cancelled late result must still yield its token so we can end that session.
      const created = await createSession(runId); attempt.created = created;
      recordInvitationTime('service', serviceStarted, attempt.id, attempt.cancelled ? 'late-cancelled' : 'response'); serviceRecorded = true;
      if (attempt.cancelled) { cleanup(attempt); return; }
      const expiry = typeof created.inviteExpiresAt === 'number' ? created.inviteExpiresAt : Date.parse(created.inviteExpiresAt);
      if (!created.sessionId || !created.deafToken || !created.inviteToken || !created.inviteUrl || !Number.isFinite(expiry) || expiry <= Date.now()) throw Error('Invalid or expired invitation response.');
      const url = new URL(created.inviteUrl);
      if (url.origin !== location.origin || !url.hash.startsWith('#invite=')) throw Error('Invalid invitation URL.');
      created.inviteUrl = hybridInvitationUrl(created.inviteUrl);
      const fontsStarted=performance.now();
      await Promise.all([document.fonts.load('300 28px EnmeQRKodchasan'),document.fonts.load('600 40px EnmeOverlayKodchasan'),document.fonts.load('400 16px EnmeOverlayLexend')]);
      recordInvitationTime('font-preparation',fontsStarted,attempt.id,'complete');
      const encodingStarted = performance.now();
      const qrDataUrl = await QRCode.toDataURL(created.inviteUrl, { errorCorrectionLevel: 'M', margin: 4, width: 256 });
      recordInvitationTime('qr-encoding', encodingStarted, attempt.id, 'complete');
      if (attempt.cancelled) { cleanup(attempt); return; }
      const holdStarted = performance.now();
      try { await presentationDelay(MIN_GENERATING_MS - (holdStarted - attempt.started), attempt.signal.signal); }
      finally { recordInvitationTime('artificial-presentation', holdStarted, attempt.id, attempt.cancelled ? 'cancelled' : 'complete'); }
      if (attempt.cancelled || !mounted.current || active.current !== attempt) { cleanup(attempt); return; }
      if (expiry <= Date.now()) throw Error('Invitation expired before presentation.');
      attempt.presented = true;
      recordInvitationTime('total-presentation', attempt.started, attempt.id, 'success');
      setState({ phase: 'ready', created, qrDataUrl });
    } catch {
      if (!serviceRecorded) recordInvitationTime('service', serviceStarted, attempt.id, 'error');
      cleanup(attempt);
      if (attempt.cancelled || !mounted.current || active.current !== attempt) return;
      recordInvitationTime('total-presentation', attempt.started, attempt.id, 'error');
      active.current = null;
      setState({ phase: 'error', error: 'Couldn’t create the QR code. Check your connection and try again.' });
    }
  }, [runId]);
  return { state, start, cancel };
}
