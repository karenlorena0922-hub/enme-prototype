import {modelProvider,MODEL_CHECKPOINTS,type InterpretationModel} from './experimentalModels';
import {encodeCompletedCapture} from '../capture/transport';
import type {CompletedVideoCapture} from '../capture/boundedFrameCapture';
import {acceptProviderResult,type ContinuousAslProvider} from './providerAdapter';
import {assertScope,type RealResult} from './providerResult';
import {inferenceCancelReason} from '../model/inferenceCancellation';
import {localProviderId,localDeviceFlag,type LocalInferenceDevice} from './localDevice';

export const B01_CAPTURE_LIMITS={maxFrames:120,maxDurationMs:5000,maxEncodedBytes:12*1024*1024,maxWidthPx:1280,maxHeightPx:720} as const;
const trusted=new WeakSet<object>(),measurements=new WeakMap<object,InferenceMeasurements>();
export interface InferenceMeasurements {packetPreparationMs:number;requestMs:number;stageMs?:{poseExtraction:number;modelLoad:number;generation:number;decoding:number}}
export const isTrustedUniSignResult=(value:unknown)=>typeof value==='object'&&value!==null&&trusted.has(value);
export const inferenceMeasurements=(result:RealResult)=>measurements.get(result);
/** Required before calling: explicit disclosure that completed frames leave the browser
 * for this computer's trusted CPU process. Preview-only consent is insufficient.
 * This port does not enable REAL in the usability UI or authorize Send. */
export interface LocalInferenceConsent {processing:'LOCAL_COMPUTER_CPU'|'LOCAL_COMPUTER_GPU';sourceContext:'LIVE_SIGNER'|'OPTICAL_REPLAY'|'RECORDED_REFERENCE';explicitFrameTransfer:true;model?:InterpretationModel}
/** Explicit device preparation carries role authentication and no camera bytes. */
export async function prepareTrustedRuntime(token:string,scope:{sessionId:string;turnId:string;attemptId:string},device:LocalInferenceDevice,signal:AbortSignal,model:InterpretationModel='How2Sign'):Promise<void>{
 const cancel=()=>{void fetch('/api/b01/cancel',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Enme-Cancel-Reason':inferenceCancelReason(signal.reason)},body:JSON.stringify(scope),signal:AbortSignal.timeout(5000)}).catch(()=>{});};
 if(signal.aborted)throw new DOMException('Cancelled','AbortError');signal.addEventListener('abort',cancel,{once:true});
 try{const r=await fetch('/api/b01/prepare',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Enme-Inference-Model':model},body:JSON.stringify({...scope,device}),signal});const h=await r.json();if(signal.aborted)throw new DOMException('Cancelled','AbortError');if(!r.ok||h.available!==true||h.device!==device||(h.model??'How2Sign')!==model)throw Error('DEVICE_NOT_READY');}finally{signal.removeEventListener('abort',cancel);}
}
export function createTrustedUniSignProvider(token:string,consent:LocalInferenceConsent,signal:AbortSignal):ContinuousAslProvider<CompletedVideoCapture>{
 return {providerId:modelProvider(consent.model??'How2Sign',consent?.processing==='LOCAL_COMPUTER_GPU'?'GPU':'CPU'),mode:'MODEL',produce:async request=>{
  assertScope({...request.input.scope,role:'DEAF'},request.scope);
  return interpretTrustedCapture(token,request.input,consent,signal);
 }};
}
export async function interpretTrustedCapture(token:string,capture:CompletedVideoCapture,consent:LocalInferenceConsent,signal:AbortSignal):Promise<RealResult>{
 if(!['LOCAL_COMPUTER_CPU','LOCAL_COMPUTER_GPU'].includes(consent?.processing)||consent.explicitFrameTransfer!==true||!['LIVE_SIGNER','OPTICAL_REPLAY','RECORDED_REFERENCE'].includes(consent.sourceContext))throw Error('FRAME_PROCESSING_CONSENT_REQUIRED');
 const device:LocalInferenceDevice=consent.processing==='LOCAL_COMPUTER_GPU'?'GPU':'CPU';
 if(typeof location!=='undefined'&&!['127.0.0.1','localhost'].includes(location.hostname))throw Error('LOCAL_ADAPTER_ONLY');
 if(signal.aborted)throw new DOMException('Cancelled','AbortError');
 if(capture.continuityPolicy==='MOCK_OBSERVATION')throw Error('MOCK_CAPTURE_NOT_MODEL_INPUT');
 const model=consent.model??'How2Sign';if(!Object.prototype.hasOwnProperty.call(MODEL_CHECKPOINTS,model)||model!=='How2Sign'&&device!=='GPU')throw Error('MODEL_NOT_ENABLED');
 const scope={...capture.scope,role:'DEAF' as const};
 const observe=(stage:string)=>{void fetch('/api/b01/event',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({sessionId:scope.sessionId,turnId:scope.turnId,attemptId:scope.attemptId,stage}),signal:AbortSignal.timeout(5000)}).catch(()=>{});};
 const cancel=()=>{void fetch('/api/b01/cancel',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Enme-Cancel-Reason':inferenceCancelReason(signal.reason)},body:JSON.stringify({sessionId:scope.sessionId,turnId:scope.turnId,attemptId:scope.attemptId}),signal:AbortSignal.timeout(5000)}).catch(()=>{});};
 signal.addEventListener('abort',cancel,{once:true});
 try{
  const preparationStart=performance.now();const packet=await encodeCompletedCapture(capture,consent.sourceContext==='RECORDED_REFERENCE'?'RECORDED_VIDEO':'LIVE_CAMERA');if(packet.byteLength>13*1024*1024)throw Error('CAPTURE_SIZE_LIMIT');if(signal.aborted)throw new DOMException('Cancelled','AbortError');
  const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',packet.buffer))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const packetPreparationMs=performance.now()-preparationStart,requestStart=performance.now();
  const response=await fetch('/api/b01/capture',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/vnd.enme.frames-v1','X-Enme-Source-Context':consent.sourceContext,'X-Enme-Inference-Device':device,'X-Enme-Inference-Model':model},body:packet,signal});
  const body=await response.json();if(signal.aborted)throw new DOMException('Cancelled','AbortError');
  if(!response.ok||body.status!=='REAL')throw Error(body.reasonCode||'REAL_ADAPTER_UNAVAILABLE');
  const result=acceptProviderResult({providerId:modelProvider(model,device),mode:'MODEL'},{scope,input:capture},body.providerResult);
  if(result.status!=='REAL'||!result.evidenceFlags.includes(localDeviceFlag(device))||result.evidenceFlags.includes(device==='GPU'?'CPU_ONLY':'CUDA_EXECUTION')||(device==='GPU'?result.model.executionDevice!=='CUDA':result.model.executionDevice!==undefined&&result.model.executionDevice!=='CPU'))throw Error('UNTRUSTED_DEVICE');
  if(result.status!=='REAL'||result.phase!=='final'||result.source.modality!==(consent.sourceContext==='RECORDED_REFERENCE'?'RECORDED_VIDEO':'LIVE_CAMERA')||result.source.sourceId!=='b01:'+consent.sourceContext||
    result.source.sha256!==digest||result.source.frameCount!==capture.frames.length||body.verifiedB01Final?.packetSha256!==digest||body.verifiedB01Final?.resultId!==result.resultId)throw Error('UNTRUSTED_B01_FINAL');
  if(result.model.checkpointSha256!==MODEL_CHECKPOINTS[model]||model==='WLASL'&&!result.evidenceFlags.includes('ISOLATED_SIGN_RECOGNITION'))throw Error('UNTRUSTED_MODEL');
  trusted.add(result);measurements.set(result,{packetPreparationMs,requestMs:performance.now()-requestStart,stageMs:body.stageMs});observe('client_result_received');return result;
 }catch(error){if(!signal.aborted)observe('client_result_rejected');throw error;
 }finally{signal.removeEventListener('abort',cancel);}
}
