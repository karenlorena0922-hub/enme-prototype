import {usePeerActivity} from '../activityContext';
import {useTypedIncoming} from '../textConversation';
import {ConversationHistoryBox} from './ConversationHistoryBox';
import React,{useEffect} from 'react';
import type {SpeakingDeliveryPort} from '../speakingDeliveryContext';
import {PreparationHeader} from './PreparationHeader';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {IncomingReplyStatus} from './IncomingReplyStatus';
import './speaking-conversation.css';
export function SigningSpeechReceiver({delivery,onEnd,onReply}:{delivery:SpeakingDeliveryPort;onEnd():void;onReply():void}){
 const activity=usePeerActivity('deaf'),typed=useTypedIncoming('deaf'),message=activity?.activity?null:typed??delivery.state.received;
 useEffect(()=>{if(message&&!typed)delivery.acknowledge(message.messageId);},[message?.messageId]);
 return <section className="signing-speech-receiver" aria-label="Signing received speech" data-figma-node={message?'353:3143':'592:4518'}><PreparationHeader onEnd={onEnd}/>
  {message&&<h1 className="signing-turn__status">New message</h1>}
  {message?<><div className="signing-speech-receiver__card" data-message-id={message.messageId}><p>{message.text}</p></div><p className="speaking-conversation__provenance">{message.interpretationMode==='REAL'?'Browser speech':message.interpretationMode==='MOCK'?'MOCK scripted speech':'Typed message'} · received through the authenticated session</p><EnmeSheetButton secondary disabled={typed?!typed.confirmed:delivery.state.phase!=='delivered'||!delivery.state.channelsReady||delivery.state.ended} onClick={onReply}>Reply now</EnmeSheetButton></>:<IncomingReplyStatus viewer="deaf"/>}
  <ConversationHistoryBox viewer="deaf" excludeMessageId={typed?.messageId??message?.messageId}/>
 </section>;
}
