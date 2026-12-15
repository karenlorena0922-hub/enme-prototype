/** Exact E1 vocabulary used by the E10 contract, vendored here so I1's test build stays self-contained. */
type CaptureValidity = 'VALID' | 'INVALID' | 'UNKNOWN';
type OutputPhase = 'partial' | 'final';
export type CorrectionMethod = 'TYPE_INSTEAD' | 'SIGN_AGAIN';
export type SourceModality = 'ARCHIVED_VIDEO' | 'RECORDED_VIDEO' | 'LIVE_CAMERA' | 'SYNTHETIC_FIXTURE';
export type TimingScope = 'ARCHIVED_OFFLINE_RUN' | 'CURRENT_MODEL_RUN' | 'LIVE_PIPELINE' | 'MOCK_FIXTURE' | 'NOT_MEASURED';
export type TimingMeasure = 'endToEndMs' | 'poseExtractionMs' | 'modelGenerationDecodeMs';

export interface AttemptScope {
  readonly sessionId: string;
  readonly turnId: string;
  readonly attemptId: string;
  readonly role: 'DEAF';
}

export interface SourceInput {
  readonly sourceId: string;
  readonly modality: SourceModality;
  /** Historical media hash or hash of a future consented input; never the English reference. */
  readonly sha256: string | null;
  readonly frameCount: number | null;
  readonly captureValidity: CaptureValidity;
}

export interface MeasuredTiming {
  readonly scope: TimingScope;
  /** Only durations actually recorded by this run; no inferred two-phone latency. */
  readonly durationsMs: Readonly<Partial<Record<TimingMeasure, number>>>;
  readonly note?: string;
}

export interface ModelProvenance {
  readonly executionDevice?: 'CPU' | 'CUDA';
  readonly providerId: string;
  readonly modelId: string;
  readonly sourceRevision: string;
  readonly checkpointSha256: string;
  readonly checkpointRepositoryRevision?: string;
  readonly tokenizerSha256?: string;
  readonly tokenizerRepositoryRevision?: string;
  readonly loadVerification: 'STRICT_PASS' | 'VERIFIED_OTHER';
  readonly runtimeLabel?: string;
  readonly generationSettings?: { readonly prompt: string; readonly numBeams: number; readonly maxNewTokens: number };
}

export interface ArchiveEvidence {
  readonly archiveSha256: string;
  readonly manifestSha256: string;
  readonly predictionJsonSha256: string;
  readonly strictLoadEvidenceSha256: string;
}

export interface LiveRunEvidence {
  readonly runId: string;
  readonly completedAtUtc: string;
  readonly generationCallCount: number;
}

export interface ResultBase extends AttemptScope {
  readonly schemaVersion: 'enme.e10.v1';
  readonly resultId: string;
  readonly source: SourceInput;
  readonly timing: MeasuredTiming;
  /** Named observations only; no model probability or calibrated linguistic confidence. */
  readonly evidenceFlags: readonly string[];
}

export interface RealResult extends ResultBase {
  readonly status: 'REAL';
  readonly origin: 'LIVE_GENERATED' | 'ARCHIVED_REPLAY';
  readonly phase: OutputPhase;
  readonly originalPrediction: string;
  readonly model: ModelProvenance;
  readonly archiveEvidence?: ArchiveEvidence;
  readonly liveRunEvidence?: LiveRunEvidence;
}

export interface MockResult extends ResultBase {
  readonly status: 'MOCK';
  readonly origin: 'MOCK_FIXTURE';
  readonly phase: OutputPhase;
  readonly originalPrediction: string;
  readonly fixtureId: string;
  readonly model?: never;
  readonly archiveEvidence?: never;
}

export type NonTextStatus = 'REAL_UNAVAILABLE' | 'ERROR' | 'TIMEOUT' | 'ABSTAIN';
export interface NonTextResult extends ResultBase {
  readonly status: NonTextStatus;
  readonly origin: 'NOT_GENERATED';
  readonly requestedProviderId: string;
  readonly reasonCode: string;
  readonly safeError?: string;
  readonly originalPrediction?: never;
  readonly phase?: never;
  readonly archiveEvidence?: never;
}

export type ProviderResult = RealResult | MockResult | NonTextResult;

export interface SourceReference {
  readonly text: string;
  readonly kind: 'UNREVIEWED_ENGLISH_CLIP_REFERENCE' | 'REVIEWED_ASL_MEANING';
  readonly evidenceRef: string;
}

export type UserCorrection =
  | { readonly method: Extract<CorrectionMethod, 'TYPE_INSTEAD'>; readonly text: string; readonly correctedAtMs: number }
  | {
    readonly method: Extract<CorrectionMethod, 'SIGN_AGAIN'>;
    readonly text: null;
    readonly correctedAtMs: number;
    /** Sign Again produces a separate attempt; its output is not rewritten into the first result. */
    readonly replacementAttemptId: string;
  };

export interface ReviewRecord {
  readonly result: ProviderResult;
  readonly sourceReference?: SourceReference;
  readonly corrections: readonly UserCorrection[];
  readonly draft: { readonly text: string; readonly origin: 'MODEL' | 'USER_TYPED' } | null;
  readonly approvedMessage?: {
    readonly text: string;
    readonly approvedAtMs: number;
    readonly verifiedBy: 'DEAF';
    readonly verificationActionId: string;
  };
}

export interface ReviewVerificationAction extends AttemptScope {
  readonly kind: 'USER_VERIFIED_FULL_MESSAGE';
  readonly actionId: string;
  readonly fullMessageShown: true;
}

export interface SendAuthorization extends AttemptScope {
  readonly resultId: string;
  readonly sendActionId: string;
  readonly text: string;
  readonly messageOrigin: 'REAL_REVIEWED' | 'MOCK_REVIEWED' | 'USER_TYPED';
  readonly authorizedAtMs: number;
}

const SHA256 = /^[a-f0-9]{64}$/i;
/** Recovered records must be reviewed again after reload; an approval object alone is insufficient. */
const verifiedRecords = new WeakSet<ReviewRecord>();
const sendAuthorizations = new WeakMap<ReviewRecord, SendAuthorization>();
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function nonBlank(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error(`${field} must be nonblank`);
}

function hash(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !SHA256.test(value)) throw new Error(`${field} must be SHA-256`);
}

function freezeCopy<T>(value: T): T {
  const copy = structuredClone(value);
  const freeze = (part: unknown): void => {
    if (!part || typeof part !== 'object' || Object.isFrozen(part)) return;
    for (const child of Object.values(part)) freeze(child);
    Object.freeze(part);
  };
  freeze(copy);
  return copy;
}

export function assertScope(actual: AttemptScope, expected: AttemptScope): void {
  for (const key of ['sessionId', 'turnId', 'attemptId', 'role'] as const) {
    if (actual[key] !== expected[key]) throw new Error(`${key} boundary mismatch`);
  }
  if (actual.role !== 'DEAF') throw new Error('only the Deaf role may review or send');
}

/** Runtime guard for model/provider output, including values received across a future API boundary. */
export function validateProviderResult(value: unknown, expected?: AttemptScope): ProviderResult {
  if (!isRecord(value)) throw new Error('provider result must be an object');
  if (value.schemaVersion !== 'enme.e10.v1') throw new Error('unsupported result schema');
  for (const field of ['resultId', 'sessionId', 'turnId', 'attemptId'] as const) nonBlank(value[field], field);
  if (value.role !== 'DEAF') throw new Error('provider result target role must be DEAF');
  const scope = value as unknown as AttemptScope;
  if (expected) assertScope(scope, expected);
  if (!isRecord(value.source)) throw new Error('source provenance is required');
  nonBlank(value.source.sourceId, 'sourceId');
  if (!['ARCHIVED_VIDEO', 'RECORDED_VIDEO', 'LIVE_CAMERA', 'SYNTHETIC_FIXTURE'].includes(String(value.source.modality))) {
    throw new Error('invalid source modality');
  }
  if (value.source.sha256 !== null) hash(value.source.sha256, 'source sha256');
  if (value.source.frameCount !== null && (!Number.isSafeInteger(value.source.frameCount) || Number(value.source.frameCount) < 0)) {
    throw new Error('invalid frame count');
  }
  if (!['VALID', 'INVALID', 'UNKNOWN'].includes(String(value.source.captureValidity))) throw new Error('invalid capture validity');
  if (!isRecord(value.timing) || !isRecord(value.timing.durationsMs)) throw new Error('timing object is required');
  if (!['ARCHIVED_OFFLINE_RUN', 'CURRENT_MODEL_RUN', 'LIVE_PIPELINE', 'MOCK_FIXTURE', 'NOT_MEASURED'].includes(String(value.timing.scope))) {
    throw new Error('invalid timing scope');
  }
  for (const duration of Object.values(value.timing.durationsMs)) {
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0) throw new Error('invalid measured duration');
  }
  if (!Array.isArray(value.evidenceFlags) || value.evidenceFlags.some((flag) => typeof flag !== 'string')) {
    throw new Error('invalid evidence flags');
  }
  if ('linguisticConfidence' in value || 'confidence' in value) throw new Error('unvalidated linguistic confidence is forbidden');

  if (value.status === 'REAL') {
    if (value.fixtureId !== undefined) throw new Error('REAL cannot carry a MOCK fixture identity');
    if (!['LIVE_GENERATED', 'ARCHIVED_REPLAY'].includes(String(value.origin))) throw new Error('invalid REAL origin');
    if (!['partial', 'final'].includes(String(value.phase))) throw new Error('invalid REAL phase');
    nonBlank(value.originalPrediction, 'originalPrediction');
    if (!isRecord(value.model)) throw new Error('REAL requires model provenance');
    if(value.model.executionDevice!==undefined&&!['CPU','CUDA'].includes(String(value.model.executionDevice)))throw new Error('invalid execution device');
    if(value.model.providerId==='enme-unisign-cuda-b04'&&(value.model.executionDevice!=='CUDA'||!value.evidenceFlags.includes('CUDA_EXECUTION')||value.evidenceFlags.includes('CPU_ONLY')))throw new Error('CUDA provenance mismatch');
    if(value.model.providerId==='enme-unisign-cpu-b01'&&(value.model.executionDevice==='CUDA'||value.evidenceFlags.includes('CUDA_EXECUTION')))throw new Error('CPU provenance mismatch');
    nonBlank(value.model.providerId, 'providerId');
    nonBlank(value.model.modelId, 'modelId');
    nonBlank(value.model.sourceRevision, 'sourceRevision');
    hash(value.model.checkpointSha256, 'checkpoint sha256');
    if (value.model.checkpointRepositoryRevision !== undefined) nonBlank(value.model.checkpointRepositoryRevision, 'checkpoint revision');
    if (value.model.tokenizerSha256 !== undefined) hash(value.model.tokenizerSha256, 'tokenizer sha256');
    if (value.model.tokenizerRepositoryRevision !== undefined) nonBlank(value.model.tokenizerRepositoryRevision, 'tokenizer revision');
    if (!['STRICT_PASS', 'VERIFIED_OTHER'].includes(String(value.model.loadVerification))) throw new Error('load verification missing');
    if (value.model.generationSettings !== undefined) {
      if (!isRecord(value.model.generationSettings)) throw new Error('invalid generation settings');
      nonBlank(value.model.generationSettings.prompt, 'generation prompt');
      if (!Number.isSafeInteger(value.model.generationSettings.numBeams) || Number(value.model.generationSettings.numBeams) < 1 ||
          !Number.isSafeInteger(value.model.generationSettings.maxNewTokens) || Number(value.model.generationSettings.maxNewTokens) < 1) {
        throw new Error('invalid generation settings');
      }
    }
    hash(value.source.sha256, 'REAL source sha256');
    if (value.origin === 'ARCHIVED_REPLAY') {
      if (!isRecord(value.archiveEvidence)) throw new Error('archived REAL needs archive evidence');
      if (value.liveRunEvidence !== undefined) throw new Error('archived result cannot claim a live run');
      for (const field of ['archiveSha256', 'manifestSha256', 'predictionJsonSha256', 'strictLoadEvidenceSha256']) {
        hash(value.archiveEvidence[field], field);
      }
      if (value.source.modality !== 'ARCHIVED_VIDEO' || value.timing.scope !== 'ARCHIVED_OFFLINE_RUN') {
        throw new Error('archived result cannot be presented as live');
      }
    } else {
      if (value.archiveEvidence !== undefined || value.source.modality === 'ARCHIVED_VIDEO' || value.timing.scope === 'ARCHIVED_OFFLINE_RUN') {
        throw new Error('archived evidence cannot be relabeled live');
      }
      if (!['LIVE_CAMERA', 'RECORDED_VIDEO'].includes(String(value.source.modality)) ||
          ['MOCK_FIXTURE', 'ARCHIVED_OFFLINE_RUN'].includes(String(value.timing.scope))) {
        throw new Error('fixture source or timing cannot be relabeled REAL');
      }
      if (!isRecord(value.liveRunEvidence)) throw new Error('live REAL needs run evidence');
      nonBlank(value.liveRunEvidence.runId, 'live runId');
      nonBlank(value.liveRunEvidence.completedAtUtc, 'live completedAtUtc');
      if (!Number.isFinite(Date.parse(value.liveRunEvidence.completedAtUtc))) throw new Error('invalid live completion time');
      if (!Number.isSafeInteger(value.liveRunEvidence.generationCallCount) || Number(value.liveRunEvidence.generationCallCount) < 1) {
        throw new Error('live REAL needs a generation call');
      }
    }
  } else if (value.status === 'MOCK') {
    if (value.origin !== 'MOCK_FIXTURE' || value.model !== undefined || value.archiveEvidence !== undefined || value.liveRunEvidence !== undefined) {
      throw new Error('MOCK cannot claim REAL provenance');
    }
    nonBlank(value.fixtureId, 'fixtureId');
    nonBlank(value.originalPrediction, 'MOCK text');
    if (!['partial', 'final'].includes(String(value.phase)) || value.source.modality !== 'SYNTHETIC_FIXTURE' ||
        value.timing.scope !== 'MOCK_FIXTURE') {
      throw new Error('invalid MOCK source or phase');
    }
  } else if (['REAL_UNAVAILABLE', 'ERROR', 'TIMEOUT', 'ABSTAIN'].includes(String(value.status))) {
    if (value.origin !== 'NOT_GENERATED' || value.originalPrediction !== undefined || value.phase !== undefined || value.archiveEvidence !== undefined) {
      throw new Error('non-text outcome cannot claim translation');
    }
    nonBlank(value.requestedProviderId, 'requestedProviderId');
    nonBlank(value.reasonCode, 'reasonCode');
  } else {
    throw new Error('unknown provider status');
  }
  return value as unknown as ProviderResult;
}

export function hasReviewableFinalText(result: ProviderResult): result is RealResult | MockResult {
  return (result.status === 'REAL' || result.status === 'MOCK') && result.phase === 'final';
}

function assertDraftIntegrity(record: ReviewRecord): void {
  if (!record.draft) return;
  const latestCorrection = record.corrections[record.corrections.length - 1];
  if (record.draft.origin === 'MODEL') {
    if (!hasReviewableFinalText(record.result) || record.draft.text !== record.result.originalPrediction || latestCorrection) {
      throw new Error('model draft differs from the immutable original prediction');
    }
  } else if (!latestCorrection || latestCorrection.method !== 'TYPE_INSTEAD' || latestCorrection.text !== record.draft.text) {
    throw new Error('typed draft lacks a matching user correction');
  }
}

export function beginReview(result: ProviderResult, sourceReference?: SourceReference): ReviewRecord {
  validateProviderResult(result);
  if (sourceReference) {
    nonBlank(sourceReference.text, 'source reference');
    nonBlank(sourceReference.evidenceRef, 'reference evidence');
  }
  return {
    result: freezeCopy(result),
    ...(sourceReference ? { sourceReference: freezeCopy(sourceReference) } : {}),
    corrections: [],
    draft: hasReviewableFinalText(result) ? { text: result.originalPrediction, origin: 'MODEL' } : null,
  };
}

export function applyTypeInstead(record: ReviewRecord, scope: AttemptScope, text: string, atMs: number): ReviewRecord {
  assertScope(record.result, scope);
  nonBlank(text, 'typed correction');
  if (!Number.isFinite(atMs) || atMs < 0) throw new Error('invalid correction time');
  return {
    ...record,
    corrections: [...record.corrections, { method: 'TYPE_INSTEAD', text, correctedAtMs: atMs }],
    draft: { text, origin: 'USER_TYPED' },
    approvedMessage: undefined,
  };
}

/** Records a new capture request; its eventual result has a new attempt ID and review record. */
export function linkSignAgain(record: ReviewRecord, scope: AttemptScope, replacementAttemptId: string, atMs: number): ReviewRecord {
  assertScope(record.result, scope);
  nonBlank(replacementAttemptId, 'replacementAttemptId');
  if (replacementAttemptId === scope.attemptId) throw new Error('Sign Again needs a new attempt');
  if (!Number.isFinite(atMs) || atMs < 0) throw new Error('invalid correction time');
  return {
    ...record,
    corrections: [...record.corrections, { method: 'SIGN_AGAIN', text: null, correctedAtMs: atMs, replacementAttemptId }],
    draft: null,
    approvedMessage: undefined,
  };
}

export function verifyFullMessage(
  record: ReviewRecord,
  scope: AttemptScope,
  textShown: string,
  atMs: number,
  action: ReviewVerificationAction,
): ReviewRecord {
  assertScope(record.result, scope);
  if (action?.kind !== 'USER_VERIFIED_FULL_MESSAGE' || action.fullMessageShown !== true) {
    throw new Error('explicit full-message verification action required');
  }
  assertScope(action, scope);
  nonBlank(action.actionId, 'verification actionId');
  assertDraftIntegrity(record);
  if (!record.draft || record.draft.text !== textShown) throw new Error('full current draft must be shown and verified');
  if (!Number.isFinite(atMs) || atMs < 0) throw new Error('invalid verification time');
  const verified: ReviewRecord = freezeCopy({
    ...record,
    approvedMessage: { text: record.draft.text, approvedAtMs: atMs, verifiedBy: 'DEAF', verificationActionId: action.actionId },
  });
  verifiedRecords.add(verified);
  return verified;
}

export function authorizeExplicitSend(
  record: ReviewRecord,
  scope: AttemptScope,
  sendActionId: string,
  atMs: number,
  explicitSend: true,
): SendAuthorization {
  assertScope(record.result, scope);
  if (explicitSend !== true) throw new Error('explicit Send action required');
  nonBlank(sendActionId, 'sendActionId');
  if (!Number.isFinite(atMs) || atMs < 0) throw new Error('invalid send time');
  if (record.result.status === 'REAL' && record.result.origin === 'ARCHIVED_REPLAY') {
    throw new Error('archived prediction cannot be sent as live communication');
  }
  if (!verifiedRecords.has(record) || !record.draft || !record.approvedMessage || record.approvedMessage.text !== record.draft.text) {
    throw new Error('current full draft requires user verification');
  }
  assertDraftIntegrity(record);
  if (atMs < record.approvedMessage.approvedAtMs) throw new Error('Send precedes full-message verification');
  if (record.draft.origin === 'MODEL' && !hasReviewableFinalText(record.result)) {
    throw new Error('partial or non-text result cannot be sent as a translation');
  }
  const prior = sendAuthorizations.get(record);
  if (prior) {
    if (prior.sendActionId !== sendActionId) throw new Error('this verified review already has a Send authorization');
    return prior;
  }
  const authorization: SendAuthorization = Object.freeze({
    ...scope,
    resultId: record.result.resultId,
    sendActionId,
    text: record.approvedMessage.text,
    messageOrigin: record.draft.origin === 'USER_TYPED' ? 'USER_TYPED'
      : record.result.status === 'MOCK' ? 'MOCK_REVIEWED' : 'REAL_REVIEWED',
    authorizedAtMs: atMs,
  });
  sendAuthorizations.set(record, authorization);
  return authorization;
}
