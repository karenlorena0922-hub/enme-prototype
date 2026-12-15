import React,{useContext} from 'react';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {SigningDeliveryContext} from '../deliveryContext';
import type {useSigningCapture} from '../useSigningCapture';
import type {LocalCameraPhase} from '../useLocalCameraPreview';

/** Existing reviewed Send boundary; follow-up attempts never inherit the previous draft. */
export function SigningFollowUpControls({workflow,phase,onEnable}:{workflow:ReturnType<typeof useSigningCapture>;phase:LocalCameraPhase;onEnable():void}){
 const delivery=useContext(SigningDeliveryContext),state=workflow.state,active=state.phase==='capturing'||state.phase==='interpreting',live=phase==='live',waiting=phase==='requesting'||phase==='warming';
 const approved=state.phase==='complete'&&(state.result?.status==='MOCK'||state.result?.status==='REAL')&&delivery?.state.phase==='idle';
 return <>
  <EnmeSheetButton secondary disabled={waiting} onClick={active?workflow.cancel:()=>{if(!live)onEnable();else{workflow.reset();workflow.start();}}}>
   {active?`Cancel ${state.phase==='capturing'?'capture':'interpretation'}`:<span className="signing-turn__repeat"><img src="/assets/signing-interpretation/refresh.svg" width="24" height="24" alt=""/>{!live?'Enable camera':state.phase==='ready'?'Start signing':'Sign again'}</span>}
  </EnmeSheetButton>
  {state.phase==='capturing'?<EnmeSheetButton arrow="" onClick={workflow.finish} disabled={state.frames<(state.mode==='REAL'?8:1)}>Finish capture</EnmeSheetButton>:<EnmeSheetButton arrow="" disabled={!approved&&delivery?.state.phase!=='failed'} onClick={()=>{if(delivery?.state.phase==='failed')delivery.retry();else if(approved&&state.result)delivery?.send(state.result);}}>{delivery?.state.phase==='failed'?'Retry Send':'Send'}</EnmeSheetButton>}
  {delivery?.state.phase==='failed'&&<p className="signing-camera__send-error" role="alert">{delivery.state.error}</p>}
 </>;
}
