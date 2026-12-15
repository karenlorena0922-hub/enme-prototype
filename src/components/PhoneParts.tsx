import React from 'react';
import { EnmeSheetButton } from './EnmeSheetButton';
import type { ConfirmedTurn } from '../model/stateMachine';

/* Semantic input glyph for the raster-only reference; no extracted SVG asset exists. */
export function SignIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M8 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7c0 5-2 8-6 8h-1c-3 0-4-2-6-4l-3-4a1.5 1.5 0 0 1 2-2l2 2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

export function HomeSessionEntry({ onSignLanguage, signButtonRef, status, iosDevice = false, iosStandalone = false }: {
  onSignLanguage: () => void; signButtonRef?: React.RefObject<HTMLButtonElement>; status?: string | null; iosDevice?: boolean; iosStandalone?: boolean;
}) {
  return <main className={'home-entry' + (iosStandalone ? ' home-entry--ios-standalone' : '')} aria-labelledby="home-entry-title"
    data-display-mode={iosStandalone ? 'ios-standalone' : 'browser'}>
    {!iosDevice && <div className="home-status" aria-hidden="true"><span>9:30</span><span className="home-status__island" /><span className="home-status__system">◢ ▰</span></div>}
    <header className="home-appbar">
      <button className="home-icon-button" type="button" disabled aria-label="Menu unavailable in this increment">
        <img src="/assets/enme-home/menu.svg" alt="" />
      </button>
      <img className="home-logo" src="/assets/enme-home/enme-logo.svg" alt="enme" />
      <button className="home-icon-button home-icon-button--profile" type="button" disabled aria-label="Profile unavailable in this increment">
        <img src="/assets/enme-home/profile.svg" alt="" />
      </button>
    </header>
    <section className="home-entry__content">
      <img className="home-entry__illustration" src="/assets/enme-home/home-illustration.svg" alt="" />
      <div className="home-entry__prompt" data-figma-node="811:8762">
        <h1 id="home-entry-title">What can I do for you today?</h1>
        <p>would you like to continue creating the best chicken recipe?</p>
      </div>
    </section>
    <div className="home-entry__bar" aria-label="Conversation mode controls">
      <span className="home-entry__add" aria-hidden="true"><img src="/assets/enme-home/add.svg" alt="" /></span>
      <span className="home-entry__label">Ask enme</span>
      <button ref={signButtonRef} className="home-entry__control home-entry__control--sign" type="button" onClick={onSignLanguage} aria-label="Start a Deaf sign-language conversation">
        <img src="/assets/enme-home/sign-button.svg" alt="" />
      </button>
      <button className="home-entry__control" type="button" disabled aria-label="Microphone unavailable in this increment">
        <img src="/assets/enme-home/mic.svg" alt="" />
      </button>
      <button className="home-entry__control" type="button" disabled aria-label="Voice mode unavailable in this increment">
        <img src="/assets/enme-home/voice-mode.svg" alt="" />
      </button>
    </div>
    {status && <p className="home-entry__status" role="status">{status}</p>}
  </main>;
}

export function CreateConversationSheet({ sheetRef, onContinue, onCancel, iosStandalone = false }: {
  sheetRef?: React.RefObject<HTMLDivElement>; onContinue: () => void; onCancel: () => void; iosStandalone?: boolean;
}) {
  return <div className={'create-conversation-modal' + (iosStandalone ? ' create-conversation-modal--ios-standalone' : '')} role="presentation"
    data-display-mode={iosStandalone ? 'ios-standalone' : 'browser'}>
    <div className="create-conversation-modal__scrim" aria-hidden="true" />
    <section ref={sheetRef} className="create-conversation-sheet" role="dialog" aria-modal="true"
      aria-labelledby="create-conversation-title" aria-describedby="create-conversation-description" data-figma-node="811:8972">
      <div className="create-conversation-sheet__header"><span className="create-conversation-sheet__handle" aria-hidden="true" /></div>
      <div className="create-conversation-sheet__content">
        <img className="create-conversation-sheet__illustration" src="/assets/enme-create/conversation-illustration.png" alt="" />
        <div className="create-conversation-sheet__copy">
          <h2 id="create-conversation-title">Connect Through Sign Language</h2>
          <p id="create-conversation-description">Create a QR code to start  a conversation on two phone.</p>
        </div>
        <div className="create-conversation-sheet__actions">
          <EnmeSheetButton onClick={onContinue} autoFocusTarget>Continue</EnmeSheetButton>
          <EnmeSheetButton onClick={onCancel} secondary>Cancel</EnmeSheetButton>
        </div>
      </div>
    </section>
  </div>;
}

export function SimulationDisclosure({ compact = false }: { compact?: boolean }) {
  return <span className={'simulation-label' + (compact ? ' simulation-label--compact' : '')}
    aria-label="MOCK interpretation. No real ASL recognition; sent text uses a temporary local session.">
    <span className="simulation-dot" aria-hidden="true" /> MOCK
  </span>;
}
export function ParticipantPreview({ role, kind, self = false }: {
  role: 'Hearing' | 'Deaf'; kind: 'static' | 'paused' | 'active'; self?: boolean
}) {
  return <div className={'participant participant--' + kind} role="img"
    aria-label={role + (self ? ' self preview' : ' counterpart preview') + ': MOCK placeholder, no live video'}>
    <span className="silhouette" aria-hidden="true"><span className="silhouette__head" /><span className="silhouette__body" /></span>
    <span className="participant__label">{role} · MOCK</span>
    {kind === 'active' && <span className="participant__active" aria-hidden="true">●</span>}
  </div>;
}
export function PhoneHeader({ role, onEnd, onSettings }: {
  role: 'Deaf' | 'Hearing'; onEnd: () => void; onSettings: () => void
}) {
  return <div className="phone-top">
    <div className="phone-status" aria-hidden="true"><span>9:41</span><span className="dynamic-island" /><span className="phone-status__right">▰</span></div>
    <header className="phone-header">
      <button type="button" className="phone-header__symbol" aria-label={'End conversation from ' + role + ' phone'} onClick={onEnd}>‹</button>
      <span className="phone-header__titles"><img className="conversation-brand" src="/assets/enme-home/enme-logo.svg" width="95" height="35" alt="enme" /><small>Temporary café session · MOCK interpretation</small></span>
      <button type="button" className="phone-header__symbol phone-header__symbol--gear" aria-label={role + ' phone settings'} onClick={onSettings}>⚙</button>
    </header>
    <div className="session-strip"><span>{role === 'Deaf' ? 'Sign language' : 'Text + voice'}</span><SimulationDisclosure compact /></div>
  </div>;
}
export function DominantMessage({ text, mode, uncertainSegment }: {
  text: string; mode: 'draft' | 'review' | 'confirmed' | 'uncertain'; uncertainSegment?: string | null
}) {
  const i = uncertainSegment ? text.indexOf(uncertainSegment) : -1;
  return <div className={'dominant-message dominant-message--' + mode}
    aria-label={mode === 'confirmed' ? 'Confirmed MOCK message' : 'Private draft, not sent'}>
    {i >= 0 && uncertainSegment ? <>{text.slice(0, i)}<mark className="uncertain-highlight">{uncertainSegment}<span aria-hidden="true">?</span></mark>{text.slice(i + uncertainSegment.length).replace(/^\./, '')}</> : text}
  </div>;
}
export function BottomInputBar({ value, disabled, onChange, onReview, id, onStart, captureDisabled, cameraMode = false }: {
  value: string; disabled: boolean; onChange: (v: string) => void; onReview: () => void;
  id: string; onStart?: () => void; captureDisabled?: boolean; cameraMode?: boolean
}) {
  return <form className="bottom-toolbar" aria-label="Draft composer, never sends directly"
    onSubmit={event => { event.preventDefault(); if (value.trim() && !disabled) onReview(); }}>
    <label htmlFor={id} className="sr-only">Type a private draft for review</label>
    <span className="toolbar-icon" aria-hidden="true">▤</span>
    <input id={id} type="text" autoComplete="off" placeholder="Type a message…" value={value}
      disabled={disabled} onChange={e => onChange(e.target.value)} />
    <button type="submit" className="toolbar-review" aria-label="Review typed draft; does not send"
      disabled={disabled || !value.trim()}>↑</button>
    {onStart && <button type="button" className="toolbar-sign" aria-label={cameraMode ? 'Start local camera capture' : 'Start MOCK signing'}
      disabled={captureDisabled} onClick={onStart}><SignIcon /></button>}
  </form>;
}
type CaptureState = 'IDLE' | 'REQUESTING_PERMISSION' | 'CAPTURING' | 'COMPLETE' | 'STOPPED' | 'ERROR';
type TrackingDetection = { x: number; y: number; width: number; height: number; label?: string };

export function CapturePreview({ active, cameraMode = false, captureState = 'IDLE', captureReason = null,
  videoRef, trackingDetections = [] }: {
  active: boolean; cameraMode?: boolean; captureState?: CaptureState; captureReason?: string | null;
  videoRef?: React.RefObject<HTMLVideoElement>; trackingDetections?: readonly TrackingDetection[];
}) {
  const blocked = cameraMode && captureState === 'ERROR';
  const requesting = cameraMode && captureState === 'REQUESTING_PERMISSION';
  const live = cameraMode && captureState === 'CAPTURING';
  const showDetections = live && trackingDetections.length > 0;
  const title = blocked ? 'Camera access needed' : requesting ? 'Preparing local camera' :
    live ? 'Local camera preview' : active ? 'Signing in progress' : cameraMode ? 'Camera ready' : 'MOCK camera preview';
  const detail = blocked ? 'Allow camera access, then try again.' : requesting ? 'Permission is requested only after you start signing.' :
    live ? 'Frames stay on this phone. Tracking overlays appear only with verified detections.' : active ?
      'MOCK capture · no recording or tracking claim.' : cameraMode ? 'Your camera preview stays on this phone.' :
      'MOCK capture only. No camera is accessed.';
  const stateLabel = blocked ? 'BLOCKED' : live ? 'LOCAL CAMERA' : active ? 'MOCK' : 'READY';
  return <div className={'capture-preview' + (active ? ' is-signing' : '') + (live ? ' is-live' : '') + (blocked ? ' is-blocked' : '')}
    data-camera-state={blocked ? 'blocked' : live ? 'signing' : active ? 'mock-signing' : 'ready'} data-figma-node="34:349"
    role="group" aria-label={`${title}. ${detail}`}>
    <div className="capture-preview__media">
      {live && <video ref={videoRef} className="capture-preview__video" autoPlay muted playsInline aria-label="Local Deaf camera preview" />}
      {!live && <span className="capture-preview__glyph" aria-hidden="true"><SignIcon /></span>}
      {live && <span className="capture-preview__live-chip"><span aria-hidden="true" /> Local preview</span>}
      {showDetections && <div className="tracking-overlay" aria-label="Verified tracking detections">
        {trackingDetections.map((detection, index) => <span key={`${detection.x}-${detection.y}-${index}`} className="tracking-overlay__box"
          style={{ left: `${detection.x * 100}%`, top: `${detection.y * 100}%`, width: `${detection.width * 100}%`, height: `${detection.height * 100}%` }}>
          {detection.label && <b>{detection.label}</b>}
        </span>)}
      </div>}
    </div>
    <div className="capture-preview__copy">
      <span className="capture-preview__state">{stateLabel}</span>
      <strong>{title}</strong>
      <span>{detail}</span>
      {live && <small>{trackingDetections.length ? 'Verified detections · local only' : 'Tracking overlay unavailable · no detections'}</small>}
      {blocked && captureReason && <small>{captureReason.replace(/_/g, ' ').toLowerCase()}</small>}
    </div>
  </div>;
}
export function SessionHistoryStrip({ turns }: { turns: ConfirmedTurn[] }) {
  if (!turns.length) return null;
  return <div className="history-strip" aria-label="Previously sent MOCK messages">
    {turns.map(t => <p className="history-bubble" key={t.id}><span>Confirmed · MOCK</span>{t.text}</p>)}
  </div>;
}
