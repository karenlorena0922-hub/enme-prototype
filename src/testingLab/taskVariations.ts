import type {ScenarioId} from './scenarios';
export type TaskVariation='connection'|'signing-correct'|'signing-correction'|'speaking-correct'|'speaking-correction';
export function taskVariation(scenario:ScenarioId,speaking:TaskVariation='speaking-correct'):TaskVariation{return scenario==='signing'?'signing-correct':scenario==='speaking'?speaking:scenario;}
export function nextParticipantId(results:ReadonlyArray<{participantId:string}>){const used=new Set(results.map(r=>r.participantId.trim().toUpperCase()));let n=1;while(used.has('P'+String(n).padStart(2,'0')))n++;return 'P'+String(n).padStart(2,'0');}
