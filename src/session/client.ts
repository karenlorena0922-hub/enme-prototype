/** Temporary session transport. F1's remote simulator remains MOCK-only. */
import type { AttemptScope, SourceInput } from '../interpretation/providerResult';
import { F1_SIMULATOR_PROVIDER_ID, type F1SimulatorOutcome } from '../interpretation/f1SimulatorContract';
import type {ActivityCommand,PeerActivity} from '../model/participantActivity';
export type SessionRole = 'deaf' | 'hearing';

export interface CreatedSession {
  sessionId: string;
  deafToken: string;
  inviteToken: string;
  inviteUrl: string;
  inviteExpiresAt: string | number;
  expiresAt: string | number;
}

export interface RedeemedSession {
  sessionId: string;
  hearingToken: string;
  expiresAt: string | number;
}

export type ServerEvent =
  | PeerActivity
  | { type: 'ready'; role: SessionRole; sessionId: string; expiresAt: string | number; peerConnected: boolean; invitationRedeemed?: boolean }
  | { type: 'invitation_redeemed'; sessionId: string; redeemedAt: number }
  | { type: 'peer_joined'; role: SessionRole }
  | { type: 'peer_left'; role: SessionRole }
  | { type: 'accepted'; clientMessageId: string; messageId: string }
  | { type: 'message'; messageId: string; text: string }
  | { type: 'delivered'; messageId: string; clientMessageId: string }
  | { type: 'inference_result'; result: unknown; providerId: string;
      requestedAtUtc: string; completedAtUtc: string; simulatorOnly: true }
  | { type: 'ended'; reason: string }
  | { type: 'error'; code: string; message: string; clientMessageId?: string; accepted?: false };

export type ClientEvent =
  | ActivityCommand
  | { type: 'send'; clientMessageId: string; text: string }
  | { type: 'receipt'; messageId: string }
  | { type: 'end' };

export interface SavedSession {
  sessionId: string;
  role: SessionRole;
  token: string;
  expiresAt?: string | number;
  inviteUrl?: string;
  inviteExpiresAt?: string | number;
  inviteUsed?: boolean;
}

const STORAGE_KEY = 'enme-i1-local-session-v1';

async function postJson<T>(path: string, body: object): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store'
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data && typeof data === 'object' && 'message' in data
      ? String(data.message) : 'Session request failed (' + response.status + ').';
    throw new Error(message);
  }
  return data as T;
}

export function createSession(hybridRunId?:string): Promise<CreatedSession> {
  return postJson<CreatedSession>('/api/sessions', hybridRunId?{hybridRunId}:{});
}

export interface SpeakingGrant { sessionId:string;runId:string;activationId:string;hearingToken:string;expiresAt:number;replayed:boolean }
export class SpeakingGrantError extends Error { constructor(public status:number){super('Speaking role activation failed.');} }
export async function activateHybridSpeaking(ownerToken:string,binding:{sessionId:string;runId:string;activationId:string},signal:AbortSignal):Promise<SpeakingGrant>{
  const response=await fetch('/api/sessions/hybrid/activate',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+ownerToken},body:JSON.stringify(binding),cache:'no-store',signal});
  if(!response.ok)throw new SpeakingGrantError(response.status);
  return response.json();
}

export function redeemInvitation(inviteToken: string): Promise<RedeemedSession> {
  return postJson<RedeemedSession>('/api/sessions/redeem', { inviteToken });
}

/** Scanner-only redemption never grants the phone a Speaking channel credential. */
export function redeemHybridInvitation(inviteToken: string): Promise<{sessionId:string;expiresAt:string|number;redemptionValidated:true}> {
  return postJson('/api/sessions/redeem', {inviteToken,hybrid:true});
}

/** Development-only request. The Deaf session token authorizes the Worker; no service secret enters the browser. */
export async function requestSimulatedInference(
  deafToken: string,
  scope: AttemptScope,
  source: SourceInput,
  fixtureId: 'clean' | 'uncertain' | 'whole' | 'ambiguous',
  outcome: F1SimulatorOutcome = 'success'
): Promise<void> {
  const response = await fetch('/api/inference/attempts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${deafToken}` },
    body: JSON.stringify({ ...scope, source, providerId: F1_SIMULATOR_PROVIDER_ID,
      requestedAtUtc: new Date().toISOString(), simulator: { fixtureId, scenario: outcome } }),
    cache: 'no-store'
  });
  if (response.ok) return;
  const data: unknown = await response.json().catch(() => null);
  const reason = data && typeof data === 'object' && 'code' in data
    ? String((data as { code: unknown }).code) : `HTTP_${response.status}`;
  throw new Error(`Local simulated inference request rejected: ${reason}`);
}

export function readSavedSession(): SavedSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const record = value as Record<string, unknown>;
    if (typeof record.sessionId !== 'string' || typeof record.token !== 'string' ||
        (record.role !== 'deaf' && record.role !== 'hearing')) return null;
    return { sessionId: record.sessionId, role: record.role, token: record.token,
      expiresAt: typeof record.expiresAt === 'number' || typeof record.expiresAt === 'string'
        ? record.expiresAt : undefined,
      inviteUrl: typeof record.inviteUrl === 'string' ? record.inviteUrl : undefined,
      inviteExpiresAt: typeof record.inviteExpiresAt === 'number' || typeof record.inviteExpiresAt === 'string'
        ? record.inviteExpiresAt : undefined,
      inviteUsed: record.inviteUsed === true };
  } catch { return null; }
}

export function saveSession(session: SavedSession): void {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session)); }
  catch { /* This tab may still work without reload recovery. */ }
}

export function clearSavedSession(): void {
  try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Storage may be disabled. */ }
}

export interface PendingRecovery {
  sessionId: string;
  turnId: number;
  requestId: number;
  clientMessageId: string;
  draft: string;
  messageId: string | null;
}
const PENDING_KEY = 'enme-i1-pending-send-v1';

/** The one pending MOCK text is kept only in this tab's sessionStorage for reload reconciliation. */
export function readPendingRecovery(session: SavedSession | null): PendingRecovery | null {
  if (!session || session.role !== 'deaf') return null;
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const item = value as Record<string, unknown>;
    if (item.sessionId !== session.sessionId || !Number.isSafeInteger(item.turnId) ||
        !Number.isSafeInteger(item.requestId) || typeof item.clientMessageId !== 'string' ||
        !item.clientMessageId || typeof item.draft !== 'string' || !item.draft.trim() ||
        item.draft.length > 5000) return null;
    return { sessionId: item.sessionId, turnId: item.turnId as number,
      requestId: item.requestId as number, clientMessageId: item.clientMessageId,
      draft: item.draft, messageId: typeof item.messageId === 'string' ? item.messageId : null };
  } catch { return null; }
}
export function savePendingRecovery(pending: PendingRecovery): void {
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending)); }
  catch { /* In-memory idempotency remains in effect until this tab closes. */ }
}
export function clearPendingRecovery(): void {
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* Storage may be disabled. */ }
}


export function readInvitationFromHash(): string | null {
  const hash = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
  return new URLSearchParams(hash).get('invite');
}

export function scrubInvitationFromAddress(): void {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

export function openSessionSocket(
  token: string,
  onEvent: (event: ServerEvent) => void,
  onClose: () => void
): WebSocket {
  const url = new URL('/api/sessions/connect', location.origin);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('token', token);
  const socket = new WebSocket(url);
  socket.addEventListener('message', message => {
    try {
      const event: unknown = JSON.parse(String(message.data));
      if (event && typeof event === 'object' && 'type' in event &&
          typeof (event as { type: unknown }).type === 'string') onEvent(event as ServerEvent);
    } catch { /* Ignore malformed data; never synthesize a delivery receipt. */ }
  });
  socket.addEventListener('close', onClose);
  socket.addEventListener('error', () => {
    // The close event drives the visible reconnect state.
  });
  return socket;
}

export function sendSessionEvent(socket: WebSocket | null, event: ClientEvent): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  try { socket.send(JSON.stringify(event)); return true; }
  catch { return false; }
}
