import React,{useContext,useLayoutEffect,useRef} from 'react';
import type {SessionRole} from '../../session/client';
import type {SigningPreparationRun} from '../preparationContract';
import {ConversationHistoryContext} from '../conversationHistoryContext';
import {useTextParticipant} from '../textConversation';
import {ConversationHistoryBox} from './ConversationHistoryBox';
import {SharedTextComposer} from './SharedTextComposer';
export function ParticipantConversationShell({role,run,children}:{role:SessionRole;run?:SigningPreparationRun;children:React.ReactNode}){
 const acknowledged=useRef(new Set<string>()),root=useRef<HTMLDivElement>(null),messages=useContext(ConversationHistoryContext),value=useTextParticipant(role);
 useLayoutEffect(()=>{if(!run||!value)return;for(const m of messages){if(m.sender===role)continue;const rendered=root.current?.querySelector(`[data-message-id="${CSS.escape(m.messageId)}"]`);if(rendered&&!acknowledged.current.has(m.messageId)){value.context.rendered(role,m.messageId);acknowledged.current.add(m.messageId);}}},[messages,run?.runId,value?.entry.state.phase]);
 return <div ref={root} className={"participant-shell"+(run?"":" participant-shell--inactive")} data-participant={role}><div className="participant-shell__content">{children}{run&&messages.length>0&&<div className="participant-shell__history-fallback"><ConversationHistoryBox viewer={role}/></div>}</div>{run&&<SharedTextComposer role={role} run={run}/>}</div>;
}
