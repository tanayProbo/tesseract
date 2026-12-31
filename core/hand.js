// ─────────────────────────────────────────────────────────────────────────────
//  hand.js — Ultra‑responsive hand tracking core
//  MediaPipe HandLandmarker (GPU) + One‑Euro filtering + gesture inference.
//  Runs detection on every new camera frame (requestVideoFrameCallback),
//  decoupled from the render loop. Falls back to mouse/touch if no camera.
// ─────────────────────────────────────────────────────────────────────────────
import {
  FilesetResolver,
  HandLandmarker,
} from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export const FINGERS = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};
export const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

// ── One Euro Filter (Casiez et al.) — low lag when fast, low jitter when slow ──
class LowPass {
  constructor() { this.y = null; }
  f(x, a) { this.y = this.y === null ? x : a * x + (1 - a) * this.y; return this.y; }
}
class OneEuro {
  constructor(minCutoff = 1.0, beta = 8.0, dCutoff = 1.0) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff;
    this.x = new LowPass(); this.dx = new LowPass(); this.t = null; this.prev = null;
  }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(v, t) {
    if (this.t === null) { this.t = t; this.prev = v; this.x.f(v, 1); this.dx.f(0, 1); return v; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const d = (v - this.prev) / dt; this.prev = v;
    const ed = this.dx.f(d, OneEuro.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(ed);
    return this.x.f(v, OneEuro.alpha(cutoff, dt));
  }
}

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.6);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// ── A tracked hand with derived gestures ────────────────────────────────────
class Hand {
  constructor(label) {
    this.label = label;            // 'Left' | 'Right' (from the user's perspective)
    this.filters = Array.from({ length: 63 }, () => new OneEuro());
    this.lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    this.world = null;
    this.visible = false;
    this.lastSeen = 0;
    this.score = 0;
    this.pinch = 0; this.pinching = false; this.pinchStart = false; this.pinchEnd = false;
    this.fist = false; this.open = false; this.point = false; this.peace = false;
    this.extended = { thumb: false, index: false, middle: false, ring: false, pinky: false };
    this.palm = { x: 0.5, y: 0.5, z: 0 };
    this.velocity = { x: 0, y: 0 };
    this.size = 0.15;              // wrist→middle‑mcp length (normalized), proxy for depth
    this.depth = 0.5;              // 0 (far) … 1 (near)
    this.roll = 0;                 // palm rotation in radians
    this.openness = 0;             // 0 closed … 1 fully open
  }
  get indexTip() { return this.lm[8]; }
  get thumbTip() { return this.lm[4]; }
  get wrist() { return this.lm[0]; }
  get pinchPoint() {
    const a = this.lm[4], b = this.lm[8];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
  }
  /** Convert a normalized landmark to NDC (-1..1, y up). */
  ndc(p) { return { x: p.x * 2 - 1, y: -(p.y * 2 - 1) }; }

  update(raw, world, t) {
    const prevPalm = { ...this.palm };
    for (let i = 0; i < 21; i++) {
      const r = raw[i];
      this.lm[i].x = this.filters[i * 3].filter(1 - r.x, t); // mirror X (selfie view)
      this.lm[i].y = this.filters[i * 3 + 1].filter(r.y, t);
      this.lm[i].z = this.filters[i * 3 + 2].filter(r.z, t);
    }
    this.world = world;
    const L = this.lm;
    this.size = Math.hypot(L[0].x - L[9].x, L[0].y - L[9].y);
    this.depth = clamp01((this.size - 0.07) / 0.25);

    // palm centre
    const ids = [0, 5, 9, 13, 17];
    let px = 0, py = 0, pz = 0;
    for (const i of ids) { px += L[i].x; py += L[i].y; pz += L[i].z; }
    this.palm = { x: px / 5, y: py / 5, z: pz / 5 };
    const dt = Math.max(1e-3, t - (this._lt ?? t - 0.016)); this._lt = t;
    this.velocity = { x: (this.palm.x - prevPalm.x) / dt, y: (this.palm.y - prevPalm.y) / dt };

    // finger extension (tip farther from wrist than PIP)
    const ext = (tip, pip) => dist3(L[tip], L[0]) > dist3(L[pip], L[0]) * 1.12;
    this.extended.index = ext(8, 6);
    this.extended.middle = ext(12, 10);
    this.extended.ring = ext(16, 14);
    this.extended.pinky = ext(20, 18);
    this.extended.thumb = dist3(L[4], L[17]) > dist3(L[3], L[17]) * 1.08 && dist3(L[4], L[5]) > this.size * 0.45;
    const n = +this.extended.index + +this.extended.middle + +this.extended.ring + +this.extended.pinky;

    // openness: average tip distance relative to hand size
    let s = 0; for (const i of [8, 12, 16, 20]) s += dist3(L[i], L[0]);
    this.openness = clamp01((s / 4 / this.size - 1.0) / 1.0);

    // pinch with hysteresis (normalized by hand size → depth invariant)
    const pd = dist3(L[4], L[8]) / this.size;
    this.pinch = clamp01((0.75 - pd) / 0.5);
    const was = this.pinching;
    if (!this.pinching && pd < 0.32) this.pinching = true;
    else if (this.pinching && pd > 0.48) this.pinching = false;
    // edges are latched until tracker.endFrame() so the render loop never misses them
    if (!was && this.pinching) this.pinchStart = true;
    if (was && !this.pinching) this.pinchEnd = true;

    this.fist = n === 0 && !this.pinching;
    this.open = n === 4 && this.extended.thumb;
    this.point = this.extended.index && !this.extended.middle && !this.extended.ring && !this.extended.pinky;
    this.peace = this.extended.index && this.extended.middle && !this.extended.ring && !this.extended.pinky;
    this.roll = Math.atan2(L[9].x - L[0].x, -(L[9].y - L[0].y));
  }
}

// ── Main tracker ───────────────────────────────────────────────────────────
export class HandTracker {
  constructor({ numHands = 2, preview = true, onStatus = () => {} } = {}) {
    this.numHands = numHands;
    this.onStatus = onStatus;
    this.hands = [];               // currently visible hands (array of Hand)
    this.byLabel = { Left: new Hand('Left'), Right: new Hand('Right') };
    this.mouseHand = new Hand('Mouse');
    this.usingMouse = false;
    this.ready = false;
    this.fps = 0;
    this.video = document.createElement('video');
    this.video.playsInline = true; this.video.muted = true; this.video.autoplay = true;
    this.previewEnabled = preview;
    this._frames = 0; this._fpsT = performance.now();
    this._setupMouse();
    if (preview) this._setupPreview();
  }

  async start() {
    try {
      this.onStatus('Loading vision model…', 0.15);
      const fileset = await FilesetResolver.forVisionTasks(WASM);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO',
        numHands: this.numHands,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      try { this.landmarker = await HandLandmarker.createFromOptions(fileset, opts('GPU')); }
      catch { this.landmarker = await HandLandmarker.createFromOptions(fileset, opts('CPU')); }

      this.onStatus('Requesting camera…', 0.6);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 }, facingMode: 'user' },
        audio: false,
      });
      this.video.srcObject = stream;
      await this.video.play();
      this.ready = true;
      this.onStatus('Tracking online', 1);
      this._loop();
    } catch (err) {
      console.warn('[HandTracker] camera/model unavailable → mouse fallback', err);
      this.usingMouse = true;
      this.onStatus('Camera unavailable — mouse mode (click = pinch, right‑click = fist)', 1, true);
    }
  }

  _loop() {
    const v = this.video;
    let lastTime = -1;
    const step = () => {
      if (v.readyState >= 2 && v.currentTime !== lastTime) {
        lastTime = v.currentTime;
        const now = performance.now();
        const res = this.landmarker.detectForVideo(v, now);
        this._ingest(res, now / 1000);
        this._drawPreview(res);
        this._frames++;
        if (now - this._fpsT > 1000) { this.fps = this._frames; this._frames = 0; this._fpsT = now; }
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step);
      else requestAnimationFrame(step);
    };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(step);
  }

  _ingest(res, t) {
    const seen = new Set();
    const out = [];
    const n = res.landmarks?.length ?? 0;
    for (let i = 0; i < n; i++) {
      // MediaPipe labels assume a mirrored image; since we mirror, flip the label.
      let label = res.handednesses?.[i]?.[0]?.categoryName === 'Left' ? 'Right' : 'Left';
      if (seen.has(label)) label = label === 'Left' ? 'Right' : 'Left';
      seen.add(label);
      const h = this.byLabel[label];
      if (!h.visible || t - h.lastSeen > 0.35) h.filters.forEach((f) => (f.t = null)); // reset after loss
      h.update(res.landmarks[i], res.worldLandmarks?.[i], t);
      h.score = res.handednesses?.[i]?.[0]?.score ?? 1;
      h.visible = true; h.lastSeen = t;
      out.push(h);
    }
    for (const k of ['Left', 'Right']) if (!seen.has(k)) {
      const h = this.byLabel[k];
      if (h.pinching) { h.pinching = false; h.pinchEnd = true; }
      h.visible = false;
    }
    // Stable ordering: Left first
    out.sort((a, b) => (a.label < b.label ? -1 : 1));
    this.hands = out;
  }

  /** Call once per render frame. Returns visible hands (camera or mouse). */
  getHands() {
    if (this.hands.length) return this.hands;
    if (this.usingMouse || this._mouseActive) return this.mouseHand.visible ? [this.mouseHand] : [];
    return [];
  }

  // ── Mouse / touch fallback (also active while no hand is visible) ─────
  _setupMouse() {
    const h = this.mouseHand;
    let down = false, right = false, lastT = performance.now();
    const set = (x, y) => {
      const t = performance.now(); const dt = Math.max(1, t - lastT) / 1000; lastT = t;
      const nx = x / innerWidth, ny = y / innerHeight;
      h.velocity = { x: (nx - h.palm.x) / dt, y: (ny - h.palm.y) / dt };
      for (const p of h.lm) { p.x = nx; p.y = ny; p.z = 0; }
      h.palm = { x: nx, y: ny, z: 0 };
      h.visible = true; this._mouseActive = true;
    };
    const press = (r) => {
      const was = h.pinching;
      down = true; right = r;
      h.pinching = !r; h.fist = r; h.open = false; h.pinch = r ? 0 : 1;
      if (!was && h.pinching) h.pinchStart = true;
    };
    const release = () => {
      if (h.pinching) h.pinchEnd = true; down = false;
      h.pinching = false; h.fist = false; h.open = true; h.pinch = 0;
    };
    h.open = true; h.size = 0.18; h.depth = 0.5; h.openness = 1;
    h.extended = { thumb: true, index: true, middle: true, ring: true, pinky: true };
    addEventListener('pointermove', (e) => set(e.clientX, e.clientY));
    addEventListener('pointerdown', (e) => { set(e.clientX, e.clientY); press(e.button === 2); });
    addEventListener('pointerup', release);
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { h.depth = clamp01(h.depth - e.deltaY * 0.001); });
    // Keyboard gesture triggers for testing without a camera
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyP') {
        h.peace = !h.peace;
        h.open = !h.peace && !h.fist && !h.point && !h.pinching;
        h.visible = true; this._mouseActive = true;
      } else if (e.code === 'KeyF') {
        h.fist = true; h.open = false; h.point = false; h.peace = false;
        h.pinching = false; h.pinch = 0; h.openness = 0;
        h.visible = true; this._mouseActive = true;
      } else if (e.code === 'KeyO') {
        h.open = true; h.fist = false; h.point = false; h.peace = false;
        h.pinching = false; h.pinch = 0; h.openness = 1;
        h.visible = true; this._mouseActive = true;
      } else if (e.code === 'Digit1') {
        h.point = !h.point;
        h.open = !h.point && !h.fist && !h.peace && !h.pinching;
        h.visible = true; this._mouseActive = true;
      }
    });
    addEventListener('keyup', (e) => {
      if (e.code === 'KeyF') {
        h.fist = false;
        h.open = !h.point && !h.peace && !h.pinching;
        h.openness = h.open ? 1 : 0.4;
      }
    });
  }

  /** Call at the END of every render frame — clears one‑shot edge flags (pinchStart/pinchEnd). */
  endFrame() {
    for (const h of [this.byLabel.Left, this.byLabel.Right, this.mouseHand]) { h.pinchStart = false; h.pinchEnd = false; }
  }

  // ── Picture‑in‑picture camera preview with skeleton & CV overlay ────
  _setupPreview() {
    const c = document.createElement('canvas');
    c.className = 'cv-preview';
    c.width = 320; c.height = 180;
    document.body.appendChild(c);
    this.previewCanvas = c; this.pctx = c.getContext('2d', { willReadFrequently: true });
    this.cvOverlay = false;
    this._prevLuma = null;
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyH') c.classList.toggle('hidden');
      if (e.code === 'KeyV') this.cvOverlay = !this.cvOverlay;
    });
  }

  _drawPreview(res) {
    if (!this.pctx || this.previewCanvas.classList.contains('hidden')) return;
    const ctx = this.pctx, W = 320, H = 180;
    ctx.save();
    ctx.translate(W, 0); ctx.scale(-1, 1);
    ctx.globalAlpha = 0.55; ctx.drawImage(this.video, 0, 0, W, H); ctx.globalAlpha = 1;
    ctx.restore();
    if (this.cvOverlay) {
      const img = ctx.getImageData(0, 0, W, H);
      const d = img.data;
      const luma = new Uint8Array(W * H);
      for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
        luma[i] = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8;
      }
      const prev = this._prevLuma;
      for (let y = 1; y < H - 1; y++) {
        const row = y * W;
        for (let x = 1; x < W - 1; x++) {
          const i = row + x;
          const gx = Math.abs(luma[i + 1] - luma[i - 1]);
          const gy = Math.abs(luma[i + W] - luma[i - W]);
          const edge = gx + gy;
          const mot = prev ? Math.abs(luma[i] - prev[i]) : 0;
          const p = i * 4;
          if (edge > 28 || mot > 18) {
            d[p] = Math.min(255, edge > 28 ? 56 : mot * 4);
            d[p + 1] = Math.min(255, edge > 28 ? 246 : 62);
            d[p + 2] = Math.min(255, edge > 28 ? 255 : 165);
            d[p + 3] = 220;
          } else {
            d[p] = (d[p] * 0.25) | 0;
            d[p + 1] = (d[p + 1] * 0.25) | 0;
            d[p + 2] = (d[p + 2] * 0.32) | 0;
          }
        }
      }
      this._prevLuma = luma;
      ctx.putImageData(img, 0, 0);
    }
    for (const h of this.hands) {
      const L = h.lm;
      ctx.strokeStyle = h.pinching ? '#ff3ea5' : '#38f6ff';
      ctx.lineWidth = 2; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 8;
      ctx.beginPath();
      for (const [a, b] of CONNECTIONS) { ctx.moveTo(L[a].x * W, L[a].y * H); ctx.lineTo(L[b].x * W, L[b].y * H); }
      ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const p of L) { ctx.beginPath(); ctx.arc(p.x * W, p.y * H, 2, 0, 6.283); ctx.fill(); }
      ctx.shadowBlur = 0;
    }
  }
}

// ── Helpers for mapping hand coordinates into a Three.js scene ─────────────
/** Project normalized screen coords (0..1, y down) onto a plane at `distance` from camera. */
export function screenToWorld(THREE, camera, nx, ny, distance = 10, target = new THREE.Vector3()) {
  const v = new THREE.Vector3(nx * 2 - 1, -(ny * 2 - 1), 0.5).unproject(camera);
  const dir = v.sub(camera.position).normalize();
  return target.copy(camera.position).add(dir.multiplyScalar(distance));
}
/** Project onto the world plane z = planeZ. */
export function screenToPlane(THREE, camera, nx, ny, planeZ = 0, target = new THREE.Vector3()) {
  const v = new THREE.Vector3(nx * 2 - 1, -(ny * 2 - 1), 0.5).unproject(camera);
  const dir = v.sub(camera.position).normalize();
  const t = (planeZ - camera.position.z) / dir.z;
  return target.copy(camera.position).add(dir.multiplyScalar(t));
}
export const lerp = (a, b, t) => a + (b - a) * t;
/** Frame‑rate independent damping factor. */
export const damp = (lambda, dt) => 1 - Math.exp(-lambda * dt);
