import React, { useCallback, useEffect, useRef } from 'react';
import { EnmeSheetButton } from '../../components/EnmeSheetButton';
import { useConversationOverlay } from './useConversationOverlay';
import './create-conversation-overlay.css';
import './create-conversation-motion.css';

export function CreateConversationOverlay({ onDismiss, onContinue }: { onDismiss(): void; onContinue(): void }) {
  const sheet = useRef<HTMLElement>(null);
  const exitAction = useRef(onDismiss);
  const finishExit = useCallback(() => exitAction.current(), []);
  const { closing, dismiss, drag, dragging, handleProps } = useConversationOverlay(sheet, finishExit);
  useEffect(() => { sheet.current?.querySelector<HTMLButtonElement>('[data-sheet-autofocus]')?.focus({ preventScroll: true }); }, []);
  return <div className={'signing-create' + (closing ? ' is-closing' : '')}>
    <div className="signing-create__backdrop" onClick={dismiss} aria-hidden="true" />
    <section ref={sheet} className={'signing-create__sheet' + (dragging ? ' is-dragging' : '')}
      role="dialog" aria-modal="true" aria-labelledby="signing-create-title" aria-describedby="signing-create-description"
      data-figma-node="124:2070" style={{ '--sheet-drag': `${drag}px` } as React.CSSProperties}>
      <div className="signing-create__handle" role="button" tabIndex={0} aria-label="Dismiss conversation setup"
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); dismiss(); } }} {...handleProps}>
        <span aria-hidden="true" />
      </div>
      <div className="signing-create__content">
        <img className="signing-create__illustration" src="/assets/enme-create/conversation-illustration.png" alt="" />
        <div className="signing-create__copy"><h2 id="signing-create-title">Start a conversation</h2>
          <p id="signing-create-description">Who would you like to talk to?</p></div>
        <div className="signing-create__options">
          <button type="button" className="signing-create__option signing-create__option--person" data-sheet-autofocus aria-label="Another person" aria-describedby="signing-create-someone" disabled={closing}
            onClick={() => { exitAction.current = onContinue; dismiss(); }}>
            <span className="signing-create__connection-icon signing-create__connection-icon--person" aria-hidden="true"><img src="/assets/enme-create/people-communication.png" width="40" height="40" alt="" /></span>
            <span className="signing-create__option-copy"><strong>Another person</strong><span id="signing-create-someone">Connect through sign language and speech.</span></span>
            <img className="signing-create__chevron" src="/assets/enme-create/chevron-right.svg" width="12" height="12" alt="" />
          </button>
          <button type="button" className="signing-create__option signing-create__option--unavailable" aria-label="enme AI" aria-describedby="signing-create-ai signing-create-soon" disabled>
            <span className="signing-create__connection-icon" aria-hidden="true"><img src="/assets/enme-create/sparkle.svg" width="40" height="40" alt="" /></span>
            <span className="signing-create__option-copy"><strong>enme AI</strong><span id="signing-create-ai">Use sign language to interact with AI.</span><span id="signing-create-soon" className="signing-create__soon">Coming soon</span></span>
          </button>
        </div>
        <div className="signing-create__actions">
          <EnmeSheetButton onClick={dismiss} secondary>Cancel</EnmeSheetButton>
        </div>
      </div>
    </section>
  </div>;
}
