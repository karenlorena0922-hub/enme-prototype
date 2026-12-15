import {conversationFixture} from '../model/fixtures';
import {modelDescription,type InterpretationModel} from '../interpretation/experimentalModels';
import {useCallback,useEffect,useRef,useState,type RefObject} from 'react';
import {BoundedFrameCapture,type CompletedVideoCapture,type FrameCaptureSnapshot,type CaptureDiagnostics} from '../capture/boundedFrameCapture';
import type {AttemptScope,ProviderResult} from '../interpretation/providerResult';
import {interpretSigning,type InterpretationMode,type ScriptedCaptureRequest} from '../interpretation/signingModes';
import {localRunId} from './hybridInvitation';
import type {PreparationEvent,SigningPreparationRun} from './preparationContract';
import {B01_CAPTURE_LIMITS,interpretTrustedCapture,prepareTrustedRuntime,inferenceMeasurements,type InferenceMeasurements} from '../interpretation/trustedUniSign';
import type {SigningDeliveryPort} from './deliveryContext';
import {inferenceCancelReason,type InferenceCancelReason} from '../model/inferenceCancellation';

export type SigningPhase='ready'|'capturing'|'interpreting'|'complete'|'unable'|'cancelled';
export interface SigningCaptureState {phase:SigningPhase;mode:InterpretationMode;inferenceDevice?:'CPU'|'GPU';interpretationModel?:InterpretationModel;preparingOwner?:boolean;measurements?:InferenceMeasurements;scriptedRequest?:ScriptedCaptureRequest;frames:number;captureMs:number;adapterMs:number;presentationMs:number;reason?:string;result?:ProviderResult;captureDiagnostics?:Readonly<CaptureDiagnostics>}
const safeReason=(error:unknown,fallback:string)=>error instanceof Error&&/^[A-Z_]{1,80}$/.test(error.message)?error.message:fallback;
const fresh=(mode:InterpretationMode,inferenceDevice:'CPU'|'GPU'='CPU',interpretationModel:InterpretationModel='How2Sign'):SigningCaptureState=>({phase:'ready',mode,inferenceDevice,interpretationModel,frames:0,captureMs:0,adapterMs:0,presentationMs:0});
export function useSigningCapture(run:SigningPreparationRun,mode:InterpretationMode,video:RefObject<HTMLVideoElement|null>,live:boolean,onEvent:(event:PreparationEvent)=>void,delivery?:SigningDeliveryPort|null,sourceContext:'LIVE_SIGNER'|'OPTICAL_REPLAY'|'RECORDED_REFERENCE'='LIVE_SIGNER'){
  const device=run.inferenceDevice??'CPU',model=run.interpretationModel??'How2Sign';
  const [consentOpen,setConsentOpen]=useState(false),consented=useRef(false),pendingReplacement=useRef<ScriptedCaptureRequest|undefined>(),owner=useRef<{sessionId:string;token:string;turnId:string}|null>(null);
  const [state,setState]=useState<SigningCaptureState>(()=>fresh(mode,device,model));
  const active=useRef<SigningCaptureState>(state),collector=useRef<BoundedFrameCapture|null>(null),request=useRef<AbortController|null>(null),generation=useRef(0),mounted=useRef(true),turn=useRef(0),scripted=useRef<ScriptedCaptureRequest>({fixtureId:run.scenario==='signing-correction'?(run.correctionFixture==='whole'?'repair-whole':'repair'):'clean'}),scope=useRef<AttemptScope|null>(null),eventRef=useRef(onEvent);eventRef.current=onEvent;
  const update=(value:SigningCaptureState)=>{active.current=value;if(mounted.current)setState(value);};
  const checkpoint=(phase:SigningPhase,value:SigningCaptureState)=>{if(!scope.current)return;eventRef.current({runId:run.runId,phase:('sign-'+phase) as PreparationEvent['phase'],attemptId:scope.current.attemptId,resourceMs:null,presentationMs:value.presentationMs,at:Date.now(),captureMs:value.captureMs,captureFrames:value.frames,adapterMs:value.adapterMs,interpretationMode:mode,inferenceDevice:mode==='REAL'?device:undefined,interpretationModel:mode==='REAL'?model:undefined,captureDiagnostics:value.captureDiagnostics,inferenceMeasurements:value.measurements,sourceContext:mode==='REAL'?sourceContext:undefined});};
  const cleanup=(reason:InferenceCancelReason='SCENARIO_REPLACED')=>{generation.current++;request.current?.abort(reason);request.current=null;collector.current?.dispose();collector.current=null;};
  const cancel=useCallback((reason:unknown='USER_CANCEL')=>{if(!['capturing','interpreting'].includes(active.current.phase))return;cleanup(inferenceCancelReason(reason,'USER_CANCEL'));const value={...active.current,phase:'cancelled' as const,result:undefined};update(value);checkpoint('cancelled',value);},[run.runId,mode]);
  const interpret=(capture:CompletedVideoCapture,ticket:number)=>{
    const value:SigningCaptureState={...fresh(mode,device,model),phase:'interpreting',scriptedRequest:scripted.current,frames:capture.frames.length,captureMs:capture.captureEndMonotonicMs-capture.captureStartMonotonicMs,captureDiagnostics:capture.diagnostics};
    // MOCK never consumes the camera pixels. The collector transfers and immediately releases the bounded turn.
    collector.current?.dispose();collector.current=null;update(value);checkpoint('interpreting',value);
    const abort=new AbortController();request.current=abort;
    void(async()=>{try{const started=performance.now();const outcome=mode==='REAL'?await (async()=>{if(!owner.current)throw Error('CAPTURE_OWNER_UNAVAILABLE');const result=await interpretTrustedCapture(owner.current.token,capture,{processing:device==='GPU'?'LOCAL_COMPUTER_GPU':'LOCAL_COMPUTER_CPU',sourceContext,explicitFrameTransfer:true,model},abort.signal);return {result,adapterMs:performance.now()-started,presentationMs:0,measurements:inferenceMeasurements(result)};})():await interpretSigning(mode,scope.current!,abort.signal,scripted.current);if(!mounted.current||ticket!==generation.current||abort.signal.aborted)return;
      const complete={...value,...outcome,phase:'complete' as const};update(complete);checkpoint('complete',complete);
    }catch(error){if(!mounted.current||ticket!==generation.current||abort.signal.aborted)return;const failed={...value,phase:'unable' as const,reason:safeReason(error,'INTERPRETATION_FAILED')};update(failed);checkpoint('unable',failed);}
    finally{if(ticket===generation.current)request.current=null;}})();
  };
  const start=async(replacement?:ScriptedCaptureRequest)=>{
    if(!live||['capturing','interpreting'].includes(active.current.phase)||active.current.phase==='complete'&&!replacement)return;
    if(mode==='REAL'&&!consented.current){pendingReplacement.current=replacement;setConsentOpen(true);return;}
    scripted.current=replacement??{fixtureId:run.scenario==='signing-correction'?(run.correctionFixture==='whole'?'repair-whole':'repair'):conversationFixture(run.mockTurn??1)};
    cleanup('ATTEMPT_REPLACED');const ticket=generation.current;scope.current={sessionId:run.sessionId??run.runId,turnId:String(scripted.current.signAgain?turn.current:++turn.current),attemptId:localRunId(),role:'DEAF'};
    if(mode==='REAL'){
      const abort=new AbortController();request.current=abort;update({...fresh(mode,device,model),phase:'interpreting',preparingOwner:true});
      try{const status=await fetch('/api/b01/status',{signal:abort.signal});const availability=await status.json();if(!status.ok||(!availability.available&&!availability.switchable))throw Error('REAL_ADAPTER_UNAVAILABLE');
        if(!delivery)throw Error('CAPTURE_OWNER_UNAVAILABLE');owner.current=await delivery.prepareCapture(abort.signal);
        if(ticket!==generation.current||abort.signal.aborted)return;
        scope.current={sessionId:owner.current.sessionId,turnId:owner.current.turnId,attemptId:localRunId(),role:'DEAF'};
        if(availability.switchable&&(!availability.available||availability.device!==device||(availability.model??'How2Sign')!==model))await prepareTrustedRuntime(owner.current.token,{sessionId:scope.current.sessionId,turnId:scope.current.turnId,attemptId:scope.current.attemptId},device,abort.signal,model);
        if(ticket!==generation.current||abort.signal.aborted)return;
        const media=video.current?.srcObject;if(!(media instanceof MediaStream))throw Error('CAMERA_NOT_READY');
        await media.getVideoTracks()[0].applyConstraints({width:{max:1280},height:{max:720}});
        if(ticket!==generation.current||abort.signal.aborted)return;
      }catch(error){if(ticket!==generation.current||abort.signal.aborted)return;const failed={...fresh(mode,device,model),phase:'unable' as const,reason:safeReason(error,'CAPTURE_OWNER_UNAVAILABLE')};update(failed);checkpoint('unable',failed);return;}
    }
    const stream=video.current?.srcObject;if(!(stream instanceof MediaStream)){update({...fresh(mode,device,model),phase:'unable',reason:'CAMERA_NOT_READY'});return;}
    update({...fresh(mode,device,model),phase:'capturing',scriptedRequest:scripted.current});checkpoint('capturing',active.current);
    if(mode==='REAL')await new Promise(resolve=>setTimeout(resolve,0));
    if(ticket!==generation.current)return;
    const recording=new BoundedFrameCapture(undefined,null,undefined,(snapshot:FrameCaptureSnapshot)=>{
      if(ticket!==generation.current||!mounted.current)return;
      if(snapshot.state==='CAPTURING'){update({...active.current,frames:snapshot.retainedFrameCount});return;}
      if(snapshot.state==='COMPLETE'){const completed=recording.takeCompletedCapture();if(completed)void interpret(completed,ticket);return;}
      if(snapshot.state==='ERROR'||snapshot.state==='STOPPED'){const value={...active.current,phase:'unable' as const,reason:snapshot.reason??'CAPTURE_FAILED',captureDiagnostics:snapshot.diagnostics,captureMs:snapshot.captureEndMonotonicMs!==null&&snapshot.captureStartMonotonicMs!==null?snapshot.captureEndMonotonicMs-snapshot.captureStartMonotonicMs:0};update(value);checkpoint('unable',value);}
    },mode==='REAL'?{...B01_CAPTURE_LIMITS,maxDurationMs:4800}:undefined,undefined,mode==='MOCK'?'MOCK_OBSERVATION':'STRICT');collector.current=recording;
    void recording.startFromExistingStream(scope.current,stream).catch(()=>{if(ticket===generation.current){cleanup();const value={...fresh(mode,device,model),phase:'unable' as const,reason:'CAPTURE_START_FAILED'};update(value);checkpoint('unable',value);}});
  };
  useEffect(()=>{cleanup('ATTEMPT_REPLACED');scope.current=null;owner.current=null;consented.current=false;pendingReplacement.current=undefined;setConsentOpen(false);update(fresh(mode,device,model));},[run.runId]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;cleanup();};},[]);
  useEffect(()=>{if(!live)cancel('CAMERA_STOPPED');},[live,cancel]);
  useEffect(()=>{if(delivery?.state.ended)cancel('SESSION_TERMINATED');},[delivery?.state.ended,cancel]);
  useEffect(()=>{const hidden=(event:Event)=>{if(event.type==='pagehide'||document.visibilityState==='hidden')cancel(event.type==='pagehide'?'PAGE_UNLOADED':'PAGE_HIDDEN');};document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',hidden);return()=>{document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',hidden);};},[cancel]);
  return {state,start,consentOpen,allowInference:()=>{consented.current=true;setConsentOpen(false);void start(pendingReplacement.current);},dismissInference:()=>{setConsentOpen(false);},finish:()=>collector.current?.stop(),cancel,reset:()=>{cleanup();update(fresh(mode,device,model));}};
}
