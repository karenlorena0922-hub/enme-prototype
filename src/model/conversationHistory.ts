import type {ChannelNotice} from '../testingLab/sessionChannels';
import type {SessionRole} from '../session/client';
export interface HistoryMessage {readonly sessionId:string;readonly messageId:string;readonly sender:SessionRole;readonly text:string}
/** In-memory, authenticated committed messages only. Never receives drafts or raw media. */
export class ConversationHistory {
 private sessions=new Map<string,readonly HistoryMessage[]>();private ended=new Set<string>();
 messages(sessionId:string|null){return sessionId?this.sessions.get(sessionId)??[]:[];}
 consume({sessionId,role,event}:ChannelNotice):boolean {
  if(event?.type==='ended'){this.ended.add(sessionId);return this.sessions.delete(sessionId);}
  if(this.ended.has(sessionId)||event?.type!=='message'||!event.text.trim())return false;
  const previous=this.sessions.get(sessionId)??[];
  if(previous.some(m=>m.messageId===event.messageId))return false;
  const message=Object.freeze({sessionId,messageId:event.messageId,sender:role==='hearing'?'deaf' as const:'hearing' as const,text:event.text});
  this.sessions.set(sessionId,Object.freeze([...previous,message]));return true;
 }
 retain(sessionId:string){for(const key of this.sessions.keys())if(key!==sessionId)this.sessions.delete(key);}
 clear(sessionId:string){this.sessions.delete(sessionId);this.ended.add(sessionId);}
}
