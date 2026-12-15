import { MOCK_FIXTURES } from '../src/model/fixtures';
import { validateProviderResult, type ProviderResult, type SourceInput } from '../src/interpretation/providerResult';

export const F1_PROVIDER = 'enme-f1-local-simulator';
export const ATTEMPT_TTL_MS = 120_000;
export type SimScenario = 'success' | 'timeout' | 'error' | 'unavailable' | 'abstain';
export interface InferenceAttempt {
  sessionId: string; turnId: string; attemptId: string; role: 'DEAF';
  source: SourceInput; providerId: typeof F1_PROVIDER; requestedAtUtc: string;
  simulator: { fixtureId: keyof typeof MOCK_FIXTURES; scenario: SimScenario };
}

export function parseAttempt(value: unknown, now = Date.now()): InferenceAttempt | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.sessionId !== 'string' || !v.sessionId || typeof v.turnId !== 'string' || !/^[1-9][0-9]*$/.test(v.turnId) ||
      !Number.isSafeInteger(Number(v.turnId)) ||
      typeof v.attemptId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(v.attemptId) ||
      v.role !== 'DEAF' || v.providerId !== F1_PROVIDER || typeof v.requestedAtUtc !== 'string') return null;
  const requested = Date.parse(v.requestedAtUtc);
  if (!Number.isFinite(requested) || now - requested > ATTEMPT_TTL_MS || requested - now > 30_000) return null;
  if (!v.simulator || typeof v.simulator !== 'object' || Array.isArray(v.simulator)) return null;
  const sim = v.simulator as Record<string, unknown>;
  if (typeof sim.fixtureId !== 'string' || !Object.prototype.hasOwnProperty.call(MOCK_FIXTURES, sim.fixtureId) ||
      !['success', 'timeout', 'error', 'unavailable', 'abstain'].includes(String(sim.scenario))) return null;
  if (!v.source || typeof v.source !== 'object' || Array.isArray(v.source)) return null;
  const source = v.source as Record<string, unknown>;
  if (source.sourceId !== `i1-mock-fixture:${sim.fixtureId}` || source.modality !== 'SYNTHETIC_FIXTURE' ||
      source.sha256 !== null || source.frameCount !== null || source.captureValidity !== 'UNKNOWN') return null;
  // Retain only contract fields; arbitrary client properties must not be stored or echoed.
  return {
    sessionId: v.sessionId, turnId: v.turnId, attemptId: v.attemptId, role: 'DEAF',
    providerId: F1_PROVIDER, requestedAtUtc: v.requestedAtUtc,
    source: { sourceId: source.sourceId as string, modality: 'SYNTHETIC_FIXTURE',
      sha256: null, frameCount: null, captureValidity: 'UNKNOWN' },
    simulator: { fixtureId: sim.fixtureId as keyof typeof MOCK_FIXTURES, scenario: sim.scenario as SimScenario },
  };
}

export function sameAttempt(a: InferenceAttempt, b: InferenceAttempt): boolean {
  return a.sessionId === b.sessionId && a.turnId === b.turnId && a.attemptId === b.attemptId &&
    a.role === b.role && a.providerId === b.providerId && a.requestedAtUtc === b.requestedAtUtc &&
    a.simulator.fixtureId === b.simulator.fixtureId && a.simulator.scenario === b.simulator.scenario &&
    a.source.sourceId === b.source.sourceId && a.source.modality === b.source.modality &&
    a.source.sha256 === b.source.sha256 && a.source.frameCount === b.source.frameCount &&
    a.source.captureValidity === b.source.captureValidity;
}

export interface StoredAttempt {
  request: InferenceAttempt; receivedAt: number; completedAtUtc: string | null;
}

/** State guard shared by the DO transaction and deterministic replay/expiry tests. */
export function completionStatus(
  attempts: StoredAttempt[], attempt: InferenceAttempt, completedAtUtc: string, now = Date.now(),
): 'ready' | 'mismatch' | 'duplicate' | 'expired' | 'stale' | 'invalid_timestamp' {
  const entry = attempts.find(item => item.request.attemptId === attempt.attemptId);
  if (!entry || !sameAttempt(entry.request, attempt)) return 'mismatch';
  if (entry.completedAtUtc !== null) return 'duplicate';
  if (now - entry.receivedAt > ATTEMPT_TTL_MS) return 'expired';
  if (attempts[attempts.length - 1] !== entry) return 'stale';
  const completedMs = Date.parse(completedAtUtc);
  if (!Number.isFinite(completedMs) || completedMs < entry.receivedAt || completedMs > now + 5_000) return 'invalid_timestamp';
  return 'ready';
}

/** Development-only server code. It never runs an ASL model or handles media. */
export function simulate(attempt: InferenceAttempt): ProviderResult {
  const base = {
    schemaVersion: 'enme.e10.v1' as const,
    resultId: `${attempt.attemptId}:f1-simulated`,
    sessionId: attempt.sessionId, turnId: attempt.turnId, attemptId: attempt.attemptId,
    role: 'DEAF' as const, source: attempt.source,
    timing: { scope: 'MOCK_FIXTURE' as const, durationsMs: {}, note: 'SIMULATED_REMOTE local fixture; no model runtime.' },
    evidenceFlags: ['SIMULATED_REMOTE', 'SYNTHETIC_UX_FIXTURE'],
  };
  const result: ProviderResult = attempt.simulator.scenario === 'success'
    ? { ...base, status: 'MOCK', origin: 'MOCK_FIXTURE', phase: 'final',
        originalPrediction: MOCK_FIXTURES[attempt.simulator.fixtureId].draft,
        fixtureId: attempt.simulator.fixtureId }
    : { ...base, status: ({ timeout: 'TIMEOUT', error: 'ERROR', unavailable: 'REAL_UNAVAILABLE', abstain: 'ABSTAIN' } as const)[attempt.simulator.scenario],
        origin: 'NOT_GENERATED', requestedProviderId: F1_PROVIDER,
        reasonCode: `F1_SIMULATED_${attempt.simulator.scenario.toUpperCase()}` };
  return validateProviderResult(result, attempt);
}
