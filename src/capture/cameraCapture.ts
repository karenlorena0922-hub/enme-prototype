/**
 * Browser camera lifecycle only. This module never records frames, creates a
 * MediaRecorder, uploads bytes, or writes to storage. A future caller must
 * invoke startFromUserGesture directly from a user action.
 */

export type CameraState = 'IDLE' | 'REQUESTING_PERMISSION' | 'ACTIVE' | 'STOPPED' | 'ERROR';
export type CameraReason =
  | 'INSECURE_CONTEXT'
  | 'MEDIA_DEVICES_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'DEVICE_NOT_FOUND'
  | 'DEVICE_UNAVAILABLE'
  | 'CONSTRAINT_UNSATISFIED'
  | 'CAMERA_REQUEST_FAILED'
  | 'NO_VIDEO_TRACK'
  | 'PREVIEW_FAILED'
  | 'DEVICE_ENDED'
  | 'PAGE_NOT_VISIBLE'
  | 'PAGE_HIDDEN'
  | 'USER_STOPPED';

export interface CaptureScope {
  readonly sessionId: string;
  readonly turnId: string;
  readonly attemptId: string;
}

export interface CameraSnapshot {
  readonly state: CameraState;
  readonly scope: CaptureScope | null;
  readonly reason: CameraReason | null;
  readonly captureStartMonotonicMs: number | null;
  readonly captureEndMonotonicMs: number | null;
}

export interface CameraEnvironment {
  readonly secureContext: () => boolean;
  readonly getUserMedia: ((constraints: MediaStreamConstraints) => Promise<MediaStream>) | null;
  readonly monotonicNowMs: () => number;
  readonly pageVisible?: () => boolean;
  readonly onPageHidden?: (stop: () => void) => () => void;
}

export interface CameraPreview {
  /** A caller may bind an HTMLVideoElement.srcObject. It must clear on null. */
  setStream(stream: MediaStream | null): void;
}

const ID = /^[A-Za-z0-9_-]{1,100}$/;

function validScope(scope: CaptureScope): boolean {
  return ID.test(scope.sessionId) && ID.test(scope.turnId) && ID.test(scope.attemptId)
    && scope.attemptId.length <= 80 && /^[0-9]+$/.test(scope.turnId)
    && Number.isSafeInteger(Number(scope.turnId)) && Number(scope.turnId) > 0;
}

function failureReason(error: unknown): CameraReason {
  const name = error && typeof error === 'object' && 'name' in error
    ? String(error.name) : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError': return 'PERMISSION_DENIED';
    case 'NotFoundError':
    case 'DevicesNotFoundError': return 'DEVICE_NOT_FOUND';
    case 'NotReadableError':
    case 'TrackStartError': return 'DEVICE_UNAVAILABLE';
    case 'OverconstrainedError': return 'CONSTRAINT_UNSATISFIED';
    default: return 'CAMERA_REQUEST_FAILED';
  }
}

export function browserCameraEnvironment(): CameraEnvironment {
  return {
    secureContext: () => (globalThis as { isSecureContext?: boolean }).isSecureContext === true,
    getUserMedia: typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
      ? constraints => navigator.mediaDevices.getUserMedia(constraints)
      : null,
    monotonicNowMs: () => performance.now(),
    pageVisible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
    onPageHidden: stop => {
      if (typeof document === 'undefined' || typeof window === 'undefined') return () => {};
      const hidden = () => { if (document.visibilityState === 'hidden') stop(); };
      document.addEventListener('visibilitychange', hidden);
      window.addEventListener('pagehide', stop);
      return () => {
        document.removeEventListener('visibilitychange', hidden);
        window.removeEventListener('pagehide', stop);
      };
    },
  };
}

/** No side effects occur on construction or import. */
export class BrowserCameraCapture {
  private readonly environment: CameraEnvironment;
  private readonly preview: CameraPreview | null;
  private readonly onState: ((snapshot: CameraSnapshot) => void) | null;
  private state: CameraState = 'IDLE';
  private scope: CaptureScope | null = null;
  private reason: CameraReason | null = null;
  private startMs: number | null = null;
  private endMs: number | null = null;
  private stream: MediaStream | null = null;
  private generation = 0;
  private disposed = false;
  private readonly endedListeners = new Map<MediaStreamTrack, () => void>();
  private unsubscribePageHidden: (() => void) | null = null;

  constructor(
    environment: CameraEnvironment = browserCameraEnvironment(),
    preview: CameraPreview | null = null,
    onState: ((snapshot: CameraSnapshot) => void) | null = null,
  ) {
    this.environment = environment;
    this.preview = preview;
    this.onState = onState;
  }

  snapshot(): CameraSnapshot {
    return Object.freeze({
      state: this.state,
      scope: this.scope ? Object.freeze({ ...this.scope }) : null,
      reason: this.reason,
      captureStartMonotonicMs: this.startMs,
      captureEndMonotonicMs: this.endMs,
    });
  }

  /** Internal capture integration seam; null outside an active camera turn. */
  activeStream(): MediaStream | null {
    return this.state === 'ACTIVE' ? this.stream : null;
  }

  private publish(state: CameraState, reason: CameraReason | null = null): CameraSnapshot {
    this.state = state;
    this.reason = reason;
    if (state === 'STOPPED' || state === 'ERROR') {
      this.unsubscribePageHidden?.();
      this.unsubscribePageHidden = null;
    }
    const value = this.snapshot();
    try { this.onState?.(value); } catch { /* Observer failures never retain camera tracks. */ }
    return value;
  }

  private clearPreview(): void {
    try { this.preview?.setStream(null); } catch { /* Track cleanup still proceeds. */ }
  }

  private release(stream: MediaStream): void {
    for (const track of stream.getTracks()) {
      const listener = this.endedListeners.get(track);
      if (listener) {
        try { track.removeEventListener('ended', listener); } catch { /* Continue cleanup. */ }
        this.endedListeners.delete(track);
      }
      try { track.stop(); } catch { /* Continue stopping every track. */ }
    }
  }

  private end(reason: CameraReason, state: CameraState): CameraSnapshot {
    this.generation += 1; // Late permission responses are discarded and stopped.
    const stream = this.stream;
    this.stream = null;
    this.clearPreview();
    if (stream) this.release(stream);
    this.endMs = this.environment.monotonicNowMs();
    return this.publish(state, reason);
  }

  /** Must be called from an explicit click/tap handler; no automatic start. */
  async startFromUserGesture(scope: CaptureScope): Promise<CameraSnapshot> {
    if (this.disposed) throw new Error('CAMERA_CONTROLLER_DISPOSED');
    if (this.state === 'REQUESTING_PERMISSION' || this.state === 'ACTIVE') {
      throw new Error('CAMERA_ALREADY_STARTED');
    }
    if (!validScope(scope)) throw new RangeError('INVALID_CAPTURE_SCOPE');
    this.scope = Object.freeze({ ...scope });
    this.startMs = null;
    this.endMs = null;
    if (!this.environment.secureContext()) return this.publish('ERROR', 'INSECURE_CONTEXT');
    if (this.environment.pageVisible?.() === false) return this.publish('ERROR', 'PAGE_NOT_VISIBLE');
    if (!this.environment.getUserMedia) return this.publish('ERROR', 'MEDIA_DEVICES_UNAVAILABLE');
    const generation = ++this.generation;
    this.unsubscribePageHidden = this.environment.onPageHidden?.(() => this.end('PAGE_HIDDEN', 'STOPPED')) ?? null;
    if (generation !== this.generation) return this.snapshot();
    if (this.environment.pageVisible?.() === false) return this.end('PAGE_HIDDEN', 'STOPPED');
    this.publish('REQUESTING_PERMISSION');
    // A state observer may synchronously cancel before permission is requested.
    if (generation !== this.generation || this.disposed) return this.snapshot();
    let acquired: MediaStream;
    try {
      acquired = await this.environment.getUserMedia({ audio: false, video: { facingMode: { ideal: 'user' } } });
    } catch (error) {
      if (generation !== this.generation || this.disposed) return this.snapshot();
      this.endMs = this.environment.monotonicNowMs();
      return this.publish('ERROR', failureReason(error));
    }
    if (generation !== this.generation || this.disposed) {
      this.release(acquired);
      return this.snapshot();
    }
    if (this.environment.pageVisible?.() === false) {
      this.release(acquired);
      return this.end('PAGE_HIDDEN', 'STOPPED');
    }
    this.stream = acquired;
    try {
      if (acquired.getVideoTracks().length === 0) return this.end('NO_VIDEO_TRACK', 'ERROR');
      for (const track of acquired.getTracks()) {
        const ended = () => { if (this.stream === acquired) this.end('DEVICE_ENDED', 'ERROR'); };
        this.endedListeners.set(track, ended);
        track.addEventListener('ended', ended);
      }
    } catch {
      return this.end('CAMERA_REQUEST_FAILED', 'ERROR');
    }
    try {
      this.preview?.setStream(acquired);
    } catch {
      return this.end('PREVIEW_FAILED', 'ERROR');
    }
    this.startMs = this.environment.monotonicNowMs();
    return this.publish('ACTIVE');
  }

  stop(): CameraSnapshot {
    if (this.state === 'IDLE' || this.state === 'STOPPED') return this.snapshot();
    return this.end('USER_STOPPED', 'STOPPED');
  }

  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
  }
}
