import React, { useEffect, useRef } from 'react';
import { PreviewStatusBar } from './PreviewStatusBar';
import { EnmeSheetButton } from '../../components/EnmeSheetButton';
import './generating-invitation.css';
import './generating-invitation-motion.css';

export function GeneratingInvitation({ onBack, onCancel }: { onBack(): void; onCancel(): void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <section className="generating-invitation" aria-labelledby="generating-title" aria-busy="true" data-figma-node="289:2215">
    <PreviewStatusBar artwork="/assets/signing-generating/status-bar.svg" figmaNode="289:2216" width={421} />
    <div className="generating-invitation__layout">
      <header className="session-entry__bar generating-invitation__header">
        <button type="button" className="session-entry__back generating-invitation__back" aria-label="Back to QR introduction" onClick={onBack}><img src="/assets/signing-qr-intro/back.svg" alt="" /></button>
        <img src="/assets/signing-home/header-logo.svg" alt="enme" />
      </header>
      <div className="generating-invitation__title"><h1 ref={heading} tabIndex={-1} id="generating-title">Generating</h1>
        <span className="generating-invitation__dots" aria-hidden="true">{[1,2,3].map(n => <img key={n} src={`/assets/signing-generating/dots-${n}.svg`} alt="" />)}</span>
      </div>
      <div className="generating-invitation__art"><img src="/assets/signing-generating/illustration.png" alt="" /></div>
      <div className="generating-invitation__actions"><EnmeSheetButton onClick={onCancel} secondary>Cancel</EnmeSheetButton></div>
    </div>
  </section>;
}
