export type SpeechMode='REAL'|'MOCK'|'USER_TYPED';
export type SpeechCorrection='NONE'|'TYPE_INSTEAD'|'REPEAT'|'EDIT';
export interface SpeechDraft {readonly runId:string;readonly attemptId:string;readonly mode:SpeechMode;readonly original:string;readonly text:string;readonly method:SpeechCorrection;readonly revision:number;readonly target:{start:number;end:number}|null;readonly controlledError?:Readonly<{kind:'CONTROLLED_RECOGNITION_ERROR';policy:string}>}
export interface ApprovedSpeech extends SpeechDraft {readonly approvedAt:number}
const approved=new WeakSet<ApprovedSpeech>();
export const SPEAKING_FIXTURE='Just to confirm: you word a medium cappuccino with oat milk. Would you like anything else?';
export function speechDraft(runId:string,attemptId:string,mode:SpeechMode,text:string):SpeechDraft {
 const original=text.trim();if(!runId||!attemptId||!original||original.length>2000)throw Error('Invalid speech draft');
 const start=mode==='MOCK'?original.indexOf('word'):-1;
 return Object.freeze({runId,attemptId,mode,original,text:original,method:'NONE',revision:0,target:start<0?null:Object.freeze({start,end:start+4})});
}
export function correctSpeech(draft:SpeechDraft,text:string,method:SpeechCorrection,target=draft.target):SpeechDraft {
 const replacement=text.trim();if(!replacement)throw Error('Enter the intended word or message.');
 if(target&&(target.start<0||target.end>draft.text.length||target.start>=target.end))throw Error('The selected segment changed.');
 const full=target?draft.text.slice(0,target.start)+replacement+draft.text.slice(target.end):replacement;
 if(full.length>2000)throw Error('Keep the message under 2,000 characters.');
 return Object.freeze({...draft,text:full,method,revision:draft.revision+1,target:null});
}
/** Minted by the full-message Send gesture; not recoverable from serialized research records. */
export function approveSpeech(draft:SpeechDraft):ApprovedSpeech {if(!draft.text.trim())throw Error('Review a complete message first.');const value=Object.freeze({...draft,approvedAt:Date.now()});approved.add(value);return value;}
export function validateSpeechApproval(value:ApprovedSpeech,runId:string){if(!approved.has(value)||value.runId!==runId||!value.text.trim()||value.text.length>2000)throw Error('Current full-message approval required');}
