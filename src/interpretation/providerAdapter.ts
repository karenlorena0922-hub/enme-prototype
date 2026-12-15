import type { AttemptScope, ProviderResult } from './providerResult';
import { validateProviderResult } from './providerResult';

export interface ProviderRequest<TInput> {
  readonly scope: AttemptScope;
  readonly input: TInput;
}

/** The future hosted model, an archive reader, and UX fixtures share this port. */
export interface ContinuousAslProvider<TInput> {
  readonly providerId: string;
  readonly mode: 'MODEL' | 'ARCHIVE' | 'MOCK';
  produce(request: ProviderRequest<TInput>): Promise<ProviderResult>;
}

/** One point for binding a result to the correct request and provider. No delivery occurs here. */
export function acceptProviderResult<TInput>(
  provider: Pick<ContinuousAslProvider<TInput>, 'providerId' | 'mode'>,
  request: ProviderRequest<TInput>,
  candidate: unknown,
): ProviderResult {
  const result = validateProviderResult(candidate, request.scope);
  if (result.status === 'REAL') {
    if (result.model.providerId !== provider.providerId) throw new Error('provider identity mismatch');
    if (provider.mode === 'ARCHIVE' && result.origin !== 'ARCHIVED_REPLAY') throw new Error('archive provider cannot claim live inference');
    if (provider.mode === 'MODEL' && result.origin !== 'LIVE_GENERATED') throw new Error('model provider cannot replay archive as live');
    if (provider.mode === 'MOCK') throw new Error('MOCK provider cannot claim REAL inference');
  } else if (result.status === 'MOCK') {
    if (provider.mode !== 'MOCK') throw new Error('model or archive provider cannot claim MOCK text');
  } else if (result.requestedProviderId !== provider.providerId) {
    throw new Error('requested provider identity mismatch');
  }
  return result;
}

/** Executes only the supplied provider; E10 supplies no checkpoint or live provider implementation. */
export async function runProvider<TInput>(
  provider: ContinuousAslProvider<TInput>,
  request: ProviderRequest<TInput>,
): Promise<ProviderResult> {
  if (!provider.providerId.trim()) throw new Error('providerId is required');
  if (request.scope.role !== 'DEAF') throw new Error('only Deaf-device attempts may request ASL interpretation');
  return acceptProviderResult(provider, request, await provider.produce(request));
}
