import {LabReplyContext} from '../speakingDeliveryContext';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {useTypedIncoming} from '../textConversation';
import React,{useContext} from 'react';
import {ConversationHistoryContext} from '../conversationHistoryContext';
import {ConversationHistoryBox} from './ConversationHistoryBox';
import {PreparationHeader} from './PreparationHeader';
import {IncomingReplyStatus} from './IncomingReplyStatus';
import './speaking-preparation-waiting.css';
/** H-CONV-18 composition, with truthful preparation copy instead of fabricated incoming activity. */
export function SpeakingPreparationWaiting({onEnd,simulated}:{onEnd():void;simulated:boolean}){
  const history=useContext(ConversationHistoryContext),typed=useTypedIncoming('hearing'),reply=useContext(LabReplyContext);
  return <section className="speaking-preparation-waiting" aria-label="Speaking waiting for Signing preparation" data-figma-node="834:10760">
    <PreparationHeader speaking onEnd={onEnd}/><IncomingReplyStatus viewer="hearing"/>
    <p className="sr-only" role="status">{typed?'Typed message received through the authenticated session.':simulated?'Simulated scenario context. No live conversation is connected.':'Authenticated conversation connected.'} {typed?'':'Waiting for Signing preparation. No message is incoming. Camera and microphone are off.'}</p>
    {typed&&reply&&<EnmeSheetButton secondary onClick={reply} disabled={!typed.confirmed}>Reply now</EnmeSheetButton>}
    {history.length>0&&<ConversationHistoryBox viewer="hearing" excludeMessageId={typed?.messageId}/>}
  </section>;
}
