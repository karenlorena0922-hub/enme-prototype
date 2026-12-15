import React, {useCallback,useEffect,useRef} from 'react';
import { EnmeSheetButton } from '../../components/EnmeSheetButton';
import { useConversationOverlay } from './useConversationOverlay';
import './get-ready-overlay.css';
export function GetReadyOverlay({onCancel,onUnderstood}:{onCancel():void;onUnderstood():void}){
  const proceeding=useRef(false);
  const sheet=useRef<HTMLElement>(null),cancel=useCallback(onCancel,[onCancel]);
  const {closing,dismiss,drag,dragging,handleProps}=useConversationOverlay(sheet,cancel);
  useEffect(()=>{sheet.current?.querySelector<HTMLButtonElement>('[data-sheet-autofocus]')?.focus({preventScroll:true});},[]);
  return <div className={'get-ready'+(closing?' is-closing':'')}>
    <div className="get-ready__backdrop" aria-hidden="true" onClick={dismiss}/>
    <section ref={sheet} className={'get-ready__sheet'+(dragging?' is-dragging':'')} style={{'--sheet-drag':`${drag}px`} as React.CSSProperties} role="dialog" aria-modal="true" aria-labelledby="get-ready-title" aria-describedby="get-ready-description lab-start-hint" data-figma-node="220:5029">
      <div className="get-ready__handle" role="button" tabIndex={0} aria-label="Back to conversation" {...handleProps} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();dismiss();}}}><span/></div>
      <div className="get-ready__content"><img className="get-ready__illustration" src="/assets/signing-preparation/positioning.png" alt="Illustration of the face, hands and upper body positioned inside the camera frame"/>
        <div className="get-ready__copy"><h1 id="get-ready-title">Get ready to sign</h1><p id="get-ready-description">Make sure your camera can clearly see your signs.</p></div>
        <div className="get-ready__instructions">{[
          ['check','Place your phone on a stable surface','/assets/connection/check.svg'],
          ['maximize','Keep your face, hands, and upper body in view','/assets/signing-preparation/maximize.svg'],
          ['sun','Choose a well-lit space','/assets/signing-preparation/sun.svg']
        ].map(([name,label,src])=><div className="get-ready__instruction" key={name}><span className="get-ready__icon"><img src={src} alt=""/></span><p>{label}</p></div>)}</div>
        <EnmeSheetButton onClick={()=>{if(proceeding.current)return;proceeding.current=true;onUnderstood();}} autoFocusTarget arrow="">Understood</EnmeSheetButton>
      </div>
    </section>
  </div>;
}
