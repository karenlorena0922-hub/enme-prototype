const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initialModel, reduceUi, canSend } = require('../.test-build/model/stateMachine.js');
const { MOCK_FIXTURES } = require('../.test-build/model/fixtures.js');
const { createMockSignAgainResult, mockSourceForResign } = require('../.test-build/interpretation/mockProvider.js');
const { validateProviderResult } = require('../.test-build/interpretation/providerResult.js');

const go = (model, event) => reduceUi(model, event);
const scope = (overrides = {}) => ({
  sessionId: 'e11-session-a', turnId: '1', attemptId: 'attempt-a', role: 'DEAF', ...overrides
});
const source = (overrides = {}) => ({
  sourceId: 'synthetic-clean-a', modality: 'SYNTHETIC_FIXTURE', sha256: null,
  frameCount: null, captureValidity: 'UNKNOWN', ...overrides
});
const mockFinal = (attempt = scope(), input = source(), overrides = {}) => ({
  schemaVersion: 'enme.e10.v1', resultId: 'mock-final-a', ...attempt,
  source: input, timing: { scope: 'MOCK_FIXTURE', durationsMs: {} },
  evidenceFlags: [], status: 'MOCK', origin: 'MOCK_FIXTURE', phase: 'final',
  originalPrediction: MOCK_FIXTURES.clean.draft, fixtureId: 'clean', ...overrides
});
const nonText = (status, attempt = scope(), input = source()) => ({
  schemaVersion: 'enme.e10.v1', resultId: `outcome-${status}`, ...attempt,
  source: input, timing: { scope: 'NOT_MEASURED', durationsMs: {} },
  evidenceFlags: [], status, origin: 'NOT_GENERATED',
  requestedProviderId: 'unisign-unavailable', reasonCode: `test-${status}`
});
const start = (attempt = scope(), input = source(), fixtureId = 'clean') => {
  let model = initialModel(fixtureId);
  model = go(model, { type: 'START_CAPTURE', scope: attempt, source: input });
  model = go(model, { type: 'MOCK_PARTIAL', turnId: model.turnId, text: 'private partial' });
  return model;
};
const finish = (model, result, binding = scope(), ingress = 'LOCAL_MOCK') =>
  go(model, { type: 'PROVIDER_FINAL', result, binding, ingress });

test('scoped MOCK final enters the existing review path; provider output never sends directly', () => {
  let model = start();
  model = finish(model, mockFinal());
  assert.equal(model.screen, 'D2H-04');
  assert.equal(model.originalInterpretation, MOCK_FIXTURES.clean.draft);
  assert.equal(model.draft, MOCK_FIXTURES.clean.draft);
  assert.equal(canSend(model), true);
  assert.equal(model.pendingRequestId, null);
  assert.deepEqual(model.history, []);
  model = go(model, { type: 'SEND_REQUESTED' });
  const requestId = model.pendingRequestId;
  assert.ok(requestId);
  assert.equal(go(model, { type: 'SEND_REQUESTED' }).pendingRequestId, requestId);
  model = go(model, { type: 'SERVER_ACCEPTED', turnId: model.turnId, requestId });
  model = go(model, { type: 'MOCK_ACK', turnId: model.turnId, requestId });
  assert.equal(model.history.length, 1);
  assert.equal(model.sendCount, 1);
});

test('session, role, turn, attempt and binding mismatches cannot create a reviewable result', () => {
  const cases = [
    [mockFinal(scope({ sessionId: 'another-session' })), scope()],
    [mockFinal(scope({ role: 'HEARING' })), scope()],
    [mockFinal(scope({ turnId: '2' })), scope()],
    [mockFinal(scope({ attemptId: 'other-attempt' })), scope()],
    [mockFinal(), scope({ sessionId: 'another-session' })],
    [mockFinal(), scope({ attemptId: 'other-attempt' })]
  ];
  for (const [result, binding] of cases) {
    const model = finish(start(), result, binding);
    assert.equal(model.originalInterpretation, null);
    assert.equal(canSend(model), false);
    assert.deepEqual(model.history, []);
  }
});

test('input provenance mismatches and missing provenance are rejected', () => {
  const invalid = [
    mockFinal(scope(), source({ sourceId: 'another-input' })),
    mockFinal(scope(), source({ modality: 'LIVE_CAMERA' })),
    mockFinal(scope(), source({ sha256: 'a'.repeat(64) })),
    mockFinal(scope(), source({ frameCount: 87 })),
    mockFinal(scope(), source(), { source: undefined })
  ];
  for (const result of invalid) {
    const model = finish(start(), result);
    assert.equal(model.originalInterpretation, null);
    assert.equal(canSend(model), false);
  }
});

test('late response after canceled capture cannot restore a stale draft', () => {
  let model = start();
  model = go(model, { type: 'CANCEL_CAPTURE' });
  model = finish(model, mockFinal());
  assert.equal(model.originalInterpretation, null);
  assert.equal(model.draft, '');
  assert.equal(canSend(model), false);
});

test('archived replay and client-asserted live REAL are rejected even with matching source', () => {
  const archiveSource = source({
    sourceId: 'historical-clip', modality: 'ARCHIVED_VIDEO', sha256: 'a'.repeat(64), frameCount: 87
  });
  const archive = {
    ...mockFinal(scope(), archiveSource), status: 'REAL', origin: 'ARCHIVED_REPLAY',
    fixtureId: undefined, originalPrediction: 'Archived prediction',
    timing: { scope: 'ARCHIVED_OFFLINE_RUN', durationsMs: {} },
    model: { providerId: 'unisign', modelId: 'pose-only', sourceRevision: 'pinned',
      checkpointSha256: 'b'.repeat(64), loadVerification: 'STRICT_PASS' },
    archiveEvidence: { archiveSha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64),
      predictionJsonSha256: 'e'.repeat(64), strictLoadEvidenceSha256: 'f'.repeat(64) }
  };
  const liveSource = source({
    sourceId: 'hypothetical-live-input', modality: 'RECORDED_VIDEO', sha256: 'a'.repeat(64), frameCount: 87
  });
  const live = {
    ...archive, source: liveSource, origin: 'LIVE_GENERATED',
    timing: { scope: 'CURRENT_MODEL_RUN', durationsMs: {} }, archiveEvidence: undefined,
    liveRunEvidence: { runId: 'run-a', completedAtUtc: '2026-11-04T00:00:00Z', generationCallCount: 1 }
  };
  assert.equal(validateProviderResult(archive).origin, 'ARCHIVED_REPLAY');
  assert.equal(validateProviderResult(live).origin, 'LIVE_GENERATED');
  for (const [input, result] of [[archiveSource, archive], [liveSource, live]]) {
    for (const ingress of ['LOCAL_MOCK', 'NO_PROVIDER', 'TRUSTED_SERVICE']) {
      const model = finish(start(scope(), input), result, scope(), ingress);
      assert.equal(model.originalInterpretation, null);
      assert.equal(model.providerResult, null);
      assert.equal(canSend(model), false);
      assert.deepEqual(model.history, []);
    }
  }
});

test('unavailable, error, timeout and abstention are not successful translations', () => {
  for (const status of ['REAL_UNAVAILABLE', 'ERROR', 'TIMEOUT', 'ABSTAIN']) {
    const model = finish(start(), nonText(status), scope(), 'NO_PROVIDER');
    assert.equal(model.originalInterpretation, null);
    assert.equal(canSend(model), false);
    assert.deepEqual(model.history, []);
  }
});

test('Type Instead keeps the provider original immutable and requires full-message review', () => {
  const original = MOCK_FIXTURES.uncertain.draft;
  let model = start(scope(), source(), 'uncertain');
  model = finish(model, mockFinal(scope(), source(), {
    fixtureId: 'uncertain', originalPrediction: original
  }));
  assert.equal(model.screen, 'D2H-05');
  model = go(model, { type: 'CORRECT_UNCERTAIN' });
  model = go(model, { type: 'TYPE_CORRECTION' });
  model = go(model, { type: 'APPLY_SEGMENT_CORRECTION', text: 'almond milk' });
  assert.equal(model.screen, 'D2H-10');
  assert.match(model.draft, /almond milk/);
  assert.equal(model.originalInterpretation, original);
  assert.equal(model.confirmed, null);
});

test('recovered unverified review cannot Send; canceling Edit cannot mint review proof', () => {
  let model = finish(start(), mockFinal());
  model = { ...model, screen: 'D2H-10', reviewReason: 'composed', reviewedRevision: null };
  assert.equal(canSend(model), false);
  assert.equal(go(model, { type: 'SEND_REQUESTED' }), model);
  model = go(model, { type: 'OPEN_EDIT' });
  model = go(model, { type: 'CANCEL_EDIT' });
  assert.equal(canSend(model), false);
  model = go(model, { type: 'OPEN_EDIT' });
  model = go(model, { type: 'SAVE_EDIT', text: model.draft });
  assert.equal(model.screen, 'D2H-10');
  assert.equal(canSend(model), true);
});

test('Sign Again binds a fresh attempt and preserves the first prediction', () => {
  const fixture = MOCK_FIXTURES.uncertain;
  let model = finish(start(scope(), source(), 'uncertain'), mockFinal(scope(), source(), {
    fixtureId: 'uncertain', originalPrediction: fixture.draft
  }));
  const firstResult = model.providerResult;
  model = go(model, { type: 'CORRECT_UNCERTAIN' });
  model = go(model, { type: 'SIGN_CORRECTION' });
  const second = scope({ attemptId: 'attempt-b' });
  const secondSource = mockSourceForResign(fixture);
  model = go(model, { type: 'START_RESIGN', binding: second, source: secondSource });
  assert.equal(model.resigning, true);
  const result = createMockSignAgainResult(second, fixture, { text: 'almond milk', scope: 'segment' });
  const event = { type: 'MOCK_RESIGN_RESULT', binding: second, result, scope: 'segment' };
  const wrongBinding = { ...event, binding: scope({ attemptId: 'stale-attempt' }) };
  assert.equal(go(model, wrongBinding), model);
  assert.equal(go(model, { ...event, result: { ...result, attemptId: 'stale-attempt' } }), model);
  assert.equal(go(model, { ...event, result: { ...result, source: source() } }), model);
  model = go(model, event);
  assert.equal(model.resignCandidate, 'almond milk');
  assert.equal(model.resignProviderResult.originalPrediction, 'almond milk');
  assert.equal(model.providerResult, firstResult);
  assert.equal(model.originalInterpretation, fixture.draft);
  model = go(model, { type: 'APPLY_RESIGN' });
  assert.equal(model.screen, 'D2H-10');
  assert.match(model.draft, /almond milk/);
  assert.equal(model.originalInterpretation, fixture.draft);
});

test('session replacement invalidates a scoped result and forced reset clears unbound pending text', () => {
  const model = finish(start(), mockFinal());
  assert.equal(go(model, { type: 'SESSION_BOUNDARY_CHANGED', sessionId: scope().sessionId }), model);
  const changed = go(model, { type: 'SESSION_BOUNDARY_CHANGED', sessionId: 'new-session' });
  assert.equal(changed.activeScope, null);
  assert.equal(changed.originalInterpretation, null);
  assert.equal(changed.draft, '');
  assert.equal(canSend(changed), false);

  let typed = go(initialModel(), { type: 'COMPOSE_DRAFT', text: 'Tea, please.' });
  typed = go(typed, { type: 'SEND_REQUESTED' });
  assert.notEqual(typed.pendingRequestId, null);
  const cleared = go(typed, { type: 'SESSION_BOUNDARY_CHANGED', sessionId: 'new-session', force: true });
  assert.equal(cleared.pendingRequestId, null);
  assert.equal(cleared.draft, '');
  assert.equal(canSend(cleared), false);
});
