export interface SpatialEngineCallbacks {
  onParallax?: (x: number, y: number) => void;
  onToggleLauncher?: () => void;
  onCloseLauncher?: () => void;
}

export interface StartResult {
  ok: boolean;
  error?: string;
  denied?: boolean;
}

/**
 * Camera-backed spatial engine for ARZ VISION.
 * Handles rear-camera passthrough, supported DeviceOrientation subtle parallax,
 * and optional MediaPipe hand-tracking cursor over [data-act] controls.
 */
export class SKVisionEngine {
  private cam: HTMLVideoElement;
  private handsCanvas: HTMLCanvasElement;
  private cb: SpatialEngineCallbacks;
  private hx: CanvasRenderingContext2D;

  private W = window.innerWidth;
  private H = window.innerHeight;
  private DPR = Math.min(window.devicePixelRatio || 1, 2);

  private stream: MediaStream | null = null;
  private started = false;
  private destroyed = false;
  private rafId = 0;

  // Supported orientation parallax (relative to initial resting orientation)
  private baseOri: { beta: number; gamma: number } | null = null;
  private parX = 0;
  private parY = 0;

  // Optional MediaPipe hand tracking
  private hl: any = null;
  private res: any = null;
  private lastVideoT = -1;
  private prevNow = performance.now();
  private cur = { x: 0, y: 0, on: false };
  private pinching = false;
  private hoverEl: HTMLElement | null = null;
  private dwellEl: HTMLElement | null = null;
  private dwellT = 0;
  private dwellDone: HTMLElement | null = null;
  private palmT = 0;
  private palmPos: [number, number] | null = null;
  private palmCooldown = 0;
  private fistT = 0;

  constructor(
    els: {
      cam: HTMLVideoElement;
      hands: HTMLCanvasElement;
    },
    cb: SpatialEngineCallbacks = {},
  ) {
    this.cam = els.cam;
    this.handsCanvas = els.hands;
    this.cb = cb;
    this.hx = this.handsCanvas.getContext('2d')!;

    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('deviceorientation', this.onOrientation);
  }

  private resize = () => {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.handsCanvas.width = this.W * this.DPR;
    this.handsCanvas.height = this.H * this.DPR;
    this.hx.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
  };

  private onOrientation = (e: DeviceOrientationEvent) => {
    if (
      e.beta == null ||
      e.gamma == null ||
      !Number.isFinite(e.beta) ||
      !Number.isFinite(e.gamma)
    ) {
      return;
    }
    if (!this.baseOri) {
      this.baseOri = { beta: e.beta, gamma: e.gamma };
      return;
    }
    const dx = Math.max(-18, Math.min(18, e.gamma - this.baseOri.gamma));
    const dy = Math.max(-18, Math.min(18, e.beta - this.baseOri.beta));
    const nextX = this.parX + (-dx * 0.65 - this.parX) * 0.12;
    const nextY = this.parY + (-dy * 0.65 - this.parY) * 0.12;
    if (Math.abs(nextX - this.parX) > 0.25 || Math.abs(nextY - this.parY) > 0.25) {
      this.parX = nextX;
      this.parY = nextY;
      this.cb.onParallax?.(this.parX, this.parY);
    }
  };

  public async startSession(onStatus?: (msg: string) => void): Promise<StartResult> {
    if (this.started) return { ok: true };

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return {
        ok: false,
        error:
          'Camera access is unavailable in this browser context. Open over HTTPS and allow camera access.',
      };
    }

    try {
      onStatus?.('Requesting camera permission…');
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
      } catch (err: any) {
        if (err?.name === 'OverconstrainedError') {
          this.stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: true,
          });
        } else {
          throw err;
        }
      }

      this.cam.srcObject = this.stream;
      try {
        await Promise.race([
          this.cam.play(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 400)),
        ]);
      } catch (playErr: any) {
        if (playErr?.name !== 'AbortError' && playErr?.name !== 'NotAllowedError') {
          throw playErr;
        }
      }
    } catch (err: any) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        return {
          ok: false,
          denied: true,
          error:
            'Camera permission was denied. Enable camera access in your browser settings and press Start to try again.',
        };
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return {
          ok: false,
          error: 'No camera was detected on this device.',
        };
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        return {
          ok: false,
          error: 'Camera is currently in use by another application.',
        };
      }
      return {
        ok: false,
        error: 'Could not start camera feed. Check permissions and try again.',
      };
    }

    // Request optional motion parallax permission without blocking camera startup
    try {
      const DOE = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (DOE && typeof DOE.requestPermission === 'function') {
        void DOE.requestPermission().catch(() => {});
      }
    } catch {
      // Orientation permission is optional; camera passthrough still works
    }

    this.started = true;
    this.prevNow = performance.now();
    this.rafId = requestAnimationFrame(this.loop);

    // Load MediaPipe hand tracking passively in background
    this.loadHands().catch(() => {
      // Optional enhancement; mouse and touch always work
    });

    return { ok: true };
  }

  private async loadHands() {
    const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const mod: any = await import(/* @vite-ignore */ `${base}/vision_bundle.mjs`);
    const files = await mod.FilesetResolver.forVisionTasks(`${base}/wasm`);
    const opts = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      this.hl = await mod.HandLandmarker.createFromOptions(files, opts('GPU'));
    } catch {
      this.hl = await mod.HandLandmarker.createFromOptions(files, opts('CPU'));
    }
  }

  private dist2(a: [number, number], b: [number, number]) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }

  private toScr = (p: { x: number; y: number }): [number, number] => {
    const vw = this.cam.videoWidth || 1280;
    const vh = this.cam.videoHeight || 720;
    const s = Math.max(this.W / vw, this.H / vh);
    return [p.x * vw * s + (this.W - vw * s) / 2, p.y * vh * s + (this.H - vh * s) / 2];
  };

  private setHover(el: HTMLElement | null) {
    if (el === this.hoverEl) return;
    this.hoverEl?.classList.remove('hover');
    this.hoverEl = el;
    el?.classList.add('hover');
  }

  private triggerActEl(el: HTMLElement) {
    el.classList.add('flash');
    window.setTimeout(() => el.classList.remove('flash'), 180);
    el.click();
  }

  private loop = (now: number) => {
    if (this.destroyed) return;
    const dt = Math.min(0.1, (now - this.prevNow) / 1000);
    this.prevNow = now;

    if (this.hl && this.cam.readyState >= 2 && this.cam.currentTime !== this.lastVideoT) {
      this.lastVideoT = this.cam.currentTime;
      try {
        this.res = this.hl.detectForVideo(this.cam, now);
      } catch {}
    }

    this.handleHands(dt);
    this.rafId = requestAnimationFrame(this.loop);
  };

  private handleHands(dt: number) {
    this.hx.clearRect(0, 0, this.W, this.H);
    this.palmCooldown = Math.max(0, this.palmCooldown - dt);

    const landmarks: any[][] = (this.res && this.res.landmarks) || [];
    if (!landmarks.length) {
      this.pinching = false;
      this.cur.on = false;
      this.palmT = 0;
      this.dwellT = 0;
      this.setHover(null);
      return;
    }

    const P = landmarks[0].map(this.toScr);
    const size = this.dist2(P[0], P[9]) || 1;
    const pd = this.dist2(P[4], P[8]) / size;
    const ext = (t: number, p: number) => this.dist2(P[0], P[t]) > this.dist2(P[0], P[p]) * 1.12;
    const pointing = ext(8, 6) && !ext(12, 10) && !ext(16, 14) && pd > 0.42;

    const tx = pointing ? P[8][0] : (P[4][0] + P[8][0]) / 2;
    const ty = pointing ? P[8][1] : (P[4][1] + P[8][1]) / 2;
    if (!this.cur.on) {
      this.cur.x = tx;
      this.cur.y = ty;
      this.cur.on = true;
    }
    const k = this.pinching ? 0.4 : 0.55;
    this.cur.x += (tx - this.cur.x) * k;
    this.cur.y += (ty - this.cur.y) * k;

    const hitEl = document.elementFromPoint(this.cur.x, this.cur.y)?.closest<HTMLElement>('[data-act]') || null;
    if (!this.pinching) this.setHover(hitEl);

    if (!this.pinching && pd < 0.33) {
      this.pinching = true;
      const target = this.hoverEl || hitEl;
      if (target) this.triggerActEl(target);
    } else if (this.pinching && pd > 0.5) {
      this.pinching = false;
    }

    if (pointing && !this.pinching && this.hoverEl && this.hoverEl !== this.dwellDone) {
      if (this.hoverEl === this.dwellEl) this.dwellT += dt;
      else {
        this.dwellEl = this.hoverEl;
        this.dwellT = 0;
      }
      if (this.dwellT > 0.5) {
        this.triggerActEl(this.hoverEl);
        this.dwellDone = this.hoverEl;
        this.dwellT = 0;
      }
    } else {
      this.dwellT = 0;
      if (this.hoverEl !== this.dwellDone) this.dwellDone = null;
      if (!this.hoverEl) this.dwellDone = null;
    }

    // Open palm held still toggles launcher; fist closes launcher
    const isFist = [
      [8, 6],
      [12, 10],
      [16, 14],
      [20, 18],
    ].every(([t, p]) => this.dist2(P[0], P[t]) < this.dist2(P[0], P[p]));
    if (isFist) {
      this.fistT += dt;
      if (this.fistT > 0.35) {
        this.cb.onCloseLauncher?.();
        this.fistT = -1;
      }
    } else {
      this.fistT = 0;
    }

    const isOpen =
      pd > 0.6 &&
      [
        [8, 6],
        [12, 10],
        [16, 14],
        [20, 18],
      ].every(([t, p]) => ext(t, p));

    if (isOpen && !this.pinching && this.palmCooldown <= 0) {
      if (this.palmPos && this.dist2(this.palmPos, P[9]) < size * 0.35) this.palmT += dt;
      else {
        this.palmT = 0;
        this.palmPos = P[9];
      }
      if (this.palmT > 0.65) {
        this.cb.onToggleLauncher?.();
        this.palmT = 0;
        this.palmCooldown = 1.6;
      }
    } else {
      this.palmT = 0;
      this.palmPos = null;
    }

    // Draw subtle spatial reticle
    const hot = !!this.hoverEl || this.pinching;
    this.hx.beginPath();
    this.hx.arc(this.cur.x, this.cur.y, this.pinching ? 8 : 13, 0, Math.PI * 2);
    this.hx.lineWidth = 2.5;
    this.hx.strokeStyle = hot ? '#6ee7ff' : 'rgba(255,255,255,0.85)';
    this.hx.stroke();
    if (this.pinching) {
      this.hx.fillStyle = '#6ee7ff';
      this.hx.fill();
    }
    if (this.dwellT > 0.04) {
      this.hx.beginPath();
      this.hx.arc(
        this.cur.x,
        this.cur.y,
        20,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.dwellT / 0.5),
      );
      this.hx.strokeStyle = '#6ee7ff';
      this.hx.lineWidth = 3.5;
      this.hx.stroke();
    }
  }

  public destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('deviceorientation', this.onOrientation);
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }
}
