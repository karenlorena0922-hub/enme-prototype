import type { MockFixture } from '../model/fixtures';
import type { SignAgainProposal } from './adapter';
import type { AttemptScope, MockResult, NonTextResult, SourceInput } from './providerResult';
import { acceptProviderResult } from './providerAdapter';

/** Local UX fixture identity. It is never a model or a live camera source. */
export const MOCK_PROVIDER_ID = 'enme-i1-local-mock';

export function mockSourceForFixture(fixture: MockFixture): SourceInput {
  return {
    sourceId: `i1-mock-fixture:${fixture.id}`,
    modality: 'SYNTHETIC_FIXTURE',
    sha256: null,
    frameCount: null,
    captureValidity: 'UNKNOWN',
  };
}

export function mockSourceForResign(fixture: MockFixture): SourceInput {
  return { ...mockSourceForFixture(fixture), sourceId: `i1-mock-resign:${fixture.id}` };
}

/** Constructs a final text result only for the existing I1 MOCK demonstration. */
export function createMockFinalResult(scope: AttemptScope, fixture: MockFixture): MockResult {
  const candidate: MockResult = {
    schemaVersion: 'enme.e10.v1',
    resultId: `${scope.attemptId}:mock-final`,
    ...scope,
    status: 'MOCK',
    origin: 'MOCK_FIXTURE',
    phase: 'final',
    originalPrediction: fixture.draft,
    fixtureId: fixture.id,
    source: mockSourceForFixture(fixture),
    timing: { scope: 'MOCK_FIXTURE', durationsMs: {}, note: 'I1 timed text fixture; no measured model latency.' },
    evidenceFlags: ['SYNTHETIC_UX_FIXTURE'],
  };
  return acceptProviderResult(
    { providerId: MOCK_PROVIDER_ID, mode: 'MOCK' },
    { scope, input: { fixtureId: fixture.id } },
    candidate,
  ) as MockResult;
}

/** Sign Again is a separate MOCK attempt; an empty fixture response is an explicit abstention. */
export function createMockSignAgainResult(
  scope: AttemptScope,
  fixture: MockFixture,
  proposal: SignAgainProposal,
): MockResult | NonTextResult {
  const base = {
    schemaVersion: 'enme.e10.v1' as const,
    resultId: `${scope.attemptId}:mock-sign-again`,
    ...scope,
    source: mockSourceForResign(fixture),
    timing: { scope: 'MOCK_FIXTURE' as const, durationsMs: {}, note: 'I1 Sign Again fixture; no model run.' },
    evidenceFlags: ['SYNTHETIC_UX_FIXTURE'],
  };
  const text = proposal.text?.trim();
  const candidate: MockResult | NonTextResult = text ? {
    ...base, status: 'MOCK', origin: 'MOCK_FIXTURE', phase: 'final',
    originalPrediction: text, fixtureId: `${fixture.id}:sign-again`,
  } : {
    ...base, status: 'ABSTAIN', origin: 'NOT_GENERATED',
    requestedProviderId: MOCK_PROVIDER_ID, reasonCode: 'MOCK_REPEAT_EMPTY',
  };
  return acceptProviderResult(
    { providerId: MOCK_PROVIDER_ID, mode: 'MOCK' },
    { scope, input: { fixtureId: fixture.id, purpose: 'SIGN_AGAIN' } },
    candidate,
  ) as MockResult | NonTextResult;
}
