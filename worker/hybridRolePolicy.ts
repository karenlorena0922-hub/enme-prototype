import { expirationReason } from './sessionLogic';

export interface HybridGrantBinding {
  sessionId:string; hybridRunId?:string|null; redeemedAt:number|null; hybridRedemption?:boolean;
  hybridGrantRequestId?:string|null; createdAt:number; lastActivityAt:number;
}
export interface HybridGrantRequest { sessionId:string; runId:string; activationId:string }
export const validRunId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(value);

/** Deny by default; a replay can recover the same capability but never mint a second one. */
export function hybridGrantDecision(record:HybridGrantBinding|null,request:HybridGrantRequest,authenticated:boolean,now:number) {
  if(!record)return 'session_ended';
  if(!authenticated)return 'forbidden_role';
  if(expirationReason(record.createdAt,record.lastActivityAt,now))return 'session_expired';
  if(record.sessionId!==request.sessionId)return 'invalid_activation';
  if(!record.hybridRunId||record.hybridRunId!==request.runId)return 'stale_run';
  if(record.redeemedAt===null||record.hybridRedemption!==true)return 'invitation_not_validated';
  if(record.hybridGrantRequestId)return record.hybridGrantRequestId===request.activationId?'replay':'role_already_granted';
  return 'grant';
}
