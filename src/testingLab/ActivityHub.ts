import {ACTIVITY_LEASE_MS,validActivityCommand,type ParticipantActivity,type ActivityRole,type PeerActivity} from '../model/participantActivity';
import type {SigningPreparationRun} from './preparationContract';
import {SessionChannels,type ChannelNotice} from './sessionChannels';
export type ActivitySnapshot={runId:string|null;deaf:PeerActivity|null;hearing:PeerActivity|null};
/** Scoped ephemeral activity; authenticated receivers update only from a server event. */
export class ActivityHub{
 private run:SigningPreparationRun|undefined;private sessionId:string|null=null;private sequence=0;private ended=false;
 private desired=new Map<ActivityRole,ParticipantActivity|null>();private timers=new Map<ActivityRole,ReturnType<typeof setTimeout>>();private completed=new Set<ActivityRole>();private textScopes=new Map<ActivityRole,string>();
 private receivedSequence=new Map<ActivityRole,number>();
 private value:ActivitySnapshot={runId:null,deaf:null,hearing:null};private unsubscribe:()=>void;
 constructor(private channels:SessionChannels,private changed:(value:ActivitySnapshot)=>void){this.unsubscribe=channels.listen(n=>this.notice(n));}
 configure(run:SigningPreparationRun|undefined,sessionId:string|null,ended:boolean){
  if(this.run?.runId===run?.runId&&this.sessionId===sessionId&&this.ended===ended)return;
  this.clear();this.run=run;this.sessionId=sessionId;this.ended=ended;this.value={runId:run?.runId??null,deaf:null,hearing:null};this.changed(this.value);
 }
 private show(role:ActivityRole,event:PeerActivity|null){
  clearTimeout(this.timers.get(role));this.timers.delete(role);
  this.value={...this.value,[role]:event?.activity?event:null};this.changed(this.value);
  if(event?.activity)this.timers.set(role,setTimeout(()=>this.show(role,null),Math.max(0,event.expiresAt-Date.now())));
 }
 report(runId:string,role:ActivityRole,activity:ParticipantActivity|null){
  if(this.ended||this.run?.runId!==runId||this.completed.has(role))return;
  this.desired.set(role,activity);this.emit(role,activity);
 }
 private emit(role:ActivityRole,activity:ParticipantActivity|null){
  const run=this.run;if(!run||this.ended)return;
  const command={type:'activity' as const,activity,activityId:(activity==='Typing'||activity===null?this.textScopes.get(role):undefined)??run.runId,sequence:++this.sequence};
  if(!validActivityCommand(command,role))return;
  if(this.sessionId){if(this.channels.ready(this.sessionId))this.channels.send(this.sessionId,role,command);else this.show(role,null);}
  else if(run.context==='simulated')this.show(role,{...command,type:'peer_activity',role,expiresAt:Date.now()+ACTIVITY_LEASE_MS});
 }
 refresh(){for(const [role,activity]of this.desired)if(activity&&!this.completed.has(role))this.emit(role,activity);}
 beginText(runId:string,role:ActivityRole){if(this.ended||this.run?.runId!==runId)return;const completed=this.completed.delete(role);if(completed||!this.textScopes.has(role))this.textScopes.set(role,runId+'-text-'+(++this.sequence));if(completed)this.report(runId,role,'Typing');}
 complete(runId:string,role:ActivityRole){if(this.run?.runId!==runId)return;this.completed.add(role);this.desired.delete(role);this.show(role,null);}
 private notice({sessionId,role,event}:ChannelNotice){
  if(this.ended||!this.run||sessionId!==this.sessionId)return;
  if(event?.type==='ended'){this.ended=true;this.clear();return;}
  if(!event||event.type==='peer_left'||event.type==='peer_joined'){if(!this.channels.ready(sessionId)||event?.type==='peer_left'||event?.type==='peer_joined'){this.show('deaf',null);this.show('hearing',null);}return;}
  // A reconnect also replays historical messages. Only the validated active delivery can complete this turn.
  if(event.type==='message'){this.show(role==='deaf'?'hearing':'deaf',null);return;}
  if(event.type!=='peer_activity'||event.role===role)return;
  const textScope=event.activityId.startsWith(this.run.runId+'-text-');if(event.activityId!==this.run.runId&&!textScope)return;
  if(!['deaf','hearing'].includes(event.role)||!Number.isFinite(event.expiresAt)||!validActivityCommand({type:'activity',activity:event.activity,activityId:event.activityId,sequence:event.sequence},event.role))return;
  const previous=this.receivedSequence.get(event.role)??0;if(event.sequence<previous||event.activity!==null&&event.sequence===previous)return;if(this.completed.has(event.role)){if(!textScope||event.activityId===this.textScopes.get(event.role))return;this.completed.delete(event.role);}if(textScope)this.textScopes.set(event.role,event.activityId);this.receivedSequence.set(event.role,event.sequence);
  if(event.activity&&event.expiresAt<=Date.now())return;
  this.show(event.role,event.activity?event:null);
 }
 private clear(){for(const timer of this.timers.values())clearTimeout(timer);this.timers.clear();this.desired.clear();this.completed.clear();this.textScopes.clear();this.receivedSequence.clear();this.value={runId:this.run?.runId??null,deaf:null,hearing:null};this.changed(this.value);}
 dispose(){this.clear();this.unsubscribe();}
}
