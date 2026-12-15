import {splitToken} from './sessionLogic';
import {validateProviderResult} from '../src/interpretation/providerResult';
import {inferenceCancelReason} from '../src/model/inferenceCancellation';
import {localProviderId,localDeviceFlag,type LocalInferenceDevice} from '../src/interpretation/localDevice';
import {modelProvider,MODEL_CHECKPOINTS,type InterpretationModel} from '../src/interpretation/experimentalModels';
interface Dependencies {secret?:string;allowRecorded?:boolean;experimentalModels?:boolean;session:(id:string)=>{fetch:(request:Request)=>Promise<Response>};hashSecret:(secret:string)=>Promise<string>}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const failure=(reasonCode:string,status:number)=>json({status:'ERROR',reasonCode},status);
const sha=async(bytes:ArrayBuffer)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function boundedBody(request:Request,limit:number):Promise<ArrayBuffer>{
 const reader=request.body?.getReader();if(!reader)throw Error('EMPTY_BODY');
 const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const next=await reader.read();if(next.done)break;total+=next.value.byteLength;if(total>limit){await reader.cancel();throw Error('SIZE_LIMIT');}chunks.push(next.value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes.buffer;
}
/** No client-selected endpoint, checkpoint, credential, provider result, or model settings. */
export async function handleB01(request:Request,deps:Dependencies):Promise<Response>{
 const url=new URL(request.url);
 const model=(request.headers.get('X-Enme-Inference-Model')??'How2Sign') as InterpretationModel;
 if(!Object.prototype.hasOwnProperty.call(MODEL_CHECKPOINTS,model)||model!=='How2Sign'&&!deps.experimentalModels)return failure('MODEL_NOT_ENABLED',403);
 if(!['localhost','127.0.0.1'].includes(url.hostname)||!deps.secret)return failure('REAL_ADAPTER_UNAVAILABLE',404);
 if(url.pathname==='/api/b01/status'&&request.method==='GET'){
  try{const r=await fetch('http://127.0.0.1:8770/health',{headers:{Authorization:'Bearer '+deps.secret},signal:AbortSignal.timeout(1000)});const health=await r.json() as {available?:boolean;loading?:boolean;busy?:boolean;device?:string;switchable?:boolean;model?:string;experimentalModels?:boolean};return json({available:r.ok&&health.available===true,loading:health.loading===true,busy:health.busy===true,...(['CPU','GPU'].includes(health.device??'')?{device:health.device,switchable:health.switchable===true,...(deps.experimentalModels?{model:health.model??'How2Sign',experimentalModels:health.experimentalModels===true}:{})}:{})});}catch{return json({available:false});}
 }
 if(request.method!=='POST')return failure('REAL_ADAPTER_UNAVAILABLE',404);
 const auth=request.headers.get('Authorization'),token=auth?.startsWith('Bearer ')?splitToken(auth.slice(7)):null;
 if(!token)return failure('AUTH_REQUIRED',403);
 const session=deps.session(token.sessionId),secretHash=await deps.hashSecret(token.secret);
 const call=(path:string,body:unknown)=>session.fetch(new Request('https://session.internal'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
 const report=async(value:unknown)=>{try{await fetch('http://127.0.0.1:8770/event',{method:'POST',headers:{Authorization:'Bearer '+deps.secret,'Content-Type':'application/json'},body:JSON.stringify(value),signal:AbortSignal.timeout(1500)});}catch{/* Diagnostics never turn a valid inference into a failure. */}};
 if(url.pathname==='/api/b01/prepare'){
  let p;try{p=JSON.parse(new TextDecoder().decode(await boundedBody(request,1024)));}catch{return failure('PREPARE_SCOPE',400);}
  if(!p||Object.keys(p).sort().join(',')!=='attemptId,device,sessionId,turnId'||p.sessionId!==token.sessionId||!['CPU','GPU'].includes(p.device)||typeof p.attemptId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(p.attemptId)||typeof p.turnId!=='string'||!/^[1-9][0-9]{0,14}$/.test(p.turnId))return failure('PREPARE_SCOPE',400);
  if(model!=='How2Sign'&&p.device!=='GPU')return failure('MODEL_NOT_ENABLED',403);
  const allowed=await call('/b01/prepare',{sessionId:p.sessionId,deafSecretHash:secretHash});if(!allowed.ok)return allowed;
  const controller=new AbortController(),abort=()=>controller.abort('TRANSPORT_FAILURE');request.signal.addEventListener('abort',abort,{once:true});const timeout=setTimeout(()=>controller.abort('TIMEOUT'),175000);
  try{if(request.signal.aborted)throw Error('CANCELLED');const r=await fetch('http://127.0.0.1:8770/prepare',{method:'POST',headers:{Authorization:'Bearer '+deps.secret,'Content-Type':'application/json','X-Enme-Cancel-Proof':secretHash,'X-Enme-Inference-Model':model},body:JSON.stringify(p),signal:controller.signal});const h=await r.json() as {available?:boolean;device?:string;model?:string};
   const current=await call('/b01/prepare',{sessionId:p.sessionId,deafSecretHash:secretHash});if(!current.ok)return current;
   return r.ok&&h.available===true&&h.device===p.device&&(h.model??'How2Sign')===model?json({available:true,device:p.device,...(deps.experimentalModels?{model}:{})}):failure('DEVICE_NOT_READY',503);
  }catch{return failure(controller.signal.reason==='TIMEOUT'?'INFERENCE_TIMEOUT':'DEVICE_NOT_READY',503);}finally{clearTimeout(timeout);request.signal.removeEventListener('abort',abort);}
 }
 if(url.pathname==='/api/b01/event'){
  let e;try{e=JSON.parse(new TextDecoder().decode(await boundedBody(request,2048)));}catch{return failure('EVENT_REJECTED',400);}
  if(!e||Object.keys(e).sort().join(',')!=='attemptId,sessionId,stage,turnId'||e.sessionId!==token.sessionId||!['client_result_received','client_result_rejected'].includes(e.stage))return failure('EVENT_REJECTED',400);
  const allowed=await call('/capture/observe',{sessionId:e.sessionId,turnId:e.turnId,attemptId:e.attemptId,deafSecretHash:secretHash});if(!allowed.ok)return allowed;await report(e);return json({ok:true});
 }
 if(url.pathname==='/api/b01/cancel'){
  if(Number(request.headers.get('Content-Length'))>1024)return failure('SIZE_LIMIT',413);
  let text;try{text=new TextDecoder().decode(await boundedBody(request,1024));}catch{return failure('SIZE_LIMIT',413);}
  let scope;try{scope=JSON.parse(text);}catch{return failure('SCOPE',400);}
  if(!scope||Object.keys(scope).sort().join(',')!=='attemptId,sessionId,turnId'||scope.sessionId!==token.sessionId)return failure('SCOPE',400);
  const allowed=await call('/capture/cancel',{...scope,deafSecretHash:secretHash});let existingOnly=false;if(!allowed.ok){const preparation=await call('/b01/prepare',{sessionId:scope.sessionId,deafSecretHash:secretHash});if(!preparation.ok){if(preparation.status!==410)return preparation;existingOnly=true;}}
  try{const canceled=await fetch('http://127.0.0.1:8770/cancel',{method:'POST',headers:{Authorization:'Bearer '+deps.secret,'Content-Type':'application/json','X-Enme-Cancel-Reason':inferenceCancelReason(request.headers.get('X-Enme-Cancel-Reason'),'USER_CANCEL'),'X-Enme-Cancel-Proof':secretHash,...(existingOnly?{'X-Enme-Cancel-Existing':'1'}:{})},body:JSON.stringify(scope),signal:AbortSignal.timeout(5000)});if(existingOnly&&!canceled.ok)return failure('CANCEL_SCOPE',403);}catch{if(existingOnly)return failure('CANCEL_UNAVAILABLE',503);/* DO invalidation still rejects late output. */}
  return json({status:'CANCELLED'});
 }
 if(url.pathname!=='/api/b01/capture'||request.headers.get('Content-Type')!=='application/vnd.enme.frames-v1')return failure('CAPTURE_TYPE',400);
 if(Number(request.headers.get('Content-Length'))>13*1024*1024)return failure('SIZE_LIMIT',413);
 let bytes;try{bytes=await boundedBody(request,13*1024*1024);}catch{return failure('SIZE_LIMIT',413);}if(bytes.byteLength<8)return failure('SIZE_LIMIT',413);
 const size=new DataView(bytes).getUint32(0);if(size<2||size>131072||size+4>=bytes.byteLength)return failure('HEADER',400);
 let h;try{h=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(bytes.slice(4,size+4)));}catch{return failure('HEADER',400);}
 const sourceContext=request.headers.get('X-Enme-Source-Context');
 const device=request.headers.get('X-Enme-Inference-Device')??'CPU';if(!['CPU','GPU'].includes(device))return failure('INFERENCE_DEVICE',400);const inferenceDevice=device as LocalInferenceDevice;if(model!=='How2Sign'&&device!=='GPU')return failure('MODEL_NOT_ENABLED',403);
 const recorded=deps.allowRecorded&&sourceContext==='RECORDED_REFERENCE',expectedModality=recorded?'RECORDED_VIDEO':'LIVE_CAMERA';
 if(!h||typeof h!=='object'||Array.isArray(h)||!Array.isArray(h.frames)||h.frames.length<8||h.frames.length>120||h.sessionId!==token.sessionId||h.role!=='DEAF'||h.sourceModality!==expectedModality||!['LIVE_SIGNER','OPTICAL_REPLAY',...(recorded?['RECORDED_REFERENCE']:[])].includes(sourceContext??''))return failure('SOURCE_BINDING',400);
 const packetSha256=await sha(bytes),binding={sessionId:h.sessionId,turnId:h.turnId,attemptId:h.attemptId,packetSha256,sourceContext,inferenceDevice,inferenceModel:model,deafSecretHash:secretHash};
 const allowed=await call('/b01/authorize',binding);if(!allowed.ok)return allowed;
 const controller=new AbortController(),abort=()=>controller.abort('TRANSPORT_FAILURE');request.signal.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>controller.abort('TIMEOUT'),175000);
 try{
  await report({stage:'worker_request_received',sessionId:h.sessionId,turnId:h.turnId,attemptId:h.attemptId,packetBytes:bytes.byteLength,sourceContext,device});
  if(request.signal.aborted)throw Error('cancelled');
  const response=await fetch('http://127.0.0.1:8770/capture',{method:'POST',headers:{Authorization:'Bearer '+deps.secret,'Content-Type':'application/vnd.enme.frames-v1','X-Enme-Source-Context':sourceContext!,'X-Enme-Inference-Device':device,'X-Enme-Inference-Model':model,'X-Enme-Cancel-Proof':secretHash},body:bytes,signal:controller.signal});
  const body=await response.json() as Record<string,unknown>;
  if(controller.signal.aborted||request.signal.aborted)throw Error('cancelled');
  if(!response.ok||body.status!=='REAL')return json({status:body.status==='ABSTAIN'?'ABSTAIN':body.status==='TIMEOUT'?'TIMEOUT':'ERROR',reasonCode:body.status==='ABSTAIN'?(typeof body.reasonCode==='string'?body.reasonCode:'EMPTY_MODEL_OUTPUT'):body.status==='TIMEOUT'?device+'_INFERENCE_TIMEOUT':typeof body.reasonCode==='string'&&/^[A-Z_]{1,60}$/.test(body.reasonCode)?body.reasonCode:device+'_INFERENCE_FAILED'},response.ok?200:502);
  const scope={sessionId:h.sessionId,turnId:h.turnId,attemptId:h.attemptId,role:'DEAF' as const};let result:ReturnType<typeof validateProviderResult>;
  try{result=validateProviderResult(body.providerResult,scope);}catch{return failure('UNTRUSTED_RESULT',502);}
  if(body.sessionId!==h.sessionId||body.turnId!==h.turnId||body.attemptId!==h.attemptId||result.status!=='REAL'||result.origin!=='LIVE_GENERATED'||result.phase!=='final'||
    result.model.providerId!==modelProvider(model,inferenceDevice)||(device==='GPU'?result.model.executionDevice!=='CUDA':result.model.executionDevice!==undefined&&result.model.executionDevice!=='CPU')||result.model.checkpointSha256!==MODEL_CHECKPOINTS[model]||model==='WLASL'&&!result.evidenceFlags.includes('ISOLATED_SIGN_RECOGNITION')||result.model.loadVerification!=='STRICT_PASS'||
    result.source.modality!==expectedModality||result.source.sourceId!=='b01:'+sourceContext||result.source.sha256!==packetSha256||result.source.frameCount!==h.frames.length||result.source.captureValidity!=='VALID'||
    result.liveRunEvidence?.runId!==h.attemptId||result.liveRunEvidence?.generationCallCount!==1||!result.evidenceFlags.includes(localDeviceFlag(inferenceDevice))||result.evidenceFlags.includes(device==='GPU'?'CPU_ONLY':'CUDA_EXECUTION')||!result.evidenceFlags.includes('EXPERIMENTAL_NOT_ACCURACY_VALIDATED'))return failure('UNTRUSTED_RESULT',502);
  // Reauthenticate against the current durable session after long-running inference.
  const complete=await call('/b01/complete',binding);if(!complete.ok)return failure('STALE_OR_ENDED_ATTEMPT',complete.status);
  if(controller.signal.aborted||request.signal.aborted)return failure('CANCELLED',409);
  const stages=body.stageMs as Record<string,unknown>|undefined;
  if(stages&&Object.values(stages).some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0))return failure('INVALID_TIMING',502);
  await report({stage:'worker_response_validated',sessionId:h.sessionId,turnId:h.turnId,attemptId:h.attemptId});
  return json({status:'REAL',...scope,providerResult:result,stageMs:stages,verifiedB01Final:{packetSha256,resultId:result.resultId}});
 }catch{if(controller.signal.aborted)await report({stage:'cancellation',sessionId:h.sessionId,turnId:h.turnId,attemptId:h.attemptId,reason:inferenceCancelReason(controller.signal.reason)});return failure(controller.signal.aborted?inferenceCancelReason(controller.signal.reason):device+'_ADAPTER_UNAVAILABLE',503);}
 finally{clearTimeout(timer);request.signal.removeEventListener('abort',abort);}
}
