import {createContext,useEffect,useRef,useState} from 'react';
import {SigningDelivery,emptyDelivery,type DeliveryState,type DeliveryEvidence} from './SigningDelivery';
import {SessionChannels} from './sessionChannels';
import type {SigningPreparationRun} from './preparationContract';
import type {ApprovedSpeech} from '../model/speakingDraft';
import {BrowserMessageSpeech} from './BrowserMessageSpeech';
export const LabReplyContext=createContext<(()=>void)|null>(null);
export interface SpeakingDeliveryPort {state:DeliveryState;audio:BrowserMessageSpeech;ensureSession(signal:AbortSignal):Promise<{sessionId:string}>;send(draft:ApprovedSpeech):void;retry():void;acknowledge(id:string):void;end():Promise<void>}
export function useSpeakingDelivery(run:SigningPreparationRun|undefined,channels:SessionChannels,onComplete:(e:DeliveryEvidence)=>void,ownerKey=run?.runId):SpeakingDeliveryPort {
 const [entry,setEntry]=useState<{id?:string;state:DeliveryState}>({state:emptyDelivery()}),controller=useRef<SigningDelivery|null>(null),complete=useRef(onComplete),audio=useRef(new BrowserMessageSpeech());complete.current=onComplete;
 const activeId=useRef(run?.runId);
 useEffect(()=>{activeId.current=run?.runId;setEntry({id:run?.runId,state:emptyDelivery()});if(!run)return;const next=new SigningDelivery(run,channels,state=>setEntry({id:activeId.current,state}),e=>complete.current(e),'hearing');controller.current=next;return()=>{next.dispose();controller.current=null;audio.current.stop();};},[ownerKey,!!run,channels]);
 useEffect(()=>{if(!run||!controller.current||activeId.current===run.runId)return;activeId.current=run.runId;audio.current.stop();try{controller.current.continueTurn(run);}catch{setEntry({id:run.runId,state:{...emptyDelivery(),phase:'failed',error:'The conversation is no longer ready. Start a new scenario to reconnect.'}});}},[run?.runId,ownerKey]);
 return {state:entry.id===run?.runId?entry.state:emptyDelivery(),audio:audio.current,ensureSession:signal=>controller.current?.prepareCapture(signal)??Promise.reject(Error('SESSION_UNAVAILABLE')),send:d=>controller.current?.sendSpeech(d),retry:()=>controller.current?.retry(),acknowledge:id=>controller.current?.acknowledge(id),end:()=>controller.current?.end()??Promise.resolve()};
}
