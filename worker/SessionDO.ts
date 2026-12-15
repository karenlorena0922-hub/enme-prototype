import { DurableObject } from 'cloudflare:workers';
import { hybridGrantDecision, validRunId } from './hybridRolePolicy';
import { F1_PROVIDER, parseAttempt, sameAttempt, simulate, completionStatus,
  type InferenceAttempt } from './inferenceBoundary';
import { validateProviderResult } from '../src/interpretation/providerResult';
import {ActivityGate,validActivityCommand} from '../src/model/participantActivity';
import {b01CompletionAllowed,type B01Attempt} from './b01Policy';
import {
  expirationReason, inviteExpired, INVITE_TTL_MS, MAX_MESSAGES, nextAlarmAt,
  splitToken, validClientMessageId, validMessageText
} from './sessionLogic';

interface Env {
  ASSETS: Fetcher;
  SESSIONS: DurableObjectNamespace;
}

type Role = 'deaf' | 'hearing';
type EndReason = 'ended' | 'idle_timeout' | 'max_duration';

interface MessageRecord {
  messageId: string;
  clientMessageId: string;
  senderRole?: Role;
  text: string;
  acceptedAt: number;
  receivedAt: number | null;
}

interface SessionRecord {
  sessionId: string;
  createdAt: number;
  lastActivityAt: number;
  inviteExpiresAt: number;
  expiresAt: number;
  inviteSecretHash: string;
  deafSecretHash: string;
  hearingSecretHash: string | null;
  redeemedAt: number | null;
  hybridRunId?:string|null;
  hybridRedemption?:boolean;
  hybridGrantRequestId?:string|null;
  messages: MessageRecord[];
  inferenceAttempts: Array<{ request: InferenceAttempt; receivedAt: number;
    completedAtUtc: string | null }>;
  captureAttempts?: B01Attempt[];
}

interface SocketAttachment { role: Role }

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status, headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer'
    }
  });
}

function error(code: string, message: string, status: number): Response {
  return json({ code, message }, status);
}

async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  let binary = '';
  for (const value of new Uint8Array(digest)) binary += String.fromCharCode(value);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function equalHash(a: string | null, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export class SessionDO extends DurableObject<Env> {
  private activity=new ActivityGate();
  private clearActivity(role:Role,complete=false){const event=this.activity.clear(role,Date.now(),complete);if(event)this.sendRole(role==='deaf'?'hearing':'deaf',event);}
  private async load(): Promise<SessionRecord | null> {
    return await this.ctx.storage.get<SessionRecord>('session') ?? null;
  }

  private async schedule(record: SessionRecord): Promise<void> {
    await this.ctx.storage.setAlarm(nextAlarmAt(record.createdAt, record.lastActivityAt));
  }

  private roleOf(ws: WebSocket): Role | null {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    return attachment?.role === 'deaf' || attachment?.role === 'hearing'
      ? attachment.role : null;
  }

  private sockets(role: Role): WebSocket[] {
    return this.ctx.getWebSockets().filter(ws => this.roleOf(ws) === role && ws.readyState === 1);
  }

  private send(ws: WebSocket, event: unknown): void {
    if (ws.readyState !== 1) return;
    try { ws.send(JSON.stringify(event)); } catch { /* Reconnection replays persisted state. */ }
  }

  private sendRole(role: Role, event: unknown): void {
    for (const ws of this.sockets(role)) this.send(ws, event);
  }

  private async finish(reason: EndReason): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { type: 'ended', reason });
      try { ws.close(1000, 'Session ended'); } catch { /* Socket already closed. */ }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private async active(record: SessionRecord | null): Promise<SessionRecord | null> {
    if (!record) return null;
    const reason = expirationReason(record.createdAt, record.lastActivityAt, Date.now());
    if (reason) {
      await this.finish(reason);
      return null;
    }
    return record;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/init' && request.method === 'POST') {
      const input = await request.json() as Partial<SessionRecord>;
      if (typeof input.sessionId !== 'string' || typeof input.createdAt !== 'number' ||
          typeof input.inviteExpiresAt !== 'number' || typeof input.expiresAt !== 'number' ||
          typeof input.inviteSecretHash !== 'string' || typeof input.deafSecretHash !== 'string' ||
          input.inviteExpiresAt - input.createdAt !== INVITE_TTL_MS) {
        return error('invalid_request', 'Invalid session initialization.', 400);
      }
      const result = await this.ctx.storage.transaction(async txn => {
        if (await txn.get('session')) return false;
        const record: SessionRecord = {
          sessionId: input.sessionId!, createdAt: input.createdAt!,
          lastActivityAt: input.createdAt!, inviteExpiresAt: input.inviteExpiresAt!,
          expiresAt: input.expiresAt!, inviteSecretHash: input.inviteSecretHash!,
          deafSecretHash: input.deafSecretHash!, hearingSecretHash: null,
          redeemedAt: null, messages: [], inferenceAttempts: [], hybridRunId:validRunId(input.hybridRunId)?input.hybridRunId:null
        };
        await txn.put('session', record);
        return true;
      });
      if (!result) return error('session_exists', 'Session already initialized.', 409);
      const record = await this.load();
      if (record) await this.schedule(record);
      return json({ ok: true }, 201);
    }
    if (url.pathname === '/redeem' && request.method === 'POST') {
      const input = await request.json() as { inviteSecretHash?: unknown; hearingSecretHash?: unknown; hybrid?:boolean };
      if (typeof input.inviteSecretHash !== 'string' || typeof input.hearingSecretHash !== 'string') {
        return error('invalid_request', 'Invalid invitation redemption.', 400);
      }
      const outcome = await this.ctx.storage.transaction(async txn => {
        const record = await txn.get<SessionRecord>('session');
        if (!record) return { code: 'session_ended', status: 410 };
        const reason = expirationReason(record.createdAt, record.lastActivityAt, Date.now());
        if (reason) return { code: 'session_expired', status: 410, reason };
        if (inviteExpired(record.inviteExpiresAt, Date.now())) return { code: 'invite_expired', status: 410 };
        if (record.redeemedAt !== null) return { code: 'invite_redeemed', status: 409 };
        if (!equalHash(record.inviteSecretHash, input.inviteSecretHash as string)) {
          return { code: 'invalid_token', status: 403 };
        }
        record.hearingSecretHash = input.hearingSecretHash as string;
        record.redeemedAt = Date.now();
        record.hybridRedemption=input.hybrid===true;
        record.lastActivityAt = Date.now();
        await txn.put('session', record);
        return { code: 'ok', status: 200, sessionId: record.sessionId, expiresAt: record.expiresAt };
      });
      if (outcome.code === 'session_expired') await this.finish(outcome.reason ?? 'idle_timeout');
      if (outcome.code !== 'ok') return error(outcome.code, 'Invitation is unavailable or invalid.', outcome.status);
      const record = await this.load();
      if (record) await this.schedule(record);
      if (record) this.sendRole('deaf', { type: 'invitation_redeemed', sessionId: record.sessionId, redeemedAt: record.redeemedAt });
      return json({ sessionId: outcome.sessionId, expiresAt: outcome.expiresAt });
    }
    if(url.pathname==='/hybrid/activate'&&request.method==='POST'){
      const input=await request.json() as {sessionId:string;runId:string;activationId:string;deafSecretHash:string;hearingSecretHash:string};
      if(!validRunId(input.runId)||!validRunId(input.activationId)||typeof input.deafSecretHash!=='string'||typeof input.hearingSecretHash!=='string')return error('invalid_activation','Invalid activation request.',400);
      const outcome=await this.ctx.storage.transaction(async txn=>{
        const record=await txn.get<SessionRecord>('session');
        const decision=hybridGrantDecision(record||null,input,!!record&&equalHash(record.deafSecretHash,input.deafSecretHash),Date.now());
        if(decision!=='grant'&&decision!=='replay')return {decision};
        if(decision==='replay'&&!equalHash(record!.hearingSecretHash,input.hearingSecretHash))return {decision:'activation_conflict'};
        if(decision==='grant'){
          record!.hearingSecretHash=input.hearingSecretHash;record!.hybridGrantRequestId=input.activationId;record!.lastActivityAt=Date.now();
          await txn.put('session',record!);
        }
        return {decision,expiresAt:record!.expiresAt};
      });
      if(outcome.decision!=='grant'&&outcome.decision!=='replay')return error(outcome.decision,'Speaking activation was not authorized.',outcome.decision==='forbidden_role'?403:outcome.decision==='session_ended'||outcome.decision==='session_expired'?410:409);
      return json({expiresAt:outcome.expiresAt,replayed:outcome.decision==='replay'});
    }
    if(url.pathname==='/b01/prepare'&&request.method==='POST'){
      const input=await request.json() as {sessionId?:unknown;deafSecretHash?:unknown};const record=await this.ctx.storage.get<SessionRecord>('session');
      if(!record||expirationReason(record.createdAt,record.lastActivityAt,Date.now()))return error('expired','Session expired.',410);
      if(record.sessionId!==input.sessionId||typeof input.deafSecretHash!=='string'||!equalHash(record.deafSecretHash,input.deafSecretHash))return error('forbidden','Inference preparation not authorized.',403);
      return json({ok:true});
    }
    if(url.pathname==='/capture/observe'&&request.method==='POST'){
      const input=await request.json() as {sessionId?:unknown;turnId?:unknown;attemptId?:unknown;deafSecretHash?:unknown};
      const record=await this.ctx.storage.get<SessionRecord>('session');
      if(!record||record.sessionId!==input.sessionId||typeof input.deafSecretHash!=='string'||!equalHash(record.deafSecretHash,input.deafSecretHash)||!(record.captureAttempts??[]).some(a=>a.turnId===input.turnId&&a.attemptId===input.attemptId))return error('forbidden','Diagnostic attempt not authorized.',403);
      return json({ok:true});
    }
    if (['/b01/authorize','/b01/complete'].includes(url.pathname) && request.method === 'POST') {
      const input=await request.json() as B01Attempt & {sessionId?:unknown;deafSecretHash?:unknown};
      if(typeof input.sessionId!=='string'||typeof input.deafSecretHash!=='string'||
        typeof input.turnId!=='string'||!/^[1-9][0-9]{0,14}$/.test(input.turnId)||
        typeof input.attemptId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(input.attemptId)||
        typeof input.packetSha256!=='string'||!/^[a-f0-9]{64}$/.test(input.packetSha256)||
        !['LIVE_SIGNER','OPTICAL_REPLAY','RECORDED_REFERENCE'].includes(input.sourceContext??'')||!['CPU','GPU'].includes(input.inferenceDevice??'CPU')||!['How2Sign','OpenASL','WLASL'].includes(input.inferenceModel??'How2Sign')||(input.inferenceModel??'How2Sign')!=='How2Sign'&&input.inferenceDevice!=='GPU')return error('invalid_capture','Invalid B01 binding.',400);
      const outcome=await this.ctx.storage.transaction(async txn=>{
        const record=await txn.get<SessionRecord>('session'),now=Date.now();
        if(!record||expirationReason(record.createdAt,record.lastActivityAt,now))return 'expired';
        if(record.sessionId!==input.sessionId||!equalHash(record.deafSecretHash,input.deafSecretHash as string))return 'forbidden';
        const attempts=record.captureAttempts??[];
        if(url.pathname==='/b01/complete'){
          if(!b01CompletionAllowed(attempts,input,now))return 'stale';
          attempts[attempts.length-1].completed=true;
        }else{
          if(attempts.length>=32||attempts.some(a=>a.attemptId===input.attemptId||Number(a.turnId)>Number(input.turnId)))return 'stale';
          attempts.push({turnId:input.turnId,attemptId:input.attemptId,receivedAt:now,packetSha256:input.packetSha256,sourceContext:input.sourceContext,inferenceDevice:input.inferenceDevice??'CPU',inferenceModel:input.inferenceModel??'How2Sign'});
        }
        record.captureAttempts=attempts;await txn.put('session',record);return 'authorized';
      });
      return outcome==='authorized'?json({status:outcome}):error(outcome,'B01 attempt rejected.',outcome==='forbidden'?403:outcome==='expired'?410:409);
    }
    if (url.pathname === '/capture/authorize' && request.method === 'POST') {
      const input = await request.json() as { sessionId?: unknown; turnId?: unknown;
        attemptId?: unknown; deafSecretHash?: unknown };
      if (typeof input.sessionId !== 'string' || typeof input.turnId !== 'string' ||
          typeof input.attemptId !== 'string' || typeof input.deafSecretHash !== 'string' ||
          !/^[1-9][0-9]{0,14}$/.test(input.turnId) ||
          !/^[A-Za-z0-9_-]{1,80}$/.test(input.attemptId)) return error('invalid_capture', 'Invalid capture attempt.', 400);
      const outcome = await this.ctx.storage.transaction(async txn => {
        const record = await txn.get<SessionRecord>('session');
        if (!record || expirationReason(record.createdAt, record.lastActivityAt, Date.now())) return 'expired';
        if (record.sessionId !== input.sessionId || !equalHash(record.deafSecretHash, input.deafSecretHash as string)) return 'forbidden';
        const attempts = record.captureAttempts ?? [];
        if (attempts.some(item => item.attemptId === input.attemptId)) return 'duplicate';
        if (attempts.length >= 32 || attempts.some(item => Number(item.turnId) > Number(input.turnId))) return 'stale';
        attempts.push({ turnId: input.turnId as string, attemptId: input.attemptId as string });
        record.captureAttempts = attempts;
        record.lastActivityAt = Date.now();
        await txn.put('session', record);
        return 'authorized';
      });
      if (outcome !== 'authorized') return error(outcome, 'Capture attempt rejected.', outcome === 'expired' ? 410 : outcome === 'forbidden' ? 403 : 409);
      return json({ status: outcome });
    }
    if (url.pathname === '/capture/cancel' && request.method === 'POST') {
      const input = await request.json() as { sessionId?: unknown; turnId?: unknown;
        attemptId?: unknown; deafSecretHash?: unknown };
      if (typeof input.sessionId !== 'string' || typeof input.turnId !== 'string' ||
          typeof input.attemptId !== 'string' || typeof input.deafSecretHash !== 'string')
        return error('invalid_capture', 'Invalid cancellation.', 400);
      const outcome = await this.ctx.storage.transaction(async txn => {
        const record = await txn.get<SessionRecord>('session');
        if (!record || expirationReason(record.createdAt, record.lastActivityAt, Date.now())) return 'expired';
        if (record.sessionId !== input.sessionId || !equalHash(record.deafSecretHash, input.deafSecretHash as string)) return 'forbidden';
        const attempt = (record.captureAttempts ?? []).find(item =>
          item.turnId === input.turnId && item.attemptId === input.attemptId);
        if (!attempt) return 'unknown';
        attempt.cancelled = true;
        await txn.put('session', record);
        return 'cancelled';
      });
      if (outcome !== 'cancelled') return error(outcome, 'Cancellation rejected.', outcome === 'forbidden' ? 403 : 409);
      return json({ status: outcome });
    }
    if (url.pathname === '/inference/register' && request.method === 'POST') {
      const input = await request.json() as { attempt?: unknown; deafSecretHash?: unknown };
      const attempt = parseAttempt(input.attempt);
      if (!attempt || typeof input.deafSecretHash !== 'string') return error('invalid_attempt', 'Invalid inference request.', 400);
      const outcome = await this.ctx.storage.transaction(async txn => {
        const record = await txn.get<SessionRecord>('session');
        if (!record || expirationReason(record.createdAt, record.lastActivityAt, Date.now())) return 'expired';
        if (record.sessionId !== attempt.sessionId || !equalHash(record.deafSecretHash, input.deafSecretHash as string)) return 'forbidden';
        const attempts = record.inferenceAttempts ?? [];
        const existing = attempts.find(item => item.request.attemptId === attempt.attemptId);
        if (existing) return sameAttempt(existing.request, attempt) ? 'duplicate' : 'conflict';
        if (attempts.length >= 32 || attempts.some(item => Number(item.request.turnId) > Number(attempt.turnId))) return 'stale';
        attempts.push({ request: attempt, receivedAt: Date.now(), completedAtUtc: null });
        record.inferenceAttempts = attempts;
        record.lastActivityAt = Date.now();
        await txn.put('session', record);
        return 'registered';
      });
      if (outcome === 'forbidden') return error('forbidden_role', 'Only this Deaf session may request inference.', 403);
      if (outcome === 'expired') return error('session_expired', 'Session unavailable.', 410);
      if (outcome === 'conflict' || outcome === 'stale') return error(outcome, 'Attempt is conflicting or stale.', 409);
      const record = await this.load(); if (record) await this.schedule(record);
      return json({ status: outcome });
    }
    if (url.pathname === '/inference/complete' && request.method === 'POST') {
      const input = await request.json() as { attempt?: unknown; result?: unknown; completedAtUtc?: unknown };
      const attempt = parseAttempt(input.attempt);
      if (!attempt || typeof input.completedAtUtc !== 'string' || !Number.isFinite(Date.parse(input.completedAtUtc)))
        return error('invalid_result', 'Invalid completion.', 400);
      let result;
      try { result = validateProviderResult(input.result, attempt); }
      catch { return error('invalid_result', 'Invalid provider result.', 400); }
      if (result.status === 'REAL' || !result.evidenceFlags.includes('SIMULATED_REMOTE')) {
        return error('invalid_origin', 'Live model output is unavailable.', 400);
      }
      // Exact deterministic simulator output is checked again at the DO boundary.
      if (JSON.stringify(result) !== JSON.stringify(simulate(attempt))) return error('result_mismatch', 'Result did not match the registered attempt.', 400);
      const outcome = await this.ctx.storage.transaction(async txn => {
        const record = await txn.get<SessionRecord>('session');
        if (!record || expirationReason(record.createdAt, record.lastActivityAt, Date.now())) return 'expired';
        if (record.sessionId !== attempt.sessionId) return 'mismatch';
        const attempts = record.inferenceAttempts ?? [];
        const guard = completionStatus(attempts, attempt, input.completedAtUtc as string);
        if (guard !== 'ready') return guard;
        const entry = attempts.find(item => item.request.attemptId === attempt.attemptId)!;
        entry.completedAtUtc = input.completedAtUtc as string;
        record.lastActivityAt = Date.now();
        await txn.put('session', record);
        return 'completed';
      });
      if (outcome !== 'completed') return error(outcome, 'Completion was rejected.', outcome === 'expired' ? 410 : 409);
      this.sendRole('deaf', { type: 'inference_result', providerId: F1_PROVIDER,
        simulatorOnly: true, result,
        requestedAtUtc: attempt.requestedAtUtc, completedAtUtc: input.completedAtUtc });
      const record = await this.load(); if (record) await this.schedule(record);
      return json({ status: 'completed' });
    }
    if (url.pathname === '/api/sessions/connect' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const parsed = splitToken(url.searchParams.get('token'));
      if (!parsed) return error('invalid_token', 'Invalid session token.', 403);
      const secretHash = await hashSecret(parsed.secret);
      const auth = await this.ctx.storage.transaction(async txn => {
        const current = await txn.get<SessionRecord>('session');
        if (!current) return { status: 'ended' as const };
        const reason = expirationReason(current.createdAt, current.lastActivityAt, Date.now());
        if (reason) return { status: 'expired' as const, reason };
        if (parsed.sessionId !== current.sessionId) return { status: 'invalid' as const };
        const role: Role | null = equalHash(current.deafSecretHash, secretHash) ? 'deaf'
          : equalHash(current.hearingSecretHash, secretHash) ? 'hearing' : null;
        if (!role) return { status: 'invalid' as const };
        current.lastActivityAt = Date.now();
        await txn.put('session', current);
        return { status: 'ok' as const, role, record: current };
      });
      if (auth.status === 'expired') {
        await this.finish(auth.reason);
        return error('session_expired', 'Session has expired.', 410);
      }
      if (auth.status === 'ended') return error('session_ended', 'Session has ended.', 410);
      if (auth.status === 'invalid') return error('invalid_token', 'Invalid session token.', 403);
      const role = auth.role;
      await this.schedule(auth.record);
      const record = await this.load();
      if (!record) return error('session_ended', 'Session has ended.', 410);
      const hadPeer = this.sockets(role === 'deaf' ? 'hearing' : 'deaf').length > 0;
      const previous = this.sockets(role);
      this.clearActivity(role);this.activity.reset(role);
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ role } satisfies SocketAttachment);
      for (const old of previous) {
        try { old.close(4001, 'Role reconnected'); } catch { /* Old socket is gone. */ }
      }
      this.send(server, { type: 'ready', role, sessionId: record.sessionId,
        expiresAt: record.expiresAt, peerConnected: hadPeer, invitationRedeemed: record.redeemedAt !== null });
      this.sendRole(role === 'deaf' ? 'hearing' : 'deaf', { type: 'peer_joined', role });
      {
        for (const message of record.messages.filter(m => (m.senderRole ?? 'deaf') !== role)) {
          this.send(server, { type: 'message', messageId: message.messageId, text: message.text });
        }
      }
      {
        for (const message of record.messages.filter(m => (m.senderRole ?? 'deaf') === role)) {
          this.send(server, { type: 'accepted', clientMessageId: message.clientMessageId,
            messageId: message.messageId });
          if (message.receivedAt !== null) {
            this.send(server, { type: 'delivered', messageId: message.messageId,
              clientMessageId: message.clientMessageId });
          }
        }
      }
      return new Response(null, { status: 101, webSocket: client });
    }
    return error('not_found', 'Unknown internal session route.', 404);
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const role = this.roleOf(ws);
    if (!role || typeof data !== 'string' || data.length > 4096) {
      this.send(ws, { type: 'error', code: 'invalid_event', message: 'Invalid session event.' });
      return;
    }
    let event: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid event');
      event = parsed as Record<string, unknown>;
    } catch {
      this.send(ws, { type: 'error', code: 'invalid_event', message: 'Invalid session event.' });
      return;
    }
    const record = await this.active(await this.load());
    if (!record) {
      this.send(ws, { type: 'ended', reason: 'expired' });
      try { ws.close(1000, 'Session expired'); } catch { /* Socket already closed. */ }
      return;
    }
    if (event.type === 'end') {
      await this.finish('ended');
      return;
    }
    if(event.type==='activity'){
      if(!this.sockets(role).includes(ws)||!validActivityCommand(event,role)){this.send(ws,{type:'error',code:'invalid_activity',message:'Invalid activity metadata.'});return;}
      const activity=this.activity.accept(role,event,Date.now());if(activity)this.sendRole(role==='deaf'?'hearing':'deaf',activity);
      return;
    }
    if (event.type === 'send') {
      const clientMessageId = event.clientMessageId;
      if (!validClientMessageId(clientMessageId) || !validMessageText(event.text)) {
        this.send(ws, { type: 'error', code: 'send_rejected', message: 'Message is invalid or role is not allowed.',
          clientMessageId: typeof clientMessageId === 'string' ? clientMessageId : undefined, accepted: false });
        return;
      }
      const outcome = await this.ctx.storage.transaction(async txn => {
        const current = await txn.get<SessionRecord>('session');
        if (!current) return { code: 'session_ended' as const };
        const reason = expirationReason(current.createdAt, current.lastActivityAt, Date.now());
        if (reason) return { code: 'session_expired' as const };
        const existing = current.messages.find(item => (item.senderRole ?? 'deaf') === role && item.clientMessageId === clientMessageId);
        if (existing) {
          if (existing.text !== event.text) return { code: 'id_conflict' as const };
          return { code: 'duplicate' as const, message: existing };
        }
        if (current.messages.length >= MAX_MESSAGES) return { code: 'session_full' as const };
        const message: MessageRecord = {
          messageId: crypto.randomUUID(), clientMessageId, senderRole: role,
          text: event.text as string, acceptedAt: Date.now(), receivedAt: null
        };
        current.messages.push(message);
        current.lastActivityAt = Date.now();
        await txn.put('session', current);
        return { code: 'created' as const, message };
      });
      if (outcome.code === 'created' || outcome.code === 'duplicate') {
        this.clearActivity(role,true);
        this.send(ws, { type: 'accepted', clientMessageId, messageId: outcome.message.messageId });
        if (outcome.message.receivedAt !== null) {
          this.send(ws, { type: 'delivered', clientMessageId, messageId: outcome.message.messageId });
        } else {
          this.sendRole(role === 'deaf' ? 'hearing' : 'deaf', { type: 'message', messageId: outcome.message.messageId,
            text: outcome.message.text });
        }
        if (outcome.code === 'created') {
          const updated = await this.load();
          if (updated) await this.schedule(updated);
        }
      } else {
        this.send(ws, { type: 'error', code: outcome.code, message: 'Message was not accepted.',
          clientMessageId, accepted: outcome.code !== 'id_conflict' ? false : undefined });
      }
      return;
    }
    if (event.type === 'receipt') {
      if (typeof event.messageId !== 'string') {
        this.send(ws, { type: 'error', code: 'receipt_rejected', message: 'Invalid recipient receipt.' });
        return;
      }
      const outcome = await this.ctx.storage.transaction(async txn => {
        const current = await txn.get<SessionRecord>('session');
        if (!current) return null;
        const message = current.messages.find(item => item.messageId === event.messageId);
        if (!message || (message.senderRole ?? 'deaf') === role) return null;
        if (message.receivedAt === null) message.receivedAt = Date.now();
        current.lastActivityAt = Date.now();
        await txn.put('session', current);
        return message;
      });
      if (!outcome) {
        this.send(ws, { type: 'error', code: 'receipt_rejected', message: 'Unknown message ID.' });
        return;
      }
      this.sendRole(outcome.senderRole ?? 'deaf', { type: 'delivered', messageId: outcome.messageId,
        clientMessageId: outcome.clientMessageId });
      const updated = await this.load();
      if (updated) await this.schedule(updated);
      return;
    }
    this.send(ws, { type: 'error', code: 'invalid_event', message: 'Unknown session event.' });
  }

  webSocketClose(ws: WebSocket): void {
    const role = this.roleOf(ws);
    if (!role) return;
    if (this.sockets(role).length === 0) {
      this.clearActivity(role);this.activity.reset(role);
      this.sendRole(role === 'deaf' ? 'hearing' : 'deaf', { type: 'peer_left', role });
    }
  }

  webSocketError(ws: WebSocket): void {
    this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    const record = await this.load();
    if (!record) return;
    const reason = expirationReason(record.createdAt, record.lastActivityAt, Date.now());
    if (reason) await this.finish(reason);
    else await this.schedule(record);
  }
}
