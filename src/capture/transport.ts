import type { CompletedVideoCapture } from './boundedFrameCapture';
import type { ProviderResult } from '../interpretation/providerResult';
import { validateProviderResult } from '../interpretation/providerResult';

export type CaptureProvider = 'UNISIGN_POSE' | 'SIGN_BRIDGE_RGB';
const verifiedRgbFinals = new WeakSet<object>();
/** Issued only after the authenticated Worker has bound a service result to the capture bytes. */
export interface TrustedRgbFinal { readonly result: ProviderResult; readonly packetSha256: string }
export const isTrustedRgbFinal = (value: unknown): value is TrustedRgbFinal =>
  typeof value === 'object' && value !== null && verifiedRgbFinals.has(value);

export interface LocalCaptureOutcome {
  status: 'MODEL_INPUT_READY' | 'ERROR' | 'TIMEOUT' | 'ABSTAIN' | 'REAL_UNAVAILABLE' | 'REAL';
  reasonCode?: string;
  sessionId: string;
  turnId: string;
  attemptId: string;
  frameCount?: number;
  poseSha256?: string;
  manifestSha256?: string;
  inferenceStatus?: 'REAL_UNAVAILABLE';
  providerResult?: ProviderResult;
  trustedRgbFinal?: TrustedRgbFinal;
  verifiedRgbFinal?: { packetSha256: string; resultId: string };
  stageMs?: {
    hashAndValidate: number;
    rgbToPose: number;
    poseToModelInput: number;
    extractor?: Record<string, number>;
    preparation?: Record<string, number>;
  };
}

const sha256 = async (bytes: ArrayBuffer): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(value => value.toString(16).padStart(2, '0')).join('');

/** Shared binary encoding; no reindexing of the actual source-frame counters. */
export async function encodeCompletedCapture(capture: CompletedVideoCapture,sourceModality:'LIVE_CAMERA'|'RECORDED_VIDEO'='LIVE_CAMERA'):Promise<Uint8Array<ArrayBuffer>> {
  if(capture.continuityPolicy==='MOCK_OBSERVATION')throw new Error('MOCK_CAPTURE_NOT_MODEL_INPUT');
  const frameBytes = await Promise.all(capture.frames.map(frame => frame.jpeg.arrayBuffer()));
  const frames = await Promise.all(capture.frames.map(async (frame, index) => ({
    frameIndex: frame.frameIndex, sourceFrameIndex: frame.sourceFrameIndex,
    timestampMs: frame.timestampMonotonicMs, widthPx: frame.widthPx,
    heightPx: frame.heightPx, bytes: frameBytes[index].byteLength,
    sha256: await sha256(frameBytes[index]),
  })));
  const header = { schema: 'enme.frames.v1', ...capture.scope, role: 'DEAF',
    sourceModality,
    captureStartMs: capture.captureStartMonotonicMs,
    captureEndMs: capture.captureEndMonotonicMs, frames };
  const encoded = new TextEncoder().encode(JSON.stringify(header));
  const total = 4 + encoded.length + frameBytes.reduce((sum, value) => sum + value.byteLength, 0);
  if (encoded.length > 131072 || total > 34 * 1024 * 1024) throw new Error('CAPTURE_SIZE_LIMIT');
  const payload = new Uint8Array(total);
  new DataView(payload.buffer).setUint32(0, encoded.length);
  payload.set(encoded, 4);
  let offset = 4 + encoded.length;
  for (const frame of frameBytes) { payload.set(new Uint8Array(frame), offset); offset += frame.byteLength; }
  return payload;
}

/** The Worker receives only this one bounded, user-completed turn. */
export async function submitLocalCapture(token: string, capture: CompletedVideoCapture,
                                         signal?: AbortSignal,
                                         provider: CaptureProvider = 'UNISIGN_POSE'): Promise<LocalCaptureOutcome> {
  const payload=await encodeCompletedCapture(capture);
  const response = await fetch('/api/capture/turns', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`,
      'Content-Type': 'application/vnd.enme.frames-v1',
      ...(provider === 'SIGN_BRIDGE_RGB' ? { 'X-Enme-Capture-Provider': 'sign-language-bridge' } : {}) },
    body: payload, signal,
  });
  const result = await response.json() as LocalCaptureOutcome;
  if (!response.ok || result.sessionId !== capture.scope.sessionId ||
      result.turnId !== capture.scope.turnId || result.attemptId !== capture.scope.attemptId)
    throw new Error(result.reasonCode || 'CAPTURE_RESULT_REJECTED');
  if (provider === 'SIGN_BRIDGE_RGB' && result.status === 'REAL') {
    const packetSha256 = await sha256(payload.buffer);
    const final = validateProviderResult(result.providerResult, { ...capture.scope, role: 'DEAF' });
    if (!result.verifiedRgbFinal || result.verifiedRgbFinal.packetSha256 !== packetSha256 ||
        result.verifiedRgbFinal.resultId !== final.resultId || final.status !== 'REAL' ||
        final.origin !== 'LIVE_GENERATED' || final.phase !== 'final' ||
        final.model.providerId !== 'enme-sign-language-bridge-v1' ||
        final.source.modality !== 'LIVE_CAMERA' || final.source.sourceId !== 'f7-local-camera' ||
        final.source.sha256 !== packetSha256 || final.source.frameCount !== capture.frames.length)
      throw new Error('RGB_TRUSTED_FINAL_REJECTED');
    const trusted = Object.freeze({ result: final, packetSha256 });
    verifiedRgbFinals.add(trusted);
    result.trustedRgbFinal = trusted;
  }
  return result;
}

export async function cancelLocalCapture(token: string, scope: {
  sessionId: string; turnId: string; attemptId: string
}): Promise<void> {
  try {
    await fetch('/api/capture/cancel', { method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(scope), signal: AbortSignal.timeout(5000) });
  } catch { /* Local service also deletes temporary input after bounded work. */ }
}
