import type { AttemptScope, NonTextResult, SourceInput } from './providerResult';

/** F1 development simulator identity. It cannot claim a live Uni-Sign model run. */
export const F1_SIMULATOR_PROVIDER_ID = 'enme-f1-local-simulator';
export type F1SimulatorOutcome = 'success' | 'error' | 'timeout' | 'unavailable' | 'abstain';

/** A local transport failure carries no prediction and cannot enter the review/send path. */
export function localBoundaryFailure(
  scope: AttemptScope,
  source: SourceInput,
  status: 'ERROR' | 'TIMEOUT',
  reasonCode: string
): NonTextResult {
  return {
    schemaVersion: 'enme.e10.v1', resultId: `${scope.attemptId}:local-${status.toLowerCase()}`,
    ...scope, source, status, origin: 'NOT_GENERATED',
    requestedProviderId: F1_SIMULATOR_PROVIDER_ID, reasonCode,
    timing: { scope: 'NOT_MEASURED', durationsMs: {} },
    evidenceFlags: ['F1_LOCAL_TRANSPORT_FAILURE']
  };
}
