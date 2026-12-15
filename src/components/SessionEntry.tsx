import React from 'react';

type Step = 'intro' | 'qr' | 'waiting' | 'connected';

export function SessionEntry({ step, iosDevice, iosStandalone, busy, error, qrDataUrl, inviteUrl,
  expiresAt, expired, peerConnected, onBack, onCreate, onWait, onContinue }: {
  step: Step; iosDevice: boolean; iosStandalone: boolean; busy: boolean; error: string;
  qrDataUrl: string; inviteUrl: string; expiresAt: number | null; expired: boolean;
  peerConnected: boolean; onBack: () => void; onCreate?: () => void; onWait?: () => void; onContinue: () => void;
}) {
  return <main className={'session-entry' + (iosStandalone ? ' session-entry--ios-standalone' : '')} data-figma-node={
    step === 'intro' ? '811:8941' : step === 'qr' ? '811:8773' : step === 'waiting' ? '811:8885' : '811:8924'}>
    {!iosDevice && <div className="home-status" aria-hidden="true"><span>9:30</span><span className="home-status__island" /><span className="home-status__system">◢ ▰</span></div>}
    <header className="session-entry__bar">
      <button type="button" className="session-entry__back" aria-label="Back" onClick={onBack}><img src="/assets/signing-qr-intro/back.svg" alt="" /></button>
      <img src="/assets/enme-home/enme-logo.svg" alt="enme" />
    </header>
    {step === 'intro' && <section className="session-entry__body session-entry__body--intro" aria-labelledby="session-intro-title">
      <h1 id="session-intro-title">Before you begin</h1>
      <p className="session-entry__lead">We’ll help you connect with someone who doesn't use sign language.</p>
      <div className="session-entry__instructions">
        <div className="session-entry__instruction"><span className="session-entry__symbol" aria-hidden="true"><img src="/assets/enme-session/qr-instructions.svg" alt="" /></span><div><strong>tap “create QR code” to generate it</strong><p>Scan the QR code to join a conversation using ASL and speech.</p></div></div>
        <div className="session-entry__instruction"><span className="session-entry__symbol" aria-hidden="true"><img src="/assets/enme-session/participants.svg" alt="" /></span><div><strong>They’ll scan and the conversation starts</strong><p>Once they scan the QR code, a new screen will open for both of you and you’ll be ready to chat.</p></div></div>
      </div>
      <div className="session-entry__actions"><button type="button" className="session-entry__primary" disabled={busy} onClick={onCreate}>{busy ? 'Creating…' : 'Create QR code'} <span aria-hidden="true">→</span></button><button type="button" className="session-entry__secondary" onClick={onBack}>Cancel</button></div>
    </section>}
    {step === 'qr' && <section className="session-entry__body session-entry__body--qr" aria-labelledby="session-qr-title">
      <h1 id="session-qr-title">Let’s Communicate!</h1>
      <div className="session-entry__welcome">Hi! I use ASL to communicate</div>
      <p className="session-entry__explanation">This tool help us bridge the gap using sign language, text, and speech</p>
      <div className="session-entry__invite"><strong>Scan this Code with your phone to start</strong><div className="session-entry__qr">
        {qrDataUrl && !expired && <img src={qrDataUrl} alt="One-use QR invitation for the Speaking participant" width="256" height="256" />}
        {expired && <p role="alert">This invitation expired. Start a new conversation for a fresh QR code.</p>}
      </div></div>
      <p className="session-entry__note">No app downloaded needed</p><p className="session-entry__note session-entry__note--muted">{expiresAt && !expired ? `expires at ${new Date(expiresAt).toLocaleTimeString()}` : 'expires in 10 minutes'}</p>
      <label className="sr-only" htmlFor="invite-link">Join link</label><input className="session-entry__link sr-only" id="invite-link" readOnly value={inviteUrl} onFocus={event => event.currentTarget.select()} />
      {onWait && <button type="button" className="session-entry__secondary" disabled={expired} onClick={onWait}>Continue demo</button>}
    </section>}
    {step === 'waiting' && <section className="session-entry__body session-entry__body--waiting" aria-labelledby="session-wait-title">
      <h1 id="session-wait-title">Connecting…</h1><p className="session-entry__lead">Waiting for the other person to join the conversation</p>
      <div className="session-entry__qr">{qrDataUrl && !expired && <img src={qrDataUrl} alt="One-use QR invitation for the Speaking participant" width="256" height="256" />}{expired && <p role="alert">Invitation expired. Start a new conversation for a fresh QR code.</p>}</div>
      <button type="button" className="session-entry__secondary" onClick={onBack}>Cancel</button>
    </section>}
    {step === 'connected' && <section className="session-entry__body session-entry__body--connected" aria-labelledby="session-connected-title"><h1 id="session-connected-title">Connected</h1><span className="session-entry__check" aria-hidden="true">✓</span><p role="status">{peerConnected ? 'Both participants are connected.' : 'Waiting for the other phone to reconnect.'}</p><button type="button" className="session-entry__primary" disabled={!peerConnected} onClick={onContinue}>Continue conversation <span aria-hidden="true">→</span></button></section>}
    {error && <p className="session-entry__error" role="alert">{error}</p>}
  </main>;
}
