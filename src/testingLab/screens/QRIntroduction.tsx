import React, { useEffect, useRef } from 'react';
import { EnmeSheetButton } from '../../components/EnmeSheetButton';
import { PreviewStatusBar } from './PreviewStatusBar';
import './qr-introduction.css';
import './qr-introduction-motion.css';

export function QRIntroduction({ onBack, onCreateInvitation, invitationNotice }: {
  onBack(): void; onCreateInvitation(): void; invitationNotice: string;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  return <section className="qr-introduction" aria-labelledby="qr-introduction-title" data-figma-node="133:3033">
    <PreviewStatusBar />
    <header className="session-entry__bar qr-introduction__header" data-figma-node="178:4366">
      <button type="button" className="session-entry__back qr-introduction__back" aria-label="Back to Signing Home" onClick={onBack}>
        <img src="/assets/signing-qr-intro/back.svg" alt="" />
      </button>
      <img src="/assets/signing-home/header-logo.svg" alt="enme" />
    </header>
    <div className="qr-introduction__body">
      <h1 id="qr-introduction-title" ref={title} tabIndex={-1}>Before you begin</h1>
      <p className="qr-introduction__subtitle">We’ll help you connect with someone who doesn’t use sign language.</p>
      <div className="qr-introduction__cards">
        <InstructionCard node="168:3926" title={'tap “create QR code” to generate it'} description="Scan the QR code to join a conversation using ASL and speech."
          image="/assets/enme-session/qr-instructions.svg" />
        <InstructionCard node="133:3273" title="They’ll scan and the conversation starts" description="Once they scan the QR code, a new screen will open for both of you and you’ll be ready to chat."
          image="/assets/enme-session/participants.svg" second />
      </div>
    </div>
    <div className="qr-introduction__actions">
      <EnmeSheetButton onClick={onCreateInvitation}>Create QR code</EnmeSheetButton>
      <EnmeSheetButton onClick={onBack} secondary>Cancel</EnmeSheetButton>
    </div>
    {invitationNotice && <p className="qr-introduction__notice" role="status">{invitationNotice}</p>}
  </section>;
}

function InstructionCard({ node, title, description, image, second = false }: {
  node: string; title: string; description: string; image: string; second?: boolean;
}) {
  return <div className={'qr-introduction__card' + (second ? ' qr-introduction__card--second' : '')} data-figma-node={node}>
    <span className="qr-introduction__icon" aria-hidden="true"><img src={image} alt="" /></span>
    <div className="qr-introduction__card-copy"><h2>{title}</h2><p>{description}</p></div>
  </div>;
}
