import type {ScenarioResult} from './useScenarioTask';

/** Metadata only. Never export spoken words, substitutions, offsets or draft text. */
export function speechResearchSummary(result:ScenarioResult){
 if(!result.speechCondition)return {speechCondition:'not-recorded',controlledErrorInjections:'not-recorded',controlledErrorUnavailable:'not-recorded',correctionAttempts:'not-recorded',correctionRecoveryOutcome:'not-recorded',genuineRecognitionErrors:'not-recorded'};
 const events=result.preparationEvents;
 const injections=events.filter(e=>e.phase==='speech-controlled-error-injected').length;
 const corrected=events.some(e=>e.phase==='speech-corrected');
 const received=result.delivery?.acknowledgment==='recipient-receipt';
 return {speechCondition:result.speechCondition,controlledErrorInjections:injections,
  controlledErrorUnavailable:events.filter(e=>e.phase==='speech-controlled-error-unavailable').length,
  correctionAttempts:events.filter(e=>e.phase==='speech-correction-started').length,
  correctionRecoveryOutcome:received?(result.speechCondition==='REAL_CONTROLLED_ERROR'&&!injections?'received-without-injection':corrected?'correction-applied-and-received':injections?'received-without-applied-correction':'received'):result.outcome==='cancelled'?'cancelled-before-receipt':'not-completed',
  genuineRecognitionErrors:events.filter(e=>e.phase==='speech-error').length};
}
