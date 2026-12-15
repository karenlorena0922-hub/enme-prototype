import { MOCK_FIXTURES, type MockFixture } from './fixtures';
import { acceptProviderResult } from '../interpretation/providerAdapter';
import { beginReview, assertScope, validateProviderResult,
  type AttemptScope, type ProviderResult, type SourceInput } from '../interpretation/providerResult';
import { MOCK_PROVIDER_ID, mockSourceForResign } from '../interpretation/mockProvider';
import { F1_SIMULATOR_PROVIDER_ID } from '../interpretation/f1SimulatorContract';
import { isTrustedRgbFinal, type TrustedRgbFinal } from '../capture/transport';

export type Screen = 'D2H-01' | 'D2H-02' | 'D2H-03' | 'D2H-04' | 'D2H-05' |
  'D2H-06' | 'D2H-07' | 'D2H-08' | 'D2H-09' | 'D2H-10' | 'D2H-11';
export type ReviewReason = 'corrected' | 'uncertainty-accepted' | 'composed' | null;
export type ResignScope = 'segment' | 'whole';
export interface ConfirmedTurn { id: number; text: string }
export interface UiModel {
  screen: Screen; fixtureId: MockFixture['id']; mode: 'mock' | 'rgb'; turnId: number;
  /** Bound at capture time; an unbound event can never accept provider output. */
  activeScope: AttemptScope | null; activeSource: SourceInput | null;
  /** Immutable accepted E10 result, kept apart from edited draft and any source reference. */
  providerResult: ProviderResult | null;
  /** First generated result retained if the Deaf user elects to sign a fresh attempt. */
  previousRealResult: ProviderResult | null;
  originalInterpretation: string | null; draft: string; confirmed: string | null; history: ConfirmedTurn[];
  revision: number; reviewedRevision: number | null; corrected: boolean;
  uncertainSegment: string | null; uncertainSpan: { start: number; end: number } | null;
  uncertaintyResolved: boolean; reviewReason: ReviewReason;
  editOpen: boolean; editReturnScreen: 'D2H-04' | 'D2H-10' | null;
  resigning: boolean; resignCandidate: string | null;
  resignAttemptScope: AttemptScope | null; resignAttemptSource: SourceInput | null;
  /** Separate correction attempt evidence; never replaces the first original prediction. */
  resignProviderResult: ProviderResult | null;
  resignSegmentCandidate: string | null; resignWholeCandidate: string | null;
  resignScope: ResignScope | null; resignScopeAmbiguous: boolean;
  sending: boolean; serverAccepted: boolean; nextRequestId: number; pendingRequestId: number | null;
  sendCount: number; ended: boolean; lastError: string | null; status: string;
}
export type UiEvent =
  | { type: 'RESET_FIXTURE'; fixtureId: MockFixture['id'] }
  | { type: 'START_CAPTURE'; scope: AttemptScope; source: SourceInput }
  | { type: 'CANCEL_CAPTURE' | 'NEXT_TURN' | 'END_CONVERSATION' | 'SIGN_AGAIN_REAL' }
  | { type: 'SESSION_BOUNDARY_CHANGED'; sessionId: string | null; force?: true }
  | { type: 'MOCK_PARTIAL'; turnId: number; text: string }
  | { type: 'PROVIDER_FINAL'; result: unknown; binding: AttemptScope;
      ingress: 'LOCAL_MOCK' | 'SIMULATED_REMOTE' | 'NO_PROVIDER' | 'AUTHENTICATED_RGB';
      trustedRgbFinal?: TrustedRgbFinal }
  | { type: 'OPEN_EDIT' | 'CANCEL_EDIT' | 'ACCEPT_UNCERTAIN' | 'CORRECT_UNCERTAIN' }
  | { type: 'SAVE_EDIT' | 'COMPOSE_DRAFT'; text: string }
  | { type: 'SIGN_CORRECTION' | 'TYPE_CORRECTION' | 'APPLY_RESIGN' }
  | { type: 'START_RESIGN'; binding: AttemptScope; source: SourceInput }
  | { type: 'MOCK_RESIGN_RESULT'; binding: AttemptScope; result: unknown;
      scope: ResignScope | 'ambiguous'; segmentText?: string; wholeText?: string }
  | { type: 'RESOLVE_RESIGN_SCOPE'; scope: ResignScope }
  | { type: 'APPLY_SEGMENT_CORRECTION'; text: string }
  | { type: 'BACK_TO_UNCERTAINTY' | 'BACK_TO_CORRECTION' | 'SEND_REQUESTED' | 'RESTART' }
  | { type: 'SERVER_ACCEPTED'; turnId: number; requestId: number }
  | { type: 'MOCK_ACK' | 'MOCK_FAILURE'; turnId: number; requestId: number };

/** A continuous conversation starts Ready, never on a pre-populated test screen. */
export function initialModel(fixtureId: MockFixture['id'] = 'clean', turnId = 1): UiModel {
  return {
    screen: 'D2H-01', fixtureId, mode: 'mock', turnId, originalInterpretation: null,
    activeScope: null, activeSource: null, providerResult: null, previousRealResult: null,
    draft: '', confirmed: null, history: [],
    revision: 0, reviewedRevision: null, corrected: false, uncertainSegment: null,
    uncertainSpan: null, uncertaintyResolved: true, reviewReason: null,
    editOpen: false, editReturnScreen: null, resigning: false, resignCandidate: null,
    resignAttemptScope: null, resignAttemptSource: null, resignProviderResult: null,
    resignSegmentCandidate: null, resignWholeCandidate: null, resignScope: null,
    resignScopeAmbiguous: false, sending: false, serverAccepted: false,
    nextRequestId: 1, pendingRequestId: null,
    sendCount: 0, ended: false, lastError: null, status: 'Ready. Recognition is a local MOCK simulation.'
  };
}
function sameSource(a: SourceInput, b: SourceInput): boolean {
  return a.sourceId === b.sourceId && a.modality === b.modality && a.sha256 === b.sha256 &&
    a.frameCount === b.frameCount && a.captureValidity === b.captureValidity;
}
function validCaptureBinding(scope: AttemptScope | undefined, source: SourceInput | undefined, turnId: number): boolean {
  return !!scope && !!source && scope.role === 'DEAF' && scope.turnId === String(turnId) &&
    typeof scope.sessionId === 'string' && scope.sessionId.trim().length > 0 &&
    typeof scope.attemptId === 'string' && scope.attemptId.trim().length > 0 &&
    typeof source.sourceId === 'string' && source.sourceId.trim().length > 0 &&
    ['SYNTHETIC_FIXTURE', 'LIVE_CAMERA', 'RECORDED_VIDEO', 'ARCHIVED_VIDEO'].includes(source.modality) &&
    (source.sha256 === null || (typeof source.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(source.sha256))) &&
    (source.frameCount === null || (Number.isSafeInteger(source.frameCount) && source.frameCount >= 0)) &&
    ['VALID', 'INVALID', 'UNKNOWN'].includes(source.captureValidity);
}
export function canSend(m: UiModel): boolean {
  const clean = m.screen === 'D2H-04' && !m.corrected && !m.uncertainSegment && !m.reviewReason;
  const reviewed = m.screen === 'D2H-10' && m.reviewReason !== null &&
    m.reviewedRevision === m.revision && m.uncertaintyResolved;
  return (clean || reviewed) && !m.sending && !m.editOpen && !m.ended &&
    m.draft.trim().length > 0 && m.confirmed === null;
}
/** Full-message preview of a MOCK re-sign interpretation; never mutates the draft. */
export function resignPreview(m: UiModel, scope: ResignScope): string | null {
  if (m.screen !== 'D2H-07' || !m.resignCandidate || !m.uncertainSegment || !m.uncertainSpan) return null;
  if (scope === 'whole') {
    const whole = m.resignWholeCandidate ?? m.resignCandidate;
    return whole.trim() || null;
  }
  const segment = (m.resignSegmentCandidate ?? m.resignCandidate).trim();
  if (!segment) return null;
  const { start, end } = m.uncertainSpan;
  if (m.draft.slice(start, end) !== m.uncertainSegment) return null;
  return m.draft.slice(0, start) + segment + m.draft.slice(end);
}
/** Local UX reducer. Provider finals are validated here; delivery still requires review and explicit Send. */
export function reduceUi(m: UiModel, e: UiEvent): UiModel {
  if (e.type === 'RESET_FIXTURE' || e.type === 'RESTART') {
    // A pending server request keeps its identity until receipt or explicit End.
    // Reset must not allow a second clientMessageId for the same reviewed turn.
    if (m.ended || m.sending || m.pendingRequestId !== null) return m;
    return initialModel(e.type === 'RESET_FIXTURE' ? e.fixtureId : m.fixtureId, m.turnId + 1);
  }
  if (m.ended) return m;
  if (e.type === 'SESSION_BOUNDARY_CHANGED') {
    if (!e.force && (!m.activeScope || e.sessionId === m.activeScope.sessionId)) return m;
    return { ...initialModel(m.fixtureId, m.turnId + 1),
      lastError: 'The session changed. Review a fresh message before Send.',
      status: 'Previous interpretation was discarded after the session changed.' };
  }
  switch (e.type) {
    case 'END_CONVERSATION': return { ...m, screen: 'D2H-01', ended: true,
      activeScope: null, activeSource: null, providerResult: null, previousRealResult: null,
      originalInterpretation: null, draft: '', confirmed: null, history: [],
      revision: 0, reviewedRevision: null, corrected: false,
      uncertainSegment: null, uncertainSpan: null, uncertaintyResolved: true, reviewReason: null,
      editOpen: false, editReturnScreen: null, resigning: false,
      resignAttemptScope: null, resignAttemptSource: null, resignProviderResult: null,
      resignCandidate: null, resignSegmentCandidate: null, resignWholeCandidate: null,
      resignScope: null, resignScopeAmbiguous: false,
      sending: false, serverAccepted: false, pendingRequestId: null,
      sendCount: 0, lastError: null, status: 'Conversation ended. Local message text was cleared.' };
    case 'NEXT_TURN':
      if (m.screen !== 'D2H-11') return m;
      return { ...initialModel(m.fixtureId, m.turnId + 1), history: m.history,
        sendCount: m.sendCount, nextRequestId: m.nextRequestId };
    case 'SIGN_AGAIN_REAL':
      if (m.screen !== 'D2H-04' || m.providerResult?.status !== 'REAL' ||
          m.providerResult.origin !== 'LIVE_GENERATED' || m.sending) return m;
      return { ...m, screen: 'D2H-01', previousRealResult: m.previousRealResult ?? m.providerResult,
        activeScope: null, activeSource: null, providerResult: null,
        originalInterpretation: null, draft: '', reviewedRevision: null, reviewReason: null,
        lastError: null, status: 'Start a new camera capture to Sign Again. The earlier prediction remains private.' };
    case 'START_CAPTURE':
      if (m.screen !== 'D2H-01') return m;
      if (!validCaptureBinding(e.scope, e.source, m.turnId)) return m;
      return { ...m, screen: 'D2H-02',
        activeScope: Object.freeze({ ...e.scope }),
        activeSource: Object.freeze({ ...e.source }),
        providerResult: null, originalInterpretation: null, draft: '',
        lastError: null, status: 'Signing detected in the MOCK demonstration.' };
    case 'CANCEL_CAPTURE':
      if (m.screen !== 'D2H-02' && m.screen !== 'D2H-03') return m;
      return { ...initialModel(m.fixtureId, m.turnId + 1), previousRealResult: m.previousRealResult,
        history: m.history,
        sendCount: m.sendCount, nextRequestId: m.nextRequestId, status: 'Capture canceled. No draft was shared.' };
    case 'MOCK_PARTIAL':
      if (e.turnId !== m.turnId || (m.screen !== 'D2H-02' && m.screen !== 'D2H-03')) return m;
      return { ...m, screen: 'D2H-03', draft: e.text, status: 'MOCK live interpretation. Draft is private and unsent.' };
    case 'PROVIDER_FINAL': {
      if (!m.activeScope || !m.activeSource ||
          (m.screen !== 'D2H-02' && m.screen !== 'D2H-03')) return m;
      try {
        assertScope(e.binding, m.activeScope);
        let result = validateProviderResult(e.result, m.activeScope);
        const verifiedCaptureRefinement = (e.ingress === 'NO_PROVIDER' &&
          result.status !== 'REAL' && result.status !== 'MOCK' ||
          e.ingress === 'AUTHENTICATED_RGB' && isTrustedRgbFinal(e.trustedRgbFinal) &&
          e.trustedRgbFinal.result === e.result && result.status === 'REAL') &&
          m.activeSource.modality === 'LIVE_CAMERA' && m.activeSource.sha256 === null &&
          m.activeSource.frameCount === null && result.source.sourceId === m.activeSource.sourceId &&
          result.source.modality === 'LIVE_CAMERA' && result.source.sha256 !== null &&
          result.source.frameCount !== null && result.source.frameCount > 0 &&
          result.source.captureValidity === m.activeSource.captureValidity;
        if (!sameSource(result.source, m.activeSource) && !verifiedCaptureRefinement) return m;
        if (e.ingress === 'LOCAL_MOCK') {
          result = acceptProviderResult(
            { providerId: MOCK_PROVIDER_ID, mode: 'MOCK' },
            { scope: m.activeScope, input: m.activeSource }, result);
        } else if (e.ingress === 'SIMULATED_REMOTE') {
          // The Worker/DO simulator is a separate MOCK provider. No REAL origin is enabled here.
          result = acceptProviderResult(
            { providerId: F1_SIMULATOR_PROVIDER_ID, mode: 'MOCK' },
            { scope: m.activeScope, input: m.activeSource }, result);
          if (result.status === 'REAL' ||
              (result.status === 'MOCK' && !result.evidenceFlags.includes('SIMULATED_REMOTE'))) return m;
        } else if (e.ingress === 'NO_PROVIDER') {
          if (result.status === 'MOCK' || result.status === 'REAL') return m;
        } else if (e.ingress === 'AUTHENTICATED_RGB') {
          if (!isTrustedRgbFinal(e.trustedRgbFinal) || e.trustedRgbFinal.result !== e.result ||
              result.status !== 'REAL' || result.source.sha256 !== e.trustedRgbFinal.packetSha256 ||
              result.source.modality !== 'LIVE_CAMERA' || result.phase !== 'final') return m;
          result = acceptProviderResult(
            { providerId: 'enme-sign-language-bridge-v1', mode: 'MODEL' },
            { scope: m.activeScope, input: result.source }, result);
        } else {
          // No authenticated inference service is connected. Labels supplied by a client prove nothing.
          return m;
        }
        const immutable = beginReview(result).result;
        if (immutable.status === 'REAL') {
          return { ...m, screen: 'D2H-04', mode: 'rgb', providerResult: immutable,
            originalInterpretation: immutable.originalPrediction, draft: immutable.originalPrediction,
            uncertainSegment: null, uncertainSpan: null, uncertaintyResolved: true,
            reviewedRevision: null, reviewReason: null, lastError: null,
            status: 'Generated from this camera capture. Review the entire prediction before explicit Send.' };
        }
        if (immutable.status !== 'MOCK') {
          const reason: Record<typeof immutable.status, string> = {
            REAL_UNAVAILABLE: 'Live interpretation is unavailable.',
            ERROR: 'Interpretation failed.',
            TIMEOUT: 'Interpretation timed out.',
            ABSTAIN: 'No interpretation was produced.',
          };
          return { ...m, screen: 'D2H-01', activeScope: null, activeSource: null,
            providerResult: immutable, originalInterpretation: null, draft: '',
            uncertainSegment: null, uncertainSpan: null, uncertaintyResolved: true,
            reviewedRevision: null, reviewReason: null,
            lastError: `${reason[immutable.status]} No translation was sent.`,
            status: `${immutable.status}: no translation was produced or sent.` };
        }
        if (immutable.phase !== 'final' || immutable.fixtureId !== m.fixtureId ||
            immutable.originalPrediction !== MOCK_FIXTURES[m.fixtureId].draft) return m;
        const f = MOCK_FIXTURES[m.fixtureId];
        const start = f.uncertainSegment ? immutable.originalPrediction.indexOf(f.uncertainSegment) : -1;
        return { ...m, screen: f.uncertainSegment ? 'D2H-05' : 'D2H-04',
          providerResult: immutable,
          originalInterpretation: immutable.originalPrediction,
          draft: immutable.originalPrediction,
          uncertainSegment: f.uncertainSegment,
          uncertainSpan: start >= 0 ? { start, end: start + f.uncertainSegment!.length } : null,
          uncertaintyResolved: !f.uncertainSegment,
          status: f.uncertainSegment ? 'MOCK uncertainty in oat milk. Accept or correct this part.' :
            'MOCK interpretation complete. Review the full message and explicitly Send.' };
      } catch {
        // Invalid provider material is dropped before it can enter review or the WebSocket Send path.
        return m;
      }
    }
    case 'OPEN_EDIT':
      if (m.sending || m.editOpen || (m.screen !== 'D2H-04' && m.screen !== 'D2H-10')) return m;
      return { ...m, editOpen: true, editReturnScreen: m.screen,
        lastError: null, status: 'Editing a private draft. Nothing has been sent.' };
    case 'SAVE_EDIT': {
      if (!m.editOpen) return m;
      const text = e.text.trim();
      if (!text) return { ...m, lastError: 'The message cannot be empty.' };
      const changed = text !== m.draft;
      const revision = m.revision + (changed ? 1 : 0);
      const target = changed ? 'D2H-10' : (m.editReturnScreen || 'D2H-04');
      return { ...m, screen: target, draft: text, revision,
        reviewedRevision: target === 'D2H-10' ? revision : null,
        corrected: m.originalInterpretation !== null && text !== m.originalInterpretation,
        uncertainSegment: changed ? null : m.uncertainSegment,
        uncertainSpan: changed ? null : m.uncertainSpan, uncertaintyResolved: true,
        reviewReason: changed ? 'corrected' : m.reviewReason,
        editOpen: false, editReturnScreen: null, lastError: null,
        status: changed ? 'Correction applied. Verify the complete message before Send.' : 'No text changed. Message remains unsent.' };
    }
    case 'CANCEL_EDIT':
      if (!m.editOpen) return m;
      return { ...m, editOpen: false, editReturnScreen: null,
        reviewedRevision: m.reviewedRevision, lastError: null,
        status: 'Edit canceled. No message sent.' };
    case 'COMPOSE_DRAFT': {
      if (m.sending || m.editOpen || !['D2H-01', 'D2H-04', 'D2H-10'].includes(m.screen)) return m;
      const text = e.text.trim(); if (!text) return m;
      const changed = text !== m.draft; const revision = m.revision + (changed ? 1 : 0);
      return { ...m, screen: 'D2H-10', draft: text, revision, reviewedRevision: revision,
        corrected: m.originalInterpretation !== null && text !== m.originalInterpretation,
        uncertainSegment: null,
        uncertainSpan: null, uncertaintyResolved: true, reviewReason: 'composed', lastError: null,
        status: 'Typed draft ready for verification. The bottom bar never sends.' };
    }
    case 'ACCEPT_UNCERTAIN':
      if (m.screen !== 'D2H-05' || !m.uncertainSegment) return m;
      return { ...m, screen: 'D2H-10', uncertaintyResolved: true, reviewReason: 'uncertainty-accepted',
        reviewedRevision: m.revision, corrected: false, lastError: null,
        status: 'Phrase accepted without changing text. Verify the whole message before Send.' };
    case 'CORRECT_UNCERTAIN':
      if (m.screen !== 'D2H-05' || !m.uncertainSegment) return m;
      return { ...m, screen: 'D2H-06', status: 'Choose Sign Again or Type Instead. The original stays intact.' };
    case 'SIGN_CORRECTION': case 'TYPE_CORRECTION':
      if (m.screen !== 'D2H-06') return m;
      return { ...m, screen: e.type === 'SIGN_CORRECTION' ? 'D2H-07' : 'D2H-09',
        resignCandidate: null, resignSegmentCandidate: null, resignWholeCandidate: null,
        resignScope: null, resignScopeAmbiguous: false, lastError: null,
        status: 'Correction remains private. Sign Again and Type Instead use MOCK fixtures.' };
    case 'START_RESIGN':
      if (m.screen !== 'D2H-07' || m.resigning) return m;
      if (!m.activeScope || !validCaptureBinding(e.binding, e.source, m.turnId) ||
          e.binding.sessionId !== m.activeScope.sessionId ||
          e.binding.attemptId === m.activeScope.attemptId ||
          e.binding.attemptId === m.resignAttemptScope?.attemptId ||
          !sameSource(e.source, mockSourceForResign(MOCK_FIXTURES[m.fixtureId]))) return m;
      return { ...m, resigning: true, resignCandidate: null, resignSegmentCandidate: null,
        resignAttemptScope: Object.freeze({ ...e.binding }),
        resignAttemptSource: Object.freeze({ ...e.source }), resignProviderResult: null,
        resignWholeCandidate: null, resignScope: null, resignScopeAmbiguous: false,
        lastError: null, status: 'MOCK Sign Again in progress; scope is assessed after signing.' };
    case 'MOCK_RESIGN_RESULT': {
      if (m.screen !== 'D2H-07' || !m.resigning || !m.resignAttemptScope || !m.resignAttemptSource) return m;
      let result: ProviderResult;
      try {
        assertScope(e.binding, m.resignAttemptScope);
        result = acceptProviderResult(
          { providerId: MOCK_PROVIDER_ID, mode: 'MOCK' },
          { scope: m.resignAttemptScope, input: m.resignAttemptSource }, e.result);
        if (!sameSource(result.source, m.resignAttemptSource) || result.status === 'REAL') return m;
        if (result.status === 'MOCK' &&
            (result.phase !== 'final' || result.fixtureId !== `${m.fixtureId}:sign-again` ||
             result.originalPrediction !== MOCK_FIXTURES[m.fixtureId].repeatedPhrase)) return m;
        if (e.scope !== MOCK_FIXTURES[m.fixtureId].repeatedScope ||
            (e.scope === 'ambiguous' &&
             ((e.segmentText !== undefined && e.segmentText !== MOCK_FIXTURES[m.fixtureId].repeatedSegmentText) ||
              (e.wholeText !== undefined && e.wholeText !== MOCK_FIXTURES[m.fixtureId].repeatedWholeText)))) return m;
      } catch { return m; }
      const immutable = beginReview(result).result;
      const text = immutable.status === 'MOCK' ? immutable.originalPrediction.trim() : null;
      if (!text) return { ...m, resigning: false, resignCandidate: null,
        resignProviderResult: immutable,
        lastError: 'No interpretation this time (MOCK). Try Sign Again or Type Instead.',
        status: 'MOCK repeat failed. Your original interpretation is intact.' };
      const ambiguous = e.scope === 'ambiguous';
      const segmentText = ambiguous ? e.segmentText?.trim() : e.scope === 'segment' ? text : null;
      const wholeText = ambiguous ? e.wholeText?.trim() : e.scope === 'whole' ? text : null;
      if (ambiguous && (!segmentText || !wholeText)) return { ...m, resigning: false,
        resignProviderResult: immutable,
        lastError: 'MOCK scope examples are incomplete. Try Sign Again or Type Instead.',
        status: 'No correction was applied.' };
      return { ...m, resigning: false, resignCandidate: text,
        resignProviderResult: immutable,
        resignSegmentCandidate: segmentText || null, resignWholeCandidate: wholeText || null,
        resignScope: e.scope === 'segment' || e.scope === 'whole' ? e.scope : null,
        resignScopeAmbiguous: ambiguous,
        lastError: null, status: ambiguous
          ? 'MOCK scope is ambiguous. Clarify the highlighted part or whole message below.'
          : 'MOCK interpretation is ready. Review the complete proposed message.' };
    }
    case 'RESOLVE_RESIGN_SCOPE':
      if (m.screen !== 'D2H-07' || m.resigning || !m.resignScopeAmbiguous ||
          !resignPreview(m, e.scope)) return m;
      return { ...m, resignScope: e.scope, lastError: null,
        status: 'MOCK scope clarified. Review the complete proposed message.' };
    case 'APPLY_RESIGN': {
      if (m.screen !== 'D2H-07' || m.resigning || !m.resignScope ||
          (m.resignScopeAmbiguous && !m.resignCandidate)) return m;
      const proposed = resignPreview(m, m.resignScope);
      if (!proposed) return { ...m, lastError: 'The proposed interpretation is unavailable.' };
      const changed = proposed !== m.draft;
      const revision = m.revision + (changed ? 1 : 0);
      return { ...m, screen: 'D2H-10', draft: proposed, revision, reviewedRevision: revision,
        corrected: m.originalInterpretation !== null && proposed !== m.originalInterpretation,
        uncertainSegment: null, uncertainSpan: null,
        uncertaintyResolved: true, reviewReason: changed ? 'corrected' : 'uncertainty-accepted',
        resignCandidate: null, resignSegmentCandidate: null, resignWholeCandidate: null,
        resignScope: null, resignScopeAmbiguous: false, lastError: null,
        status: changed ? 'MOCK correction applied. Verify the complete message before Send.' :
          'Interpretation unchanged. Verify the complete message before Send.' };
    }
    case 'APPLY_SEGMENT_CORRECTION': {
      if (m.screen !== 'D2H-09' || !m.uncertainSegment || !m.uncertainSpan) return m;
      const text = e.text.trim();
      if (!text) return { ...m, lastError: 'Enter the intended meaning for this part.' };
      const { start, end } = m.uncertainSpan;
      if (m.draft.slice(start, end) !== m.uncertainSegment) return { ...m, lastError: 'This part has changed. Return to the original draft.' };
      const changed = text !== m.uncertainSegment;
      const revision = m.revision + (changed ? 1 : 0);
      return { ...m, screen: 'D2H-10', draft: m.draft.slice(0, start) + text + m.draft.slice(end),
        revision, reviewedRevision: revision,
        corrected: m.originalInterpretation !== null &&
          m.draft.slice(0, start) + text + m.draft.slice(end) !== m.originalInterpretation,
        uncertainSegment: null,
        uncertainSpan: null, uncertaintyResolved: true, reviewReason: changed ? 'corrected' : 'uncertainty-accepted',
        resignCandidate: null, resignSegmentCandidate: null, resignWholeCandidate: null,
        resignScope: null, resignScopeAmbiguous: false, lastError: null,
        status: changed ? 'Correction applied. Verify the complete message before Send.' : 'Text unchanged. Verify the complete message before Send.' };
    }
    case 'BACK_TO_UNCERTAINTY':
      if (m.screen !== 'D2H-06') return m;
      return { ...m, screen: 'D2H-05', lastError: null };
    case 'BACK_TO_CORRECTION':
      if (m.screen !== 'D2H-07' && m.screen !== 'D2H-09') return m;
      return { ...m, screen: 'D2H-06', resigning: false, resignCandidate: null,
        resignSegmentCandidate: null, resignWholeCandidate: null, resignScope: null,
        resignScopeAmbiguous: false, lastError: null };
    case 'SEND_REQUESTED':
      if (!canSend(m)) return m;
      return { ...m, sending: true, pendingRequestId: m.nextRequestId, nextRequestId: m.nextRequestId + 1,
        serverAccepted: false, lastError: null,
        status: `Sending reviewed ${m.providerResult?.status === 'REAL' ? 'model prediction' : 'MOCK text'} to the local session server. Recipient receipt is pending.` };
    case 'SERVER_ACCEPTED':
      if (!m.sending || e.turnId !== m.turnId || e.requestId !== m.pendingRequestId) return m;
      return { ...m, serverAccepted: true, lastError: null,
        status: 'Local session server accepted the reviewed message; recipient receipt is still pending.' };
    case 'MOCK_ACK': case 'MOCK_FAILURE':
      if (!m.sending || e.turnId !== m.turnId || e.requestId !== m.pendingRequestId) return m;
      if (e.type === 'MOCK_FAILURE') {
        if (m.serverAccepted) return { ...m,
          lastError: 'The server accepted this MOCK message, but recipient receipt is unconfirmed.',
          status: 'Delivery is unconfirmed. Keep the same request while reconnecting.' };
        return { ...m, sending: false, serverAccepted: false, pendingRequestId: null,
          lastError: 'The local session server did not accept this MOCK message. Try Send again.',
          status: 'Send failed before acceptance. Your draft remains private.' };
      }
      if (!m.serverAccepted) return m;
      return { ...m, screen: 'D2H-11', sending: false, serverAccepted: false,
        pendingRequestId: null, confirmed: m.draft,
        history: [...m.history, { id: m.turnId, text: m.draft }], sendCount: m.sendCount + 1,
        status: 'Matching Hearing recipient receipt confirmed for the reviewed message.' };
    default: return m;
  }
}
