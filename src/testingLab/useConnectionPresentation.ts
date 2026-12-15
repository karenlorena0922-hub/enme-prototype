import { useCallback, useEffect, useRef, useState } from 'react';
import type { HybridOwner, SpeakingActivation } from './useSpeakingActivation';

export type ConnectionPhase = 'brand'|'connecting'|'connected'|'ended'|'error';
export interface ConnectionProgress {
  runId:string; sessionId:string; phase:ConnectionPhase; channelsReady:boolean; interrupted:boolean;
  serviceMs:number|null; brandPresentationMs:number|null; connectingPresentationMs:number;
  artificialWaitMs:number; at:number;
}
export const MIN_CONNECTING_MS = 1100;

/** Visual dwell is a separate gate; only the authenticated channel events establish readiness. */
export function useConnectionPresentation(owner:HybridOwner, activation:SpeakingActivation, signerReady:boolean, onProgress:(event:ConnectionProgress)=>void) {
  const [brandDone,setBrandDone]=useState(false);
  const [floorDone,setFloorDone]=useState(false);
  const clock=useRef({start:performance.now(),brandStart:0,brandEnd:0,connectingStart:0,firstReady:0});
  if(activation.authorized&&!clock.current.brandStart)clock.current.brandStart=performance.now();
  const ready=signerReady&&activation.bothChannelsReady&&activation.state==='channel-ready';
  if(ready&&!clock.current.firstReady)clock.current.firstReady=performance.now();
  const finishBrand=useCallback(()=>{
    if(clock.current.brandEnd)return;
    const now=performance.now();clock.current.brandEnd=now;clock.current.connectingStart=now;setBrandDone(true);
  },[]);
  const restartBrand=useCallback(()=>{
    clock.current.brandStart=performance.now();clock.current.brandEnd=0;clock.current.connectingStart=0;
    setFloorDone(false);setBrandDone(false);
  },[]);
  useEffect(()=>{
    if(!brandDone)return;
    const timer=setTimeout(()=>setFloorDone(true),Math.max(0,MIN_CONNECTING_MS-(performance.now()-clock.current.connectingStart)));
    return()=>clearTimeout(timer);
  },[brandDone]);
  const phase:ConnectionPhase=activation.state==='ended'?'ended':activation.state==='error'?'error':!brandDone?'brand':ready&&floorDone?'connected':'connecting';
  useEffect(()=>{
    const now=performance.now(),c=clock.current;
    onProgress({runId:owner.runId,sessionId:owner.created.sessionId,phase,channelsReady:ready,interrupted:!!c.firstReady&&!ready,
      serviceMs:c.firstReady?c.firstReady-c.start:null,brandPresentationMs:c.brandEnd?c.brandEnd-c.brandStart:null,
      connectingPresentationMs:c.connectingStart?now-c.connectingStart:0,
      artificialWaitMs:phase==='connected'?Math.max(0,now-c.firstReady):0,at:Date.now()});
  },[phase,ready,owner.runId,owner.created.sessionId,onProgress]);
  return {phase,finishBrand,restartBrand,interrupted:!!clock.current.firstReady&&!ready};
}
