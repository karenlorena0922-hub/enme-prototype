/**
 * Bounded, memory-only browser video-frame collection.
 *
 * An approved caller invokes startFromUserGesture from a click/tap and later
 * stop/takeCompletedCapture. No upload, MediaRecorder, storage, pose extraction
 * or automatic camera start occurs here. The JPEG source is replaceable by a
 * fake in tests; its frames are data, never ASL interpretations.
 */
import {
  BrowserCameraCapture, browserCameraEnvironment,
  type CameraEnvironment, type CameraPreview, type CameraSnapshot, type CaptureScope,
} from './cameraCapture';

export interface EncodedVideoFrame {
  /** Browser presented-frame counter; gaps must never be relabeled contiguous. */
  readonly sourceFrameIndex: number;
  readonly timestampMonotonicMs: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly jpeg: Blob;
  /** Readback/JPEG callback wall time, including scheduling; not pure encoder CPU time. */
  readonly readbackEncodeMs?: number;
}

export type CaptureContinuityPolicy='STRICT'|'MOCK_OBSERVATION';
export interface CaptureDiagnostics {policy:CaptureContinuityPolicy;observedFrames:number;skippedSourceFrames:number;maxSourceStep:number;maxIntervalMs:number;readbackEncodeTotalMs:number;readbackEncodeMaxMs:number}

export interface OrderedVideoFrame extends EncodedVideoFrame {
  readonly frameIndex: number;
}

export type FrameCaptureState =
  | 'IDLE' | 'REQUESTING_PERMISSION' | 'CAPTURING' | 'COMPLETE' | 'STOPPED' | 'ERROR';

export type FrameCaptureReason =
  | 'USER_STOPPED' | 'CANCELLED' | 'DURATION_LIMIT' | 'FRAME_LIMIT'
  | 'BYTE_LIMIT' | 'NO_FRAMES' | 'INVALID_FRAME' | 'NON_MONOTONIC_FRAME'
  | 'SOURCE_FRAME_GAP'
  | 'NO_FRESH_FRAMES'
  | 'CLOCK_REGRESSION' | 'FRAME_CAPTURE_UNAVAILABLE' | 'FRAME_READ_FAILED'
  | 'CAMERA_ENDED';

export interface FrameCaptureSnapshot {
  readonly state: FrameCaptureState;
  readonly scope: CaptureScope | null;
  readonly reason: FrameCaptureReason | string | null;
  readonly captureStartMonotonicMs: number | null;
  readonly captureEndMonotonicMs: number | null;
  readonly retainedFrameCount: number;
  readonly retainedEncodedBytes: number;
  readonly maxFrames: number;
  readonly maxDurationMs: number;
  readonly diagnostics: Readonly<CaptureDiagnostics>;
}

export interface CompletedVideoCapture {
  readonly scope: CaptureScope;
  readonly captureStartMonotonicMs: number;
  readonly captureEndMonotonicMs: number;
  readonly frames: readonly OrderedVideoFrame[];
  readonly stopReason: 'USER_STOPPED' | 'DURATION_LIMIT' | 'FRAME_LIMIT';
  /** Absent on historical strict captures. MOCK observations must never enter model transport. */
  readonly continuityPolicy?: CaptureContinuityPolicy;
  readonly diagnostics?: Readonly<CaptureDiagnostics>;
}

export interface FrameSource {
  start(
    stream: MediaStream,
    emit: (frame: EncodedVideoFrame) => void,
    fail: (reason: FrameCaptureReason) => void,
  ): Promise<void> | void;
  stop(): void;
}

export interface FrameCaptureLimits {
  readonly maxFrames: number;
  readonly maxDurationMs: number;
  readonly maxEncodedBytes: number;
  readonly maxWidthPx: number;
  readonly maxHeightPx: number;
}

export interface CaptureTimer {
  set(callback: () => void, delayMs: number): unknown;
  clear(handle: unknown): void;
}

export const DEFAULT_LIMITS: FrameCaptureLimits = Object.freeze({
  maxFrames: 256,
  maxDurationMs: 10_000,
  maxEncodedBytes: 32 * 1024 * 1024,
  maxWidthPx: 1920,
  maxHeightPx: 1080,
});

const browserTimer: CaptureTimer = {
  set: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clear: handle => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

function checkedLimits(limits: FrameCaptureLimits): FrameCaptureLimits {
  if (!Number.isSafeInteger(limits.maxFrames) || limits.maxFrames < 1 || limits.maxFrames > 256
    || !Number.isFinite(limits.maxDurationMs) || limits.maxDurationMs <= 0 || limits.maxDurationMs > 30_000
    || !Number.isSafeInteger(limits.maxEncodedBytes) || limits.maxEncodedBytes < 1
    || limits.maxEncodedBytes > 64 * 1024 * 1024
    || !Number.isSafeInteger(limits.maxWidthPx) || limits.maxWidthPx < 1 || limits.maxWidthPx > 3840
    || !Number.isSafeInteger(limits.maxHeightPx) || limits.maxHeightPx < 1 || limits.maxHeightPx > 2160) {
    throw new RangeError('INVALID_FRAME_CAPTURE_LIMITS');
  }
  return Object.freeze({ ...limits });
}

/**
 * Browser implementation: one serialized JPEG encode per actual video-frame
 * callback. If the browser lacks that callback, fail closed. Frames are not
 * rescaled, so their recorded dimensions match the pixels given to extraction.
 */
export class BrowserJpegFrameSource implements FrameSource {
  private video: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private callbackId: number | null = null;
  private generation = 0;
  private readonly monotonicNowMs: () => number;
  private readonly quality: number;

  constructor(monotonicNowMs: () => number, quality = 0.8) {
    this.monotonicNowMs = monotonicNowMs;
    this.quality = quality;
  }

  async start(stream: MediaStream, emit: (frame: EncodedVideoFrame) => void,
              fail: (reason: FrameCaptureReason) => void): Promise<void> {
    if (typeof document === 'undefined') throw new Error('FRAME_CAPTURE_UNAVAILABLE');
    this.stop();
    const video = document.createElement('video');
    if (typeof video.requestVideoFrameCallback !== 'function') {
      throw new Error('FRAME_CAPTURE_UNAVAILABLE');
    }
    const canvas = document.createElement('canvas');
    if (!canvas.getContext('2d')) throw new Error('FRAME_CAPTURE_UNAVAILABLE');
    const generation = ++this.generation;
    this.video = video;
    this.canvas = canvas;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      this.stop();
      throw new Error('FRAME_CAPTURE_UNAVAILABLE');
    }
    if (generation !== this.generation) return;

    const schedule = () => {
      if (generation !== this.generation) return;
      this.callbackId = video.requestVideoFrameCallback((_now, metadata) => {
        this.callbackId = null;
        if (generation !== this.generation) return;
        const widthPx = video.videoWidth;
        const heightPx = video.videoHeight;
        const timestampMonotonicMs = this.monotonicNowMs();
        if (!Number.isSafeInteger(widthPx) || widthPx < 1
          || !Number.isSafeInteger(heightPx) || heightPx < 1) {
          fail('INVALID_FRAME');
          return;
        }
        const context = canvas.getContext('2d');
        if (!context) { fail('FRAME_READ_FAILED'); return; }
        canvas.width = widthPx;
        canvas.height = heightPx;
        try { context.drawImage(video, 0, 0, widthPx, heightPx); }
        catch { fail('FRAME_READ_FAILED'); return; }
        canvas.toBlob(blob => {
          if (generation !== this.generation) return;
          if (!blob) { fail('FRAME_READ_FAILED'); return; }
          emit({ sourceFrameIndex: metadata.presentedFrames, timestampMonotonicMs,
                 widthPx, heightPx, jpeg: blob,readbackEncodeMs:this.monotonicNowMs()-timestampMonotonicMs });
          schedule();
        }, 'image/jpeg', this.quality);
      });
    };
    schedule();
  }

  stop(): void {
    this.generation += 1;
    const video = this.video;
    if (video) {
      if (this.callbackId !== null) {
        try { video.cancelVideoFrameCallback(this.callbackId); } catch { /* Continue cleanup. */ }
      }
      try { video.pause(); } catch { /* Continue cleanup. */ }
      video.srcObject = null;
    }
    this.callbackId = null;
    this.video = null;
    if (this.canvas) {
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
    this.canvas = null;
  }
}

/** Lifecycle plus strict in-memory limits. Caller owns frames after take(). */
export class BoundedFrameCapture {
  private readonly camera: BrowserCameraCapture;
  private readonly source: FrameSource;
  private readonly environment: CameraEnvironment;
  private readonly timer: CaptureTimer;
  private readonly limits: FrameCaptureLimits;
  private readonly onState: ((snapshot: FrameCaptureSnapshot) => void) | null;
  private state: FrameCaptureState = 'IDLE';
  private reason: FrameCaptureSnapshot['reason'] = null;
  private scope: CaptureScope | null = null;
  private startMs: number | null = null;
  private endMs: number | null = null;
  private frames: OrderedVideoFrame[] = [];
  private encodedBytes = 0;
  private timerHandle: unknown = null;
  private generation = 0;
  private finishing = false;
  private disposed = false;
  private captureTaken = false;
  private borrowed = false;
  private unbindBorrowed: (()=>void) | null = null;
  private diagnostics:CaptureDiagnostics;

  constructor(
    environment: CameraEnvironment = browserCameraEnvironment(),
    preview: CameraPreview | null = null,
    source: FrameSource = new BrowserJpegFrameSource(environment.monotonicNowMs),
    onState: ((snapshot: FrameCaptureSnapshot) => void) | null = null,
    limits: FrameCaptureLimits = DEFAULT_LIMITS,
    timer: CaptureTimer = browserTimer,
    private readonly continuityPolicy:CaptureContinuityPolicy='STRICT',
  ) {
    this.environment = environment;
    this.source = source;
    this.onState = onState;
    this.limits = checkedLimits(limits);
    this.timer = timer;
    if(continuityPolicy!=='STRICT'&&continuityPolicy!=='MOCK_OBSERVATION')throw new Error('INVALID_CONTINUITY_POLICY');
    this.diagnostics=this.newDiagnostics();
    this.camera = new BrowserCameraCapture(environment, preview, snapshot => this.cameraChanged(snapshot));
  }

  snapshot(): FrameCaptureSnapshot {
    return Object.freeze({
      state: this.state, scope: this.scope ? Object.freeze({ ...this.scope }) : null,
      reason: this.reason,
      captureStartMonotonicMs: this.startMs,
      captureEndMonotonicMs: this.endMs,
      retainedFrameCount: this.frames.length,
      retainedEncodedBytes: this.encodedBytes,
      maxFrames: this.limits.maxFrames,
      maxDurationMs: this.limits.maxDurationMs,
      diagnostics:Object.freeze({...this.diagnostics}),
    });
  }

  private newDiagnostics():CaptureDiagnostics{return {policy:this.continuityPolicy,observedFrames:0,skippedSourceFrames:0,maxSourceStep:0,maxIntervalMs:0,readbackEncodeTotalMs:0,readbackEncodeMaxMs:0};}

  private publish(state: FrameCaptureState, reason: FrameCaptureSnapshot['reason'] = null): void {
    this.state = state;
    this.reason = reason;
    try { this.onState?.(this.snapshot()); } catch { /* Observer cannot retain a track. */ }
  }

  private clearFrames(): void {
    this.frames.length = 0;
    this.encodedBytes = 0;
  }

  private clearTimer(): void {
    if (this.timerHandle !== null) this.timer.clear(this.timerHandle);
    this.timerHandle = null;
  }

  private cameraChanged(snapshot: CameraSnapshot): void {
    if (this.finishing) return;
    if (snapshot.state === 'REQUESTING_PERMISSION') this.publish('REQUESTING_PERMISSION');
    if ((snapshot.state === 'ERROR' || snapshot.state === 'STOPPED')
      && (this.state === 'REQUESTING_PERMISSION' || this.state === 'CAPTURING')) {
      this.finish('CAMERA_ENDED', snapshot.state === 'ERROR' ? 'ERROR' : 'STOPPED', snapshot.reason);
    }
  }

  private finish(reason: FrameCaptureReason, state: FrameCaptureState,
                 cameraReason: string | null = null): FrameCaptureSnapshot {
    if (this.finishing) return this.snapshot();
    this.finishing = true;
    this.generation += 1;
    this.clearTimer();
    try { this.source.stop(); } catch { /* Camera still stops. */ }
    this.unbindBorrowed?.();this.unbindBorrowed=null;
    const camera = this.borrowed ? null : this.camera.stop();
    this.endMs = camera?.captureEndMonotonicMs ?? this.environment.monotonicNowMs();
    if (this.startMs !== null && (this.endMs < this.startMs
      || (this.frames.length > 0 && this.endMs < this.frames[this.frames.length - 1].timestampMonotonicMs))) {
      state = 'ERROR';
      reason = 'CLOCK_REGRESSION';
    }
    if(state==='COMPLETE'&&this.continuityPolicy==='MOCK_OBSERVATION'&&this.frames.length&&this.endMs-this.frames[this.frames.length-1].timestampMonotonicMs>2000){state='ERROR';reason='NO_FRESH_FRAMES';}
    if (state !== 'COMPLETE') this.clearFrames();
    this.finishing = false;
    this.publish(state, cameraReason ?? reason);
    return this.snapshot();
  }

  private receive(frame: EncodedVideoFrame, generation: number): void {
    if (generation !== this.generation || this.state !== 'CAPTURING') return;
    if (!Number.isFinite(frame.timestampMonotonicMs)
      || !Number.isSafeInteger(frame.sourceFrameIndex) || frame.sourceFrameIndex < 0
      || !Number.isSafeInteger(frame.widthPx) || frame.widthPx < 1 || frame.widthPx > this.limits.maxWidthPx
      || !Number.isSafeInteger(frame.heightPx) || frame.heightPx < 1 || frame.heightPx > this.limits.maxHeightPx
      || !(frame.jpeg instanceof Blob) || frame.jpeg.type !== 'image/jpeg' || frame.jpeg.size < 1
      || this.startMs === null || frame.timestampMonotonicMs < this.startMs) {
      this.finish('INVALID_FRAME', 'ERROR'); return;
    }
    const previous = this.frames[this.frames.length - 1];
    if(previous){
      const step=frame.sourceFrameIndex-previous.sourceFrameIndex;
      this.diagnostics.maxSourceStep=Math.max(this.diagnostics.maxSourceStep,step);
      this.diagnostics.skippedSourceFrames+=Math.max(0,step-1);
      this.diagnostics.maxIntervalMs=Math.max(this.diagnostics.maxIntervalMs,frame.timestampMonotonicMs-previous.timestampMonotonicMs);
      if(step<=0||this.continuityPolicy==='STRICT'&&step!==1){this.finish('SOURCE_FRAME_GAP','ERROR');return;}
    }
    if (previous && frame.timestampMonotonicMs <= previous.timestampMonotonicMs) {
      this.finish('NON_MONOTONIC_FRAME', 'ERROR'); return;
    }
    if (frame.timestampMonotonicMs - this.startMs > this.limits.maxDurationMs) {
      this.finish(this.frames.length ? 'DURATION_LIMIT' : 'NO_FRAMES',
                  this.frames.length ? 'COMPLETE' : 'ERROR');
      return;
    }
    if (this.encodedBytes + frame.jpeg.size > this.limits.maxEncodedBytes) {
      this.finish('BYTE_LIMIT', 'ERROR'); return;
    }
    this.frames.push(Object.freeze({ ...frame, frameIndex: this.frames.length }));
    this.diagnostics.observedFrames++;
    if(Number.isFinite(frame.readbackEncodeMs)&&frame.readbackEncodeMs!>=0){this.diagnostics.readbackEncodeTotalMs+=frame.readbackEncodeMs!;this.diagnostics.readbackEncodeMaxMs=Math.max(this.diagnostics.readbackEncodeMaxMs,frame.readbackEncodeMs!);}
    this.encodedBytes += frame.jpeg.size;
    this.publish('CAPTURING');
    if (this.frames.length === this.limits.maxFrames) this.finish('FRAME_LIMIT', 'COMPLETE');
  }

  /** Call directly from an explicit user gesture. No capture begins on import. */
  async startFromUserGesture(scope: CaptureScope): Promise<FrameCaptureSnapshot> {
    if (this.disposed) throw new Error('FRAME_CAPTURE_DISPOSED');
    if (this.state === 'REQUESTING_PERMISSION' || this.state === 'CAPTURING') {
      throw new Error('FRAME_CAPTURE_ALREADY_STARTED');
    }
    this.borrowed=false;
    this.diagnostics=this.newDiagnostics();
    this.clearFrames();
    this.clearTimer();
    this.captureTaken = false;
    this.scope = Object.freeze({ ...scope });
    this.startMs = null;
    this.endMs = null;
    this.publish('IDLE');
    const generation = ++this.generation;
    const camera = await this.camera.startFromUserGesture(scope);
    if (generation !== this.generation || this.disposed) return this.snapshot();
    if (camera.state !== 'ACTIVE') {
      this.endMs = camera.captureEndMonotonicMs;
      this.publish(camera.state === 'ERROR' ? 'ERROR' : 'STOPPED', camera.reason);
      return this.snapshot();
    }
    const stream = this.camera.activeStream();
    if (!stream || camera.captureStartMonotonicMs === null) {
      return this.finish('FRAME_CAPTURE_UNAVAILABLE', 'ERROR');
    }
    this.startMs = camera.captureStartMonotonicMs;
    return this.collect(stream,generation);
  }

  /** Explicit capture from an already consented video-only preview; never owns or stops its tracks. */
  async startFromExistingStream(scope:CaptureScope,stream:MediaStream):Promise<FrameCaptureSnapshot>{
    if(this.disposed)throw new Error('FRAME_CAPTURE_DISPOSED');
    if(this.state==='CAPTURING'||this.state==='REQUESTING_PERMISSION')throw new Error('FRAME_CAPTURE_ALREADY_STARTED');
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(scope.sessionId)||!/^[A-Za-z0-9_-]{1,80}$/.test(scope.attemptId)||!/^\d{1,100}$/.test(scope.turnId)||!Number.isSafeInteger(Number(scope.turnId))||Number(scope.turnId)<1)throw new Error('INVALID_CAPTURE_SCOPE');
    if(stream.getAudioTracks().length||!stream.getVideoTracks().some(t=>t.readyState==='live'))throw new Error('VIDEO_STREAM_REQUIRED');
    this.diagnostics=this.newDiagnostics();
    this.clearFrames();this.clearTimer();this.captureTaken=false;this.borrowed=true;this.scope=Object.freeze({...scope});this.startMs=this.environment.monotonicNowMs();this.endMs=null;
    const generation=++this.generation,ended=()=>{if(generation===this.generation)this.finish('CAMERA_ENDED','STOPPED');};
    for(const track of stream.getVideoTracks())track.addEventListener('ended',ended);
    this.unbindBorrowed=()=>{for(const track of stream.getVideoTracks())track.removeEventListener('ended',ended);};
    return this.collect(stream,generation);
  }

  private async collect(stream:MediaStream,generation:number):Promise<FrameCaptureSnapshot>{
    this.publish('CAPTURING');
    this.timerHandle = this.timer.set(() => {
      if (generation === this.generation) {
        this.finish(this.frames.length ? 'DURATION_LIMIT' : 'NO_FRAMES',
                    this.frames.length ? 'COMPLETE' : 'ERROR');
      }
    }, this.limits.maxDurationMs);
    try {
      await this.source.start(stream,
        frame => this.receive(frame, generation),
        reason => { if (generation === this.generation) this.finish(reason, 'ERROR'); });
    } catch {
      if (generation === this.generation) return this.finish('FRAME_CAPTURE_UNAVAILABLE', 'ERROR');
    }
    return this.snapshot();
  }

  stop(): FrameCaptureSnapshot {
    if (this.state !== 'CAPTURING' && this.state !== 'REQUESTING_PERMISSION') return this.snapshot();
    if (this.state === 'REQUESTING_PERMISSION') return this.finish('CANCELLED', 'STOPPED');
    return this.finish(this.frames.length ? 'USER_STOPPED' : 'NO_FRAMES',
                       this.frames.length ? 'COMPLETE' : 'ERROR');
  }

  /** Transfers in-memory Blob ownership once. A caller must later release it. */
  takeCompletedCapture(): CompletedVideoCapture | null {
    if (this.captureTaken || this.state !== 'COMPLETE' || !this.scope
      || this.startMs === null || this.endMs === null) return null;
    const frames = Object.freeze(this.frames.splice(0));
    this.encodedBytes = 0;
    const reason = this.reason;
    if (reason !== 'USER_STOPPED' && reason !== 'DURATION_LIMIT' && reason !== 'FRAME_LIMIT') {
      return null;
    }
    this.captureTaken = true;
    return Object.freeze({
      scope: Object.freeze({ ...this.scope }),
      captureStartMonotonicMs: this.startMs,
      captureEndMonotonicMs: this.endMs,
      frames,
      stopReason: reason,
      continuityPolicy:this.continuityPolicy,diagnostics:Object.freeze({...this.diagnostics}),
    });
  }

  /** Discards all retained frames and closes pending camera/frame work. */
  dispose(): void {
    if (this.disposed) return;
    if (this.state === 'CAPTURING' || this.state === 'REQUESTING_PERMISSION') this.finish('CANCELLED', 'STOPPED');
    this.clearFrames();
    this.clearTimer();
    this.source.stop();this.unbindBorrowed?.();this.unbindBorrowed=null;
    this.camera.dispose();
    this.disposed = true;
  }
}
