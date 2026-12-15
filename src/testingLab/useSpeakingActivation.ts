import { useContext, useEffect, useState } from 'react';
import {LabChannelContext} from './deliveryContext';
import { activateHybridSpeaking, openSessionSocket, SpeakingGrantError, type CreatedSession } from '../session/client';
import { localRunId } from './hybridInvitation';

export interface HybridOwner {runId:string;created:CreatedSession}
export interface SpeakingActivation {state:'authorizing'|'authorized'|'channel-ready'|'offline'|'error'|'ended';authorized:boolean;bothChannelsReady:boolean}

/** Owner-authenticated, idempotent role grant; credentials stay in this effect's closure. */
export function useSpeakingActivation(owner:HybridOwner) {
  const channels=useContext(LabChannelContext);
  const [status,setStatus]=useState<SpeakingActivation>({state:'authorizing',authorized:false,bothChannelsReady:false});
  useEffect(()=>{
    const activationId=localRunId(),abort=new AbortController();
    let disposed=false,socket:WebSocket|null=null,retry:ReturnType<typeof setTimeout>|undefined;
    let authorized=false,ready=false,peer=false,finished=false,delay=500;
    const report=(state:SpeakingActivation['state'])=>{if(!disposed)setStatus({state,authorized,bothChannelsReady:ready&&peer});};
    const connect=(token:string)=>{
      socket=openSessionSocket(token,event=>{
        if(disposed)return;
        if(event.type==='ready'){
          if(event.sessionId!==owner.created.sessionId||event.role!=='hearing')return;
          channels?.bind(owner.created.sessionId,'hearing',socket!);
          ready=true;peer=event.peerConnected===true;delay=500;report('channel-ready');
        }
        if(event.type==='peer_joined'&&event.role==='deaf'){peer=true;report(ready?'channel-ready':'authorized');}
        if(event.type==='peer_left'&&event.role==='deaf'){peer=false;report(ready?'channel-ready':'authorized');}
        channels?.publish(owner.created.sessionId,'hearing',socket!,event);
        if(event.type==='ended'){finished=true;ready=false;peer=false;report('ended');socket?.close();}
      },()=>{
        if(socket)channels?.unbind(owner.created.sessionId,'hearing',socket);
        if(disposed||finished)return;
        ready=false;peer=false;report('offline');retry=setTimeout(()=>connect(token),delay);delay=Math.min(4000,delay*2);
      });
    };
    const grant=async()=>{
      try{
        const result=await activateHybridSpeaking(owner.created.deafToken,{sessionId:owner.created.sessionId,runId:owner.runId,activationId},abort.signal);
        if(disposed)return;
        if(result.sessionId!==owner.created.sessionId||result.runId!==owner.runId||result.activationId!==activationId||!result.hearingToken?.startsWith(result.sessionId+'.')||result.expiresAt<=Date.now())throw new SpeakingGrantError(403);
        authorized=true;report('authorized');connect(result.hearingToken);
      }catch(error){
        if(disposed)return;
        if(error instanceof SpeakingGrantError&&error.status<500&&error.status!==408){report('error');return;}
        report('authorizing');retry=setTimeout(grant,delay);delay=Math.min(4000,delay*2);
      }
    };
    void grant();
    return()=>{disposed=true;abort.abort();clearTimeout(retry);if(socket)channels?.unbind(owner.created.sessionId,'hearing',socket);socket?.close();};
  },[owner.runId,owner.created.sessionId,owner.created.deafToken]);
  return status;
}
