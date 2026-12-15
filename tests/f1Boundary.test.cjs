const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseAttempt, sameAttempt, simulate, completionStatus, ATTEMPT_TTL_MS, F1_PROVIDER } =
  require('../.test-build/f1/worker/inferenceBoundary.js');

const now = Date.parse('2026-11-05T15:00:00.000Z');
const input = (overrides = {}) => ({
  sessionId: 'session-a', turnId: '1', attemptId: 'attempt-12345', role: 'DEAF',
  source: { sourceId: 'i1-mock-fixture:clean', modality: 'SYNTHETIC_FIXTURE',
    sha256: null, frameCount: null, captureValidity: 'UNKNOWN' },
  providerId: F1_PROVIDER, requestedAtUtc: new Date(now).toISOString(),
  simulator: { fixtureId: 'clean', scenario: 'success' }, ...overrides
});

test('F1 attempt parser binds the exact synthetic source and a recent Deaf request', () => {
  const valid = parseAttempt(input(), now);
  assert.ok(valid);
  const sanitized = parseAttempt(input({ privateExtra: 'must-not-be-stored',
    source: { ...input().source, extra: 'must-not-be-echoed' } }), now);
  assert.ok(sanitized);
  assert.equal('privateExtra' in sanitized, false);
  assert.equal('extra' in sanitized.source, false);
  const invalid = [
    input({ role: 'HEARING' }),
    input({ providerId: 'client-claimed-real' }),
    input({ source: { ...input().source, modality: 'ARCHIVED_VIDEO' } }),
    input({ source: { ...input().source, sourceId: 'wrong-fixture' } }),
    input({ requestedAtUtc: new Date(now - ATTEMPT_TTL_MS - 1).toISOString() }),
    input({ requestedAtUtc: new Date(now + 30_001).toISOString() }),
    input({ simulator: { fixtureId: 'clean', scenario: 'live' } }),
    input({ turnId: '9007199254740993' }),
    input({ source: { ...input().source, sourceId: 'i1-mock-fixture:toString' },
      simulator: { fixtureId: 'toString', scenario: 'success' } }),
    input({ source: { ...input().source, sourceId: 'i1-mock-fixture:__proto__' },
      simulator: { fixtureId: '__proto__', scenario: 'success' } })
  ];
  for (const candidate of invalid) assert.equal(parseAttempt(candidate, now), null);
});

test('F1 completion guard rejects replay, expired, stale and mismatched server responses', () => {
  const attempt = parseAttempt(input(), now);
  assert.ok(attempt);
  const entry = { request: attempt, receivedAt: now, completedAtUtc: null };
  const completed = new Date(now + 10).toISOString();
  assert.equal(completionStatus([entry], attempt, completed, now + 10), 'ready');
  assert.equal(completionStatus([], attempt, completed, now + 10), 'mismatch');
  assert.equal(completionStatus([entry], { ...attempt, sessionId: 'other-session' }, completed, now + 10), 'mismatch');
  assert.equal(completionStatus([{ ...entry, completedAtUtc: completed }], attempt, completed, now + 10), 'duplicate');
  assert.equal(completionStatus([entry], attempt, completed, now + ATTEMPT_TTL_MS + 1), 'expired');
  const newer = { request: { ...attempt, attemptId: 'replacement-attempt' }, receivedAt: now + 1, completedAtUtc: null };
  assert.equal(completionStatus([entry, newer], attempt, completed, now + 10), 'stale');
  assert.equal(completionStatus([entry], attempt, new Date(now - 1).toISOString(), now + 10), 'invalid_timestamp');
  assert.equal(completionStatus([entry], attempt, new Date(now + 10_000).toISOString(), now + 10), 'invalid_timestamp');
});

test('F1 attempt identity rejects same-ID changes to source, time or simulator outcome', () => {
  const original = parseAttempt(input(), now);
  assert.ok(original);
  assert.equal(sameAttempt(original, parseAttempt(input(), now)), true);
  for (const changed of [
    input({ source: { ...input().source, sourceId: 'i1-mock-fixture:uncertain' },
      simulator: { fixtureId: 'uncertain', scenario: 'success' } }),
    input({ requestedAtUtc: new Date(now + 1).toISOString() }),
    input({ simulator: { fixtureId: 'clean', scenario: 'error' } })
  ]) {
    const parsed = parseAttempt(changed, now);
    assert.ok(parsed);
    assert.equal(sameAttempt(original, parsed), false);
  }
});

test('F1 simulator emits only E10 MOCK or explicit nontext outcomes with provenance', () => {
  for (const scenario of ['success', 'error', 'timeout', 'unavailable', 'abstain']) {
    const attempt = parseAttempt(input({ simulator: { fixtureId: 'clean', scenario } }), now);
    assert.ok(attempt);
    const result = simulate(attempt);
    assert.equal(result.schemaVersion, 'enme.e10.v1');
    assert.equal(result.sessionId, attempt.sessionId);
    assert.equal(result.attemptId, attempt.attemptId);
    assert.deepEqual(result.source, attempt.source);
    assert.ok(result.evidenceFlags.includes('SIMULATED_REMOTE'));
    assert.notEqual(result.status, 'REAL');
    if (scenario === 'success') {
      assert.equal(result.status, 'MOCK');
      assert.equal(result.origin, 'MOCK_FIXTURE');
      assert.equal(result.originalPrediction, 'I would like an iced coffee with oat milk.');
    } else {
      assert.equal(result.origin, 'NOT_GENERATED');
      assert.equal(result.originalPrediction, undefined);
    }
  }
});
