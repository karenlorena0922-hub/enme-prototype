import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CreateConversationOverlay } from './CreateConversationOverlay';
import { QRIntroduction } from './QRIntroduction';
import { GeneratingInvitation } from './GeneratingInvitation';
import { GeneratedInvitation } from './GeneratedInvitation';
import { useInvitationCreation } from '../useInvitationCreation';
import type { HybridSessionStatus } from '../useHybridInvitation';
import type { HybridOwner } from '../useSpeakingActivation';
import type { ConnectionPhase } from '../useConnectionPresentation';
import type {SigningPreparationProps} from '../preparationContract';
import './signing-home.css';
import { PreviewStatusBar } from './PreviewStatusBar';
const assets = '/assets/signing-home/';
/** D-CONV-02 87:2718 → local overlay 124:2070; no session side effects. */
export function SigningHome({runId,onSessionStatus,onSessionOwner,connectionPhase,connectionInterrupted,cancelSessionId,preparation}:{runId:string;onSessionStatus(status:HybridSessionStatus):void;onSessionOwner(owner:HybridOwner|null,sourceRun:string):void;connectionPhase?:ConnectionPhase;connectionInterrupted?:boolean;cancelSessionId?:string;preparation?:SigningPreparationProps}) {
  const [open, setOpen] = useState(false);
  const [screen, setScreen] = useState<'home' | 'qr-introduction'>('home');
  const invitation = useInvitationCreation(runId);
  useEffect(()=>{
    if(cancelSessionId&&invitation.state.phase==='ready'&&invitation.state.created.sessionId===cancelSessionId){
      onSessionStatus({runId,sessionId:cancelSessionId,state:'ended'});invitation.cancel();setScreen('home');
    }
  },[cancelSessionId,invitation.state,invitation.cancel,runId,onSessionStatus]);
  useEffect(()=>{
    if(invitation.state.phase!=='ready')return;
    onSessionOwner({runId,created:invitation.state.created},runId);
    return()=>onSessionOwner(null,runId);
  },[invitation.state,runId,onSessionOwner]);
  const base = useRef<HTMLDivElement>(null);
  const sign = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const previousScreen = useRef(screen);
  useEffect(() => {
    base.current?.toggleAttribute('inert', open);
    if (!open && (wasOpen.current || previousScreen.current !== screen)) sign.current?.focus({ preventScroll: true });
    wasOpen.current = open;
    previousScreen.current = screen;
  }, [open, screen]);
  const dismiss = useCallback(() => setOpen(false), []);
  const continueToIntroduction = useCallback(() => { setOpen(false); setScreen('qr-introduction'); }, []);
  const reportEnded=()=>{if(invitation.state.phase==='ready')onSessionStatus({runId,sessionId:invitation.state.created.sessionId,state:'ended'});};
  const returnHome = () => { reportEnded();invitation.cancel(); setScreen('home'); };
  const returnIntroduction = () => { reportEnded();invitation.cancel(); setScreen('qr-introduction'); };
  if (invitation.state.phase === 'generating') return <GeneratingInvitation onBack={returnIntroduction} onCancel={returnHome} />;
  if (invitation.state.phase === 'ready') return <GeneratedInvitation created={invitation.state.created} qrDataUrl={invitation.state.qrDataUrl} onBack={returnIntroduction} runId={runId} onSessionStatus={onSessionStatus} connectionPhase={connectionPhase} connectionInterrupted={connectionInterrupted} onCancel={returnHome} preparation={preparation}/>;
  if (screen === 'qr-introduction') return <QRIntroduction onBack={returnHome} onCreateInvitation={invitation.start} invitationNotice={invitation.state.phase === 'error' ? invitation.state.error || '' : ''} />;
  return <section className="signing-home" aria-label="Signing Participant Home" data-figma-node="87:2718">
    <div className="signing-home__base" ref={base} aria-hidden={open || undefined}>
    <PreviewStatusBar />
    <header className="signing-home__header">
      <button type="button" className="signing-home__menu" disabled aria-label="Menu unavailable in this scenario"><img src={assets+'menu.svg'} alt="" /></button>
      <img className="signing-home__header-logo" src={assets+'header-logo.svg'} alt="enme" />
      <button type="button" className="signing-home__profile" disabled aria-label="Profile unavailable in this scenario"><img src={assets+'profile.svg'} alt="" /></button>
    </header>
    <div className="signing-home__content">
      <img className="signing-home__central-logo" src={assets+'central-logo.svg'} alt="enme" />
      <div className="signing-home__prompt"><h2>What can I do for you today?</h2><p>would you like to continue creating the best chicken recipe?</p></div>
    </div>
    <div className="signing-home__bar" role="group" aria-label="Conversation mode controls">
      <button type="button" className="signing-home__mode" disabled aria-label="Add unavailable in this scenario"><img src={assets+'add.svg'} alt="" /></button>
      <span className="signing-home__ask">Ask enme</span>
      <button ref={sign} type="button" className="signing-home__mode signing-home__sign" aria-label="Open Sign Language setup" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} data-next-figma-node="124:2070">
        <img className="signing-home__sign-default" src={assets+'sign-default.svg'} alt="" /><img className="signing-home__sign-pressed" src={assets+'sign-pressed.svg'} alt="" />
      </button>
      <button type="button" className="signing-home__mode" disabled aria-label="Microphone unavailable in this scenario"><img src={assets+'mic.svg'} alt="" /></button>
      <button type="button" className="signing-home__mode" disabled aria-label="Voice mode unavailable in this scenario"><img src={assets+'voice-mode.svg'} alt="" /></button>
    </div>
    </div>
    {open && <CreateConversationOverlay onDismiss={dismiss} onContinue={continueToIntroduction} />}
  </section>;
}
