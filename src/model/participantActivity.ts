export type ParticipantActivity='Signing'|'Speaking'|'Typing'|'Interpreting'|'Reviewing';
export type ActivityRole='deaf'|'hearing';
export const ACTIVITY_LEASE_MS=7000;
export interface ActivityCommand {type:'activity';activity:ParticipantActivity|null;activityId:string;sequence:number}
export interface PeerActivity extends Omit<ActivityCommand,'type'> {type:'peer_activity';role:ActivityRole;expiresAt:number}
const labels=new Set(['Signing','Speaking','Typing','Interpreting','Reviewing']);
export function validActivityCommand(value:Record<string,unknown>,role:ActivityRole):value is Record<string,unknown>&ActivityCommand{
 return Object.keys(value).every(k=>['type','activity','activityId','sequence'].includes(k))&&value.type==='activity'&&
 (value.activity===null||typeof value.activity==='string'&&labels.has(value.activity)&&!(value.activity==='Signing'&&role!=='deaf')&&!(value.activity==='Speaking'&&role!=='hearing'))&&
 typeof value.activityId==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value.activityId)&&Number.isSafeInteger(value.sequence)&&Number(value.sequence)>0;
}
/** Transient metadata only; never stores draft text or renews session expiry. */
export class ActivityGate{
 private latest=new Map<ActivityRole,ActivityCommand>();private closed=new Set<string>();
 accept(role:ActivityRole,command:ActivityCommand,now:number):PeerActivity|null{
  const prior=this.latest.get(role);
  if(prior&&command.sequence<=prior.sequence||command.activity!==null&&this.closed.has(role+':'+command.activityId))return null;
  this.latest.set(role,command);return {...command,type:'peer_activity',role,expiresAt:now+ACTIVITY_LEASE_MS};
 }
 clear(role:ActivityRole,now:number,complete=false):PeerActivity|null{
  const prior=this.latest.get(role);if(!prior)return null;if(complete)this.closed.add(role+':'+prior.activityId);
  this.latest.set(role,{...prior,activity:null});return {...prior,type:'peer_activity',activity:null,role,expiresAt:now};
 }
 reset(role:ActivityRole){this.latest.delete(role);}
}
