import {useTextBridge,useTextParticipant} from '../textConversation';
import {ConversationHistoryBox} from './ConversationHistoryBox';
import React,{useEffect,useRef,useState} from 'react';
import {useSpeakingConversation} from '../useSpeakingConversation';
import type {SigningPreparationProps} from '../preparationContract';
import type {SpeakingDeliveryPort} from '../speakingDeliveryContext';
import {PreparationHeader} from './PreparationHeader';
import {EnmeSheetButton} from '../../components/EnmeSheetButton';
import {AudioTranscriptionCard} from './AudioTranscriptionCard';
import {SpeakingConversationSheet} from './SpeakingConversationSheet';
import {EndPreparationOverlay} from './EndPreparationOverlay';
import {SigningSentCard} from './SigningSentCard';
import {useParticipantActivity,useTypingActivity} from '../activityContext';
import './speaking-conversation.css';
import './speaking-conversation-motion.css';
export {speechError} from './speechError';
export function SpeakingConversation({run,onEvent,onCancel,delivery,onEndRequest=0}:{delivery:SpeakingDeliveryPort;onEndRequest?:number}&SigningPreparationProps){
 const v=useSpeakingConversation(run,delivery,onEvent),base=useRef<HTMLDivElement>(null),[end,setEnd]=useState(false);
 const typing=useTypingActivity(),composer=useTextParticipant('hearing');
 useTextBridge('hearing',()=>{if(!end)v.switchToTyping();});
 useParticipantActivity(run,'hearing',end||delivery.state.phase!=='idle'?null:typing.typing&&['type','edit'].includes(v.sheet??'')?'Typing':v.capture.phase==='listening'&&v.capture.speechActive?'Speaking':v.capture.phase==='finalizing'?'Interpreting':!v.active&&(v.capture.phase!=='error'&&v.draft||['type','edit'].includes(v.sheet??'')&&v.replacement.trim())?'Reviewing':null);
 const sent=!delivery.state.preparingCapture&&['provisioning','sending','accepted','delivered'].includes(delivery.state.phase),locked=delivery.state.phase!=='idle',dialog=!!v.sheet||end;
 const view=v.active?'listening':v.capture.phase==='error'?'error':v.draft?'review':'ready';
 useEffect(()=>{base.current?.toggleAttribute('inert',dialog);},[dialog]);
 useEffect(()=>{if(onEndRequest)setEnd(true);},[onEndRequest]);
 useEffect(()=>{if(delivery.state.ended){v.cancelCapture();onCancel();}},[delivery.state.ended]);
 const leave=async()=>{v.cancelCapture();delivery.audio.stop();await delivery.end();onCancel();};
 return <section onInput={typing.onInput} onBlurCapture={typing.onBlur} className="speaking-conversation" aria-label="Speaking conversation" data-speaking-view={view} data-figma-node={sent?'958:4109':v.draft?.target?'1086:9102':v.draft?'958:3720':'847:10918'} data-recognition-mode={v.mode} data-delivery-phase={delivery.state.phase}>
  <div ref={base} className="speaking-conversation__base" aria-hidden={dialog||undefined}>
   <PreparationHeader speaking onEnd={()=>setEnd(true)}/>
   {sent?<div className="speaking-conversation__sent"><SigningSentCard recipient="Signing" state={delivery.state} provenance={`${v.draft?.mode==='MOCK'?'MOCK scripted':v.draft?.mode==='USER_TYPED'?'Typed':'Browser speech'} · authenticated delivery`}/></div>:<>
    <h1 className={'signing-turn__status speaking-conversation__status'+(view==='review'&&v.draft?.target?' is-uncertain':'')} aria-live="polite" aria-atomic="true">{view==='error'?'Try again':view==='review'?'Ready':view==='listening'&&v.capture.phase!=='requesting'?'Listening':'Ready to speak'}{view==='listening'&&v.capture.phase==='listening'&&<img className="speaking-conversation__dots" src="/assets/speaking-conversation/listening-dots.svg" width="48" height="8" alt=""/>}{view==='review'&&v.draft?.target&&<img src="/assets/signing-correction/alert.svg" alt="" width="48" height="48"/>}</h1>
    <AudioTranscriptionCard voice={v} locked={locked}/>
    <div className={'speaking-conversation__actions speaking-conversation__actions--'+view}>
     <EnmeSheetButton secondary disabled={locked||v.capture.phase==='requesting'||v.capture.phase==='finalizing'} onClick={v.restart}><span className="speaking-conversation__restart"><img src="/assets/signing-interpretation/refresh.svg" width="24" height="24" alt=""/>Start again</span></EnmeSheetButton>
     <EnmeSheetButton disabled={(v.composerCommitted||!v.draft||v.capture.phase!=='review'||v.active||!!v.sheet||locked)&&delivery.state.phase!=='failed'} onClick={delivery.state.phase==='failed'?delivery.retry:v.send} arrow="/assets/speaking-conversation/send.svg">{delivery.state.phase==='failed'?'Retry Send':'Send'}</EnmeSheetButton>
    <div className="speaking-conversation__alternatives" aria-label="Message alternatives">
     {view==='review'&&<button type="button" className="speaking-conversation__type" disabled={locked||v.active} onClick={()=>{if(composer){v.markCorrection('EDIT');composer.edit({original:v.draft?.text??'',selection:v.draft?.target??undefined,commit:text=>v.commitTyped(text,'EDIT')});}else v.edit();}}>Edit</button>}
    </div>
    </div>
    {v.mode==='MOCK'&&<p className="speaking-conversation__provenance">MOCK · scripted text; microphone off.</p>}
    {delivery.state.phase==='failed'&&<p className="speaking-conversation__error" role="alert">{delivery.state.error}</p>}
    
   </>}
   <ConversationHistoryBox viewer="hearing"/>
  </div>
  {v.sheet&&!end&&<SpeakingConversationSheet voice={v}/>}
  {end&&<EndPreparationOverlay simulated={!delivery.state.mode} onDismiss={()=>setEnd(false)} onEnd={leave}/>}
 </section>;
}
