import React, { useEffect, useRef, useState } from 'react';
import { EnmeSheetButton } from '../../components/EnmeSheetButton';
import { PreviewStatusBar } from './PreviewStatusBar';
import type { ConnectionPhase } from '../useConnectionPresentation';
import './connection-screen.css';
import './connection-motion.css';

/** Shared approved D/H composition; role-specific state and node identity remain explicit. */
export function ConnectionScreen({speaking=false,phase,interrupted=false,onBack,onCancel}:{speaking?:boolean;phase:Exclude<ConnectionPhase,'brand'>;interrupted?:boolean;onBack():void;onCancel():void}) {
  const connected=phase==='connected',terminal=phase==='ended'||phase==='error';
  const title=useRef<HTMLHeadingElement>(null);
  const [check,setCheck]=useState(0);
  useEffect(()=>{
    title.current?.focus({preventScroll:true});setCheck(0);
    if(!connected)return;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){setCheck(2);return;}
    const blink=setTimeout(()=>setCheck(1),200),settle=setTimeout(()=>setCheck(2),400);
    return()=>{clearTimeout(blink);clearTimeout(settle);};
  },[phase,connected]);
  const heading=connected?'Connected':phase==='ended'?'Session ended':phase==='error'?'Connection unavailable':'Connecting';
  const id=(speaking?(connected?'834:10310':'834:10289'):(connected?'230:5137':'138:3296'));
  return <section className={'connection-screen'+(connected?' is-connected':'')} data-figma-node={id} data-connection-phase={phase} aria-label={`${speaking?'Speaking':'Signing'} ${heading}`}>
    <PreviewStatusBar separateAssets figmaNode={speaking?(connected?'834:10311':'834:10290'):(connected?'230:5138':'138:3297')} width={421}/>
    <div className="connection-screen__layout">
      <header className="session-entry__bar connection-screen__header"><button type="button" className="session-entry__back connection-screen__back" aria-label={speaking?'Back to Speaking brand':'Back to QR invitation'} onClick={onBack}><img src="/assets/signing-qr-intro/back.svg" alt=""/></button><img src="/assets/signing-home/header-logo.svg" alt="enme"/></header>
      <div className="connection-screen__content">
        <div className="connection-screen__heading"><h1 ref={title} tabIndex={-1}>{heading}</h1>{!connected&&!terminal&&<span className="connection-screen__dots" aria-hidden="true">{[1,2,3].map(n=><img key={n} src={`/assets/signing-generating/dots-${n}.svg`} alt=""/>)}</span>}</div>
        {!connected&&<p className="connection-screen__description">{phase==='ended'?'This conversation has ended. Start a new scenario to reconnect.':phase==='error'?'Speaking could not be activated. Cancel and start a new scenario.':interrupted?'Connection interrupted. Reconnecting…':'Waiting for the other person to join the conversation'}</p>}
        {connected&&<div className={'connection-screen__check check-step-'+check} data-figma-node={check===2?'232:5208':check===1?'232:5222':'235:2004'} aria-hidden="true"><img src="/assets/connection/check.svg" alt=""/></div>}
      </div>
      {!connected&&<><div className="connection-screen__art">{!terminal&&<img src="/assets/connection/illustration.png" width="357" height="413" alt=""/>}</div><div className="connection-screen__actions"><EnmeSheetButton secondary onClick={onCancel}>{terminal?'Return Home':'Cancel'}</EnmeSheetButton></div></>}
    </div>
    <p className="sr-only" role="status">{connected?'Both participant channels are confirmed. Scenario 01 connection established.':terminal?heading:interrupted?'Connection interrupted. Reconnecting.':'Establishing participant channels. Please wait.'}</p>
  </section>;
}
