import {createMockFinalResult,createMockSignAgainResult,MOCK_PROVIDER_ID} from './mockProvider';
import {MOCK_FIXTURES,type MockFixture} from '../model/fixtures';
import {acceptProviderResult} from './providerAdapter';
import type {AttemptScope,ProviderResult} from './providerResult';

export type InterpretationMode='MOCK'|'REAL';
/** Diagnostic GENERATED is not a product REAL authorization. No diagnostic endpoint is exposed. */
export const REAL_INTEGRATION={available:true as const,reason:'Experimental Uni-Sign runs on this laptop only. A running trusted local adapter, authenticated capture session and separate processing consent are required. Results may be incorrect.'};
export interface InterpretationOutcome {result:ProviderResult;adapterMs:number;presentationMs:number}
export interface ScriptedCaptureRequest {fixtureId:MockFixture['id'];signAgain?:boolean}
export async function interpretSigning(mode:InterpretationMode,scope:AttemptScope,signal:AbortSignal,request:ScriptedCaptureRequest={fixtureId:'clean'}):Promise<InterpretationOutcome>{
  if(signal.aborted)throw new DOMException('Cancelled','AbortError');
  if(mode==='REAL')throw new Error('REAL_ADAPTER_UNAVAILABLE');
  const started=performance.now();
  const fixture=MOCK_FIXTURES[request.fixtureId];
  const result=request.signAgain?createMockSignAgainResult(scope,fixture,{text:fixture.repeatedPhrase,scope:fixture.repeatedScope}):acceptProviderResult({providerId:MOCK_PROVIDER_ID,mode:'MOCK'},{scope,input:{fixtureId:fixture.id}},createMockFinalResult(scope,fixture));
  const adapterMs=performance.now()-started,presentationStart=performance.now();
  // Disclosed fixture presentation only. A validated MOCK result already exists; this never proves REAL success.
  await new Promise<void>((resolve,reject)=>{const aborted=()=>{clearTimeout(timer);reject(new DOMException('Cancelled','AbortError'));};const timer=setTimeout(()=>{signal.removeEventListener('abort',aborted);resolve();},1200);signal.addEventListener('abort',aborted,{once:true});});
  return {result,adapterMs,presentationMs:performance.now()-presentationStart};
}
