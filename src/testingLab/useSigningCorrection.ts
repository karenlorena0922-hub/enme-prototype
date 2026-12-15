import {appliedCorrectionSpan,type CorrectedSpan} from './correctionFeedback';
import {useTextParticipant} from './textConversation';
import {useEffect,useRef,useState} from 'react';
import {reduceUi,resignPreview,type UiModel} from '../model/stateMachine';
import {approveCorrection,proposedRepeat,startCorrectionReview,type RepairMethod} from '../model/signingCorrection';
import type {SigningPreparationRun,PreparationEvent} from './preparationContract';
import type {useSigningCapture} from './useSigningCapture';
import type {SigningDeliveryPort} from './deliveryContext';

export function useSigningCorrection(run:SigningPreparationRun,workflow:ReturnType<typeof useSigningCapture>,delivery:SigningDeliveryPort|null,live:boolean,onEvent:(event:PreparationEvent)=>void){
  const composer=useTextParticipant('deaf'),committedRollback=useRef(false);
  const real=run.interpretationMode==='REAL',enabled=true,dedicatedReview=run.scenario==='signing-correction'||real;
  const [model,setModel]=useState<UiModel|null>(null),current=useRef<UiModel|null>(null),rollback=useRef<UiModel|null>(null),seen=useRef(''),sequence=useRef(0);
  const feedbackEnabled=run.scenario==='signing-correction';
  const [feedback,setFeedback]=useState<{revision:number;span:CorrectedSpan|null}|null>(null);
  const recordFeedback=(before:UiModel,next:UiModel,resolved:'segment'|'whole'|null)=>{setFeedback(feedbackEnabled&&next.screen==='D2H-10'&&before.draft!==next.draft?{revision:next.revision,span:appliedCorrectionSpan(before,next.draft,resolved)}:null);};
  const [composerCommitted,setComposerCommitted]=useState(false);
  const [sheet,setSheet]=useState<'methods'|'type'|null>(null),[repeating,setRepeating]=useState(false),[method,setMethod]=useState<RepairMethod>('ACCEPT_ORIGINAL'),[scope,setScope]=useState<'segment'|'whole'|null>(null);
  const update=(m:UiModel)=>{current.current=m;setModel(m);};
  const event=(phase:PreparationEvent['phase'],correctionMethod?:RepairMethod,recovery?:string)=>onEvent({runId:run.runId,phase,attemptId:'repair-'+(++sequence.current),resourceMs:null,presentationMs:0,at:Date.now(),interpretationMode:real?'REAL':'MOCK',correctionMethod,correctionScope:scope??undefined,recovery});
  useEffect(()=>{current.current=null;rollback.current=null;seen.current='';committedRollback.current=false;setModel(null);setSheet(null);setRepeating(false);setMethod('ACCEPT_ORIGINAL');setScope(null);setComposerCommitted(false);setFeedback(null);},[run.runId]);
  useEffect(()=>{if(feedbackEnabled&&composer?.entry.edit?.apply&&!composer.entry.edit.reviewed)setFeedback(null);},[composer?.entry.edit?.reviewed,composer?.entry.text,run.runId]);
  useEffect(()=>{
    const result=workflow.state.result;
    if(!enabled||workflow.state.phase!=='complete'||!result||seen.current===result.resultId)return;
    seen.current=result.resultId;
    try{if(!current.current||!repeating&&current.current.providerResult?.attemptId!==result.attemptId){setMethod('ACCEPT_ORIGINAL');setScope(null);setComposerCommitted(false);update(startCorrectionReview(result));event('correction-review');}
      else if(repeating){const next=real&&result.status==='REAL'?{...current.current,resignProviderResult:result,resignCandidate:result.originalPrediction,resignScope:'whole' as const}:proposedRepeat(current.current,result);update(next);event(next.resignCandidate?'correction-proposal':'correction-recovery','SIGN_AGAIN',next.resignCandidate?undefined:'unusable-repeat');}}
    catch{event('correction-recovery','SIGN_AGAIN','stale-or-invalid-result');}
  },[enabled,workflow.state.result,workflow.state.phase,repeating]);
  useEffect(()=>{if(enabled&&repeating&&['unable','cancelled'].includes(workflow.state.phase))event('correction-recovery','SIGN_AGAIN',workflow.state.reason??workflow.state.phase);},[enabled,repeating,workflow.state.phase]);
  const dismiss=()=>{if(sheet){if(rollback.current)update(rollback.current);event('correction-recovery',undefined,'sheet-dismissed');setSheet(null);}};
  const accept=()=>{if(!current.current)return;update(reduceUi(current.current,{type:'ACCEPT_UNCERTAIN'}));setMethod('ACCEPT_ORIGINAL');setScope(null);setSheet(null);event('correction-accepted','ACCEPT_ORIGINAL');};
  const openMethods=()=>{if(!current.current||delivery?.state.phase!=='idle'&&!(feedbackEnabled&&composer?.entry.edit?.apply&&['idle','failed'].includes(composer.entry.state.phase)))return;rollback.current=current.current;setFeedback(null);setSheet('methods');event('correction-methods');};
  const type=()=>{if(!current.current)return;setFeedback(null);if(composer){const original=current.current;dismiss();composer.edit({original:original.draft,selection:original.uncertainSpan??undefined,commit:applyComposerCorrection,...(feedbackEnabled?{apply:reviewComposerCorrection}:{})});if(feedbackEnabled)event('correction-method','TYPE_INSTEAD');return;}if(!repeating&&!sheet)rollback.current=current.current;let m=current.current;if(!real&&!m.uncertainSpan){update(reduceUi(m,{type:'OPEN_EDIT'}));setSheet('type');event('correction-method','TYPE_INSTEAD');return;}if(m.screen==='D2H-05')m=reduceUi(m,{type:'CORRECT_UNCERTAIN'});if(m.screen==='D2H-07')m=reduceUi(m,{type:'BACK_TO_CORRECTION'});update(reduceUi(m,{type:'TYPE_CORRECTION'}));setSheet('type');event('correction-method','TYPE_INSTEAD');};
  const cancelType=()=>{setRepeating(false);if(current.current){let m=reduceUi(current.current,{type:'BACK_TO_CORRECTION'});m=reduceUi(m,{type:'BACK_TO_UNCERTAINTY'});update(m);}dismiss();};
  const applyType=(text:string)=>{setComposerCommitted(false);if(!current.current)return;const next=real?{...current.current,screen:'D2H-10' as const,draft:text,revision:current.current.revision+1,reviewedRevision:current.current.revision+1,editOpen:false,corrected:true,reviewReason:'corrected' as const}:reduceUi(current.current,current.current.editOpen?{type:'SAVE_EDIT',text}:{type:'APPLY_SEGMENT_CORRECTION',text});recordFeedback(current.current,next,real||!rollback.current?.uncertainSpan?'whole':'segment');update(next);if(next.screen==='D2H-10'){setMethod('TYPE_INSTEAD');setScope(real||!rollback.current?.uncertainSpan?'whole':'segment');setRepeating(false);setSheet(null);event('correction-applied','TYPE_INSTEAD');}};
  const sign=()=>{
    if(!current.current||!live)return;setFeedback(null);committedRollback.current=composerCommitted;setComposerCommitted(false);
    if(!repeating)rollback.current=current.current;
    if(real){update({...current.current,screen:'D2H-07',resigning:true,resignCandidate:null,resignProviderResult:null});setRepeating(true);setSheet(null);setScope('whole');event('correction-method','SIGN_AGAIN');void workflow.start({fixtureId:'clean',signAgain:true});return;}
    let m=current.current;
    const full=!m.uncertainSpan||run.correctionFixture==='whole';
    if(m.screen==='D2H-10'){m={...m,screen:'D2H-05',uncertainSegment:m.draft,uncertainSpan:{start:0,end:m.draft.length}};}
    if(m.screen==='D2H-09'||m.screen==='D2H-07')m=reduceUi(m,{type:'BACK_TO_CORRECTION'});
    if(m.screen==='D2H-05')m=reduceUi(m,{type:'CORRECT_UNCERTAIN'});
    m=reduceUi(m,{type:'SIGN_CORRECTION'});m={...m,fixtureId:full?'repair-whole':'repair'};
    update(m);setRepeating(true);setSheet(null);event('correction-method','SIGN_AGAIN');
    workflow.start({fixtureId:full?'repair-whole':'repair',signAgain:true});
  };
  const cancelRepeat=()=>{setComposerCommitted(committedRollback.current);workflow.cancel();if(rollback.current)update(rollback.current);setRepeating(false);event('correction-recovery','SIGN_AGAIN','repeat-cancelled');};
  const applyRepeat=()=>{if(!current.current)return;const resolvedScope=current.current.resignScope;const next=real&&current.current.resignCandidate?{...current.current,screen:'D2H-10' as const,draft:current.current.resignCandidate,resigning:false,revision:current.current.revision+1,reviewedRevision:current.current.revision+1,corrected:true,reviewReason:'corrected' as const}:reduceUi(current.current,{type:'APPLY_RESIGN'});recordFeedback(current.current,next,resolvedScope);if(feedbackEnabled&&composer?.entry.edit?.apply)composer.context.cancelEdit('deaf');update(next);if(next.screen==='D2H-10'){setRepeating(false);setMethod('SIGN_AGAIN');setScope(resolvedScope);event('correction-applied','SIGN_AGAIN');}};
  const applyComposerCorrection=(text:string)=>{setComposerCommitted(true);const m=current.current;if(!m||!text.trim())return;if(feedbackEnabled&&m.draft===text.trim()&&m.reviewReason==='corrected')return;update({...m,screen:'D2H-10',draft:text.trim(),revision:m.revision+1,reviewedRevision:m.revision+1,editOpen:false,corrected:true,uncertainSpan:null,uncertainSegment:null,uncertaintyResolved:true,reviewReason:'corrected'});setMethod('TYPE_INSTEAD');setScope('whole');setRepeating(false);setSheet(null);event('correction-applied','TYPE_INSTEAD');};
  const reviewComposerCorrection=(text:string)=>{const before=current.current;if(!before||!text.trim())return;const next:UiModel={...before,screen:'D2H-10',draft:text.trim(),revision:before.revision+1,reviewedRevision:before.revision+1,editOpen:false,corrected:before.originalInterpretation!==text.trim(),uncertainSpan:null,uncertainSegment:null,uncertaintyResolved:true,reviewReason:'corrected'};recordFeedback(before,next,'segment');update(next);setComposerCommitted(false);setMethod('TYPE_INSTEAD');setScope('whole');setRepeating(false);setSheet(null);event('correction-applied','TYPE_INSTEAD');};
  const send=()=>{const m=current.current;if(!m?.providerResult||composerCommitted||sheet||repeating)return;if(feedbackEnabled&&composer?.entry.edit?.apply){if(!composer.entry.edit.reviewed||composer.entry.text.trim()!==m.draft||m.reviewedRevision!==m.revision)return;if(composer.entry.state.phase==='failed')composer.context.retry('deaf');else composer.context.send('deaf');return;}if(delivery?.state.phase!=='idle')return;const approval=approveCorrection(run.runId,m,method,scope);delivery.send(m.providerResult,approval);};
  const proposal=real?(repeating?model?.resignCandidate??null:null):model?.resignScope?resignPreview(model,model.resignScope):null;
  const editing=feedbackEnabled&&!!composer?.entry.edit?.apply&&!composer.entry.edit.reviewed;
  const typedReview=feedbackEnabled&&!!composer?.entry.edit?.apply;
  const typedPhase=feedbackEnabled&&composer?.entry.edit?.apply?composer.entry.state.phase:null;
  const typedSending=!!typedPhase&&['provisioning','sending','accepted'].includes(typedPhase);
  const appliedFeedback=feedbackEnabled&&feedback?.revision===model?.revision&&!sheet&&!repeating&&(delivery?.state.phase==='idle'||typedReview)&&(!composer||composer.entry.state.phase==='idle')&&!editing?feedback:null;
  return {feedbackEnabled,appliedFeedback,editing,typedReview,typedPhase,typedSending,typedError:composer?.entry.state.error,real,composerCommitted,enabled,dedicatedReview,model,sheet,repeating,method,scope,proposal,live,workflow,openMethods,type,cancelType,applyType,sign,cancelRepeat,applyRepeat,accept,dismiss,applyComposerCorrection,send};
}
export type SigningCorrection=ReturnType<typeof useSigningCorrection>;
