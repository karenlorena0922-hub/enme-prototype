import {modelDescription} from '../../interpretation/experimentalModels';
import React,{useEffect,useState} from 'react';
import {MOCK_FIXTURES} from '../../model/fixtures';
import type {SigningCaptureState} from '../useSigningCapture';
import './signing-interpretation.css';
import './signing-interpretation-motion.css';

export function SigningInterpretationPanel({state,followUp=false,reviewText}:{state:SigningCaptureState;followUp?:boolean;reviewText?:string}){
  const [partial,setPartial]=useState(-1),reviewing=reviewText!==undefined||state.phase==='complete',active=!reviewing&&(state.phase==='interpreting'||state.mode==='MOCK'&&state.phase==='capturing');
  useEffect(()=>{setPartial(-1);if(!active||state.mode!=='MOCK')return;const a=setTimeout(()=>setPartial(0),400),b=setTimeout(()=>setPartial(1),800);return()=>{clearTimeout(a);clearTimeout(b);};},[active,state.mode,state.scriptedRequest?.fixtureId]);
  const title=reviewing?'Review message':state.phase==='ready'?'Ready to sign':state.phase==='capturing'?'Signing in progress':active&&state.mode==='REAL'?(state.preparingOwner?'Preparing local interpretation':'Interpreting'):active?(followUp?'Scripted interpretation':partial<0?'Preparing scripted preview':'Previewing scripted interpretation'):state.phase==='complete'?'Review message':state.phase==='cancelled'?'Capture cancelled':'Unable to interpret';
  const text=reviewText!==undefined?reviewText:state.phase==='ready'?'Start signing when you’re ready.':state.phase==='complete'&&state.result&&'originalPrediction' in state.result?state.result.originalPrediction:active&&state.mode==='MOCK'?(partial<0?'Preparing a scripted preview…':MOCK_FIXTURES[state.scriptedRequest?.fixtureId??'clean'].partials[partial]):active&&state.mode==='REAL'?(state.preparingOwner?'Preparing an authenticated capture session. The camera feed stays local.':'Your capture is being processed on this laptop. Nothing is sent to the other participant.'):state.phase==='capturing'?'Your interpretation will appear here.':state.reason==='EMPTY_MODEL_OUTPUT'?'The experimental provider returned no interpretation. Nothing was sent. You can try again.':state.mode==='REAL'&&['CPU_PROCESS_FAILED','CPU_INFERENCE_FAILED','GPU_RUNTIME_FAILED','DEVICE_NOT_READY','GPU_MEMORY_UNAVAILABLE','CUDA_PLACEMENT_FAILED','INTERPRETATION_FAILED','RUNTIME_CODE_PIN_MISMATCH'].includes(state.reason??'')?'Experimental interpretation could not complete. Nothing was sent. Try again or ask the researcher.':state.reason?.includes('TIMEOUT')?'Interpretation took too long. Nothing was sent. Return to the camera and try again.':state.reason==='REAL_ADAPTER_UNAVAILABLE'?'Experimental interpretation is unavailable in this test.':state.phase==='cancelled'?'Nothing was sent. You can return to the camera.':state.reason==='EXPERIMENTAL_VISUAL_GATE_REJECTED'?'The provisional visual-input gate rejected this capture. No label was generated. Return to the camera and retry.':state.reason==='SOURCE_FRAME_GAP'?'Some camera frames were missed. Return to the camera and try a new capture.':'No usable capture was returned. Return to the camera and try again.';
  return <div className={'signing-turn'+(active?' is-interpreting':'')+(reviewing?' is-complete':'')} data-figma-node={state.phase==='complete'?'536:514':'452:2787'}>
    <div className="signing-turn__status" role="status"><span>{title}</span>{active&&<img src="/assets/signing-generating/dots-1.svg" width="48" height="48" alt=""/>}</div>
    <div className="signing-turn__card">
      <span className={'signing-turn__mode'+(state.mode==='MOCK'?' sr-only':'')}>{state.mode==='MOCK'?'MOCK · scripted text, not recognized signs':`REAL · experimental ${modelDescription(state.interpretationModel??'How2Sign')} · ${state.inferenceDevice??'CPU'}`}</span>
      <div className="signing-turn__transcript"><p aria-live={reviewing?'polite':'off'}>{text}</p>{active&&<i aria-hidden="true"/>}</div>
      {!reviewing&&<div className="signing-turn__waves" aria-hidden="true">{['lavender','aqua','mint'].map(name=><img key={name} src={`/assets/signing-interpretation/wave-${name}.svg`} width="450" height="110" alt=""/>)}</div>}
      <span className="signing-turn__border" aria-hidden="true"/>
    </div>
  </div>;
}
