import React,{useCallback,useEffect,useRef,useState} from 'react';
import {useConversationOverlay} from './useConversationOverlay';
import './end-preparation-overlay.css';
/** Original TEST-02 confirmation; no session action before explicit confirmation. */
export function EndPreparationOverlay({simulated,onDismiss,onEnd}:{simulated:boolean;onDismiss():void;onEnd():Promise<void>}){
  const sheet=useRef<HTMLElement>(null),busy=useRef(false),mounted=useRef(true);
  const [pending,setPending]=useState(false),[error,setError]=useState('');
  const canDismiss=useCallback(()=>!busy.current,[]);
  const {closing,dismiss}=useConversationOverlay(sheet,onDismiss,canDismiss);
  useEffect(()=>{mounted.current=true;sheet.current?.querySelector<HTMLButtonElement>('[data-sheet-autofocus]')?.focus({preventScroll:true});return()=>{mounted.current=false;};},[]);
  const end=async()=>{if(busy.current)return;busy.current=true;setPending(true);setError('');try{await onEnd();}catch{if(mounted.current)setError('Couldn’t confirm the conversation ended. Check the connection and retry.');}finally{busy.current=false;if(mounted.current)setPending(false);}};
  return <div className={'preparation-end'+(closing?' is-closing':'')}><div className="preparation-end__backdrop" aria-hidden="true" onClick={dismiss}/><section ref={sheet} className="preparation-end__sheet" role="dialog" aria-modal="true" aria-labelledby="preparation-end-title" aria-describedby="preparation-end-description" data-figma-node="1118:5125" aria-busy={pending}>
    <span className="preparation-end__handle" aria-hidden="true"/><h2 id="preparation-end-title">{simulated?'End test context?':'End conversation?'}</h2>
    <p id="preparation-end-description">{simulated?'This closes only the simulated test context. No live conversation is connected.':'This will close the current conversation for both people.'}</p>
    <div className="preparation-end__note">Messages that have not been sent will not be delivered.</div>
    {error&&<p className="preparation-end__error" role="alert">{error}</p>}
    <button type="button" data-sheet-autofocus disabled={pending} onClick={dismiss}>Keep talking</button><button type="button" className="preparation-end__confirm" disabled={pending} onClick={()=>void end()}>{pending?'Ending…':simulated?'End test context':'End conversation'}</button>
  </section></div>;
}
