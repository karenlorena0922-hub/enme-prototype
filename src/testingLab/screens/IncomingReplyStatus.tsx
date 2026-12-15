import {useTypedIncoming} from '../textConversation';
import React from 'react';
import type {ActivityRole} from '../../model/participantActivity';
import {usePeerActivity} from '../activityContext';
import './incoming-reply-status.css';

/** One label in the original status slot; original card/dots remain decorative until receipt. */
export function IncomingReplyStatus({viewer}:{viewer:ActivityRole}){
 const activity=usePeerActivity(viewer),message=useTypedIncoming(viewer),label=message?'New message':activity?.activity??null;
 return <>
  <h1 className={'signing-turn__status receiving-activity__label'+(!label?' is-idle':'')} aria-live="polite" aria-atomic="true">{label}</h1>
  <div className={'incoming-reply-status'+(label&&!message?' is-active':'')} data-figma-node="586:4487" data-reply-status={message?'new-message':label??'idle'} aria-label={label?`${label} activity`:'No current activity'}>
   <div className="incoming-reply-status__content">{message?<p className="incoming-reply-status__message" data-message-id={message.messageId}>{message.text}</p>:<div className="incoming-reply-status__feedback" aria-hidden="true">
    <span className="receiving-activity__dots">{[1,2,3].map(frame=><img key={frame} src={`/assets/signing-generating/dots-${frame}.svg`} width="48" height="48" alt=""/>)}</span>
   </div>}</div>
  </div>
 </>;
}
