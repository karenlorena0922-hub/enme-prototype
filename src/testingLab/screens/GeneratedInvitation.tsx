import React, { useEffect, useRef, useState } from 'react';
import { EnmeSheetButton } from '../../components/EnmeSheetButton';
import { PreviewStatusBar } from './PreviewStatusBar';
import { useHybridInvitation, type HybridSessionStatus } from '../useHybridInvitation';
import type { CreatedSession } from '../../session/client';
import './display-qr-invitation.css';
import './display-qr-motion.css';
import { ConnectionScreen } from './ConnectionScreen';
import type { ConnectionPhase } from '../useConnectionPresentation';
import type {SigningPreparationProps} from '../preparationContract';
import {SigningPreparation} from './SigningPreparation';

export function GeneratedInvitation({created,qrDataUrl,onBack,runId,onSessionStatus,connectionPhase,connectionInterrupted,onCancel,preparation}:{created:CreatedSession;qrDataUrl:string;onBack():void;runId:string;onSessionStatus(status:HybridSessionStatus):void;connectionPhase?:ConnectionPhase;connectionInterrupted?:boolean;onCancel():void;preparation?:SigningPreparationProps}) {
  const expiry = typeof created.inviteExpiresAt === 'number' ? created.inviteExpiresAt : Date.parse(created.inviteExpiresAt);
  const [now, setNow] = useState(Date.now());
  const title=useRef<HTMLHeadingElement>(null);
  const {redeemed,ended,online,endSession}=useHybridInvitation(created,runId,onSessionStatus);
  const [previous,setPrevious]=useState(false);
  useEffect(()=>setPrevious(false),[connectionPhase]);
  useEffect(()=>{title.current?.focus({preventScroll:true});const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const expired=now>=expiry,minutes=Math.max(1,Math.ceil((expiry-now)/60000));
  useEffect(()=>{if(expired&&!redeemed&&!ended)onSessionStatus({runId,sessionId:created.sessionId,state:'expired'});},[expired,redeemed,ended,runId,created.sessionId,onSessionStatus]);
  if(preparation&&preparation.run.sessionId===created.sessionId)return <SigningPreparation key={preparation.run.runId} {...preparation} onEnd={endSession}/>;
  if(connectionPhase&&connectionPhase!=='brand'&&!previous)return <ConnectionScreen phase={connectionPhase} interrupted={connectionInterrupted||!online} onBack={()=>setPrevious(true)} onCancel={onCancel}/>;
  return <section className="display-qr" data-figma-node="97:2040" aria-labelledby="display-qr-title">
    <PreviewStatusBar />
    <header className="session-entry__bar display-qr__header" data-figma-node="178:4353">
      <button type="button" className="session-entry__back display-qr__back" aria-label="Back" onClick={onBack}><img src="/assets/signing-qr-intro/back.svg" alt="" /></button>
      <img src="/assets/signing-home/header-logo.svg" alt="enme" />
    </header>
    <div className="display-qr__body"><h1 ref={title} tabIndex={-1} id="display-qr-title">Let's communicate!</h1>
      <div className="display-qr__introduction"><p className="display-qr__greeting">Hi! I use ASL to communicate.</p><p className="display-qr__support">We can communicate using sign language, text, and speech.</p></div>
      <div className="display-qr__invitation"><p className="display-qr__instruction">Scan this code with your phone to join.</p>
        <div className="display-qr__card" data-figma-node="128:3005">{!expired&&!redeemed&&!ended?<img className="display-qr__code" src={qrDataUrl} width="256" height="256" alt="One-use QR invitation for the Speaking participant" />:<p className="display-qr__outcome" role="status">{ended?'This conversation has ended.':redeemed?'Invitation redeemed. Continue the test on the laptop.':'This invitation has expired.'}</p>}</div>
      </div>
      <div className="display-qr__information"><p><img src="/assets/signing-qr-invite/no-download.svg" alt="" />No app download needed.</p><p className="display-qr__expiration" aria-live="off"><img src="/assets/signing-qr-invite/expiration.svg" alt="" />{redeemed?'Invitation used.':ended?'Conversation ended.':expired?'Invitation expired.':`Expires in ${minutes} ${minutes===1?'minute':'minutes'}.`}</p></div>
      <div className="display-qr__demo" title="Scripted demonstration only; live redemption is confirmed by the server."><EnmeSheetButton onClick={()=>{}} secondary disabled>Continue demo</EnmeSheetButton></div>
      <p className="sr-only">The demo button is unavailable in this real QR test. Only server-validated redemption can confirm the scan.</p>
      {!online&&!redeemed&&!ended&&<p className="display-qr__connection" role="status">Connecting to invitation status…</p>}
      {expired&&!redeemed&&!ended&&<EnmeSheetButton onClick={onBack} secondary>Back to setup</EnmeSheetButton>}
      <input id="invite-link" type="hidden" value={created.inviteUrl} readOnly />
    </div>
  </section>;
}
