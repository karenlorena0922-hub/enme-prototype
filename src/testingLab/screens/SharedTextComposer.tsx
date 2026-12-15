import React,{useContext,useEffect,useRef} from 'react';
import type {SessionRole} from '../../session/client';
import {useTextParticipant} from '../textConversation';
import {ActivityContext,useTypingActivity,useParticipantActivity} from '../activityContext';
import type {SigningPreparationRun} from '../preparationContract';
import './shared-text-composer.css';
export function SharedTextComposer({role,run}:{role:SessionRole;run:SigningPreparationRun}){
 const value=useTextParticipant(role),input=useRef<HTMLTextAreaElement>(null),typing=useTypingActivity(),activity=useContext(ActivityContext);
 useParticipantActivity(run,role,typing.typing?'Typing':null);
 const applying=!!value?.entry.edit?.apply&&!value.entry.edit.reviewed;
 const text=value?.entry.text??'',state=value?.entry.state,busy=!!state&&['provisioning','sending','accepted'].includes(state.phase);
 useEffect(()=>{if(state?.phase==='delivered')typing.onBlur();},[state?.phase]);
 useEffect(()=>{const node=input.current;if(node){node.style.height='auto';node.style.height=Math.min(144,Math.max(48,node.scrollHeight))+'px';}},[text]);
 if(!value)return null;
 return <div className="shared-text-composer" data-text-role={role}>
  <form aria-label={`${role==='deaf'?'Signing':'Speaking'} text composer`} onSubmit={e=>{e.preventDefault();if(applying)value.context.applyEdit(role);else if(state?.phase==='failed')value.context.retry(role);else value.context.send(role);}}>
   <label className="sr-only" htmlFor={'shared-text-'+role}>Type a message</label>
   <textarea ref={input} id={'shared-text-'+role} placeholder="Type a message" rows={1} maxLength={2000} value={text} disabled={value.context.ended} onFocus={()=>value.activate()} onChange={e=>{value.context.change(role,e.target.value);activity?.hub.beginText(run.runId,role);typing.onInput();}} onBlur={typing.onBlur} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();value.context.cancelEdit(role);}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing){e.preventDefault();if(!busy&&text.trim())e.currentTarget.form?.requestSubmit();}}}/>
   <button type="submit" data-composer-action={applying?'apply':'send'} aria-label={applying?'Apply correction':state?.phase==='failed'?'Retry typed message':'Send typed message'} disabled={value.context.ended||busy||!text.trim()}><img src={applying?'/assets/connection/check.svg':'/assets/speaking-conversation/send.svg'} width="20" height="20" alt=""/></button>
  </form>
  <span className="sr-only" role="status">{busy?'Sending typed message':state?.phase==='delivered'?'Typed message delivered':''}</span>
  {state?.phase==='failed'&&<p role="alert">{state.error}</p>}
 </div>;
}
