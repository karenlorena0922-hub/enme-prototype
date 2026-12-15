import {useEffect,useRef,useState} from 'react';
import {BrowserSpeechRecognition,type RecognitionSnapshot} from '../speech/BrowserSpeechRecognition';
import {speechDraft,correctSpeech,approveSpeech,SPEAKING_FIXTURE,type SpeechDraft} from '../model/speakingDraft';
import {injectControlledSpeechError,CONTROLLED_ERROR_POLICY} from '../model/controlledSpeechError';
import {localRunId} from './hybridInvitation';
import type {SigningPreparationRun,PreparationEvent} from './preparationContract';
import type {SpeakingDeliveryPort} from './speakingDeliveryContext';

export function useSpeakingConversation(run:SigningPreparationRun,delivery:SpeakingDeliveryPort,onEvent:(event:PreparationEvent)=>void){
 const [composerCommitted,setComposerCommitted]=useState(false);
 const [preservedCapture,setPreservedCapture]=useState<RecognitionSnapshot|null>(null);
 const [capture,setCapture]=useState<RecognitionSnapshot>({phase:'idle',finalText:'',interimText:'',audioActive:false,speechActive:false,error:null}),[draft,setDraft]=useState<SpeechDraft|null>(null),[sheet,setSheet]=useState<'permission'|'methods'|'type'|'repeat'|'edit'|null>(null),[replacement,setReplacement]=useState(''),[error,setError]=useState('');
 const consented=useRef(false),injectionClosed=useRef(false),engine=useRef<BrowserSpeechRecognition|null>(null),current=useRef(draft),scope=useRef({attemptId:'',purpose:'message' as 'message'|'repeat',base:null as SpeechDraft|null,repairing:false}),saved=useRef<SpeechDraft|null>(null),sequence=useRef(0),events=useRef(onEvent),mode=run.speechMode??'REAL';events.current=onEvent;current.current=draft;
 const controlled=mode==='REAL'&&run.speechErrorInjection===true;
 const speechCondition=controlled?'REAL_CONTROLLED_ERROR' as const:mode==='MOCK'?'MOCK_SCRIPTED' as const:'REAL_BROWSER' as const;
 const checkpoint=(phase:PreparationEvent['phase'],recovery?:string,method?:SpeechDraft['method'])=>events.current({runId:run.runId,phase,attemptId:scope.current.attemptId||'speech-'+(++sequence.current),resourceMs:null,presentationMs:0,at:Date.now(),recognitionMode:mode,speechCondition,speechCorrection:method,recovery});
 const research=(phase:PreparationEvent['phase'],method?:SpeechDraft['method'],recovery?:string)=>events.current({runId:run.runId,phase,attemptId:'speech-research-'+(++sequence.current),resourceMs:null,presentationMs:0,at:Date.now(),recognitionMode:mode,speechCondition,speechCorrection:method,recovery,...(phase.startsWith('speech-controlled-')?{injectionPolicy:CONTROLLED_ERROR_POLICY}:{})});
 const markCorrection=(method:SpeechDraft['method'])=>{if(controlled)injectionClosed.current=true;research('speech-correction-started',method);};
 useEffect(()=>{
  const adapter=new BrowserSpeechRecognition(state=>{
   setCapture(state);
   if(['requesting','listening','finalizing','review','error','cancelled'].includes(state.phase))checkpoint(('speech-'+state.phase) as PreparationEvent['phase'],state.error??undefined);
   if(state.phase!=='review')return;
   if(scope.current.purpose==='repeat'){setReplacement(state.finalText);return;}
   const base=scope.current.base;
   let next=base?.controlledError&&base.method==='NONE'&&base.target?Object.freeze({...base,text:state.finalText,attemptId:scope.current.attemptId}):base&&(base.mode!=='REAL'||base.method!=='NONE')?correctSpeech(base,state.finalText,base.method==='NONE'?'EDIT':base.method,null):speechDraft(run.runId,scope.current.attemptId,'REAL',state.finalText);
   if(controlled&&!injectionClosed.current){
    const injected=injectControlledSpeechError(next);
    if(!injected){setDraft(base);setCapture({...state,phase:'error',error:'controlled-no-eligible-word'});research('speech-controlled-error-unavailable',undefined,'NO_ELIGIBLE_WORD');return;}
    injectionClosed.current=true;next=injected;research('speech-controlled-error-injected');
   }
   setDraft(next);
   if(scope.current.repairing)research('speech-corrected','REPEAT','FULL_MESSAGE_RECOGNIZED');
  });engine.current=adapter;
  const hide=()=>{adapter.cancel();setSheet(null);};const visibility=()=>{if(document.visibilityState==='hidden')hide();};document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',hide);
  return()=>{adapter.dispose();engine.current=null;document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hide);};
 },[run.runId]);
 const begin=(purpose:'message'|'repeat'='message',restart=false)=>{
  if(!consented.current){setSheet('permission');return;}
  const previous=engine.current?.snapshot(),base=current.current,prefix=mode==='REAL'&&purpose==='message'&&!restart?(base&&(base.controlledError||base.method!=='NONE'||base.mode!=='REAL')?base.text:(scope.current.purpose==='message'?previous?.finalText:'')||base?.text||preservedCapture?.finalText||''):'';
  const repairing=controlled&&injectionClosed.current&&purpose==='message'&&restart;
  if(repairing)markCorrection('REPEAT');
  setComposerCommitted(false);setPreservedCapture(null);delivery.audio.stop();scope.current={attemptId:localRunId(),purpose,base:prefix?base:null,repairing};saved.current=current.current;setError('');setReplacement('');
  if(mode==='MOCK'){const text=purpose==='repeat'?'want':SPEAKING_FIXTURE;setCapture({phase:'review',finalText:text,interimText:'',audioActive:false,speechActive:false,error:null});if(purpose==='repeat')setReplacement(text);else setDraft(speechDraft(run.runId,scope.current.attemptId,'MOCK',text));checkpoint('speech-review');return;}
  if(restart)engine.current?.restart();else engine.current?.start(prefix);
 };
 const allow=()=>{consented.current=true;setSheet(null);begin();};
 const cancelCapture=()=>{engine.current?.cancel();if(saved.current)setDraft(saved.current);};
 const close=()=>{if(sheet==='repeat'){engine.current?.cancel();if(current.current)setCapture(value=>({...value,phase:'review',error:null,interimText:'',audioActive:false,speechActive:false}));}setSheet(null);setReplacement('');setError('');};
 const type=()=>{markCorrection('TYPE_INSTEAD');setReplacement('');setError('');setSheet('type');};
 const edit=()=>{markCorrection('EDIT');setReplacement(current.current?.text??'');setError('');setSheet('edit');};
 const repeat=()=>{markCorrection('REPEAT');setSheet('repeat');begin('repeat');};
 const apply=()=>{try{setComposerCommitted(false);const m=current.current;if(!replacement.trim())throw Error('Enter or repeat the intended word or message.');if(m)setDraft(correctSpeech(m,replacement,sheet==='repeat'?'REPEAT':sheet==='edit'?'EDIT':'TYPE_INSTEAD',sheet==='edit'?null:m.target));else setDraft(speechDraft(run.runId,localRunId(),'USER_TYPED',replacement));setCapture(value=>({...value,phase:'review',error:null,audioActive:false,speechActive:false,interimText:''}));research('speech-corrected',sheet==='repeat'?'REPEAT':sheet==='edit'?'EDIT':'TYPE_INSTEAD');close();}catch(e){setError((e as Error).message);}};
 const switchToTyping=()=>{const latest=mode==='REAL'?engine.current?.snapshot()??capture:capture;if(['requesting','listening','finalizing'].includes(latest.phase)){setPreservedCapture(latest);engine.current?.cancel();}if(sheet)setSheet(null);};
 const commitTyped=(text:string,method:SpeechDraft['method']='TYPE_INSTEAD')=>{setComposerCommitted(true);const base=current.current,next=speechDraft(run.runId,localRunId(),'USER_TYPED',text);setDraft(base?.controlledError?Object.freeze({...next,original:base.original,controlledError:base.controlledError,method}):next);setPreservedCapture(null);setCapture(value=>({...value,phase:'review',finalText:'',interimText:'',audioActive:false,speechActive:false,error:null}));research('speech-corrected',method);};
 const active=['requesting','listening','finalizing'].includes(capture.phase);
 const restart=()=>{current.current=null;setDraft(null);saved.current=null;begin('message',true);};
 const send=()=>{if(composerCommitted||!current.current||capture.phase!=='review'||active||sheet||delivery.state.phase!=='idle')return;delivery.send(approveSpeech(current.current));};
 return {capture,controlled,composerCommitted,preservedCapture,switchToTyping,commitTyped,markCorrection,draft,sheet,setSheet,replacement,setReplacement,error,mode,active,begin,restart,allow,cancelCapture,close,type,edit,repeat,apply,send,stop:()=>engine.current?.stop()};
}
export type SpeakingConversationController=ReturnType<typeof useSpeakingConversation>;