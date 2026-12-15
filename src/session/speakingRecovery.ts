import type { SavedSession } from './client';
export interface SpeakingPending { id: string; text: string; socket: WebSocket | null }
const KEY = 'enme-speaking-pending-v1';
export function recoverSpeaking(session: SavedSession | null): SpeakingPending | null {
  try { const item = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if(session?.role !== 'hearing' || item?.sessionId !== session.sessionId || typeof item.id !== 'string' || typeof item.text !== 'string' || !item.text.trim() || item.text.length > 2000) return null;
    return {id:item.id,text:item.text,socket:null};
  } catch {return null;}
}
export function persistSpeaking(sessionId: string, pending: SpeakingPending) {try {sessionStorage.setItem(KEY,JSON.stringify({sessionId,id:pending.id,text:pending.text}));} catch { /* Current tab still retains the pending request. */ }}
export function clearSpeaking() {try {sessionStorage.removeItem(KEY);} catch { /* Storage may be disabled. */ }}
