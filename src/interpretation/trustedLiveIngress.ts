import type { AttemptScope, ProviderResult } from './providerResult';
import type { ProviderRequest } from './providerAdapter';

/**
 * Future server-side port only. An implementation must authenticate the inference
 * service and bind its response to a Deaf session/turn/attempt before creating the
 * receipt. E11 provides no implementation or browser constructor for this receipt.
 * A client-supplied origin label or TypeScript cast is never authentication.
 */
declare const serverVerifiedReceipt: unique symbol;
export interface ServerVerifiedInferenceReceipt {
  readonly [serverVerifiedReceipt]: true;
  readonly scope: AttemptScope;
  readonly providerId: string;
  readonly serviceRunId: string;
}

export interface TrustedLiveIngress<TInput> {
  readonly providerId: string;
  readonly mode: 'MODEL';
  acceptAuthenticated(
    request: ProviderRequest<TInput>,
    candidate: unknown,
    receipt: ServerVerifiedInferenceReceipt,
  ): ProviderResult;
}
