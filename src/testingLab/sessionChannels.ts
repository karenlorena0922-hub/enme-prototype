import {sendSessionEvent,type ClientEvent,type ServerEvent,type SessionRole} from '../session/client';
export type ChannelNotice={sessionId:string;role:SessionRole;event?:ServerEvent};
/** In-memory handles only. Existing channel owners retain credentials and reconnection. */
export class SessionChannels {
  private channels=new Map<SessionRole,{sessionId:string;socket:WebSocket;token?:string}>();
  private captureTurns=new Map<string,number>();
  captureOwner(sessionId:string){const c=this.channels.get('deaf');return this.ready(sessionId)&&c?.sessionId===sessionId?c.token:undefined;}
  nextCaptureTurn(sessionId:string){const turn=(this.captureTurns.get(sessionId)??0)+1;this.captureTurns.set(sessionId,turn);return String(turn);}
  private listeners=new Set<(notice:ChannelNotice)=>void>();
  listen(fn:(notice:ChannelNotice)=>void){this.listeners.add(fn);return()=>{this.listeners.delete(fn);};}
  bind(sessionId:string,role:SessionRole,socket:WebSocket,token?:string){this.channels.set(role,{sessionId,socket,token});this.notify({sessionId,role});}
  unbind(sessionId:string,role:SessionRole,socket:WebSocket){if(this.channels.get(role)?.socket!==socket)return;this.channels.delete(role);this.notify({sessionId,role});}
  publish(sessionId:string,role:SessionRole,socket:WebSocket,event:ServerEvent){if(this.channels.get(role)?.socket===socket&&this.channels.get(role)?.sessionId===sessionId)this.notify({sessionId,role,event});}
  ready(sessionId:string){return (['deaf','hearing'] as const).every(role=>{const c=this.channels.get(role);return c?.sessionId===sessionId&&c.socket.readyState===WebSocket.OPEN;});}
  send(sessionId:string,role:SessionRole,event:ClientEvent){const c=this.channels.get(role);return c?.sessionId===sessionId&&sendSessionEvent(c.socket,event)||false;}
  private notify(notice:ChannelNotice){for(const fn of this.listeners)fn(notice);}
}
