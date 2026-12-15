const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initialModel, reduceUi, canSend } = require('../.test-build/model/stateMachine.js');
const { MOCK_FIXTURES } = require('../.test-build/model/fixtures.js');

const scope = { sessionId: 'session-f1', turnId: '1', attemptId: 'attempt-f1', role: 'DEAF' };
const source = { sourceId: 'i1-mock-fixture:clean', modality: 'SYNTHETIC_FIXTURE',
  sha256: null, frameCount: null, captureValidity: 'UNKNOWN' };
const start = () => reduceUi(initialModel(), { type: 'START_CAPTURE', scope, source });
const result = (overrides = {}) => ({
  schemaVersion: 'enme.e10.v1', resultId: 'simulated-result', ...scope, source,
  status: 'MOCK', origin: 'MOCK_FIXTURE', phase: 'final',
  originalPrediction: MOCK_FIXTURES.clean.draft, fixtureId: 'clean',
  timing: { scope: 'MOCK_FIXTURE', durationsMs: {} },
  evidenceFlags: ['SIMULATED_REMOTE'], ...overrides
});
const deliver = (model, candidate, binding = scope) => reduceUi(model, {
  type: 'PROVIDER_FINAL', result: candidate, binding, ingress: 'SIMULATED_REMOTE'
});

test('F1 simulated remote MOCK result enters existing private review but cannot deliver directly', () => {
  const model = deliver(start(), result());
  assert.equal(model.screen, 'D2H-04');
  assert.equal(model.originalInterpretation, MOCK_FIXTURES.clean.draft);
  assert.equal(model.draft, MOCK_FIXTURES.clean.draft);
  assert.equal(model.history.length, 0);
  assert.equal(model.pendingRequestId, null);
  assert.equal(canSend(model), true);
});

test('F1 rejects unlabeled fixture, forged REAL origin, stale attempt and canceled capture', () => {
  const cases = [
    [start(), result({ evidenceFlags: [] }), scope],
    [start(), result({ status: 'REAL', origin: 'LIVE_GENERATED', evidenceFlags: ['SIMULATED_REMOTE'] }), scope],
    [start(), result(), { ...scope, attemptId: 'wrong-attempt' }],
    [reduceUi(start(), { type: 'CANCEL_CAPTURE' }), result(), scope]
  ];
  for (const [model, candidate, binding] of cases) {
    const after = deliver(model, candidate, binding);
    assert.equal(after.originalInterpretation, null);
    assert.equal(canSend(after), false);
    assert.deepEqual(after.history, []);
  }
});

test('F1 nontext service result yields no translation or Send eligibility', () => {
  for (const status of ['ERROR', 'TIMEOUT', 'REAL_UNAVAILABLE', 'ABSTAIN']) {
    const failure = result({
      status, origin: 'NOT_GENERATED', phase: undefined,
      originalPrediction: undefined, fixtureId: undefined,
      timing: { scope: 'NOT_MEASURED', durationsMs: {} },
      requestedProviderId: 'enme-f1-local-simulator', reasonCode: 'SIMULATED_' + status
    });
    const after = deliver(start(), failure);
    assert.equal(after.screen, 'D2H-01');
    assert.equal(after.originalInterpretation, null);
    assert.equal(after.draft, '');
    assert.equal(canSend(after), false);
  }
});
