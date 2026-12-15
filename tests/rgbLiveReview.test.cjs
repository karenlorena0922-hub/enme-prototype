const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { initialModel, reduceUi, canSend } = require('../.test-build/model/stateMachine.js');
const { submitLocalCapture } = require('../.test-build/capture/transport.js');

globalThis.crypto ||= webcrypto;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const scope = { sessionId: 'local-deaf-session', turnId: '1', attemptId: 'rgb-attempt-1', role: 'DEAF' };
const pendingSource = { sourceId: 'f7-local-camera', modality: 'LIVE_CAMERA',
  sha256: null, frameCount: null, captureValidity: 'UNKNOWN' };
const capture = () => ({ scope, captureStartMonotonicMs: 1, captureEndMonotonicMs: 2,
  frames: [{ frameIndex: 0, sourceFrameIndex: 0, timestampMonotonicMs: 1,
    widthPx: 2, heightPx: 2, jpeg: new Blob([Uint8Array.from([1, 2, 3])]) }] });
const start = () => reduceUi(initialModel(), { type: 'START_CAPTURE', scope, source: pendingSource });
const finalFor = packetSha256 => ({ schemaVersion: 'enme.e10.v1', resultId: 'test-bound-final',
  ...scope, source: { ...pendingSource, sha256: packetSha256, frameCount: 1 },
  timing: { scope: 'CURRENT_MODEL_RUN', durationsMs: {} }, evidenceFlags: [],
  status: 'REAL', origin: 'LIVE_GENERATED', phase: 'final',
  originalPrediction: 'Synthetic test sentence, not a model prediction.',
  model: { providerId: 'enme-sign-language-bridge-v1', modelId: 'test-only',
    sourceRevision: 'test-only', checkpointSha256: 'a'.repeat(64), loadVerification: 'VERIFIED_OTHER' },
  liveRunEvidence: { runId: 'test-only', completedAtUtc: '2026-11-09T00:00:00Z', generationCallCount: 1 } });
const accept = (model, trusted) => reduceUi(model, { type: 'PROVIDER_FINAL',
  ingress: 'AUTHENTICATED_RGB', binding: scope, result: trusted.result, trustedRgbFinal: trusted });

async function trustedFixture(mutator = value => value) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const packetSha256 = digest(Buffer.from(options.body));
    const result = finalFor(packetSha256);
    const body = mutator({ ...scope, status: 'REAL', frameCount: 1, providerResult: result,
      verifiedRgbFinal: { packetSha256, resultId: result.resultId } });
    return { ok: true, status: 200, json: async () => body };
  };
  try { return await submitLocalCapture('deaf-test-token', capture(), undefined, 'SIGN_BRIDGE_RGB'); }
  finally { globalThis.fetch = originalFetch; }
}

test('authenticated RGB final is private until explicit Send and preserves the original after Edit', async () => {
  const outcome = await trustedFixture();
  let model = accept(start(), outcome.trustedRgbFinal);
  assert.equal(model.screen, 'D2H-04');
  assert.equal(model.providerResult.origin, 'LIVE_GENERATED');
  assert.equal(model.providerResult.source.modality, 'LIVE_CAMERA');
  assert.equal(model.history.length, 0);
  model = reduceUi(model, { type: 'OPEN_EDIT' });
  model = reduceUi(model, { type: 'SAVE_EDIT', text: 'User corrected sentence.' });
  assert.equal(model.screen, 'D2H-10');
  assert.equal(model.originalInterpretation, outcome.providerResult.originalPrediction);
  assert.equal(model.providerResult.originalPrediction, outcome.providerResult.originalPrediction);
  assert.equal(canSend(model), true);
  model = reduceUi(model, { type: 'SEND_REQUESTED' });
  const requestId = model.pendingRequestId;
  assert.ok(requestId);
  assert.equal(reduceUi(model, { type: 'SEND_REQUESTED' }).pendingRequestId, requestId);
  assert.equal(model.history.length, 0);
  model = reduceUi(model, { type: 'SERVER_ACCEPTED', turnId: 1, requestId });
  model = reduceUi(model, { type: 'MOCK_ACK', turnId: 1, requestId });
  assert.deepEqual(model.history.map(item => item.text), ['User corrected sentence.']);
});

test('untrusted labels, changed binding, stale capture and forged Worker proof cannot enter review', async () => {
  const trusted = (await trustedFixture()).trustedRgbFinal;
  const base = start();
  for (const event of [
    { ingress: 'NO_PROVIDER', result: trusted.result },
    { ingress: 'AUTHENTICATED_RGB', result: trusted.result, trustedRgbFinal: { ...trusted } },
    { ingress: 'AUTHENTICATED_RGB', result: { ...trusted.result, attemptId: 'other' }, trustedRgbFinal: trusted },
  ]) {
    const model = reduceUi(base, { type: 'PROVIDER_FINAL', binding: scope, ...event });
    assert.equal(model.providerResult, null);
    assert.equal(canSend(model), false);
  }
  const stale = reduceUi(base, { type: 'CANCEL_CAPTURE' });
  assert.equal(accept(stale, trusted).providerResult, null);
  const wrongSession = reduceUi(base, { type: 'PROVIDER_FINAL', ingress: 'AUTHENTICATED_RGB',
    binding: { ...scope, sessionId: 'another-session' }, result: trusted.result, trustedRgbFinal: trusted });
  assert.equal(wrongSession.providerResult, null);
  const wrongRole = reduceUi(base, { type: 'PROVIDER_FINAL', ingress: 'AUTHENTICATED_RGB',
    binding: { ...scope, role: 'HEARING' }, result: trusted.result, trustedRgbFinal: trusted });
  assert.equal(wrongRole.providerResult, null);
  await assert.rejects(trustedFixture(body => ({ ...body,
    verifiedRgbFinal: { ...body.verifiedRgbFinal, packetSha256: 'b'.repeat(64) } })),
  /RGB_TRUSTED_FINAL_REJECTED/);
});

test('RGB failure returns to Ready without a reviewable translation or automatic Send', () => {
  const failure = { schemaVersion: 'enme.e10.v1', resultId: 'rgb-error', ...scope,
    source: { ...pendingSource, sha256: 'c'.repeat(64), frameCount: 1 },
    timing: { scope: 'NOT_MEASURED', durationsMs: {} }, evidenceFlags: [],
    status: 'ERROR', origin: 'NOT_GENERATED', requestedProviderId: 'enme-sign-language-bridge-v1',
    reasonCode: 'MODEL_RUNTIME_ERROR' };
  const model = reduceUi(start(), { type: 'PROVIDER_FINAL', ingress: 'NO_PROVIDER', binding: scope,
    result: failure });
  assert.equal(model.screen, 'D2H-01');
  assert.equal(model.providerResult.status, 'ERROR');
  assert.equal(model.draft, '');
  assert.equal(canSend(model), false);
  assert.deepEqual(model.history, []);
});

test('Sign Again retains earlier genuine result and requires a new capture attempt', async () => {
  const trusted = (await trustedFixture()).trustedRgbFinal;
  let model = accept(start(), trusted);
  model = reduceUi(model, { type: 'SIGN_AGAIN_REAL' });
  assert.equal(model.screen, 'D2H-01');
  assert.equal(model.previousRealResult.originalPrediction, trusted.result.originalPrediction);
  assert.equal(model.draft, '');
  assert.equal(canSend(model), false);
  assert.equal(accept(model, trusted).providerResult, null);
});

// Historical private model evidence is intentionally excluded from the distributable demo.
test.skip('verified Modal Painting evidence stays a recorded technical fixture, never a live phone result', () => {
  const root = join(__dirname, '..', 'service', 'alternative_provider', 'private_rgb',
    'painting_local_003', 'modal_results_20261109_retry1');
  const bytes = readFileSync(join(root, 'result.json'));
  const hashes = JSON.parse(readFileSync(join(root, 'sha256.json'), 'utf8'));
  assert.equal(digest(bytes), hashes['result.json']);
  const historical = JSON.parse(bytes);
  assert.equal(historical.source.modality, 'RECORDED_VIDEO');
  assert.match(historical.originalPrediction, /running shoes/);
  const model = reduceUi(start(), { type: 'PROVIDER_FINAL', ingress: 'AUTHENTICATED_RGB',
    binding: scope, result: historical });
  assert.equal(model.providerResult, null);
});
