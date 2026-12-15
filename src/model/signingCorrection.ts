import {initialModel,reduceUi,type UiModel} from './stateMachine';
import {MOCK_FIXTURES} from './fixtures';
import {beginReview,assertScope,validateProviderResult,type ProviderResult} from '../interpretation/providerResult';
import {isTrustedUniSignResult} from '../interpretation/trustedUniSign';

export type RepairMethod='TYPE_INSTEAD'|'SIGN_AGAIN'|'ACCEPT_ORIGINAL';
export interface ReviewedCorrection {readonly runId:string;readonly resultId:string;readonly attemptId:string;readonly text:string;readonly revision:number;readonly method:RepairMethod;readonly scope:'segment'|'whole'|null;readonly replacementAttemptId:string|null}
const approved=new WeakSet<ReviewedCorrection>();

/** Reuse the approved R2 reducer and immutable E10 result, with real capture attempt bindings. */
export function startCorrectionReview(result:ProviderResult):UiModel {
  validateProviderResult(result);
  if(result.status==='REAL'&&isTrustedUniSignResult(result)&&result.phase==='final')return {...initialModel('clean',Number(result.turnId)),mode:'rgb',screen:'D2H-10',activeScope:result,activeSource:result.source,providerResult:result,originalInterpretation:result.originalPrediction,draft:result.originalPrediction,reviewedRevision:0,reviewReason:'composed',status:'Review the complete experimental interpretation.'};
  if(result.status==='MOCK'&&['clean','follow-up-1','follow-up-2'].includes(result.fixtureId))return {...initialModel('clean',Number(result.turnId)),screen:'D2H-10',activeScope:result,activeSource:result.source,providerResult:beginReview(result).result,originalInterpretation:result.originalPrediction,draft:result.originalPrediction,reviewedRevision:0,reviewReason:'composed'};
  if(result.status!=='MOCK'||!['repair','repair-whole'].includes(result.fixtureId))throw Error('Current repair fixture required');
  const model=initialModel(result.fixtureId as 'repair'|'repair-whole',Number(result.turnId));
  return reduceUi(reduceUi(model,{type:'START_CAPTURE',scope:result,source:result.source}),{type:'PROVIDER_FINAL',result,binding:result,ingress:'LOCAL_MOCK'});
}
export function proposedRepeat(model:UiModel,result:ProviderResult):UiModel {
  if(!model.activeScope)return model;
  assertScope(result,{...model.activeScope,attemptId:result.attemptId});
  const fixture=MOCK_FIXTURES[model.fixtureId];
  const started=reduceUi(model,{type:'START_RESIGN',binding:result,source:result.source});
  return reduceUi(started,{type:'MOCK_RESIGN_RESULT',binding:result,result,scope:fixture.repeatedScope});
}
/** Called only on the visible full-message Send gesture. Uncertainty is not an authorization gate. */
export function approveCorrection(runId:string,model:UiModel,method:RepairMethod,scope:'segment'|'whole'|null):ReviewedCorrection {
  if(!['D2H-05','D2H-10'].includes(model.screen)||!model.providerResult||!model.draft.trim()||model.sending||model.ended||model.editOpen||model.resigning||model.screen==='D2H-10'&&model.reviewedRevision!==model.revision)throw Error('Full current review required');
  const original=beginReview(model.providerResult).result;
  if(!((original.status==='MOCK')||(original.status==='REAL'&&isTrustedUniSignResult(model.providerResult)))||original.phase!=='final'||model.originalInterpretation!==original.originalPrediction)throw Error('Original changed');
  const value:ReviewedCorrection=Object.freeze({runId,resultId:original.resultId,attemptId:original.attemptId,text:model.draft,revision:model.revision,method,scope,replacementAttemptId:method==='SIGN_AGAIN'?model.resignProviderResult?.attemptId??null:null});
  if(method==='SIGN_AGAIN'&&!value.replacementAttemptId)throw Error('Separate correction attempt required');
  approved.add(value);return value;
}
export function validateCorrectionApproval(value:ReviewedCorrection,result:ProviderResult,runId:string):void {
  if(!approved.has(value)||value.runId!==runId||value.resultId!==result.resultId||value.attemptId!==result.attemptId||!value.text.trim())throw Error('Current explicit correction approval required');
}
