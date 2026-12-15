import React, { useCallback, useEffect, useState } from 'react';
import type { SpeakingActivation } from '../useSpeakingActivation';
import './speaking-brand.css';
import './speaking-brand-motion.css';

/** Presentation completion never grants a role or marks a channel connected. */
export function SpeakingBrandTransition({activation,onComplete}:{activation:SpeakingActivation;onComplete?():void}){
  const [revealed,setRevealed]=useState(false);
  const finish=useCallback(()=>setRevealed(true),[]);
  useEffect(()=>{if(revealed)onComplete?.();},[revealed,onComplete]);
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)');
    const changed=()=>{if(media.matches)finish();};changed();media.addEventListener('change',changed);return()=>media.removeEventListener('change',changed);
  },[finish]);
  return <section className={'speaking-brand'+(revealed?' is-revealed':'')} aria-label="Speaking brand transition"
    data-figma-node={revealed?'1031:5420':'1034:5846'} data-brand-phase={revealed?'revealed':'reverse'}
    data-next-figma-node={revealed&&activation.bothChannelsReady?'834:10289':undefined}>
    <div className="speaking-brand__composition">
      <div className="speaking-brand__symbol"><img src="/assets/speaking-brand/brand-symbol.svg" alt="Enme" /></div>
      <div className="speaking-brand__wordmark" onAnimationEnd={event=>{if(event.target===event.currentTarget&&event.animationName==='kf_1034_5895_--motion-translate-y_0')finish();}}><img src="/assets/speaking-brand/brand-wordmark.svg" alt="" /></div>
    </div>
    <p className="sr-only" role="status">{activation.state==='ended'?'This session has ended.':activation.bothChannelsReady?'Both participant channels are established. Finishing the brand presentation.':activation.state==='offline'?'Speaking channel interrupted. Reconnecting.':'Speaking role authorized. Waiting for channel confirmation.'}</p>
  </section>;
}
