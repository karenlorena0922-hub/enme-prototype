import { INVITE_TTL_MS, MAX_SESSION_MS, splitToken } from './sessionLogic';
import { validRunId } from './hybridRolePolicy';
import { parseAttempt, simulate } from './inferenceBoundary';
import { validateProviderResult } from '../src/interpretation/providerResult';
import {handleB01} from './b01Adapter';
export { SessionDO } from './SessionDO';

interface Env {
  ASSETS: Fetcher;
  SESSIONS: DurableObjectNamespace;
  F7_LOCAL_SECRET?: string;
  F7_RGB_PROVIDER_ENABLED?: string;
  B01_LOCAL_SECRET?: string;
  B02_REFERENCE_ENABLED?: string;
  B09_EXPERIMENTAL_MODELS?:string;
}

const API_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
};

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: API_HEADERS });
}

function error(code: string, message: string, status: number): Response {
  return json({ code, message }, status);
}

function randomPart(bytes: number): string {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = '';
  for (const value of values) binary += String.fromCharCode(value);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  let binary = '';
  for (const value of new Uint8Array(digest)) binary += String.fromCharCode(value);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function bodyObject(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return null;
  if (Number(request.headers.get('Content-Length') || 0) > 4096) return null;
  const body = await request.text();
  if (body.length > 4096) return null;
  try {
    const value: unknown = JSON.parse(body);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  const url = new URL(request.url);
  const expected = new URL(url.origin);
  if (expected.protocol === 'ws:') expected.protocol = 'http:';
  if (expected.protocol === 'wss:') expected.protocol = 'https:';
  return origin === expected.origin;
}

function stubFor(env: Env, sessionId: string): DurableObjectStub {
  return env.SESSIONS.get(env.SESSIONS.idFromName(sessionId));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }
    if (!sameOrigin(request)) return error('forbidden_origin', 'This request must come from the same application origin.', 403);
    if(url.pathname.startsWith('/api/b01/'))return handleB01(request,{secret:env.B01_LOCAL_SECRET,allowRecorded:env.B02_REFERENCE_ENABLED==='1',experimentalModels:env.B09_EXPERIMENTAL_MODELS==='1',session:id=>stubFor(env,id),hashSecret});
    if (url.pathname === '/api/health' && request.method === 'GET') {
      return json({ ok: true, mode: 'mock', localOnly: true });
    }
    if (url.pathname === '/api/sessions' && request.method === 'POST') {
      const body=await bodyObject(request);
      if (!body || (body.hybridRunId!==undefined&&!validRunId(body.hybridRunId))) return error('invalid_request', 'Expected a valid session request.', 400);
      const sessionId = randomPart(16);
      const inviteSecret = randomPart(32);
      const deafSecret = randomPart(32);
      const inviteToken = sessionId + '.' + inviteSecret;
      const deafToken = sessionId + '.' + deafSecret;
      const now = Date.now();
      const inviteExpiresAt = now + INVITE_TTL_MS;
      const expiresAt = now + MAX_SESSION_MS;
      const response = await stubFor(env, sessionId).fetch(new Request('https://session.internal/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId, createdAt: now, inviteExpiresAt, expiresAt,
          inviteSecretHash: await hashSecret(inviteSecret),
          deafSecretHash: await hashSecret(deafSecret), hybridRunId:body.hybridRunId
        })
      }));
      if (!response.ok) return error('session_unavailable', 'Could not create a temporary session.', 503);
      const inviteUrl = url.origin + '/#invite=' + encodeURIComponent(inviteToken);
      return json({ sessionId, deafToken, inviteToken, inviteUrl, inviteExpiresAt, expiresAt }, 201);
    }
    if (url.pathname === '/api/sessions/redeem' && request.method === 'POST') {
      const body = await bodyObject(request);
      const parsed = splitToken(body?.inviteToken);
      if (!parsed) return error('invalid_token', 'Invitation token is invalid.', 400);
      const hearingSecret = randomPart(32);
      const hearingToken = parsed.sessionId + '.' + hearingSecret;
      const response = await stubFor(env, parsed.sessionId).fetch(new Request('https://session.internal/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteSecretHash: await hashSecret(parsed.secret),
          hearingSecretHash: await hashSecret(hearingSecret),
          hybrid:body?.hybrid===true
        })
      }));
      if (!response.ok) return response;
      const result = await response.json() as { sessionId: string; expiresAt: number };
      return body?.hybrid === true ? json({...result,redemptionValidated:true}) : json({ ...result, hearingToken });
    }
    if(url.pathname==='/api/sessions/hybrid/activate'&&request.method==='POST'){
      if(!['127.0.0.1','localhost'].includes(url.hostname))return error('local_only','Laptop activation is local only.',403);
      const authorization=request.headers.get('Authorization');
      const parsed=authorization?.startsWith('Bearer ')?splitToken(authorization.slice(7)):null;
      const body=await bodyObject(request);
      if(!parsed||body?.sessionId!==parsed.sessionId)return error('forbidden_role','Authenticated session owner required.',403);
      if(!validRunId(body.runId)||!validRunId(body.activationId))return error('invalid_activation','Invalid test run binding.',400);
      const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(parsed.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
      const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(JSON.stringify(['enme-hybrid-speaking-v1',parsed.sessionId,body.runId,body.activationId]))));
      let binary='';for(const value of bytes)binary+=String.fromCharCode(value);
      const secret=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
      const granted=await stubFor(env,parsed.sessionId).fetch(new Request('https://session.internal/hybrid/activate',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:parsed.sessionId,runId:body.runId,activationId:body.activationId,deafSecretHash:await hashSecret(parsed.secret),hearingSecretHash:await hashSecret(secret)})
      }));
      if(!granted.ok)return granted;
      const result=await granted.json() as {expiresAt:number;replayed:boolean};
      return json({...result,sessionId:parsed.sessionId,runId:body.runId,activationId:body.activationId,hearingToken:parsed.sessionId+'.'+secret});
    }
    if (url.pathname === '/api/sessions/connect' && request.method === 'GET') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return error('upgrade_required', 'WebSocket upgrade required.', 426);
      }
      const parsed = splitToken(url.searchParams.get('token'));
      if (!parsed) return error('invalid_token', 'Session token is invalid.', 403);
      return stubFor(env, parsed.sessionId).fetch(request);
    }
    if (url.pathname === '/api/inference/attempts' && request.method === 'POST') {
      if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
        return error('local_only', 'The F1 simulator is available only on localhost.', 404);
      }
      const authorization = request.headers.get('Authorization');
      const parsed = authorization?.startsWith('Bearer ') ? splitToken(authorization.slice(7)) : null;
      const attempt = parseAttempt(await bodyObject(request));
      if (!parsed || !attempt || parsed.sessionId !== attempt.sessionId) {
        return error('invalid_inference_attempt', 'Invalid or expired inference attempt.', 400);
      }
      const stub = stubFor(env, parsed.sessionId);
      const registered = await stub.fetch(new Request('https://session.internal/inference/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempt, deafSecretHash: await hashSecret(parsed.secret) })
      }));
      if (!registered.ok) return registered;
      const registration = await registered.json() as { status: 'registered' | 'duplicate' };
      if (registration.status === 'duplicate') return json({ status: 'duplicate', attemptId: attempt.attemptId });
      // This local simulator is invoked only by Worker code after Deaf-token verification.
      // No browser-facing route accepts provider results or LIVE_GENERATED claims.
      const result = simulate(attempt);
      const completedAtUtc = new Date().toISOString();
      const completion = await stub.fetch(new Request('https://session.internal/inference/complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempt, result, completedAtUtc })
      }));
      if (!completion.ok) return completion;
      return json({ status: 'completed', attemptId: attempt.attemptId, completedAtUtc }, 202);
    }
    if (url.pathname === '/api/capture/turns' && request.method === 'POST') {
      if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !env.F7_LOCAL_SECRET ||
          !request.headers.get('Content-Type')?.startsWith('application/vnd.enme.frames-v1'))
        return error('local_unavailable', 'Local capture service unavailable.', 404);
      const provider = request.headers.get('X-Enme-Capture-Provider');
      if (provider !== null && provider !== 'sign-language-bridge')
        return error('invalid_capture', 'Unknown capture provider.', 400);
      const rgb = provider === 'sign-language-bridge';
      if (rgb && env.F7_RGB_PROVIDER_ENABLED !== '1')
        return error('local_unavailable', 'RGB provider disabled.', 404);
      const authorization = request.headers.get('Authorization');
      const parsed = authorization?.startsWith('Bearer ') ? splitToken(authorization.slice(7)) : null;
      if (!parsed || Number(request.headers.get('Content-Length') || 0) > 34 * 1024 * 1024)
        return error('invalid_capture', 'Capture request rejected.', 400);
      const bytes = await request.arrayBuffer();
      if (bytes.byteLength < 8 || bytes.byteLength > 34 * 1024 * 1024)
        return error('invalid_capture', 'Capture size rejected.', 400);
      const view = new DataView(bytes);
      const headerBytes = view.getUint32(0);
      if (headerBytes < 2 || headerBytes > 131072 || headerBytes + 4 >= bytes.byteLength)
        return error('invalid_capture', 'Capture header rejected.', 400);
      let header: Record<string, unknown>;
      try { header = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes.slice(4, 4 + headerBytes))); }
      catch { return error('invalid_capture', 'Capture header rejected.', 400); }
      if (header.sessionId !== parsed.sessionId || header.role !== 'DEAF' || header.sourceModality !== 'LIVE_CAMERA' ||
          typeof header.turnId !== 'string' || typeof header.attemptId !== 'string' ||
          !Array.isArray(header.frames) || header.frames.length < 1 || header.frames.length > 256)
        return error('invalid_capture', 'Capture binding rejected.', 400);
      const allowed = await stubFor(env, parsed.sessionId).fetch(new Request('https://session.internal/capture/authorize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: header.sessionId, turnId: header.turnId,
          attemptId: header.attemptId, deafSecretHash: await hashSecret(parsed.secret) })
      }));
      if (!allowed.ok) return allowed;
      try {
        const response = await fetch(`http://127.0.0.1:8769/${rgb ? 'capture-rgb' : 'capture'}`, {
          method: 'POST', headers: { 'Authorization': `Bearer ${env.F7_LOCAL_SECRET}`,
            'Content-Type': 'application/vnd.enme.frames-v1' }, body: bytes,
          signal: AbortSignal.timeout(rgb ? 1200000 : 180000) });
        const outcome: unknown = await response.json();
        if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome))
          return error('invalid_provider_response', 'Invalid local service response.', 502);
        const body = outcome as Record<string, unknown>;
        if (rgb && response.ok && body.status === 'REAL') {
          try {
            const scope = { sessionId: header.sessionId as string, turnId: header.turnId as string,
              attemptId: header.attemptId as string, role: 'DEAF' as const };
            const result = validateProviderResult(body.providerResult, scope);
            const digest = await crypto.subtle.digest('SHA-256', bytes);
            const packetSha256 = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
            if (body.sessionId !== scope.sessionId || body.turnId !== scope.turnId ||
                body.attemptId !== scope.attemptId || result.status !== 'REAL' ||
                result.origin !== 'LIVE_GENERATED' || result.phase !== 'final' ||
                result.model.providerId !== 'enme-sign-language-bridge-v1' ||
                result.source.modality !== 'LIVE_CAMERA' || result.source.sourceId !== 'f7-local-camera' ||
                result.source.sha256 !== packetSha256 || result.source.frameCount !== header.frames.length)
              throw new Error('unbound RGB result');
            // Only this authenticated Worker path may mark a service result as bound to capture bytes.
            body.verifiedRgbFinal = { packetSha256, resultId: result.resultId };
          } catch { return error('invalid_provider_response', 'Unbound RGB service result.', 502); }
        }
        return json(body, response.status);
      } catch { return error('local_service_unavailable', 'Local CPU service unavailable.', 503); }
    }
    if (url.pathname === '/api/capture/cancel' && request.method === 'POST') {
      if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !env.F7_LOCAL_SECRET)
        return error('local_unavailable', 'Local capture service unavailable.', 404);
      const authorization = request.headers.get('Authorization');
      const parsed = authorization?.startsWith('Bearer ') ? splitToken(authorization.slice(7)) : null;
      const body = await bodyObject(request);
      if (!parsed || !body || Object.keys(body).sort().join(',') !== 'attemptId,sessionId,turnId' ||
          body.sessionId !== parsed.sessionId ||
          typeof body.turnId !== 'string' || typeof body.attemptId !== 'string')
        return error('invalid_capture', 'Invalid cancellation.', 400);
      const allowed = await stubFor(env, parsed.sessionId).fetch(new Request('https://session.internal/capture/cancel', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, deafSecretHash: await hashSecret(parsed.secret) })
      }));
      if (!allowed.ok) return allowed;
      try {
        const response = await fetch('http://127.0.0.1:8769/cancel', {
          method: 'POST', headers: { Authorization: `Bearer ${env.F7_LOCAL_SECRET}`,
            'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: body.sessionId, turnId: body.turnId,
            attemptId: body.attemptId }), signal: AbortSignal.timeout(5000) });
        return json(await response.json(), response.status);
      } catch { return error('local_service_unavailable', 'Cancellation service unavailable.', 503); }
    }
    return error('not_found', 'Unknown API route.', 404);
  }
} satisfies ExportedHandler<Env>;
