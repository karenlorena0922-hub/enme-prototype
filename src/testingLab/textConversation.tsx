import {ActivityContext} from './activityContext';
import {ConversationHistoryContext} from './conversationHistoryContext';
import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {SigningDelivery,emptyDelivery,type DeliveryEvidence,type DeliveryState} from './SigningDelivery';
import {approveSpeech,correctSpeech,speechDraft} from '../model/speakingDraft';
import {localRunId} from './hybridInvitation';
import type {SessionRole} from '../session/client';
import type {SigningPreparationRun,PreparationEvent} from './preparationContract';
import type {SessionChannels} from './sessionChannels';
type Bridge={pause():void};
type Edit={original:string;commit?(text:string):void;apply?(text:string):void;reviewed?:boolean;selection?:{start:number;end:number};returnFocus?:HTMLElement};
type Entry={text:string;state:DeliveryState;edit?:Edit;previous?:string;previousEdit?:Edit};
const initial=():Record<SessionRole,Entry>=>({deaf:{text:'',state:emptyDelivery()},hearing:{text:'',state:emptyDelivery()}});
export interface TextConversation {
 entries:Record<SessionRole,Entry>;sessionId:string|null;ended:boolean;
 register(role:SessionRole,bridge:Bridge):()=>void;activate(role:SessionRole):void;
 change(role:SessionRole,text:string):void;edit(role:SessionRole,edit:Edit):void;cancelEdit(role:SessionRole):void;applyEdit(role:SessionRole):void;
 send(role:SessionRole):void;retry(role:SessionRole):void;rendered(role:SessionRole,messageId:string):void;
}
export const TextConversationContext=createContext<TextConversation|null>(null);
export function useTextParticipant(role:SessionRole){const context=useContext(TextConversationContext);return context?{context,entry:context.entries[role],activate:()=>context.activate(role),edit:(edit:Edit)=>context.edit(role,edit)}:null;}
export function useTextBridge(role:SessionRole,pause:()=>void){const context=useContext(TextConversationContext),latest=useRef(pause);latest.current=pause;useEffect(()=>context?.register(role,{pause:()=>latest.current()}),[context?.register,role]);}
/** Private text buffers and existing authenticated turn transport; never provider envelopes. */
export function useTextConversation(ownerKey:string|undefined,run:SigningPreparationRun|undefined,channels:SessionChannels,sessionId:string|null,ended:boolean,ensureSession:(signal:AbortSignal)=>Promise<{sessionId:string}>,onComplete:(e:DeliveryEvidence)=>void,onEvent?:(e:PreparationEvent)=>void):TextConversation {
 const [entries,setEntries]=useState(initial),[localSession,setLocalSession]=useState<string|null>(null),current=useRef(entries);current.current=entries;
 const bridges=useRef(new Map<SessionRole,Bridge>()),pending=useRef(new Map<SessionRole,SigningDelivery>()),abort=useRef(new AbortController()),sessionPromise=useRef<Promise<string>|null>(null),epoch=useRef(0),latest=useRef({run,sessionId,ended,ensureSession,onComplete,onEvent});latest.current={run,sessionId,ended,ensureSession,onComplete,onEvent};
 const update=(role:SessionRole,patch:Partial<Entry>)=>{const next={...current.current,[role]:{...current.current[role],...patch}};current.current=next;setEntries(next);};
 useEffect(()=>{epoch.current++;abort.current.abort();abort.current=new AbortController();for(const c of pending.current.values())c.dispose();pending.current.clear();sessionPromise.current=null;setLocalSession(null);const next=initial();current.current=next;setEntries(next);return()=>{epoch.current++;abort.current.abort();for(const c of pending.current.values())c.dispose();pending.current.clear();};},[ownerKey]);
 useEffect(()=>{if(ended){abort.current.abort();for(const c of pending.current.values())c.dispose();pending.current.clear();const next=initial();current.current=next;setEntries(next);}},[ended]);
 const register=useRef((role:SessionRole,bridge:Bridge)=>{bridges.current.set(role,bridge);return()=>{if(bridges.current.get(role)===bridge)bridges.current.delete(role);};}).current;
 const activate=(role:SessionRole)=>{if(!latest.current.ended)bridges.current.get(role)?.pause();};
 const send=async(role:SessionRole)=>{
  const entry=current.current[role],text=entry.text.trim(),r=latest.current.run;
  if(!r||latest.current.ended||!text||text.length>2000||entry.edit?.apply&&!entry.edit.reviewed||['provisioning','sending','accepted','failed'].includes(entry.state.phase)||pending.current.has(role))return;
  const ticket=epoch.current;activate(role);update(role,{state:{...emptyDelivery(),phase:'provisioning'}});
  try{
   const existing=latest.current.sessionId??localSession;
   if(!sessionPromise.current)sessionPromise.current=existing&&channels.ready(existing)?Promise.resolve(existing):latest.current.ensureSession(abort.current.signal).then(v=>v.sessionId).catch(e=>{sessionPromise.current=null;throw e;});
   const id=await sessionPromise.current;if(ticket!==epoch.current||abort.current.signal.aborted||latest.current.ended)return;setLocalSession(id);
   const attempt=localRunId(),source=entry.edit?.original??text;
   const draft=speechDraft(r.runId,attempt,'USER_TYPED',source),reviewed=entry.edit?correctSpeech(draft,text,'TYPE_INSTEAD',null):draft;
   const controller=new SigningDelivery({...r,context:'authenticated',sessionId:id},channels,state=>{if(ticket===epoch.current)update(role,{state});},e=>{
    if(ticket!==epoch.current)return;
    entry.edit?.commit?.(text);if(current.current[role].text.trim()===text)update(role,{text:'',edit:undefined,previous:undefined,previousEdit:undefined});
    latest.current.onEvent?.({runId:r.runId,phase:'text-delivered',attemptId:attempt,resourceMs:null,presentationMs:0,at:Date.now(),recognitionMode:'USER_TYPED',senderRole:role});
    if(role===(r.scenario==='speaking'?'hearing':'deaf'))latest.current.onComplete({...e,senderRole:role,...(entry.edit?{correction:{method:'TYPE_INSTEAD',scope:'whole',revision:1,replacementAttemptId:null}}:{})});
   },role);
   pending.current.set(role,controller);controller.sendSpeech(approveSpeech(reviewed));
  }catch{if(ticket===epoch.current)update(role,{state:{...emptyDelivery(),phase:'failed',error:'Your typed message is private. Check the connection and retry.'}});}
 };
 return {entries,sessionId:sessionId??localSession,ended,register,activate,
  change:(role,text)=>{if(ended)return;const entry=current.current[role];if(entry.state.phase==='failed'&&entry.text!==text){pending.current.get(role)?.dispose();pending.current.delete(role);update(role,{text:text.slice(0,2000),state:emptyDelivery(),...(entry.edit?.apply?{edit:{...entry.edit,reviewed:false}}:{})});}else update(role,{text:text.slice(0,2000),...(entry.edit?.apply?{edit:{...entry.edit,reviewed:false}}:{})});},
  edit:(role,edit)=>{if(edit.apply){const old=pending.current.get(role);if(old&&['failed','delivered'].includes(old.snapshot().phase)){old.dispose();pending.current.delete(role);}}const shell=document.querySelector(`[data-text-role="${role}"]`)?.closest('.participant-shell');const target=shell?.querySelector<HTMLElement>('.repair-review__target')??shell?.querySelector<HTMLElement>('.signing-camera__controls button')??document.activeElement as HTMLElement;activate(role);update(role,{previous:current.current[role].text,previousEdit:edit.apply?current.current[role].edit:undefined,text:edit.original,edit:{...edit,returnFocus:target},...(edit.apply?{state:emptyDelivery()}:{})});requestAnimationFrame(()=>{const field=document.querySelector<HTMLTextAreaElement>(`[data-text-role="${role}"] textarea`);field?.focus();if(edit.selection&&(!edit.apply||current.current[role].text===edit.original))field?.setSelectionRange(edit.selection.start,edit.selection.end);});},
  cancelEdit:role=>{const e=current.current[role];if(e.edit){update(role,{text:e.previous??'',edit:e.previousEdit,previous:undefined,previousEdit:undefined});requestAnimationFrame(()=>{if(e.edit?.returnFocus?.isConnected)e.edit.returnFocus.focus({preventScroll:true});});}},
  applyEdit:role=>{const entry=current.current[role],text=entry.text.trim();if(ended||!text||text.length>2000||!entry.edit?.apply||entry.edit.reviewed||['provisioning','sending','accepted'].includes(entry.state.phase))return;entry.edit.apply(text);update(role,{edit:{...entry.edit,reviewed:true},previousEdit:undefined});},
  send:role=>{const c=pending.current.get(role);if(c?.snapshot().phase==='delivered'){c.dispose();pending.current.delete(role);}void send(role);},
  retry:role=>{const c=pending.current.get(role);if(c)c.retry();else{update(role,{state:emptyDelivery()});void send(role);}},
  rendered:(role,id)=>pending.current.get(role==='deaf'?'hearing':'deaf')?.acknowledge(id)};
}

export function useTypedIncoming(role:SessionRole){const activity=useContext(ActivityContext)?.value[role==='deaf'?'hearing':'deaf'];const context=useContext(TextConversationContext),history=useContext(ConversationHistoryContext),received=context?.entries[role==='deaf'?'hearing':'deaf'].state.received;const latest=[...history].reverse().find(m=>m.sender!==role);return !activity?.activity&&received&&latest?.messageId===received.messageId?{...received,confirmed:context?.entries[role==='deaf'?'hearing':'deaf'].state.phase==='delivered'}:null;}
