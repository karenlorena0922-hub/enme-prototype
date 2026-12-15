import { useEffect, useState } from 'react';
import { localRunId } from './hybridInvitation';
import { presentationDelay } from './invitationLifecycle';
import type { PreparationEvent } from './preparationContract';

const images=['/assets/signing-preparation/positioning.png','/assets/signing-preparation/maximize.svg','/assets/signing-preparation/sun.svg','/assets/signing-preparation/close.svg','/assets/signing-preparation/waiting-dots.svg','/assets/connection/check.svg'];
/** Prepare local instructions only. No detector, camera, permission or remote inference is initialized. */
export function usePreparationResources(runId:string,onEvent:(event:PreparationEvent)=>void){
  const [retry,setRetry]=useState(0),[state,setState]=useState<PreparationEvent|null>(null);
  useEffect(()=>{
    const start=performance.now(),abort=new AbortController(),attemptId=localRunId();let disposed=false,resourceMs:number|null=null;
    const report=(phase:PreparationEvent['phase'])=>{
      if(disposed)return;
      const event={runId,phase,attemptId,resourceMs,presentationMs:performance.now()-start,at:Date.now()};setState(event);onEvent(event);
    };
    report('loading');
    void(async()=>{
      try{
        await Promise.all([...images.map(src=>{const image=new Image();image.src=src;return image.decode();}),document.fonts.load('600 24px EnmeOverlayKodchasan'),document.fonts.load('300 16px EnmeOverlayLexend'),document.fonts.load('500 16px EnmeOverlayLexend')]);
        if(disposed)return;resourceMs=performance.now()-start;report('loading');
        performance.measure('enme.preparation.resources',{start,end:performance.now(),detail:{runId,attemptId}});
        const hold=performance.now();await presentationDelay(800-resourceMs,abort.signal);
        if(disposed)return;
        performance.measure('enme.preparation.presentation-wait',{start:hold,end:performance.now(),detail:{runId,attemptId}});report('ready');
      }catch{if(!disposed)report('error');}
    })();
    return()=>{disposed=true;abort.abort();};
  },[runId,retry,onEvent]);
  return {state,retry:()=>setRetry(n=>n+1)};
}
