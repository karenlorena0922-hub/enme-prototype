import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {LabChannelContext} from './deliveryContext';
import { openSessionSocket, sendSessionEvent, type CreatedSession } from '../session/client';
export interface HybridSessionStatus { runId: string; sessionId: string; state: 'waiting'|'redeemed'|'offline'|'ended'|'expired'; channelReady?:boolean; peerConnected?:boolean }

/** Only the authenticated session channel may establish redemption for this test run. */
export function useHybridInvitation(created: CreatedSession, runId: string, onStatus: (status: HybridSessionStatus) => void) {
  const channels=useContext(LabChannelContext);
  const [redeemed,setRedeemed]=useState(false),[ended,setEnded]=useState(false),[online,setOnline]=useState(false);
  const channel=useRef<WebSocket|null>(null);
  const pendingEnd=useRef<{promise:Promise<void>;settle(error?:Error):void}|null>(null);
  const endSession=useCallback(()=>{
    if(pendingEnd.current)return pendingEnd.current.promise;
    let resolve!:()=>void,reject!:(error:Error)=>void;
    const promise=new Promise<void>((yes,no)=>{resolve=yes;reject=no;});
    const timer=setTimeout(()=>pendingEnd.current?.settle(new Error('End was not confirmed.')),8000);
    pendingEnd.current={promise,settle(error){clearTimeout(timer);pendingEnd.current=null;if(error)reject(error);else resolve();}};
    if(!sendSessionEvent(channel.current,{type:'end'}))pendingEnd.current.settle(new Error('The session channel is unavailable.'));
    return promise;
  },[]);
  useEffect(()=>{
    let disposed=false,socket:WebSocket|null=null,retry:ReturnType<typeof setTimeout>|undefined;
    let hasRedeemed=false,hasEnded=false,delay=500,ready=false,peer=false;
    const report=(state:HybridSessionStatus['state'])=>onStatus({runId,sessionId:created.sessionId,state,channelReady:ready,peerConnected:peer});
    const markRedeemed=()=>{hasRedeemed=true;setRedeemed(true);report('redeemed');};
    const connect=()=>{
      socket=openSessionSocket(created.deafToken,event=>{
        if(disposed)return;
        if(event.type==='ready'){
          if(event.sessionId!==created.sessionId||event.role!=='deaf')return;
          channels?.bind(created.sessionId,'deaf',socket!,created.deafToken);
          delay=500;ready=true;peer=event.peerConnected===true;setOnline(true);if(event.invitationRedeemed)markRedeemed();else report(Date.now()>=(typeof created.inviteExpiresAt==='number'?created.inviteExpiresAt:Date.parse(created.inviteExpiresAt))?'expired':'waiting');
        }
        if(event.type==='invitation_redeemed'&&event.sessionId===created.sessionId&&Number.isFinite(event.redeemedAt))markRedeemed();
        if(event.type==='peer_joined'&&event.role==='hearing'){peer=true;report(hasRedeemed?'redeemed':'waiting');}
        if(event.type==='peer_left'&&event.role==='hearing'){peer=false;report(hasRedeemed?'redeemed':'waiting');}
        if(event.type==='ended'){hasEnded=true;ready=false;peer=false;pendingEnd.current?.settle();setEnded(true);setOnline(false);report('ended');}
        if(event.type==='error')pendingEnd.current?.settle(new Error('End was rejected.'));
        channels?.publish(created.sessionId,'deaf',socket!,event);
      },()=>{
        if(socket)channels?.unbind(created.sessionId,'deaf',socket);
        if(disposed||hasEnded)return;
        pendingEnd.current?.settle(new Error('The session channel was interrupted.'));
        ready=false;peer=false;setOnline(false);report(hasRedeemed?'redeemed':'offline');retry=setTimeout(connect,delay);delay=Math.min(4000,delay*2);
      });
      channel.current=socket;
    };
    connect();return()=>{disposed=true;clearTimeout(retry);pendingEnd.current?.settle(new Error('The session context changed.'));channel.current=null;if(socket)channels?.unbind(created.sessionId,'deaf',socket);socket?.close();};
  },[created.sessionId,created.deafToken,runId,onStatus]);
  return {redeemed,ended,online,endSession};
}
