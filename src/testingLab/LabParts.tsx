import {TextConversationContext,useTextConversation} from './textConversation';
import {ParticipantIntroduction} from './screens/ParticipantIntroduction';
import {ParticipantConversationShell} from './screens/ParticipantConversationShell';
import {LabReplyContext,useSpeakingDelivery} from './speakingDeliveryContext';
import {localRunId} from './hybridInvitation';
import {SpeakingConversation} from './screens/SpeakingConversation';
import {SigningSpeechReceiver} from './screens/SigningSpeechReceiver';
import {ConversationHistoryContext,useConversationHistory} from './conversationHistoryContext';
import {ActivityContext,useActivityScope} from './activityContext';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {SessionChannels} from './sessionChannels';
import {LabChannelContext,SigningDeliveryContext,useSigningDelivery} from './deliveryContext';
import type {DeliveryEvidence,DeliveryState} from './SigningDelivery';
import {SpeakingIncomingMessage} from './screens/SpeakingIncomingMessage';
import { SpeakingActivationPreview } from './SpeakingActivationPreview';
import type { HybridOwner } from './useSpeakingActivation';
import { scenarios, type ScenarioId } from './scenarios';
import { useDeviceScale } from './useDeviceScale';
import { SigningHome } from './screens/SigningHome';
import type { HybridSessionStatus } from './useHybridInvitation';
import type { ConnectionProgress } from './useConnectionPresentation';
import type {SigningPreparationProps} from './preparationContract';
import {SigningPreparation} from './screens/SigningPreparation';
import {SpeakingPreparationWaiting} from './screens/SpeakingPreparationWaiting';
export function LabIcon({ name, className = '' }: { name: string; className?: string }) {
  return <span aria-hidden="true" className={'lab-icon ' + className} style={{ maskImage: `url(/assets/testing-lab/icons/${name}.svg)` }} />;
}
export function LabSidebar() {
  return <aside className="lab-sidebar"><img className="lab-brand" src="/assets/testing-lab/enme-signature.svg" alt="enme" />
    <nav aria-label="Research navigation"><button type="button" className="lab-nav-item is-current" aria-current="page" aria-label="Testing Hub" title="Testing Hub"><LabIcon name="house" /></button>
      { [['users','Participants'],['chart-no-axes-column','Results'],['notebook-pen','Notes']].map(([icon,label]) => <span className="lab-nav-tooltip" key={label} title={`${label} · Coming later`}><button type="button" className="lab-nav-item" disabled aria-label={`${label} · Coming later`}><LabIcon name={icon} /></button></span>)}
    </nav><span className="lab-settings lab-nav-tooltip" title="Settings · Coming later"><button type="button" className="lab-nav-item" disabled aria-label="Settings · Coming later"><LabIcon name="settings" /></button></span>
  </aside>;
}
export function DevicePreview({ speaking = false, children, redeemed=false,connectionLabel,showPlaceholder=false }: { speaking?: boolean; children?: React.ReactNode; redeemed?:boolean;connectionLabel?:string;showPlaceholder?:boolean }) {
  const status=connectionLabel||(speaking&&redeemed?'Invite redeemed':'Not connected');
  return <div className={'lab-device-column' + (speaking ? ' lab-device-column--speaking' : '')}>
    <h2 className="lab-participant-title">{speaking ? 'Speaking Participant' : 'Signing Participant'}</h2>
    <div className="lab-device-stage"><div className="lab-device" role="group" aria-label={`${speaking ? 'Speaking' : 'Signing'} participant ${!showPlaceholder&&children ? 'screen' : 'preview placeholder'}. ${status}.`}>
      <div className="lab-device__screen" data-viewport="440x956" data-reference-dpr="3">{(showPlaceholder||!children)&&<ParticipantIntroduction speaking={speaking}/>}{children}
      </div>
    </div></div><span className="lab-device-status"><LabIcon name={status==='Connected'?'check':'unplug'} />{status}</span>
  </div>;
}
export function TestSetup({ signingHome = false,runId,onSessionStatus,redemption,onConnectionProgress,preparation,onDelivery,onDeliveryStatus,onStartReply }: { signingHome?: boolean;runId:string;onSessionStatus(status:HybridSessionStatus):void;redemption:HybridSessionStatus|null;onConnectionProgress(event:ConnectionProgress):void;preparation?:SigningPreparationProps;onDelivery(event:DeliveryEvidence):void;onDeliveryStatus(runId:string,state:DeliveryState):void;onStartReply(run:SigningPreparationProps['run']):void }) {
  const channels=useRef(new SessionChannels());
  const [reply,setReply]=useState<{ownerRun:string;run:SigningPreparationProps['run'];signing?:SigningPreparationProps['run'];speaking?:SigningPreparationProps['run']}|null>(null);
  const currentReply=reply?.ownerRun===preparation?.run.runId?reply:null;
  const activeRun=currentReply?.run??preparation?.run;
  const speechRun=currentReply?.speaking??(preparation?.run.scenario==='speaking'?preparation.run:undefined);
  const signingRun=currentReply?.signing??(preparation?.run.scenario!=='speaking'?preparation?.run:undefined);
  const isSpeaking=activeRun?.scenario==='speaking';
  const delivery=useSigningDelivery(signingRun,channels.current,onDelivery,preparation?.run.runId);
  const speechDelivery=useSpeakingDelivery(speechRun,channels.current,onDelivery,preparation?.run.runId);
  const repliedFrom=useRef('');
  const beginTurn=(scenario:'speaking'|'signing')=>{
    const source=scenario==='speaking'?delivery:speechDelivery,typed=textConversation.entries[scenario==='speaking'?'deaf':'hearing'].state,state=source.state.phase==='delivered'?source.state:typed;
    const sourceRun=scenario==='speaking'?signingRun:speechRun;
    if(!preparation||!sourceRun||repliedFrom.current===(state===typed?state.received?.messageId:sourceRun.runId)||state.phase!=='delivered'||!state.channelsReady||state.ended||!state.sessionId||!channels.current.ready(state.sessionId))return;
    repliedFrom.current=(state===typed?state.received?.messageId:sourceRun.runId)??sourceRun.runId;
    source.audio.stop();
    const run:SigningPreparationProps['run']={runId:localRunId(),context:'authenticated',sessionId:state.sessionId,scenario,...(scenario==='speaking'?{speechMode:'REAL'}:{interpretationMode:currentReply?.signing?.interpretationMode??preparation.run.interpretationMode??'MOCK',sourceContext:currentReply?.signing?.sourceContext??preparation.run.sourceContext,inferenceDevice:currentReply?.signing?.inferenceDevice??preparation.run.inferenceDevice,interpretationModel:currentReply?.signing?.interpretationModel??preparation.run.interpretationModel,mockTurn:(currentReply?.signing?.mockTurn??(preparation.run.scenario==='speaking'?0:preparation.run.mockTurn??1))+1,followUp:true,autoStartSigning:(currentReply?.signing?.interpretationMode??preparation.run.interpretationMode??'MOCK')==='MOCK'})};
    setReply({ownerRun:preparation.run.runId,run,signing:scenario==='signing'?run:currentReply?.signing,speaking:scenario==='speaking'?run:currentReply?.speaking});onStartReply(run);
  };
  const beginReply=()=>beginTurn('speaking');
  useEffect(()=>{if(speechRun)onDeliveryStatus(speechRun.runId,speechDelivery.state);},[speechDelivery.state,speechRun?.runId,onDeliveryStatus]);
  useEffect(()=>{if(signingRun)onDeliveryStatus(signingRun.runId,delivery.state);},[delivery.state,signingRun?.runId,onDeliveryStatus]);
  const { ref, scale } = useDeviceScale();
  const [owner,setOwner]=useState<HybridOwner|null>(null);
  const [progress,setProgress]=useState<ConnectionProgress|null>(null);
  const [cancelSessionId,setCancelSessionId]=useState('');
  const [endRequest,setEndRequest]=useState({runId:'',count:0});
  const currentRun=useRef(runId);currentRun.current=runId;
  const ownerRef=useRef(owner);ownerRef.current=owner;
  const cancelled=useRef('');
  const onSessionOwner=useCallback((value:HybridOwner|null,sourceRun:string)=>{if(sourceRun===currentRun.current)setOwner(value);},[]);
  const reportProgress=useCallback((event:ConnectionProgress)=>{
    if(event.runId!==currentRun.current||event.sessionId!==ownerRef.current?.created.sessionId||cancelled.current===event.sessionId)return;
    setProgress(event);onConnectionProgress(event);
  },[onConnectionProgress]);
  const activeOwner=signingHome&&owner?.runId===runId&&redemption?.runId===runId&&redemption.sessionId===owner.created.sessionId&&(redemption.state==='redeemed'||redemption.state==='ended'&&progress?.sessionId===owner.created.sessionId)?owner:null;
  const currentProgress=owner?.runId===runId&&progress?.runId===runId&&progress.sessionId===owner.created.sessionId?progress:null;
  const phase=currentProgress?.phase;
  const cancelConnection=()=>{if(!activeOwner)return;cancelled.current=activeOwner.created.sessionId;setCancelSessionId(activeOwner.created.sessionId);setProgress(null);};
  const connectionLabel=phase==='connected'?'Connected':phase==='connecting'?(currentProgress?.interrupted?'Reconnecting':'Connecting'):phase==='ended'?'Session ended':phase==='error'?'Connection unavailable':undefined;
  const requestEnd=()=>{const id=activeRun?.runId;if(id)setEndRequest(value=>({runId:id,count:value.runId===id?value.count+1:1}));};
  const preparationProps=preparation&&activeRun?{...preparation,run:activeRun,endRequest:endRequest.runId===activeRun.runId?endRequest.count:0}:undefined;
  const simulated=preparation?.run.context==='simulated';
  const ownedPreparation=!currentReply&&preparationProps?.run.context==='authenticated'&&preparationProps.run.sessionId===owner?.created.sessionId?preparationProps:undefined;
  const persistentSigning=!!signingRun&&!!preparation&&(simulated||!!currentReply||!!ownedPreparation);
  const visibleDelivery=isSpeaking?speechDelivery:delivery;
  const textActivity=useRef<((runId:string,role:'deaf'|'hearing')=>void)|null>(null);
  const conversationRun=activeRun??(phase==='connected'&&activeOwner?{runId:activeOwner.runId,context:'authenticated' as const,sessionId:activeOwner.created.sessionId,scenario:'signing' as const,interpretationMode:'MOCK' as const}:undefined);
  const originalSessionId=activeRun?.sessionId??visibleDelivery.state.sessionId??preparation?.run.sessionId??activeOwner?.created.sessionId??null;
  const textConversation=useTextConversation(preparation?.run.runId??conversationRun?.runId,conversationRun,channels.current,originalSessionId,!!visibleDelivery.state.ended||phase==='ended',signal=>isSpeaking?speechDelivery.ensureSession(signal):delivery.prepareCapture(signal),onDelivery,e=>{preparation?.onEvent(e);if(e.senderRole)textActivity.current?.(e.runId,e.senderRole);});
  const historySessionId=textConversation.sessionId;
  const conversationMessages=useConversationHistory(channels.current,historySessionId,!!visibleDelivery.state.ended||phase==='ended');
  const activity=useActivityScope(conversationRun,historySessionId,channels.current,!!visibleDelivery.state.ended||phase==='ended');
  textActivity.current=(id,role)=>activity.hub.complete(id,role);
  useEffect(()=>{if(activeRun&&visibleDelivery.state.phase==='delivered')activity.hub.complete(activeRun.runId,isSpeaking?'hearing':'deaf');},[activeRun?.runId,visibleDelivery.state.phase,activity.hub,isSpeaking]);
  const deliveryLabel=visibleDelivery.state.mode==='authenticated'?(visibleDelivery.state.phase==='failed'?'Delivery unconfirmed':!visibleDelivery.state.channelsReady?'Connecting test session':'Authenticated session'):null;
  return <LabChannelContext.Provider value={channels.current}><SigningDeliveryContext.Provider value={delivery}><LabReplyContext.Provider value={beginReply}><ConversationHistoryContext.Provider value={conversationMessages}><ActivityContext.Provider value={activity}><TextConversationContext.Provider value={textConversation}><section className="lab-setup" aria-label="Participant device workspace">
    <div ref={ref} className="lab-devices" style={{'--device-scale':scale} as React.CSSProperties}>
      <DevicePreview showPlaceholder={!isSpeaking&&!simulated&&!signingHome} connectionLabel={deliveryLabel??(simulated?'Simulated · preparing':connectionLabel)}>
        <ParticipantConversationShell role="deaf" run={conversationRun}>{persistentSigning&&signingRun&&preparation&&<SigningPreparation key={preparation.run.runId} {...preparation} run={signingRun} conversationActive={!isSpeaking} endRequest={!isSpeaking&&endRequest.runId===signingRun.runId?endRequest.count:0}/>}<div className={'lab-owner'+(isSpeaking||currentReply||persistentSigning?' is-hidden':'')} aria-hidden={!!(isSpeaking||currentReply||persistentSigning)||undefined}>{signingHome&&<SigningHome key={runId} runId={runId} onSessionStatus={onSessionStatus} onSessionOwner={onSessionOwner} connectionPhase={phase} connectionInterrupted={currentProgress?.interrupted} cancelSessionId={cancelSessionId} preparation={persistentSigning||isSpeaking||currentReply?undefined:ownedPreparation}/>}</div>{isSpeaking&&<SigningSpeechReceiver delivery={speechDelivery} onEnd={requestEnd} onReply={()=>beginTurn('signing')}/>}</ParticipantConversationShell>
      </DevicePreview>
      <span className="lab-connection-symbol"><LabIcon name="arrow-left-right" /></span>
      <DevicePreview speaking showPlaceholder={!isSpeaking&&!simulated&&!activeOwner} redeemed={redemption?.state==='redeemed'} connectionLabel={deliveryLabel??(simulated?'Simulated · waiting':connectionLabel)}>
        <ParticipantConversationShell role="hearing" run={conversationRun}>{!isSpeaking&&(simulated||currentReply)&&(delivery.state.received?<SpeakingIncomingMessage onEnd={requestEnd}/>:<SpeakingPreparationWaiting simulated={!delivery.state.mode} onEnd={requestEnd}/>)}<div className={'lab-owner'+(isSpeaking||currentReply?' is-hidden':'')} aria-hidden={!!(isSpeaking||currentReply)||undefined}>{!simulated&&activeOwner&&<SpeakingActivationPreview key={activeOwner.runId+activeOwner.created.sessionId} owner={activeOwner} signerReady={redemption?.channelReady===true&&redemption.peerConnected===true} onProgress={reportProgress} onCancel={cancelConnection} preparationWaiting={!isSpeaking&&ownedPreparation?{onEnd:requestEnd}:undefined}/>}</div>{isSpeaking&&speechRun&&preparationProps&&<SpeakingConversation key={speechRun.runId} run={speechRun} onCancel={preparationProps.onCancel} onEvent={preparationProps.onEvent} delivery={speechDelivery} onEndRequest={endRequest.runId===speechRun.runId?endRequest.count:0}/>}</ParticipantConversationShell>
      </DevicePreview>
    </div>
  </section></TextConversationContext.Provider></ActivityContext.Provider></ConversationHistoryContext.Provider></LabReplyContext.Provider></SigningDeliveryContext.Provider></LabChannelContext.Provider>;
}
export function ScenarioSelection({ selected, onSelect }: {selected: ScenarioId; onSelect(id: ScenarioId): void}) {
  return <section className="lab-panel lab-scenarios" aria-labelledby="lab-scenarios-title"><h2 id="lab-scenarios-title">Select a Scenario</h2>
    <fieldset><legend className="sr-only">Testing scenario</legend>{scenarios.map(s => <label key={s.id} className={'lab-scenario' + (selected === s.id ? ' is-selected' : '')}>
      <input type="radio" name="lab-scenario" value={s.id} checked={selected === s.id} onChange={() => onSelect(s.id)} />
      <span className="lab-scenario__copy"><strong>{s.number} — {s.id === 'speaking' ? 'Speaking & Correction' : s.title}</strong></span><span className="lab-radio" aria-hidden="true" />
    </label>)}</fieldset>
  </section>;
}

