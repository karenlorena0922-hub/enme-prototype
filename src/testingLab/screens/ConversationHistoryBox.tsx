import React,{useContext,useEffect,useRef} from 'react';
import {ConversationHistoryContext} from '../conversationHistoryContext';
import type {SessionRole} from '../../session/client';
import './conversation-history.css';
/** One scrollable thread; the actual self-view flows beside older committed messages. */
export function ConversationHistoryBox({viewer,excludeMessageId,cameraPreview,cameraControls,cameraExpanded=false}:{viewer:SessionRole;excludeMessageId?:string;cameraPreview?:React.ReactNode;cameraControls?:React.ReactNode;cameraExpanded?:boolean}){
 const messages=useContext(ConversationHistoryContext).filter(m=>m.messageId!==excludeMessageId),scroll=useRef<HTMLDivElement>(null);
 useEffect(()=>{const node=scroll.current;if(node)node.scrollTop=cameraPreview?0:node.scrollHeight;},[messages.length,!!cameraPreview,cameraExpanded]);
 useEffect(()=>{const node=scroll.current;if(!node)return;let pinned=true;const track=()=>{pinned=cameraPreview?node.scrollTop<8:node.scrollHeight-node.clientHeight-node.scrollTop<8;};const resize=new ResizeObserver(()=>{if(pinned)node.scrollTop=cameraPreview?0:node.scrollHeight;});node.addEventListener('scroll',track);resize.observe(node);return()=>{resize.disconnect();node.removeEventListener('scroll',track);};},[!!cameraPreview]);
 const visible=cameraPreview?[...messages].reverse():messages;
 const items=visible.map(m=><li key={m.messageId} className={'conversation-history__message '+(m.sender===viewer?'is-own':'is-peer')} data-message-id={m.messageId}><span className="sr-only">{m.sender===viewer?'You':'Partner'}: </span>{m.text}</li>);
 if(cameraPreview)items.splice(Math.min(2,items.length),0,<li key="local-camera" role="presentation" className="conversation-history__camera-row">{cameraPreview}{cameraControls&&<div className="conversation-history__camera-controls">{cameraControls}</div>}</li>);
 const list=<ol>{items}</ol>;
 return <div ref={cameraPreview?undefined:scroll} className={'conversation-history conversation-history--'+viewer+(cameraPreview?' has-camera'+(cameraExpanded?' is-camera-expanded':' is-camera-compact'):'')+(!messages.length?' is-empty':'')} role="region" aria-label={`${viewer==='hearing'?'Speaking':'Signing'} conversation history`} tabIndex={cameraPreview?-1:0} data-figma-node={cameraPreview?'1075:6873':viewer==='hearing'?'958:3732':'1075:6858'}>
  {cameraPreview?<div ref={scroll} className="conversation-history__feed" tabIndex={0} aria-label="Previous messages">{list}</div>:list}
 </div>;
}
