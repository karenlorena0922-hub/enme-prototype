import React, { useEffect, useRef, useState } from 'react';
import { readInvitationFromHash, redeemHybridInvitation, scrubInvitationFromAddress } from '../session/client';
import './hybrid-redemption.css';

/** Physical phone validates the invitation only; it never opens a Speaking channel. */
export function HybridRedemption() {
  const token = useRef(readInvitationFromHash());
  const inFlight = useRef(false);
  const [status, setStatus] = useState<'missing'|'joining'|'done'|'error'>(token.current ? 'joining' : 'missing');
  const join = async () => {
    if (inFlight.current || !token.current) return;
    inFlight.current = true; setStatus('joining');
    try {
      await redeemHybridInvitation(token.current);
      // The scanner-only response contains no Speaking channel credential.
      token.current = null; setStatus('done');
    } catch { setStatus('error'); }
    finally { inFlight.current = false; }
  };
  useEffect(() => {
    scrubInvitationFromAddress();
    const previous = document.querySelector<HTMLMetaElement>('meta[name="referrer"]');
    const meta = previous || document.createElement('meta'); meta.name = 'referrer'; meta.content = 'no-referrer';
    if (!previous) document.head.append(meta);
    if (token.current) void join();
  }, []);
  return <main className="hybrid-redemption"><img src="/assets/testing-lab/enme-signature.svg" alt="Enme" />
    <h1>{status === 'done' ? 'Invitation validated' : status === 'joining' ? 'Validating invitation…' : status === 'error' ? 'Invitation unavailable' : 'Enme QR test'}</h1>
    <p role="status">{status === 'done' ? 'Return to the laptop to continue the test. You can close this page.' : status === 'joining' ? 'Please wait while the server checks this invitation.' : status === 'error' ? 'This invitation may have expired or already been used. Check the laptop and scan a fresh QR code if needed.' : 'This phone can reach Enme. Scan the QR displayed in the laptop’s Signing preview.'}</p>
    {status === 'error' && <button type="button" onClick={join}>Try again</button>}
  </main>;
}
