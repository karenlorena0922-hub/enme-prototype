import {validateSpeechApproval,type ApprovedSpeech,type SpeechMode,type SpeechCorrection} from '../model/speakingDraft';
import {validateCorrectionApproval,type ReviewedCorrection} from '../model/signingCorrection';
import {createSession,redeemInvitation,openSessionSocket,type CreatedSession,type SessionRole} from '../session/client';
import {validateProviderResult,type ProviderResult} from '../interpretation/providerResult';
import {endUnusedInvitation} from './invitationLifecycle';
import {localRunId} from './hybridInvitation';
import {SessionChannels,type ChannelNotice} from './sessionChannels';
import type {SigningPreparationRun} from './preparationContract';
import {isTrustedUniSignResult} from '../interpretation/trustedUniSign';

export type DeliveryPhase='idle'|'provisioning'|'sending'|'accepted'|'delivered'|'failed';
export interface ReceivedSigningMessage {messageId:string;text:string;interpretationMode:SpeechMode;origin:'MOCK_FIXTURE'|'BROWSER_SPEECH'|'USER_TYPED'|'LIVE_GENERATED'}
export interface DeliveryState {phase:DeliveryPhase;sessionId:string|null;mode:'authenticated'|null;setup:'reused'|'researcher-created'|null;received:ReceivedSigningMessage|null;channelsReady:boolean;ended?:boolean;error?:string;preparingCapture?:boolean}
export interface DeliveryEvidence {senderRole?:SessionRole;runId:string;sessionId:string;interpretationMode:SpeechMode;interpretationAttemptId:string;inferenceDevice?:'CPU'|'GPU';interpretationModel?:string;interpretationSource:'SYNTHETIC_FIXTURE'|'BROWSER_SPEECH'|'USER_TYPED'|'LIVE_CAMERA'|'RECORDED_VIDEO';recognitionMode?:SpeechMode;correctionMethod?:SpeechCorrection;deliveryMode:'authenticated';setup:'reused'|'researcher-created';acknowledgment:'recipient-receipt';deliveryMs:number;messageId:string;correction?:{method:ReviewedCorrection['method'];scope:ReviewedCorrection['scope'];revision:number;replacementAttemptId:string|null}}
export const emptyDelivery=():DeliveryState=>({phase:'idle',sessionId:null,mode:null,setup:null,received:null,channelsReady:false});
interface Pending {clientMessageId:string;result?:ProviderResult;speech?:ApprovedSpeech;correction?:ReviewedCorrection;text:string;messageId:string|null;transmitted:boolean;started:number;receiptSent:boolean;rendered:boolean}

/** One explicit committed turn, with the original E10 provenance held in memory. */
export class SigningDelivery {
  private value=emptyDelivery();private pending:Pending|null=null;private disposed=false;private ended=false;private ending=false;
  private created:CreatedSession|null=null;private epoch=0;private sockets=new Map<SessionRole,WebSocket>();private reconnect=new Set<ReturnType<typeof setTimeout>>();
  private watchdog:ReturnType<typeof setTimeout>|null=null;private unsubscribe:()=>void;private endWait:{resolve():void;reject(error:Error):void;timer:ReturnType<typeof setTimeout>}|null=null;
  constructor(private run:SigningPreparationRun,private channels:SessionChannels,private changed:(state:DeliveryState)=>void,private completed:(evidence:DeliveryEvidence)=>void,private sender:SessionRole='deaf'){
    this.unsubscribe=channels.listen(n=>this.notice(n));
    if(run.context==='authenticated'&&run.sessionId)this.update({sessionId:run.sessionId,mode:'authenticated',setup:'reused',channelsReady:channels.ready(run.sessionId)});
  }
  private get recipient():SessionRole{return this.sender==='deaf'?'hearing':'deaf';}
  snapshot(){return this.value;}
  async prepareCapture(signal:AbortSignal){
    if(this.disposed||this.ended||this.ending||this.pending)throw Error('CAPTURE_OWNERSHIP_UNAVAILABLE');
    if(this.value.phase==='failed'&&this.run.context!=='authenticated'&&!this.channels.ready(this.value.sessionId??'')){this.releaseOwned();this.update({...emptyDelivery()});}
    if(!this.value.sessionId||!this.channels.captureOwner(this.value.sessionId)){
      if(this.run.context==='authenticated')throw Error('AUTHENTICATED_CHANNELS_REQUIRED');
      if(!this.created){this.update({preparingCapture:true});void this.provision();}
    }
    const started=performance.now();
    while(!signal.aborted&&!this.disposed&&!this.ended&&performance.now()-started<8500){
      const id=this.value.sessionId,token=id?this.channels.captureOwner(id):undefined;
      if(id&&token){this.clearWatchdog();this.update({phase:'idle',preparingCapture:false,error:undefined});return {sessionId:id,token,turnId:this.channels.nextCaptureTurn(id)};}
      if(this.value.phase==='failed')throw Error('CAPTURE_SESSION_FAILED');
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    throw Error(signal.aborted?'CANCELLED':'CAPTURE_OWNERSHIP_UNAVAILABLE');
  }
  /** Start another explicit turn without discarding the authenticated channel owner. */
  continueTurn(run:SigningPreparationRun){
    if(run.runId===this.run.runId)return;
    if(this.disposed||this.ended||this.ending||(this.value.phase!=='delivered'&&(this.value.phase!=='idle'||!!this.pending))||!run.sessionId||run.sessionId!==this.value.sessionId||!this.channels.ready(run.sessionId))throw Error('A delivered turn and current authenticated session are required.');
    this.clearWatchdog();this.pending=null;this.run=run;
    this.update({...emptyDelivery(),sessionId:run.sessionId,mode:'authenticated',setup:'reused',channelsReady:true});
  }
  private update(patch:Partial<DeliveryState>){if(this.disposed)return;this.value={...this.value,...patch};this.changed(this.value);}
  private clearWatchdog(){if(this.watchdog)clearTimeout(this.watchdog);this.watchdog=null;}
  private fail(message:string){this.clearWatchdog();this.update({phase:'failed',error:message});}
  private watch(){this.clearWatchdog();this.watchdog=setTimeout(()=>this.fail('Delivery is not confirmed. Check the connection and retry.'),8000);}
  send(candidate:ProviderResult,correction?:ReviewedCorrection){
    if(this.disposed||this.ended||this.pending)return;
    let result:ProviderResult;
    try{result=validateProviderResult(candidate,{sessionId:candidate.status==='REAL'?(this.value.sessionId??''):this.run.sessionId??this.run.runId,turnId:candidate.turnId,attemptId:candidate.attemptId,role:'DEAF'});if(!((result.status==='MOCK'&&result.origin==='MOCK_FIXTURE')||(result.status==='REAL'&&result.origin==='LIVE_GENERATED'&&isTrustedUniSignResult(candidate)))||!result.originalPrediction.trim())throw Error('No validated draft');if(correction)validateCorrectionApproval(correction,result,this.run.runId);}catch{this.fail('A current validated draft is required.');return;}
    this.pending={clientMessageId:localRunId(),result,correction,text:correction?.text??result.originalPrediction,messageId:null,transmitted:false,started:performance.now(),receiptSent:false,rendered:false};
    this.begin();
  }
  sendSpeech(speech:ApprovedSpeech){
    if(this.disposed||this.ended||this.pending)return;
    try{validateSpeechApproval(speech,this.run.runId);}catch{this.fail('A current reviewed transcript is required.');return;}
    this.pending={clientMessageId:localRunId(),speech,text:speech.text,messageId:null,transmitted:false,started:performance.now(),receiptSent:false,rendered:false};this.begin();
  }
  private begin(){
    if(this.value.sessionId&&this.channels.ready(this.value.sessionId)){this.transmit();}
    else if(this.run.context==='authenticated'&&this.run.sessionId){this.update({sessionId:this.run.sessionId,mode:'authenticated',setup:'reused'});this.transmit();}
    else void this.provision();
  }
  private async provision(){
    const ticket=++this.epoch;
    this.update({phase:'provisioning',error:undefined,setup:'researcher-created'});this.watch();
    try{
      const created=await createSession();
      if(this.disposed||ticket!==this.epoch){void endUnusedInvitation(created).catch(()=>{});return;}
      this.created=created;
      const expires=typeof created.expiresAt==='number'?created.expiresAt:Date.parse(created.expiresAt);
      if(!created.sessionId||!created.deafToken.startsWith(created.sessionId+'.')||!Number.isFinite(expires)||expires<=Date.now())throw Error('Invalid session');
      const redeemed=await redeemInvitation(created.inviteToken);
      if(this.disposed||ticket!==this.epoch)return;
      if(redeemed.sessionId!==created.sessionId||!redeemed.hearingToken.startsWith(created.sessionId+'.'))throw Error('Invalid Speaking role');
      this.update({sessionId:created.sessionId,mode:'authenticated'});
      this.connect(created.deafToken,'deaf');this.connect(redeemed.hearingToken,'hearing');
    }catch{if(!this.disposed&&ticket===this.epoch)this.fail('Couldn’t prepare an authenticated test session. Your draft is private. Retry.');}
  }
  private connect(token:string,role:SessionRole){
    if(this.disposed||this.ended||!this.created)return;const sessionId=this.created.sessionId,ticket=this.epoch;
    const socket=openSessionSocket(token,event=>{
      if(this.disposed||ticket!==this.epoch)return;
      if(event.type==='ready'){if(event.sessionId!==sessionId||event.role!==role)return;this.channels.bind(sessionId,role,socket,token);}
      this.channels.publish(sessionId,role,socket,event);
    },()=>{
      this.channels.unbind(sessionId,role,socket);if(this.disposed||this.ended||ticket!==this.epoch)return;
      const timer=setTimeout(()=>{this.reconnect.delete(timer);this.connect(token,role);},500);this.reconnect.add(timer);
    });this.sockets.set(role,socket);
  }
  private transmit(){
    const p=this.pending,id=this.value.sessionId;if(!p||!id||this.disposed||this.ended||this.ending)return;
    if(!this.channels.ready(id)){this.fail('Participant channels are not ready. Your draft remains private. Retry when connected.');return;}
    this.update({phase:p.messageId?'accepted':'sending',error:undefined});this.watch();
    if(this.channels.send(id,this.sender,{type:'send',clientMessageId:p.clientMessageId,text:p.text}))p.transmitted=true;
    else this.fail('The message could not be sent. Your draft is preserved. Retry.');
  }
  retry(){
    if(!this.pending||this.value.phase!=='failed'||this.disposed||this.ended)return;
    if(!this.pending.transmitted&&this.value.setup==='researcher-created'&&!this.channels.ready(this.value.sessionId??'')){
      this.releaseOwned();this.update({sessionId:null,mode:null});void this.provision();
    }else this.transmit();
  }
  private notice({sessionId,role,event}:ChannelNotice){
    if(this.disposed||sessionId!==this.value.sessionId)return;
    const ready=this.channels.ready(sessionId);if(ready!==this.value.channelsReady)this.update({channelsReady:ready});
    if(event?.type==='ended'){this.ended=true;this.clearWatchdog();this.update({ended:true,channelsReady:false});if(this.endWait){clearTimeout(this.endWait.timer);this.endWait.resolve();this.endWait=null;}if(this.value.phase!=='delivered')this.fail('The conversation ended. No delivery is confirmed.');return;}
    if(this.value.phase==='provisioning'&&this.channels.ready(sessionId))this.transmit();
    const p=this.pending;if(!p)return;
    if(role===this.sender&&event?.type==='accepted'&&event.clientMessageId===p.clientMessageId){
      if(p.messageId&&p.messageId!==event.messageId)return;p.messageId=event.messageId;
      if(this.value.phase!=='delivered')this.update({phase:'accepted',error:undefined});
    }
    if(role===this.recipient&&event?.type==='message'&&event.text===p.text&&(!p.messageId||p.messageId===event.messageId)){
      if(this.value.received?.messageId===event.messageId){if(p.rendered)this.acknowledge(event.messageId);return;}
      this.update({received:{messageId:event.messageId,text:event.text,interpretationMode:p.speech?.mode??(p.result?.status==='REAL'?'REAL':'MOCK'),origin:p.speech?(p.speech.mode==='REAL'?'BROWSER_SPEECH':p.speech.mode==='USER_TYPED'?'USER_TYPED':'MOCK_FIXTURE'):p.result?.status==='REAL'?(p.correction?.method==='TYPE_INSTEAD'?'USER_TYPED':'LIVE_GENERATED'):'MOCK_FIXTURE'}});
    }
    if(role===this.sender&&event?.type==='delivered'&&event.clientMessageId===p.clientMessageId&&event.messageId===p.messageId&&this.value.received?.messageId===event.messageId&&p.receiptSent&&this.value.phase!=='delivered'){
      this.clearWatchdog();this.update({phase:'delivered',error:undefined});this.completed({runId:this.run.runId,sessionId,interpretationMode:p.speech?.mode??(p.result?.status==='REAL'?'REAL':'MOCK'),interpretationAttemptId:p.result?.attemptId??p.speech!.attemptId,...(p.result?.status==='REAL'?{interpretationModel:p.result.model.modelId,inferenceDevice:p.result.model.executionDevice==='CUDA'?'GPU' as const:'CPU' as const}:{}),interpretationSource:p.speech?(p.speech.mode==='REAL'?'BROWSER_SPEECH':p.speech.mode==='USER_TYPED'?'USER_TYPED':'SYNTHETIC_FIXTURE'):p.result?.status==='REAL'?(p.result.source.modality==='RECORDED_VIDEO'?'RECORDED_VIDEO':'LIVE_CAMERA'):'SYNTHETIC_FIXTURE',...(p.speech?{recognitionMode:p.speech.mode,correctionMethod:p.speech.method}:{}),deliveryMode:'authenticated',setup:this.value.setup!,acknowledgment:'recipient-receipt',deliveryMs:performance.now()-p.started,messageId:event.messageId,...(p.correction?{correction:{method:p.correction.method,scope:p.correction.scope,revision:p.correction.revision,replacementAttemptId:p.correction.replacementAttemptId}}:{})});
    }
    if(role===this.sender&&event?.type==='error'&&event.clientMessageId===p.clientMessageId)this.fail('The service rejected this send. Your draft is preserved. Retry.');
    if(!event&&!this.channels.ready(sessionId)&&['sending','accepted'].includes(this.value.phase))this.fail('Connection interrupted. Delivery is unconfirmed; retry uses the same message identity.');
  }
  acknowledge(messageId:string){const p=this.pending,id=this.value.sessionId;if(!p||!id||this.value.received?.messageId!==messageId||this.disposed||this.ended)return;p.rendered=true;p.receiptSent=this.channels.send(id,this.recipient,{type:'receipt',messageId});}
  end():Promise<void>{
    this.ending=true;this.clearWatchdog();
    if(this.ended)return Promise.resolve();if(!this.value.sessionId)return Promise.resolve();
    return new Promise((resolve,reject)=>{const failed=(reason:string)=>{this.endWait=null;this.ending=false;if(this.value.phase!=='delivered')this.fail('End is unconfirmed. Your draft is preserved; reconnect before retrying Send or End.');reject(Error(reason));};const timer=setTimeout(()=>failed('End not confirmed'),8000);this.endWait={resolve,reject,timer};if(!this.channels.send(this.value.sessionId!,this.sender,{type:'end'})){clearTimeout(timer);failed('Channel unavailable');}});
  }
  private releaseOwned(){this.epoch++;for(const timer of this.reconnect)clearTimeout(timer);this.reconnect.clear();for(const [role,socket]of this.sockets){if(this.created)this.channels.unbind(this.created.sessionId,role,socket);socket.close();}this.sockets.clear();const created=this.created;this.created=null;if(created&&!this.ended)void endUnusedInvitation(created).catch(()=>{});}
  dispose(){this.disposed=true;this.clearWatchdog();this.unsubscribe();if(this.endWait){clearTimeout(this.endWait.timer);this.endWait.reject(Error('Scenario replaced'));this.endWait=null;}this.releaseOwned();this.pending=null;this.value=emptyDelivery();}
}
