import React, { useEffect, useReducer, useRef, useState } from 'react';
import { initialModel, reduceUi, canSend, resignPreview, type UiEvent, type Screen } from './model/stateMachine';
import { MOCK_FIXTURES, type MockFixture } from './model/fixtures';
import { mockInterpretationAdapter } from './interpretation/mockAdapter';
import { createMockFinalResult, createMockSignAgainResult,
  mockSourceForFixture, mockSourceForResign } from './interpretation/mockProvider';
import { validateProviderResult } from './interpretation/providerResult';
import { F1_SIMULATOR_PROVIDER_ID, localBoundaryFailure,
  type F1SimulatorOutcome } from './interpretation/f1SimulatorContract';
import { createSession, redeemInvitation, readSavedSession, readInvitationFromHash, saveSession, clearSavedSession,
  readPendingRecovery, savePendingRecovery, clearPendingRecovery, scrubInvitationFromAddress,
  openSessionSocket, sendSessionEvent, requestSimulatedInference,
  type SavedSession, type PendingRecovery } from './session/client';
import QRCode from 'qrcode';
import { SpeakingComposer } from './components/SpeakingComposer';
import { LocalSigningCamera } from './components/LocalSigningCamera';
import { recoverSpeaking, persistSpeaking, clearSpeaking } from './session/speakingRecovery';
import { BoundedFrameCapture, type FrameCaptureSnapshot } from './capture/boundedFrameCapture';
import { cancelLocalCapture, submitLocalCapture } from './capture/transport';
import { HomeSessionEntry, CreateConversationSheet, ParticipantPreview, PhoneHeader, DominantMessage, BottomInputBar, CapturePreview, SessionHistoryStrip, SignIcon } from './components/PhoneParts';
import { isIosDevice, isIosStandaloneDisplayMode } from './pwa/displayMode';
import { SessionEntry } from './components/SessionEntry';
import './styles/session-entry.css';

export const screenLabels: Record<Screen, string> = {
  'D2H-01': 'Ready', 'D2H-02': 'Signing Detected', 'D2H-03': 'Live Interpretation',
  'D2H-04': 'Interpretation Complete', 'D2H-05': 'Uncertain Segment', 'D2H-06': 'Correction',
  'D2H-07': 'Sign Again', 'D2H-08': 'Retired historical state', 'D2H-09': 'Type Instead',
  'D2H-10': 'Verify + Send', 'D2H-11': 'Hearing User Output'
};
const query = new URLSearchParams(window.location.search);
/** A development-only switch; a query label never establishes a trusted REAL provider. */
const technicalPreview = query.get('dev') === 'technical' || query.has('scenario') || query.has('view') ||
  query.has('f1') || query.has('f1Outcome') || query.has('f7') || query.has('provider');
const f1SimulatedRemote = ['localhost', '127.0.0.1'].includes(window.location.hostname) &&
  query.get('f1') === 'simulated';
const f7Camera = ['localhost', '127.0.0.1'].includes(window.location.hostname) && query.get('f7') === 'camera';
const rgbCapture = f7Camera && query.get('provider') === 'rgb'; // Developer-only; Worker and service still gate this route.
const requestedF1Outcome = query.get('f1Outcome');
const f1Outcome: F1SimulatorOutcome = requestedF1Outcome &&
  ['success', 'error', 'timeout', 'unavailable', 'abstain'].includes(requestedF1Outcome)
  ? requestedF1Outcome as F1SimulatorOutcome : 'success';
const initialInvitation = readInvitationFromHash();
const initialSavedSession = initialInvitation ? null : readSavedSession();
const initialPending = readPendingRecovery(initialSavedSession);
type ConnectionState = 'new' | 'creating' | 'joining' | 'connecting' | 'connected' | 'disconnected' | 'ended';
interface IncomingMessage { messageId: string; text: string }
interface PendingSend { sessionId: string; turnId: number; requestId: number; clientMessageId: string; text: string;
  messageId: string | null; deliveredMessageId: string | null; sentSocket: WebSocket | null }
function recoveredModel(pending: PendingRecovery | null) {
  const base = initialModel(query.get('scenario') === 'b' ? 'uncertain' : 'clean', pending?.turnId);
  if (!pending) return base;
  return { ...base, screen: 'D2H-10' as const, draft: pending.draft, reviewReason: 'composed' as const,
    sending: true, pendingRequestId: pending.requestId, nextRequestId: pending.requestId + 1,
    // Reconcile the already-submitted message ID; a rejected send needs a fresh full-message review.
    reviewedRevision: null, status: 'Reconnected after reload. Prior send is unconfirmed until recipient receipt arrives.' };
}
function timestampMillis(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? (value < 1e12 ? value * 1000 : value) : null;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export default function App() {
  const [iosStandalone] = useState(() => isIosStandaloneDisplayMode());
  const [iosDevice] = useState(() => isIosDevice());
  const [model, dispatch] = useReducer(reduceUi, initialPending, recoveredModel);
  const [role, setRole] = useState<'deaf' | 'hearing'>(initialSavedSession?.role || (initialInvitation ? 'hearing' : 'deaf'));
  const [session, setSession] = useState<SavedSession | null>(initialSavedSession);
  const [connection, setConnection] = useState<ConnectionState>(initialSavedSession ? 'connecting' : 'new');
  const [sessionError, setSessionError] = useState('');
  const [inviteUrl, setInviteUrl] = useState(initialSavedSession?.inviteUrl || '');
  const [inviteExpiresAt, setInviteExpiresAt] = useState<string | number | undefined>(initialSavedSession?.inviteExpiresAt);
  const [inviteUsed, setInviteUsed] = useState(initialSavedSession?.inviteUsed === true);
  const [clockNow, setClockNow] = useState(Date.now());
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [replyStatus, setReplyStatus] = useState('');
  const [replyPending, setReplyPending] = useState(() => Boolean(recoverSpeaking(initialSavedSession)));
  const replyRef = useRef(recoverSpeaking(initialSavedSession));
  const [incoming, setIncoming] = useState<IncomingMessage[]>([]);
  const [serverStatus, setServerStatus] = useState(initialPending
    ? 'Prior send is unconfirmed after reload. Reconnecting with the same message ID.' : '');
  const [peerStatus, setPeerStatus] = useState('');
  const [reconnectGeneration, setReconnectGeneration] = useState(0);
  const [composer, setComposer] = useState('');
  const [editorText, setEditorText] = useState('');
  const [segmentText, setSegmentText] = useState('');
  const [muted, setMuted] = useState(false);
  const [voiceInfo, setVoiceInfo] = useState('');
  const [failRepeat, setFailRepeat] = useState(false);
  const [holdReceipt, setHoldReceipt] = useState(false);
  const [cameraState, setCameraState] = useState<FrameCaptureSnapshot | null>(null);
  const [modelInputStatus, setModelInputStatus] = useState('');
  const cameraRef = useRef<BoundedFrameCapture | null>(null);
  const cameraPreviewRef = useRef<HTMLVideoElement>(null);
  const captureAbortRef = useRef<AbortController | null>(null);
  const activeCameraAttemptRef = useRef<string | null>(null);
  const [dialog, setDialog] = useState<'end' | 'settings' | null>(null);
  const [createConversationOpen, setCreateConversationOpen] = useState(false);
  const [createConversationStatus, setCreateConversationStatus] = useState('');
  const [entryStep, setEntryStep] = useState<'home' | 'intro' | 'qr' | 'waiting' | 'connected' | 'conversation'>('home');
  const homeSignButtonRef = useRef<HTMLButtonElement>(null);
  const createConversationRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const pendingSendRef = useRef<PendingSend | null>(initialPending ? {
    sessionId: initialPending.sessionId, turnId: initialPending.turnId, requestId: initialPending.requestId,
    clientMessageId: initialPending.clientMessageId, text: initialPending.draft,
    messageId: initialPending.messageId, deliveredMessageId: null, sentSocket: null } : null);
  const receiptRef = useRef<Set<string>>(new Set());
  const connectionRef = useRef(connection);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const hearingContentRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const focusNext = useRef(false);
  const voiceTurn = useRef<string | null>(null);
  const voiceAttempt = useRef(0);
  useEffect(() => {
    if (!createConversationOpen) return;
    const sheet = createConversationRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusables = () => Array.from(sheet?.querySelectorAll<HTMLElement>('button:not([disabled])') || []);
    focusables().find(element => element.hasAttribute('data-sheet-autofocus'))?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setCreateConversationOpen(false); return; }
      if (event.key !== 'Tab') return;
      const elements = focusables(); if (!elements.length) return;
      const first = elements[0]; const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      queueMicrotask(() => homeSignButtonRef.current?.focus());
    };
  }, [createConversationOpen]);
  connectionRef.current = connection;
  const fixture = MOCK_FIXTURES[model.fixtureId];
  const invitationExpiryMs = timestampMillis(inviteExpiresAt);
  const invitationExpired = invitationExpiryMs === null || clockNow >= invitationExpiryMs;
  const sessionExpiryMs = timestampMillis(session?.expiresAt);
  const capture = model.screen === 'D2H-02' || model.screen === 'D2H-03';
  const uncertain = ['D2H-05', 'D2H-06', 'D2H-07', 'D2H-09'].includes(model.screen);
  const isOutput = model.screen === 'D2H-11';
  const latest = incoming[incoming.length - 1];
  const canCompose = connection === 'connected' && !model.ended && !model.sending && !model.editOpen &&
    ['D2H-01', 'D2H-04', 'D2H-10'].includes(model.screen) && role === 'deaf';
  const canSendInSession = canSend(model) && role === 'deaf' && session?.role === 'deaf' &&
    (!model.activeScope || model.activeScope.sessionId === session.sessionId);
  const act = (e: UiEvent) => { focusNext.current = true; dispatch(e); };
  const requestSend = () => {
    if (connection === 'connected' && canSendInSession) act({ type: 'SEND_REQUESTED' });
  };
  const beginCapture = () => {
    if (role !== 'deaf' || connection !== 'connected' || session?.role !== 'deaf' || model.ended) return;
    if (f7Camera) { beginCameraCapture(); return; }
    act({ type: 'START_CAPTURE', scope: {
      sessionId: session.sessionId, turnId: String(model.turnId),
      attemptId: crypto.randomUUID(), role: 'DEAF'
    }, source: mockSourceForFixture(fixture) });
  };
  const cancelCamera = () => {
    if (session?.role === 'deaf' && model.activeScope) {
      void cancelLocalCapture(session.token, model.activeScope);
    }
    activeCameraAttemptRef.current = null;
    captureAbortRef.current?.abort(); captureAbortRef.current = null;
    cameraRef.current?.dispose(); cameraRef.current = null;
    setCameraState(null);
    act({ type: 'CANCEL_CAPTURE' });
  };
  const completeCamera = async (collector: BoundedFrameCapture, token: string) => {
    const completed = collector.takeCompletedCapture();
    if (!completed || activeCameraAttemptRef.current !== completed.scope.attemptId) return;
    collector.dispose(); cameraRef.current = null;
    const abort = new AbortController(); captureAbortRef.current = abort;
    setModelInputStatus(rgbCapture ? 'Verifying private RGB capture. No model generation is available.'
      : 'Private local CPU preprocessing in progress. No translation is available.');
    const source = { sourceId: 'f7-local-camera', modality: 'LIVE_CAMERA' as const,
      sha256: null, frameCount: null, captureValidity: 'UNKNOWN' as const };
    try {
      const result = await submitLocalCapture(token, completed, abort.signal,
        rgbCapture ? 'SIGN_BRIDGE_RGB' : 'UNISIGN_POSE');
      if (activeCameraAttemptRef.current !== completed.scope.attemptId) return;
      if (rgbCapture) {
        if (result.status === 'REAL' && result.trustedRgbFinal) {
          setModelInputStatus(`Fresh model generation from this camera capture · ${result.frameCount} frames. Accuracy is unverified; review before Send.`);
          dispatch({ type: 'PROVIDER_FINAL', binding: { ...completed.scope, role: 'DEAF' },
            ingress: 'AUTHENTICATED_RGB', result: result.trustedRgbFinal.result,
            trustedRgbFinal: result.trustedRgbFinal });
          return;
        }
        const provider = validateProviderResult(result.providerResult, { ...completed.scope, role: 'DEAF' });
        if (!['REAL_UNAVAILABLE', 'ERROR', 'TIMEOUT', 'ABSTAIN'].includes(provider.status) ||
            provider.origin !== 'NOT_GENERATED' || result.status !== provider.status ||
            provider.requestedProviderId !== 'enme-sign-language-bridge-v1' ||
            provider.source.modality !== 'LIVE_CAMERA' || provider.source.sourceId !== source.sourceId ||
            !provider.source.sha256 || provider.source.frameCount !== completed.frames.length)
          throw new Error('RGB_PROVIDER_BOUNDARY_REJECTED');
        setModelInputStatus(`RGB provider ${provider.status} · ${result.frameCount} frames verified. No English prediction.`);
        dispatch({ type: 'PROVIDER_FINAL', binding: { ...completed.scope, role: 'DEAF' },
          ingress: 'NO_PROVIDER', result: provider });
        return;
      }
      setModelInputStatus(result.status === 'MODEL_INPUT_READY'
        ? `MODEL_INPUT_READY · ${result.frameCount} frames · F6 ${result.inferenceStatus || 'REAL_UNAVAILABLE'}. No English prediction.`
        : `Local preprocessing unavailable: ${result.reasonCode || result.status}`);
      dispatch({ type: 'PROVIDER_FINAL', binding: { ...completed.scope, role: 'DEAF' }, ingress: 'NO_PROVIDER',
        result: { schemaVersion: 'enme.e10.v1', resultId: `${completed.scope.attemptId}:f7-unavailable`,
          ...completed.scope, role: 'DEAF', source, status: 'REAL_UNAVAILABLE', origin: 'NOT_GENERATED',
          requestedProviderId: 'enme-unisign-pinned-v1', reasonCode: 'GPU_GENERATION_DISABLED',
          timing: { scope: 'NOT_MEASURED', durationsMs: {} }, evidenceFlags: ['F7_LOCAL_CPU_ONLY'] } });
    } catch (error) {
      if (activeCameraAttemptRef.current !== completed.scope.attemptId) return;
      setModelInputStatus(error instanceof Error ? error.message : 'Local capture failed.');
      dispatch({ type: 'PROVIDER_FINAL', binding: { ...completed.scope, role: 'DEAF' }, ingress: 'NO_PROVIDER',
        result: localBoundaryFailure({ ...completed.scope, role: 'DEAF' }, source, 'ERROR', 'F7_LOCAL_CAPTURE_FAILED') });
    } finally { captureAbortRef.current = null; activeCameraAttemptRef.current = null; }
  };
  const beginCameraCapture = () => {
    if (!f7Camera || role !== 'deaf' || connection !== 'connected' || session?.role !== 'deaf' ||
        model.screen !== 'D2H-01') return;
    const scope = { sessionId: session.sessionId, turnId: String(model.turnId),
      attemptId: crypto.randomUUID(), role: 'DEAF' as const };
    const source = { sourceId: 'f7-local-camera', modality: 'LIVE_CAMERA' as const,
      sha256: null, frameCount: null, captureValidity: 'UNKNOWN' as const };
    const collector = new BoundedFrameCapture(undefined, {
      setStream: stream => {
        const video = cameraPreviewRef.current;
        if (!video) return;
        video.srcObject = stream;
        if (stream) void video.play().catch(() => {});
      }
    }, undefined, snapshot => {
      setCameraState(snapshot);
      if (snapshot.state === 'COMPLETE') void completeCamera(collector, session.token);
      if (snapshot.state === 'ERROR' || snapshot.state === 'STOPPED') {
        if (activeCameraAttemptRef.current === scope.attemptId) {
          activeCameraAttemptRef.current = null;
          setModelInputStatus(`Capture ended: ${snapshot.reason || snapshot.state}`);
          dispatch({ type: 'CANCEL_CAPTURE' });
        }
      }
    });
    cameraRef.current = collector;
    activeCameraAttemptRef.current = scope.attemptId;
    setModelInputStatus('Requesting camera permission…');
    act({ type: 'START_CAPTURE', scope, source });
    void collector.startFromUserGesture(scope).catch(() => {
      if (activeCameraAttemptRef.current === scope.attemptId) cancelCamera();
    });
  };
  const beginSignAgain = () => {
    if (role !== 'deaf' || session?.role !== 'deaf' || connection !== 'connected' ||
        !model.activeScope || model.activeScope.sessionId !== session.sessionId) return;
    act({ type: 'START_RESIGN', binding: {
      ...model.activeScope, attemptId: crypto.randomUUID()
    }, source: mockSourceForResign(fixture) });
  };
  const reset = (fixtureId: MockFixture['id']) => {
    if (model.sending) return;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    voiceAttempt.current++;
    voiceTurn.current = null; pendingSendRef.current = null; clearPendingRecovery();
    setVoiceInfo(''); setComposer(''); setSegmentText('');
    setFailRepeat(false); setServerStatus(''); act({ type: 'RESET_FIXTURE', fixtureId });
  };

  const beginSession = async () => {
    setConnection('creating'); setSessionError(''); setServerStatus('');
    try {
      const created = await createSession();
      const saved: SavedSession = { sessionId: created.sessionId, role: 'deaf', token: created.deafToken,
        expiresAt: created.expiresAt,
        inviteUrl: created.inviteUrl, inviteExpiresAt: created.inviteExpiresAt, inviteUsed: false };
      clearPendingRecovery(); saveSession(saved); setSession(saved); setRole('deaf');
      setInviteUrl(created.inviteUrl); setInviteExpiresAt(created.inviteExpiresAt); setInviteUsed(false);
      if (!technicalPreview) setEntryStep('qr');
      setConnection('connecting');
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Could not create the session.');
      setConnection('new');
    }
  };
  const joinSession = async () => {
    if (!initialInvitation) return;
    setConnection('joining'); setSessionError(''); setServerStatus('');
    try {
      const redeemed = await redeemInvitation(initialInvitation);
      const saved: SavedSession = { sessionId: redeemed.sessionId, role: 'hearing', token: redeemed.hearingToken,
        expiresAt: redeemed.expiresAt };
      clearPendingRecovery(); saveSession(saved); scrubInvitationFromAddress();
      setSession(saved); setRole('hearing'); setConnection('connecting');
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Invitation unavailable or expired.');
      setConnection('new');
    }
  };
  useEffect(() => {
    if (!inviteUrl || inviteUsed || invitationExpired) return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [inviteUrl, inviteUsed, invitationExpired]);
  useEffect(() => {
    if (!session || sessionExpiryMs === null || connection === 'ended') return;
    const check = () => {
      if (Date.now() < sessionExpiryMs) return;
      socketRef.current?.close();
      connectionRef.current = 'ended'; setConnection('ended');
      clearSavedSession(); clearPendingRecovery(); pendingSendRef.current = null;
      receiptRef.current.clear(); setIncoming([]); setInviteUrl(''); setQrDataUrl('');
      setSession(null); setServerStatus('Session reached its server-issued maximum duration.');
      dispatch({ type: 'END_CONVERSATION' });
    };
    check();
    const timer = window.setInterval(check, 1000);
    return () => window.clearInterval(timer);
  }, [session?.sessionId, sessionExpiryMs, connection]);
  useEffect(() => {
    if (!inviteUrl) { setQrDataUrl(''); return; }
    let active = true;
    QRCode.toDataURL(inviteUrl, { errorCorrectionLevel: 'M', margin: 2, width: 220 })
      .then((url: string) => { if (active) setQrDataUrl(url); })
      .catch(() => { if (active) setSessionError('Could not draw the QR invitation. The link remains available.'); });
    return () => { active = false; };
  }, [inviteUrl]);
  useEffect(() => {
    if (!session || connection === 'ended') return;
    setConnection('connecting');
    const socket = openSessionSocket(session.token, event => {
      if (event.type === 'ready') {
        if (event.sessionId !== session.sessionId || event.role !== session.role) {
          setSessionError('Session identity did not match.'); socket.close(); return;
        }
        setConnection('connected');
        setPeerStatus(event.peerConnected ? 'Other phone connected' : 'Waiting for the other phone');
        if (session.role === 'deaf' && event.peerConnected && !session.inviteUsed) {
          setInviteUsed(true); saveSession({ ...session, inviteUsed: true });
        }
        setSessionError('');
      } else if (event.type === 'peer_joined') {
        setPeerStatus('Other phone connected');
        if (session.role === 'deaf' && event.role === 'hearing' && !session.inviteUsed) {
          setInviteUsed(true); saveSession({ ...session, inviteUsed: true });
        }
      } else if (event.type === 'peer_left') {
        setPeerStatus('Other phone disconnected; waiting for reconnection');
      } else if (event.type === 'inference_result' && session.role === 'deaf' && f1SimulatedRemote) {
        // Only this socket's server event may enter the simulated route. The reducer
        // still checks active session, turn, attempt, source and fixed MOCK provider.
        if (event.simulatorOnly !== true || event.providerId !== F1_SIMULATOR_PROVIDER_ID) return;
        try {
          const result = validateProviderResult(event.result);
          if (result.sessionId !== session.sessionId) return;
          dispatch({ type: 'PROVIDER_FINAL', result, binding: result, ingress: 'SIMULATED_REMOTE' });
        } catch { /* A malformed service event never reaches review or Hearing. */ }
      } else if (event.type === 'accepted' && session.role === 'hearing') {
        if (replyRef.current?.id === event.clientMessageId) setReplyStatus('Server accepted; waiting for Signing phone receipt.');
      } else if (event.type === 'delivered' && session.role === 'hearing') {
        if (replyRef.current?.id === event.clientMessageId) { replyRef.current = null; clearSpeaking(); setReplyPending(false); setReplyStatus('Signing phone receipt confirmed.'); }
      } else if (event.type === 'accepted' && session.role === 'deaf') {
        const pending = pendingSendRef.current;
        if (pending?.sessionId === session.sessionId && pending.clientMessageId === event.clientMessageId) {
          pending.messageId = event.messageId;
          savePendingRecovery({ sessionId: session.sessionId, turnId: pending.turnId,
            requestId: pending.requestId, clientMessageId: pending.clientMessageId,
            draft: pending.text, messageId: event.messageId });
          setServerStatus('Server accepted the message; waiting for Hearing receipt.');
          dispatch({ type: 'SERVER_ACCEPTED', turnId: pending.turnId, requestId: pending.requestId });
          if (pending.deliveredMessageId === event.messageId) {
            dispatch({ type: 'MOCK_ACK', turnId: pending.turnId, requestId: pending.requestId });
            pendingSendRef.current = null;
            clearPendingRecovery();
            setServerStatus('Hearing phone receipt confirmed.');
          }
        }
      } else if (event.type === 'delivered' && session.role === 'deaf') {
        const pending = pendingSendRef.current;
        if (pending?.sessionId === session.sessionId && pending.clientMessageId === event.clientMessageId) {
          if (pending.messageId === event.messageId) {
            dispatch({ type: 'MOCK_ACK', turnId: pending.turnId, requestId: pending.requestId });
            pendingSendRef.current = null;
            clearPendingRecovery();
            setServerStatus('Hearing phone receipt confirmed.');
          } else if (!pending.messageId) {
            pending.deliveredMessageId = event.messageId;
          }
        }
      } else if (event.type === 'message') {
        setIncoming(previous => previous.some(item => item.messageId === event.messageId)
          ? previous : [...previous, { messageId: event.messageId, text: event.text }]);
      } else if (event.type === 'ended') {
        connectionRef.current = 'ended'; setConnection('ended'); clearSavedSession(); clearPendingRecovery(); setSession(null);
        setServerStatus('Session ended: ' + event.reason + '.');
        pendingSendRef.current = null; replyRef.current = null; clearSpeaking(); setReplyPending(false); setReplyStatus(''); receiptRef.current.clear();
        setIncoming([]); setInviteUrl(''); setQrDataUrl('');
        dispatch({ type: 'END_CONVERSATION' });
      } else if (event.type === 'error') {
        setSessionError(event.message || 'Session error.');
        if (session.role === 'hearing' && replyRef.current?.id === event.clientMessageId && event.accepted === false) { replyRef.current = null; clearSpeaking(); setReplyPending(false); setReplyStatus('Send rejected. Keep your draft and retry.'); }
        const pending = pendingSendRef.current;
        if (pending?.sessionId === session.sessionId && !pending.messageId &&
            event.clientMessageId === pending.clientMessageId && event.accepted === false) {
          dispatch({ type: 'MOCK_FAILURE', turnId: pending.turnId, requestId: pending.requestId });
          pendingSendRef.current = null;
          clearPendingRecovery();
          setServerStatus('Server rejected this send before acceptance. Review and retry.');
        } else if (pending?.sessionId === session.sessionId) {
          setServerStatus('Acceptance is unconfirmed. Reconnect to retry the same message ID safely.');
          socket.close();
        }
      }
    }, () => {
      if (socketRef.current === socket && connectionRef.current !== 'ended') {
        setConnection('disconnected');
        setPeerStatus('Connection lost');
      }
    });
    socketRef.current = socket;
    return () => {
      if (socketRef.current === socket) socketRef.current = null;
      socket.close();
    };
  }, [session?.token, session?.sessionId, session?.role, reconnectGeneration]);
  useEffect(() => {
    if (role !== 'deaf' || session?.role !== 'deaf' || !model.sending || model.pendingRequestId === null ||
        (model.activeScope && model.activeScope.sessionId !== session.sessionId)) return;
    const current = pendingSendRef.current;
    if (current && current.sessionId !== session.sessionId) {
      pendingSendRef.current = null;
      clearPendingRecovery();
      dispatch({ type: 'SESSION_BOUNDARY_CHANGED', sessionId: session.sessionId, force: true });
      return;
    }
    if (current && current.turnId === model.turnId && current.requestId === model.pendingRequestId &&
        current.sentSocket === socketRef.current) return;
    const pending: PendingSend = current && current.turnId === model.turnId && current.requestId === model.pendingRequestId
      ? current : { sessionId: session.sessionId, turnId: model.turnId, requestId: model.pendingRequestId,
        clientMessageId: crypto.randomUUID(), text: model.draft,
        messageId: null, deliveredMessageId: null, sentSocket: null };
    pendingSendRef.current = pending;
    if (session) savePendingRecovery({ sessionId: session.sessionId, turnId: pending.turnId,
      requestId: pending.requestId, clientMessageId: pending.clientMessageId,
      draft: pending.text, messageId: pending.messageId });
    if (connection !== 'connected' || !socketRef.current) return;
    if (sendSessionEvent(socketRef.current, { type: 'send', clientMessageId: pending.clientMessageId, text: model.draft })) {
      pending.sentSocket = socketRef.current;
      setServerStatus('Sending to the session; recipient receipt pending.');
    }
  }, [role, session?.sessionId, session?.role, model.sending, model.pendingRequestId, model.turnId, model.draft, connection]);
  useEffect(() => {
    if (connection !== 'connected' || (role === 'hearing' && holdReceipt)) return;
    for (const item of incoming) {
      if (receiptRef.current.has(item.messageId)) continue;
      if (sendSessionEvent(socketRef.current, { type: 'receipt', messageId: item.messageId }))
        receiptRef.current.add(item.messageId);
    }
  }, [role, connection, incoming, holdReceipt]);
  useEffect(() => { if (connection === 'disconnected') receiptRef.current.clear(); }, [connection]);
  useEffect(() => {
    const pending = replyRef.current;
    if (role !== 'hearing' || connection !== 'connected' || !pending || pending.socket === socketRef.current) return;
    if(sendSessionEvent(socketRef.current, {type:'send',clientMessageId:pending.id,text:pending.text})) pending.socket = socketRef.current;
  }, [role, connection]);
  useEffect(() => {
    if (role === 'deaf' && session && peerStatus === 'Other phone connected' &&
        (entryStep === 'qr' || entryStep === 'waiting')) setEntryStep('connected');
  }, [role, session, peerStatus, entryStep]);
  useEffect(() => {
    if (model.activeScope && (role !== 'deaf' || session?.role !== 'deaf' ||
        session.sessionId !== model.activeScope.sessionId)) {
      pendingSendRef.current = null;
      clearPendingRecovery();
      dispatch({ type: 'SESSION_BOUNDARY_CHANGED',
        sessionId: role === 'deaf' && session?.role === 'deaf' ? session.sessionId : null });
    }
  }, [model.activeScope, role, session?.role, session?.sessionId]);

  const reconnect = () => {
    if (!session || connection !== 'disconnected') return;
    setConnection('connecting');
    // A fresh socket is established by changing the reconnect generation below.
    setReconnectGeneration(value => value + 1);
  };
  const disconnectTestClient = () => {
    const socket = socketRef.current;
    socketRef.current = null;
    connectionRef.current = 'disconnected';
    setConnection('disconnected');
    socket?.close();
  };
  const endSession = () => {
    if (!sendSessionEvent(socketRef.current, { type: 'end' }))
      setSessionError('Could not confirm End while disconnected. Reconnect and try again.');
  };

  // Both modes use authorized MOCK fixtures; neither opens a camera or runs a recognizer.
  useEffect(() => {
    if (model.screen !== 'D2H-02' || model.ended || !model.activeScope) return;
    if (f7Camera && model.activeSource?.modality === 'LIVE_CAMERA') return;
    const scope = model.activeScope;
    if (f1SimulatedRemote) {
      // Testing Hub repair fixtures are local-only and never enter the diagnostic simulator.
      if (fixture.id === 'repair' || fixture.id === 'repair-whole' || fixture.id === 'follow-up-1' || fixture.id === 'follow-up-2') return;
      if (session?.role !== 'deaf' || session.sessionId !== scope.sessionId || !model.activeSource) return;
      const source = model.activeSource;
      let active = true;
      const timeout = window.setTimeout(() => {
        if (active) dispatch({ type: 'PROVIDER_FINAL', binding: scope, ingress: 'NO_PROVIDER',
          result: localBoundaryFailure(scope, source, 'TIMEOUT', 'LOCAL_RESULT_TIMEOUT') });
      }, 15_000);
      void requestSimulatedInference(session.token, scope, source, fixture.id, f1Outcome)
        .catch(() => {
          if (active) dispatch({ type: 'PROVIDER_FINAL', binding: scope, ingress: 'NO_PROVIDER',
            result: localBoundaryFailure(scope, source, 'ERROR', 'LOCAL_REQUEST_FAILURE') });
        });
      return () => { active = false; window.clearTimeout(timeout); };
    }
    return mockInterpretationAdapter.startCapture(fixture,
      text => dispatch({ type: 'MOCK_PARTIAL', turnId: model.turnId, text }),
      () => dispatch({ type: 'PROVIDER_FINAL',
        result: createMockFinalResult(scope, fixture), binding: scope, ingress: 'LOCAL_MOCK' }));
    // Capture must keep its timers when the first partial enters D2H-03.
  }, [model.turnId, capture, model.ended, fixture, model.activeScope,
      model.activeSource, session?.sessionId, session?.role, session?.token]);
  useEffect(() => {
    if (!model.resigning || model.ended || !model.resignAttemptScope) return;
    const binding = model.resignAttemptScope;
    return mockInterpretationAdapter.startSignAgain(fixture, failRepeat, result => {
      dispatch({ type: 'MOCK_RESIGN_RESULT', binding,
        result: createMockSignAgainResult(binding, fixture, result),
        scope: result.scope, segmentText: result.segmentText, wholeText: result.wholeText });
      setFailRepeat(false);
    });
  }, [model.resigning, model.turnId, model.ended, model.resignAttemptScope, fixture, failRepeat]);
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
    if (focusNext.current) {
      if (model.screen === 'D2H-09') document.getElementById('correct-segment')?.focus();
      else headingRef.current?.focus();
      focusNext.current = false;
    }
  }, [model.screen, model.editOpen, model.lastError, model.ended]);
  useEffect(() => { if (hearingContentRef.current) hearingContentRef.current.scrollTop = 0; }, [latest]);
  const playConfirmed = (automatic = false) => {
    if (role !== 'hearing' || muted || !latest || model.ended) return;
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      setVoiceInfo('Voice is unavailable. Your message remains readable.'); return;
    }
    try {
      const attempt = ++voiceAttempt.current;
      window.speechSynthesis.cancel();
      const speech = new SpeechSynthesisUtterance(latest.text);
      speech.lang = 'en-US'; speech.rate = 0.92;
      speech.onerror = () => { if (voiceAttempt.current === attempt) setVoiceInfo('Audio did not play. Use Play voice to retry.'); };
      window.speechSynthesis.speak(speech);
      setVoiceInfo(automatic ? 'Voice requested. If silent, use Play voice.' : 'Voice playback requested.');
    } catch { setVoiceInfo('Audio unavailable. Use Play voice to retry.'); }
  };
  useEffect(() => {
    if (role === 'hearing' && latest && latest.messageId !== voiceTurn.current && !model.ended) {
      voiceTurn.current = latest.messageId;
      if (!muted) playConfirmed(true);
    }
  }, [latest, muted, model.ended, role]);
  useEffect(() => {
    if (model.ended) { voiceAttempt.current++; if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }
  }, [model.ended]);
  useEffect(() => () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }, []);
  useEffect(() => () => { cameraRef.current?.dispose(); captureAbortRef.current?.abort(); }, []);
  useEffect(() => {
    if (!f7Camera || (!model.ended && role === 'deaf' && session?.role === 'deaf' &&
        connection === 'connected' && (!model.activeScope || model.activeScope.sessionId === session.sessionId))) return;
    activeCameraAttemptRef.current = null;
    captureAbortRef.current?.abort(); captureAbortRef.current = null;
    cameraRef.current?.dispose(); cameraRef.current = null;
  }, [model.ended, model.activeScope?.sessionId, role, session?.sessionId, session?.role, connection]);
  useEffect(() => { if (dialog && !dialogRef.current?.open) dialogRef.current?.showModal(); }, [dialog]);
  const closeDialog = () => { dialogRef.current?.close(); setDialog(null); };
  const toggleMute = () => {
    voiceAttempt.current++;
    if (!muted && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    setMuted(!muted); setVoiceInfo(!muted ? 'Voice muted.' : 'Voice on. Use Play voice when ready.');
  };
  const startEdit = () => { setEditorText(model.draft); act({ type: 'OPEN_EDIT' }); };
  const beginType = () => { setSegmentText(model.uncertainSegment || ''); act({ type: 'TYPE_CORRECTION' }); };
  const compose = () => { setServerStatus(''); act({ type: 'COMPOSE_DRAFT', text: composer }); setComposer(''); };
  const activeTitle = model.ended ? 'Conversation ended' : model.editOpen ? 'Edit your message' : screenLabels[model.screen];
  const history = isOutput ? model.history.slice(0, -1) : model.history;

  const sendReply = (text: string) => {
    if (role !== 'hearing' || connection !== 'connected' || replyRef.current) return;
    const pending = { id: crypto.randomUUID(), text, socket: socketRef.current };
    replyRef.current = pending; setReplyPending(true); setReplyStatus('Sending…');
    if(session) persistSpeaking(session.sessionId,pending);
    sendSessionEvent(socketRef.current, { type: 'send', clientMessageId: pending.id, text });
  };
  const deafContent = <>
    {latest && <section aria-label="Speaking participant message"><p>Received from your partner</p><p className="dominant-message">{latest.text}</p></section>}
    {model.ended ? <div className="ended-copy"><h2 className="screen-title" ref={headingRef} tabIndex={-1}>Conversation ended</h2>
      <p>The local demonstration has ended.</p></div> : <>
      {model.screen !== 'D2H-01' && <div className="top-preview"><ParticipantPreview role="Hearing" kind="static" /></div>}
      <SessionHistoryStrip turns={history} />
      <h2 className="screen-title sr-only" ref={headingRef} tabIndex={-1}>{activeTitle}</h2>
      {model.editOpen ? <form className="edit-panel" onSubmit={e => { e.preventDefault(); act({ type: 'SAVE_EDIT', text: editorText }); }}>
        <label htmlFor="edit-message">Edit intended meaning</label>
        <textarea id="edit-message" value={editorText} rows={5} onChange={e => setEditorText(e.target.value)} autoFocus />
        <div className="action-row"><button className="btn btn--secondary" type="button" onClick={() => act({ type: 'CANCEL_EDIT' })}>Cancel</button>
          <button className="btn btn--primary" type="submit">Save draft</button></div>
      </form> : <>
        {model.screen === 'D2H-01' || model.screen === 'D2H-02' ? <div className="capture-section">
          {!technicalPreview && model.screen === 'D2H-01' && <LocalSigningCamera onInterpret={beginCapture} />}
          <CapturePreview active={model.screen === 'D2H-02'} cameraMode={f7Camera}
            captureState={cameraState?.state || 'IDLE'} captureReason={cameraState?.reason}
            videoRef={cameraPreviewRef} />
          <p className="verify-note">{f7Camera ? model.screen === 'D2H-01'
            ? rgbCapture ? 'Local RGB capture. A generated result is shown only after authenticated service verification.'
              : 'Local camera preprocessing only. No live translation.'
            : `Camera: ${cameraState?.state || 'REQUESTING_PERMISSION'} · ${cameraState?.retainedFrameCount || 0} frames` :
            model.screen === 'D2H-01' ? 'MOCK capture only. No camera is accessed.' : 'Preparing a MOCK interpretation…'}</p>
          {f7Camera && modelInputStatus && <p role="status">{modelInputStatus}</p>}
          {model.screen === 'D2H-01' ? <><button className="btn btn--primary" type="button" disabled={connection !== 'connected'} onClick={beginCapture}>{f7Camera ? 'Start signing · camera' : 'Start signing · MOCK'}</button>
            {f7Camera && <button className="btn btn--secondary" type="button" onClick={() => document.getElementById('draft-composer')?.focus()}>Type Instead</button>}</> :
            <><button className="btn btn--secondary" type="button" onClick={f7Camera ? () => cameraRef.current?.stop() : () => act({ type: 'CANCEL_CAPTURE' })}>{f7Camera ? 'Stop capture' : 'Cancel signing'}</button>
            {f7Camera && <button className="btn btn--secondary" type="button" onClick={cancelCamera}>Cancel signing</button>}</>}
        </div> : <>
          <DominantMessage text={model.draft} mode={uncertain ? 'uncertain' : isOutput ? 'confirmed' : model.screen === 'D2H-10' ? 'review' : 'draft'}
            uncertainSegment={uncertain ? model.uncertainSegment : null} />
          {model.screen === 'D2H-03' && <><p className="verify-note">Generating a fixture message… <span>MOCK · not sent</span></p>
            <button className="btn btn--secondary" type="button" onClick={() => act({ type: 'CANCEL_CAPTURE' })}>Cancel signing</button></>}
          {model.screen === 'D2H-04' && <><p className="verify-note">{model.providerResult?.status === 'REAL'
            ? 'Generated prediction from this camera capture. Accuracy is unverified. Review the complete message before Send.'
            : 'Interpretation complete. Ready for your review.'}</p>
            {model.previousRealResult?.status === 'REAL' && <p className="original-note">Earlier prediction · private: {model.previousRealResult.originalPrediction}</p>}
            <div className="action-row">
            <button type="button" className="btn btn--secondary" disabled={model.sending} onClick={startEdit}>Edit</button>
            {model.providerResult?.status === 'REAL' && <button type="button" className="btn btn--secondary" disabled={model.sending}
              onClick={() => act({ type: 'SIGN_AGAIN_REAL' })}>Sign Again</button>}
            <button type="button" className="btn btn--primary" disabled={!canSendInSession || connection !== 'connected'} onClick={requestSend}>{model.sending ? 'Sending…' : 'Send'}</button>
          </div></>}
          {model.screen === 'D2H-05' && <><p className="uncertainty-note">Not sure about <strong>{model.uncertainSegment}</strong> (MOCK). Please check this part.</p>
            <div className="action-row"><button type="button" className="btn btn--secondary" onClick={() => act({ type: 'ACCEPT_UNCERTAIN' })}>Looks correct</button>
              <button type="button" className="btn btn--primary" onClick={() => act({ type: 'CORRECT_UNCERTAIN' })}>Correct this</button></div></>}
          {model.screen === 'D2H-06' && <><p className="verify-note">Review how you want to correct the highlighted meaning. Your original stays private.</p>
            <div className="correction-choices"><button type="button" className="btn btn--secondary" onClick={() => act({ type: 'SIGN_CORRECTION' })}><SignIcon /> Sign Again</button>
              <button type="button" className="btn btn--secondary" onClick={beginType}><span aria-hidden="true">▤</span> Type Instead</button></div>
            <button className="text-return" type="button" onClick={() => act({ type: 'BACK_TO_UNCERTAINTY' })}>Back</button></>}
          {model.screen === 'D2H-07' && <><div className="repeat-panel"><p>Sign Again · MOCK</p>
            <strong>{model.resignCandidate || model.uncertainSegment}</strong>
            <small>{model.resigning ? 'Generating a MOCK proposal…' : 'You may repeat the highlighted part or the whole message naturally.'}</small></div>
            {!model.resignCandidate ?
              <button className="btn btn--primary" type="button" disabled={model.resigning} onClick={beginSignAgain}>{model.resigning ? 'Interpreting… MOCK' : 'Sign Again · MOCK'}</button> :
              <>
                {model.resignScopeAmbiguous && !model.resignScope && <div className="scope-clarification" role="group" aria-label="Clarify correction scope">
                  <p>Which meaning did you intend?</p>
                  <button type="button" className="btn btn--secondary" onClick={() => act({ type: 'RESOLVE_RESIGN_SCOPE', scope: 'segment' })}>Highlighted part</button>
                  <p className="scope-preview">{resignPreview(model, 'segment')}</p>
                  <button type="button" className="btn btn--secondary" onClick={() => act({ type: 'RESOLVE_RESIGN_SCOPE', scope: 'whole' })}>Whole message</button>
                  <p className="scope-preview">{resignPreview(model, 'whole')}</p>
                </div>}
                {model.resignScope && <><p className="verify-note">Complete proposed message · MOCK</p>
                  <p className="scope-preview">{resignPreview(model, model.resignScope)}</p>
                  <button className="btn btn--primary" type="button" onClick={() => act({ type: 'APPLY_RESIGN' })}>Review this proposal</button></>}
              </>}
            <button className="text-return" type="button" onClick={() => act({ type: 'BACK_TO_CORRECTION' })}>Back to correction methods</button></>}
          {model.screen === 'D2H-09' && <form className="edit-panel" onSubmit={e => { e.preventDefault(); act({ type: 'APPLY_SEGMENT_CORRECTION', text: segmentText }); }}>
            <label htmlFor="correct-segment">Replace only “{model.uncertainSegment}”</label>
            <input id="correct-segment" className="segment-edit" type="text" value={segmentText} onChange={e => setSegmentText(e.target.value)} />
            <div className="action-row"><button className="btn btn--secondary" type="button" onClick={() => act({ type: 'BACK_TO_CORRECTION' })}>Cancel</button>
              <button className="btn btn--primary" type="submit">Use this correction</button></div></form>}
          {model.screen === 'D2H-10' && <><p className="verify-note">Check the whole message before sending.</p>
            {model.originalInterpretation && model.originalInterpretation !== model.draft &&
              <p className="original-note">Original interpretation · {model.providerResult?.status === 'REAL' ? 'generated model output' : 'MOCK'}: {model.originalInterpretation}</p>}
            {model.corrected && <p className="correction-quiet" role="status">✓ Correction applied</p>}
            <div className="action-row"><button className="btn btn--secondary" type="button" disabled={model.sending} onClick={startEdit}>Edit</button>
              <button className="btn btn--primary" type="button" disabled={!canSendInSession || connection !== 'connected'} onClick={requestSend}>{model.sending ? 'Sending…' : 'Send'}</button></div></>}
          {isOutput && <><p className="sent-indicator">✓ Hearing phone receipt confirmed · {model.providerResult?.status === 'REAL' ? 'reviewed model prediction' : 'MOCK'}</p>
            <button className="btn btn--secondary next-turn" type="button" onClick={() => { setComposer(''); setServerStatus(''); act({ type: 'NEXT_TURN' }); }}>Sign another message</button></>}
        </>}
      </>}
      {model.lastError && <p className="error-message" role="alert">{model.lastError}</p>}
      {model.sending && <p className="send-disclaimer" role="status">{model.serverAccepted
        ? 'Server accepted the message. Waiting for Hearing phone receipt.' : 'Submitting to the local session…'}</p>}
    </>}
  </>;

  const showParticipantHome = !technicalPreview && !f7Camera && !initialInvitation && !initialSavedSession &&
    role === 'deaf' && !session && connection === 'new' && entryStep === 'home';
  if (showParticipantHome) return <>
    <HomeSessionEntry iosDevice={iosDevice} iosStandalone={iosStandalone} signButtonRef={homeSignButtonRef} status={createConversationStatus}
      onSignLanguage={() => { setCreateConversationStatus(''); setCreateConversationOpen(true); }} />
    {createConversationOpen && <CreateConversationSheet iosStandalone={iosStandalone} sheetRef={createConversationRef}
      onContinue={() => { setCreateConversationOpen(false); setEntryStep('intro'); }}
      onCancel={() => setCreateConversationOpen(false)} />}
  </>;

  if (!technicalPreview && !f7Camera && role === 'deaf' && entryStep !== 'home' && entryStep !== 'conversation')
    return <SessionEntry step={entryStep} iosDevice={iosDevice} iosStandalone={iosStandalone}
      busy={connection === 'creating'} error={sessionError} qrDataUrl={qrDataUrl} inviteUrl={inviteUrl}
      expiresAt={invitationExpiryMs} expired={invitationExpired} peerConnected={peerStatus === 'Other phone connected'}
      onBack={() => {
        if (entryStep === 'intro') setEntryStep('home');
        else if (entryStep === 'waiting') setEntryStep('qr');
        else if (entryStep === 'connected') setEntryStep('waiting');
        else setEntryStep('intro');
      }}
      onCreate={() => session ? setEntryStep('qr') : void beginSession()}
      onWait={() => setEntryStep('waiting')}
      onContinue={() => setEntryStep('conversation')} />;

  return <div className={'workspace view-' + role + (!technicalPreview ? ' participant-app' : '')}>
    <header className="workspace-heading"><span className="eyebrow">Enme · Uni-Sign I1 technical preview</span>
      <h1>Café conversation</h1><p>Two-client Deaf → Hearing session · <strong>{model.providerResult?.status === 'REAL' ? 'generated model prediction; accuracy unverified' : 'MOCK interpretation'}</strong></p></header>
    <section className="session-panel" aria-label="Temporary session">
      <h2>Temporary café session</h2>
      <p>{f7Camera
        ? rgbCapture
          ? 'This local engineering mode verifies a bounded camera capture through the RGB provider. Frames stay on this computer and are discarded after the request. Generation may be unavailable; any generated prediction requires Deaf review and explicit Send.'
          : 'This local engineering mode captures camera frames only after you start signing and sends them to the CPU service on this computer. Temporary frames and poses are deleted after processing. No English recognition is available; only reviewed, explicitly sent text reaches the Hearing phone.'
        : 'This local demonstration links one Deaf phone and one Hearing phone. A Deaf participant reviews a MOCK English proposal before Send. Only sent text reaches the Hearing phone. No camera or ASL media is recorded or shared.'}</p>
      {connection === 'ended' ? <p role="status">The session has ended. Start a new browser tab to create a new session.</p> :
        !session ? role === 'deaf' ?
          <button className="btn btn--primary" type="button" disabled={connection === 'creating'} onClick={beginSession}>
            {connection === 'creating' ? 'Creating…' : 'Create temporary session'}</button> :
          <div><p>Review the purpose above before joining. This invitation can be used once and expires after 10 minutes.</p>
            <button className="btn btn--primary" type="button" disabled={!initialInvitation || connection === 'joining'} onClick={joinSession}>
              {connection === 'joining' ? 'Joining…' : 'Join as Hearing participant'}</button></div> :
          <div>
            <p role="status" data-testid="connection-status">Your role: {role === 'deaf' ? 'Deaf' : 'Hearing'} · {connection} · {peerStatus}</p>
            {role === 'deaf' && inviteUrl && (inviteUsed ?
              <p className="invitation-state">Invitation used. The paired Hearing phone can reconnect with its session token.</p> :
              invitationExpired ? <p className="invitation-state">Invitation expired. The existing session can continue, but this QR can no longer admit a Hearing phone.</p> :
              <div className="invitation">
                <p>Invite the Hearing participant. This one-use QR contains only a temporary session invitation and expires at {new Date(invitationExpiryMs!).toLocaleTimeString()}.</p>
                {qrDataUrl && <img src={qrDataUrl} alt="QR invitation for Hearing participant to join this temporary café session" width={220} height={220} />}
                <label htmlFor="invite-link">Join link</label>
                <input id="invite-link" readOnly value={inviteUrl} onFocus={event => event.currentTarget.select()} />
              </div>)}
            {connection === 'disconnected' && <button className="btn btn--secondary" type="button" onClick={reconnect}>Reconnect</button>}
          </div>}
      {serverStatus && <p className="session-status" role="status" data-testid="delivery-status">{serverStatus}</p>}
      {sessionError && <p className="error-message" role="alert">{sessionError}</p>}
    </section>
    <main className="phone-pair">
      {role === 'deaf' && session && <section className="phone-surround deaf-device" aria-label="Deaf phone" data-screen={model.screen} data-ended={model.ended}>
        <p className="device-caption">Deaf phone <span>Private interpretation + correction</span></p>
        <div className="phone-frame"><div className="phone-screen"><PhoneHeader role="Deaf" onEnd={() => setDialog('end')} onSettings={() => setDialog('settings')} />
          <div className="phone-content" ref={contentRef}>{deafContent}</div>
          {model.screen !== 'D2H-01' && model.screen !== 'D2H-02' &&
            <div className="lower-preview self-preview-dock camera-compact-preview"><ParticipantPreview role="Deaf" self kind={capture || model.resigning ? 'active' : 'paused'} /></div>}
          <div className="phone-footer"><BottomInputBar id="draft-composer" value={composer} disabled={!canCompose} onChange={setComposer} onReview={compose}
            onStart={beginCapture} cameraMode={f7Camera} captureDisabled={model.screen !== 'D2H-01' || model.ended || connection !== 'connected'} /><div className="home-indicator" aria-hidden="true" /></div>
        </div></div>
      </section>}
      {role === 'hearing' && session && <section className="phone-surround hearing-device" aria-label="Hearing phone">
        <p className="device-caption">Hearing phone <span>Confirmed text + browser voice</span></p>
        <div className="phone-frame"><div className="phone-screen"><PhoneHeader role="Hearing" onEnd={() => setDialog('end')} onSettings={() => setDialog('settings')} />
          <div className="phone-content" ref={hearingContentRef}>
            <div className="top-preview"><ParticipantPreview role="Deaf" kind="static" /></div>
            <SessionHistoryStrip turns={latest ? incoming.slice(0, -1).map((item, index) => ({ id: index + 1, text: item.text })) : []} />
            {model.ended ? <div className="ended-copy"><h2 className="screen-title">Conversation ended</h2><p>The local demonstration has ended.</p></div> :
              latest ? <><h2 className="screen-title sr-only">Message received</h2><DominantMessage text={latest.text} mode="confirmed" />
                <p className="sent-indicator">✓ Received after Deaf review</p><div className="voice-bar">
                  <button className="icon-btn" type="button" onClick={() => playConfirmed()} disabled={muted}>▶ Play voice</button>
                  <button className="icon-btn" type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Unmute' : 'Mute'}</button></div>
                {voiceInfo && <p className="voice-feedback" role="status">{voiceInfo}</p>}
                <p className="verify-note">Message received after the Deaf participant selected Send. Receipt is confirmed to them only after this phone acknowledges it.</p></> :
                <div className="waiting-state"><h2 className="screen-title">Waiting for a message</h2><div className="waiting-symbol" aria-hidden="true">···</div>
                  <p>Your partner will review their message and send it when ready.</p></div>}
          </div>
          <div className="lower-preview self-preview-dock"><ParticipantPreview role="Hearing" self kind="paused" /></div>
          <div className="phone-footer"><SpeakingComposer disabled={connection !== 'connected' || replyPending || model.ended} status={replyStatus} onSend={sendReply} />
            <div className="home-indicator" aria-hidden="true" /></div>
        </div></div>
      </section>}
    </main>
    <p className="local-disclosure">{f7Camera ? rgbCapture
      ? 'Local RGB capture is enabled. Model generation may be unavailable; predictions remain private until reviewed and sent. No cloud deployment or Hearing → Deaf input.'
      : 'Local camera and CPU pose preparation; no English recognition, cloud deployment, or Hearing → Deaf input.'
      : 'Local Worker session and MOCK interpretation. No camera recording, ASL recognition, cloud deployment, or Hearing → Deaf input.'}</p>
    {role === 'deaf' && session && <details className="developer-tools">
      <summary>Developer testing controls</summary>
      <div className="developer-body"><fieldset className="fixture-controls"><legend>MOCK scenario</legend>
        {(['clean', 'uncertain', 'whole', 'ambiguous'] as const).map(id => <label key={id}><input type="radio" name="fixture" checked={model.fixtureId === id}
          disabled={model.sending} onChange={() => reset(id)} />{MOCK_FIXTURES[id].description}</label>)}<p>{fixture.description}</p></fieldset>
        <div className="testing-options"><label><input type="checkbox" checked={failRepeat} disabled={model.resigning} onChange={e => setFailRepeat(e.target.checked)} /> Fail next MOCK Sign Again</label>
          <button className="btn btn--secondary" type="button" disabled={model.sending} onClick={() => reset(model.fixtureId)}>Restart MOCK turn</button></div>
        <dl className="debug-facts"><div><dt>State</dt><dd data-testid="debug-screen">{model.screen}</dd></div><div><dt>Reviewed sends</dt><dd data-testid="send-count">{model.sendCount}</dd></div>
          <div><dt>Interpretation / transport</dt><dd>{f1SimulatedRemote
            ? 'SIMULATED_REMOTE MOCK fixture / local Worker session'
            : model.providerResult?.status === 'REAL' ? 'Authenticated RGB service result / local Worker session'
            : 'MOCK fixture / local Worker session'}</dd></div><div><dt>Voice</dt><dd>Hearing browser TTS after message display</dd></div></dl>
        <ol className="step-list">{Object.entries(screenLabels).map(([id, label]) => <li key={id} aria-current={model.screen === id ? 'step' : undefined}>{id} · {label}</li>)}</ol>
      </div>
    </details>}
    {role === 'hearing' && session && <details className="developer-tools">
      <summary>Developer transport controls</summary>
      <div className="developer-body">
        <label><input type="checkbox" checked={holdReceipt} onChange={event => setHoldReceipt(event.target.checked)} /> Hold recipient receipt (MOCK test only)</label>
        <button className="btn btn--secondary" type="button" onClick={disconnectTestClient}>Disconnect this test client</button>
      </div>
    </details>}
    <div className="sr-only" role="status" aria-live="polite">{role === 'deaf' ? model.status : peerStatus}</div>
    {dialog && <dialog className="conversation-dialog" ref={dialogRef} onCancel={() => setDialog(null)}>
      {dialog === 'end' ? <><h2>End this conversation?</h2><p>This asks the temporary local session to close for both clients.</p><div className="action-row">
        <button className="btn btn--secondary" type="button" autoFocus onClick={closeDialog}>Keep talking</button>
        <button className="btn btn--primary" type="button" onClick={() => { endSession(); closeDialog(); }}>End conversation</button></div></> :
        <><h2>Conversation settings</h2><p>Interpretation and uncertainty are MOCK. Delivery uses a local session. Previews are placeholders; no camera is accessed.</p>
          <button className="btn btn--secondary" type="button" onClick={toggleMute}>{muted ? 'Unmute voice' : 'Mute voice'}</button>
          <button className="text-return" type="button" autoFocus onClick={closeDialog}>Close settings</button></>}
    </dialog>}
  </div>;
}
