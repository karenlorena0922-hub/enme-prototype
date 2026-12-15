import {createContext,useEffect,useRef,useState} from 'react';
import {ConversationHistory,type HistoryMessage} from '../model/conversationHistory';
import type {SessionChannels} from './sessionChannels';
export const ConversationHistoryContext=createContext<readonly HistoryMessage[]>([]);
export function useConversationHistory(channels:SessionChannels,sessionId:string|null,ended:boolean){
 const ledger=useRef(new ConversationHistory()),[,setRevision]=useState(0);
 useEffect(()=>channels.listen(notice=>{if(ledger.current.consume(notice))setRevision(n=>n+1);}),[channels]);
 useEffect(()=>{if(!sessionId)return;if(ended)ledger.current.clear(sessionId);else ledger.current.retain(sessionId);setRevision(n=>n+1);},[sessionId,ended]);
 return ledger.current.messages(sessionId);
}
