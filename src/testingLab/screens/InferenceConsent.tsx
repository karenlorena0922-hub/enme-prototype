import React,{useEffect,useRef} from 'react';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {useConversationOverlay} from './useConversationOverlay';
import './camera-permission-overlay.css';
export const INFERENCE_DISCLOSURE='Your completed capture is processed by experimental Uni-Sign on this laptop. It is not uploaded or saved. Results may be incorrect. Review before sending.';
export function InferenceConsent({onAllow,onCancel,model='How2Sign'}:{onAllow():void;onCancel():void;model?:string}){
 const sheet=useRef<HTMLElement>(null),{closing,dismiss}=useConversationOverlay(sheet,onCancel);
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;sheet.current?.querySelector<HTMLButtonElement>('[data-sheet-autofocus]')?.focus();return()=>{requestAnimationFrame(()=>previous?.isConnected&&previous.focus());};},[]);
 return <div className={'camera-permission'+(closing?' is-closing':'')}><div className="camera-permission__backdrop" aria-hidden="true" onClick={dismiss}/><div className="camera-permission__positioner"><section ref={sheet} className="camera-permission__card" role="dialog" aria-modal="true" aria-labelledby="inference-title" aria-describedby="inference-detail"><h2 id="inference-title">Experimental interpretation</h2><p id="inference-detail">{model==='How2Sign'?INFERENCE_DISCLOSURE:`Your completed capture is processed by experimental ${model} on this laptop. It is not uploaded or saved. ${model==='WLASL'?'This recognizes one isolated sign, not a sentence. ':''}Results may be incorrect. Review before sending.`}</p><div className="camera-permission__actions"><EnmeSheetButton secondary onClick={dismiss}>Not now</EnmeSheetButton><EnmeSheetButton autoFocusTarget arrow="" onClick={onAllow}>Allow interpretation</EnmeSheetButton></div></section></div></div>;
}
