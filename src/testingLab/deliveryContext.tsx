import type {ReviewedCorrection} from '../model/signingCorrection';
import {createContext,useEffect,useRef,useState} from 'react';
import type {ProviderResult} from '../interpretation/providerResult';
import {SessionChannels} from './sessionChannels';
import {SigningDelivery,emptyDelivery,type DeliveryEvidence,type DeliveryState} from './SigningDelivery';
import type {SigningPreparationRun} from './preparationContract';
import {BrowserMessageSpeech} from './BrowserMessageSpeech';
export const LabChannelContext=createContext<SessionChannels|null>(null);
export interface SigningDeliveryPort {state:DeliveryState;audio:BrowserMessageSpeech;prepareCapture(signal:AbortSignal):Promise<{sessionId:string;token:string;turnId:string}>;send(result:ProviderResult,correction?:ReviewedCorrection):void;retry():void;acknowledge(messageId:string):void;end():Promise<void>}
export const SigningDeliveryContext=createContext<SigningDeliveryPort|null>(null);
export function useSigningDelivery(run:SigningPreparationRun|undefined,channels:SessionChannels,onComplete:(event:DeliveryEvidence)=>void,ownerKey=run?.runId):SigningDeliveryPort{
  const [entry,setEntry]=useState<{runId:string|undefined;state:DeliveryState}>(()=>({runId:run?.runId,state:emptyDelivery()})),controller=useRef<SigningDelivery|null>(null),complete=useRef(onComplete),audio=useRef(new BrowserMessageSpeech());complete.current=onComplete;
  // Hide a prior run synchronously, before passive-effect cleanup or any browser paint.
  const state=entry.runId===run?.runId?entry.state:emptyDelivery();
  const activeId=useRef(run?.runId);
  useEffect(()=>{activeId.current=run?.runId;setEntry({runId:run?.runId,state:emptyDelivery()});if(!run)return;const current=new SigningDelivery(run,channels,state=>setEntry({runId:activeId.current,state}),event=>complete.current(event));controller.current=current;return()=>{controller.current=null;audio.current.stop();current.dispose();};},[ownerKey,!!run,channels]);
  useEffect(()=>{if(!run||!controller.current||activeId.current===run.runId)return;activeId.current=run.runId;audio.current.stop();try{controller.current.continueTurn(run);}catch{setEntry({runId:run.runId,state:{...emptyDelivery(),phase:'failed',error:'The conversation is no longer ready. Start a new scenario to reconnect.'}});}},[run?.runId,ownerKey]);
  return {state,audio:audio.current,prepareCapture:signal=>controller.current?.prepareCapture(signal)??Promise.reject(Error('CAPTURE_OWNER_UNAVAILABLE')),send:(result,correction)=>controller.current?.send(result,correction),retry:()=>controller.current?.retry(),acknowledge:id=>controller.current?.acknowledge(id),end:()=>controller.current?.end()??Promise.resolve()};
}
