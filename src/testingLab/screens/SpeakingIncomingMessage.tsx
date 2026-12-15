import {useTypedIncoming} from '../textConversation';
import {ActivityContext} from '../activityContext';
import {IncomingReplyStatus} from './IncomingReplyStatus';
import React,{useContext,useEffect,useState} from 'react';
import {ConversationHistoryBox} from './ConversationHistoryBox';
import {LabReplyContext} from '../speakingDeliveryContext';
import {SigningDeliveryContext} from '../deliveryContext';
import {PreparationHeader} from './PreparationHeader';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import './speaking-incoming-message.css';
/** H-CONV-19: only actual session-channel text; receipt follows committed React rendering. */
export function SpeakingIncomingMessage({onEnd}:{onEnd():void}){
  const delivery=useContext(SigningDeliveryContext)!,reply=useContext(LabReplyContext);
  const typed=useTypedIncoming('hearing'),activity=useContext(ActivityContext)?.value.deaf;
  const message=typed??delivery.state.received!,[audio,setAudio]=useState({state:delivery.audio.state,muted:delivery.audio.muted});
  useEffect(()=>delivery.audio.listen(()=>setAudio({state:delivery.audio.state,muted:delivery.audio.muted})),[delivery.audio]);
  useEffect(()=>{if(!typed)delivery.acknowledge(message.messageId);if(delivery.state.sessionId)delivery.audio.receive(delivery.state.sessionId,message.messageId,message.text);return()=>delivery.audio.stop();},[message.messageId]);
  const {state:speech,muted}=audio;const playing=speech==='playing'||speech==='queued';
  return <section className="speaking-incoming" data-figma-node="834:10710" aria-label="Speaking received message">
    <PreparationHeader speaking onEnd={onEnd}/>
    {activity?.activity?<IncomingReplyStatus viewer="hearing"/>:<><div className="speaking-incoming__heading"><button className={'speaking-incoming__audio'+(muted?' is-muted':'')} type="button" aria-label={muted?'Unmute voice':'Mute voice'} aria-pressed={muted} onClick={()=>{delivery.audio.setMuted(!muted);if(muted)delivery.audio.play(message.text);}} data-figma-node="849:11044"><img src={'/assets/speaking-output/'+(muted?'muted':'speaker')+'.svg'} width="35" height="35" alt=""/></button><h1>New message</h1></div>
    <div className="speaking-incoming__card" data-message-id={message.messageId} data-figma-node="834:10720"><p>{message.text}</p></div></>}
    <p className="speaking-incoming__provenance">{typed?'Typed message · authenticated delivery':message.interpretationMode==='REAL'&&message.origin==='USER_TYPED'?'Reviewed correction · authenticated delivery':message.interpretationMode==='REAL'?'Experimental Uni-Sign interpretation · delivered through the authenticated session':'MOCK interpretation · delivered through the authenticated session'}</p>
    <div className="speaking-incoming__reply"><EnmeSheetButton secondary onClick={()=>{delivery.audio.stop();reply?.();}} disabled={!reply||!!activity?.activity||(typed?!typed.confirmed:delivery.state.phase!=='delivered')||!delivery.state.channelsReady}>Reply now</EnmeSheetButton></div>
    <p className={'speaking-incoming__playback'+(speech==='idle'?' sr-only':'')} role="status">{speech==='queued'?'Reading the received message aloud…':speech==='playing'?'Playing message.':speech==='failed'?'Audio did not start. Select Play message to hear it; the text remains available.':speech==='unavailable'?'Speech synthesis is unavailable. The message remains readable.':muted?'Voice muted. New messages will stay silent.':'Voice is on. Received messages play automatically.'}</p>
    {!muted&&!playing&&<button type="button" className="speaking-incoming__replay" disabled={speech==='unavailable'} onClick={()=>delivery.audio.play(message.text)}>Play message</button>}
    <ConversationHistoryBox viewer="hearing" excludeMessageId={activity?.activity?undefined:message.messageId}/>
  </section>;
}
