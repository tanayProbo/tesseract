// ─────────────────────────────────────────────────────────────────────────────
//  Tesseract — Real-time hand-tracked 4D hyperdimensional polytope simulation
//  Exact regular 4-polytopes (8-cell, 16-cell, 24-cell, 120-cell) rotated in
//  4D planes (XW, YW, ZW), perspective-projected to 3D with W-spectrum shaders.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HandTracker, screenToWorld, damp, lerp } from './core/hand.js';
import { createUI } from './core/ui.js';
import { allPolytopes } from './src/polytopes.js';
import {
  edgeVertexShader, edgeFragmentShader,
  orbVertexShader, orbFragmentShader,
  haloVertexShader, haloFragmentShader,
  gridVertexShader, gridFragmentShader,
  skyVertexShader, skyFragmentShader,
  starsVertexShader, starsFragmentShader,
  reticleVertexShader, reticleFragmentShader,
  finalFXShader,
} from './src/shaders.js';

// ── Polytope Data ────────────────────────────────────────────────────────────
const POLYTOPES = allPolytopes();
const MAX_V = Math.max(...POLYTOPES.map((p) => p.verts.length));   // 600
const MAX_E = Math.max(...POLYTOPES.map((p) => p.edges.length));   // 1200
const TRAIL_FRAMES = 7;
const TRAIL_INTERVAL = 0.028;

// ── UI & Hand Tracker ────────────────────────────────────────────────────────
const ui = createUI({
  title: 'Tesseract',
  subtitle: '4D hyperdimensional polytope projection',
  accent: '#ffe14d',
  gestures: [
    ['LEFT HAND', '4D rotation (XW · YW · ZW)'],
    ['RIGHT HAND', '3D camera orbit'],
    ['PINCH', 'Grab & spin with inertia'],
    ['2-HAND SPREAD', 'Scale hyper-polytope'],
    ['PEACE / SPACE', 'Cycle polytope (morph)'],
    ['FIST / R-CLICK', 'Explode & reassemble'],
  ],
});

const tracker = new HandTracker({ numHands: 2, onStatus: ui.status });
tracker.start();

// Compact bottom-center polytope switcher dock
const dock = document.createElement('div');
dock.className = 'poly-dock';
dock.innerHTML = `
  <div class="poly-meta">
    <strong id="poly-name">${POLYTOPES[0].name}</strong>
    <span class="schlafli" id="poly-schlafli">${POLYTOPES[0].schlafli}</span>
    <span id="poly-counts">V${POLYTOPES[0].verts.length} · E${POLYTOPES[0].edges.length} · F${POLYTOPES[0].F} · C${POLYTOPES[0].C}</span>
  </div>
  <div class="poly-pills glass" id="poly-pills">
    ${POLYTOPES.map((p, i) => `<button type="button" class="poly-pill${i === 0 ? ' active' : ''}" data-idx="${i}">${p.name}</button>`).join('')}
  </div>
  <div class="poly-hint">Scroll to scale · Drag to spin · Space to morph · F to shatter</div>
`;
document.body.appendChild(dock);
const polyNameEl = dock.querySelector('#poly-name');
const polySchlafliEl = dock.querySelector('#poly-schlafli');
const polyCountsEl = dock.querySelector('#poly-counts');
const polyPills = [...dock.querySelectorAll('.poly-pill')];

// ── Renderer / Scene / Camera ────────────────────────────────────────────────
const canvas = document.querySelector('canvas.webgl');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
const getPR = () => Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(getPR());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const FOG_COLOR = new THREE.Color(0x03050e);
const FOG_DENSITY = 0.032;

const scene = new THREE.Scene();
scene.background = FOG_COLOR;
scene.fog = new THREE.FogExp2(FOG_COLOR.getHex(), FOG_DENSITY);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 140);
camera.position.set(0, 0.9, 8.2);
camera.lookAt(0, 0, 0);

// ── Post-Processing Composer ─────────────────────────────────────────────────
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.62,  // strength
  0.54,  // radius
  0.34   // threshold
);
composer.addPass(bloomPass);

const fxPass = new ShaderPass(finalFXShader);
composer.addPass(fxPass);

composer.addPass(new OutputPass());

// ── Cosmic Sky Dome ──────────────────────────────────────────────────────────
const skyMat = new THREE.ShaderMaterial({
  vertexShader: skyVertexShader,
  fragmentShader: skyFragmentShader,
  uniforms: { uTime: { value: 0 } },
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(62, 32, 24), skyMat));

// ── Ambient Starfield & Golden Hyper-Dust ────────────────────────────────────
const STAR_COUNT = 1200;
const starPos = new Float32Array(STAR_COUNT * 3);
const starSize = new Float32Array(STAR_COUNT);
const starPhase = new Float32Array(STAR_COUNT);
const starKind = new Float32Array(STAR_COUNT);
for (let i = 0; i < STAR_COUNT; i++) {
  const isMote = i > 850;
  const r = isMote ? 3.2 + Math.random() * 11.5 : 14.0 + Math.random() * 34.0;
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
  starPos[i * 3 + 1] = r * Math.cos(phi) * (isMote ? 0.65 : 1.0);
  starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  starSize[i] = isMote ? 0.14 + Math.random() * 0.24 : 0.18 + Math.random() * 0.34;
  starPhase[i] = Math.random();
  starKind[i] = isMote ? 1.0 : 0.0;
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
starGeo.setAttribute('aKind', new THREE.BufferAttribute(starKind, 1));
const starMat = new THREE.ShaderMaterial({
  vertexShader: starsVertexShader,
  fragmentShader: starsFragmentShader,
  uniforms: {
    uTime: { value: 0 },
    uPixelRatio: { value: getPR() },
    uExplode: { value: 0 },
  },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
scene.add(new THREE.Points(starGeo, starMat));

// ── Holographic Grid Floor ───────────────────────────────────────────────────
const gridMat = new THREE.ShaderMaterial({
  vertexShader: gridVertexShader,
  fragmentShader: gridFragmentShader,
  uniforms: {
    uTime: { value: 0 },
    uAccent: { value: new THREE.Color(0xffe14d) },
    uSecondary: { value: new THREE.Color(0x2898ff) },
    uPulseRadius: { value: -10 },
    uPulseAmp: { value: 0 },
    uExplode: { value: 0 },
    uPolyScale: { value: 1.0 },
  },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const gridFloor = new THREE.Mesh(new THREE.PlaneGeometry(64, 64, 1, 1), gridMat);
gridFloor.rotation.x = -Math.PI / 2;
gridFloor.position.y = -2.85;
scene.add(gridFloor);

// ── Subtle Astrolabe Reference Rings (show live XW / YW orientation) ─────────
const astrolabeGroup = new THREE.Group();
scene.add(astrolabeGroup);
function makeAstrolabeRing(radius, color, opacity, segs = 128) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.LineLoop(geo, mat);
}
const astroRingXW = makeAstrolabeRing(2.92, 0xffe14d, 0.14);
const astroRingYW = makeAstrolabeRing(3.16, 0x38d8ff, 0.10);
const astroRingZW = makeAstrolabeRing(2.68, 0xffaa33, 0.08);
astrolabeGroup.add(astroRingXW, astroRingYW, astroRingZW);

// Subtle inner hyper-core beacon
const coreGeo = new THREE.OctahedronGeometry(0.11, 0);
const coreMat = new THREE.MeshBasicMaterial({
  color: 0xfff0a6,
  transparent: true,
  opacity: 0.48,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const coreBeacon = new THREE.Mesh(coreGeo, coreMat);
scene.add(coreBeacon);

// ── Polytope Group ───────────────────────────────────────────────────────────
const polyGroup = new THREE.Group();
scene.add(polyGroup);

// 1. Instanced Glowing Edges (cylinders aligned to projected 3D segments)
const edgeGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
const edgeWArr = new Float32Array(MAX_E * 2);
const edgeSeedArr = new Float32Array(MAX_E);
const edgeFadeArr = new Float32Array(MAX_E);
for (let i = 0; i < MAX_E; i++) edgeSeedArr[i] = Math.random();
const edgeWAttr = new THREE.InstancedBufferAttribute(edgeWArr, 2);
const edgeSeedAttr = new THREE.InstancedBufferAttribute(edgeSeedArr, 1);
const edgeFadeAttr = new THREE.InstancedBufferAttribute(edgeFadeArr, 1);
edgeGeo.setAttribute('aW', edgeWAttr);
edgeGeo.setAttribute('aSeed', edgeSeedAttr);
edgeGeo.setAttribute('aFade', edgeFadeAttr);

const edgeMat = new THREE.ShaderMaterial({
  vertexShader: edgeVertexShader,
  fragmentShader: edgeFragmentShader,
  uniforms: {
    uTime: { value: 0 },
    uIntensity: { value: 1.0 },
    uMorphFlash: { value: 0 },
    uExplode: { value: 0 },
    uFogColor: { value: FOG_COLOR },
    uFogDensity: { value: FOG_DENSITY },
  },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const edgeMesh = new THREE.InstancedMesh(edgeGeo, edgeMat, MAX_E);
edgeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
edgeMesh.frustumCulled = false;
polyGroup.add(edgeMesh);

// 2. Instanced Vertex Orbs
const orbGeo = new THREE.IcosahedronGeometry(1, 1);
const orbWArr = new Float32Array(MAX_V);
const orbSeedArr = new Float32Array(MAX_V);
const orbFadeArr = new Float32Array(MAX_V);
for (let i = 0; i < MAX_V; i++) orbSeedArr[i] = Math.random();
const orbWAttr = new THREE.InstancedBufferAttribute(orbWArr, 1);
const orbSeedAttr = new THREE.InstancedBufferAttribute(orbSeedArr, 1);
const orbFadeAttr = new THREE.InstancedBufferAttribute(orbFadeArr, 1);
orbGeo.setAttribute('aW', orbWAttr);
orbGeo.setAttribute('aSeed', orbSeedAttr);
orbGeo.setAttribute('aFade', orbFadeAttr);

const orbMat = new THREE.ShaderMaterial({
  vertexShader: orbVertexShader,
  fragmentShader: orbFragmentShader,
  uniforms: {
    uTime: { value: 0 },
    uIntensity: { value: 1.0 },
    uMorphFlash: { value: 0 },
    uExplode: { value: 0 },
    uFogColor: { value: FOG_COLOR },
    uFogDensity: { value: FOG_DENSITY },
  },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const orbMesh = new THREE.InstancedMesh(orbGeo, orbMat, MAX_V);
orbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
orbMesh.frustumCulled = false;
polyGroup.add(orbMesh);

// 3. Vertex Optical Corona Halo Sprites (additive lens flare points)
const haloPosArr = new Float32Array(MAX_V * 3);
const haloWArr = new Float32Array(MAX_V);
const haloSizeArr = new Float32Array(MAX_V);
const haloFadeArr = new Float32Array(MAX_V);
const haloGeo = new THREE.BufferGeometry();
const haloPosAttr = new THREE.BufferAttribute(haloPosArr, 3);
haloPosAttr.setUsage(THREE.DynamicDrawUsage);
const haloWAttr = new THREE.BufferAttribute(haloWArr, 1);
const haloSizeAttr = new THREE.BufferAttribute(haloSizeArr, 1);
const haloFadeAttr = new THREE.BufferAttribute(haloFadeArr, 1);
haloGeo.setAttribute('position', haloPosAttr);
haloGeo.setAttribute('aW', haloWAttr);
haloGeo.setAttribute('aSize', haloSizeAttr);
haloGeo.setAttribute('aFade', haloFadeAttr);
const haloMat = new THREE.ShaderMaterial({
  vertexShader: haloVertexShader,
  fragmentShader: haloFragmentShader,
  uniforms: {
    uPixelRatio: { value: getPR() },
    uIntensity: { value: 0.72 },
    uMorphFlash: { value: 0 },
    uExplode: { value: 0 },
  },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const haloPoints = new THREE.Points(haloGeo, haloMat);
haloPoints.frustumCulled = false;
polyGroup.add(haloPoints);

// 4. Ghost Trails (ring buffer of previous 4D rotated projection frames)
const MAX_TRAIL_SEGS = MAX_E * TRAIL_FRAMES;
const trailPosArr = new Float32Array(MAX_TRAIL_SEGS * 2 * 3);
const trailColArr = new Float32Array(MAX_TRAIL_SEGS * 2 * 3);
const trailGeo = new THREE.BufferGeometry();
const trailPosAttr = new THREE.BufferAttribute(trailPosArr, 3);
trailPosAttr.setUsage(THREE.DynamicDrawUsage);
const trailColAttr = new THREE.BufferAttribute(trailColArr, 3);
trailColAttr.setUsage(THREE.DynamicDrawUsage);
trailGeo.setAttribute('position', trailPosAttr);
trailGeo.setAttribute('color', trailColAttr);
trailGeo.setDrawRange(0, 0);
const trailMat = new THREE.LineBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.75,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const trailLines = new THREE.LineSegments(trailGeo, trailMat);
trailLines.frustumCulled = false;
polyGroup.add(trailLines);

// Preallocated ring buffer for trail snapshots
const trailSnapPos = Array.from({ length: TRAIL_FRAMES }, () => new Float32Array(MAX_E * 6));
const trailSnapW = Array.from({ length: TRAIL_FRAMES }, () => new Float32Array(MAX_E * 2));
const trailSnapCount = new Int32Array(TRAIL_FRAMES);
let trailHead = 0;
let trailFilled = 0;
let trailTimer = 0;

function clearTrails() {
  trailHead = 0;
  trailFilled = 0;
  trailGeo.setDrawRange(0, 0);
}

// ── Explosion Fragment Seed Buffers (zero-alloc per frame) ───────────────────
function seededRand(i, salt) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
const edgeBurstDir = new Float32Array(MAX_E * 3);
const edgeBurstAxis = new Float32Array(MAX_E * 3);
const edgeBurstMag = new Float32Array(MAX_E);
const edgeBurstSpin = new Float32Array(MAX_E);
for (let i = 0; i < MAX_E; i++) {
  const th = seededRand(i, 1) * Math.PI * 2;
  const ph = Math.acos(2 * seededRand(i, 2) - 1);
  edgeBurstDir[i * 3] = Math.sin(ph) * Math.cos(th);
  edgeBurstDir[i * 3 + 1] = Math.cos(ph);
  edgeBurstDir[i * 3 + 2] = Math.sin(ph) * Math.sin(th);
  const ax = seededRand(i, 3) - 0.5;
  const ay = seededRand(i, 4) - 0.5;
  const az = seededRand(i, 5) - 0.5;
  const al = Math.hypot(ax, ay, az) || 1;
  edgeBurstAxis[i * 3] = ax / al;
  edgeBurstAxis[i * 3 + 1] = ay / al;
  edgeBurstAxis[i * 3 + 2] = az / al;
  edgeBurstMag[i] = 1.6 + seededRand(i, 6) * 3.8;
  edgeBurstSpin[i] = (seededRand(i, 7) > 0.5 ? 1 : -1) * (2.5 + seededRand(i, 8) * 6.5);
}
const vertBurstDir = new Float32Array(MAX_V * 3);
const vertBurstMag = new Float32Array(MAX_V);
for (let i = 0; i < MAX_V; i++) {
  const th = seededRand(i, 11) * Math.PI * 2;
  const ph = Math.acos(2 * seededRand(i, 12) - 1);
  vertBurstDir[i * 3] = Math.sin(ph) * Math.cos(th);
  vertBurstDir[i * 3 + 1] = Math.cos(ph);
  vertBurstDir[i * 3 + 2] = Math.sin(ph) * Math.sin(th);
  vertBurstMag[i] = 1.4 + seededRand(i, 13) * 4.0;
}

// ── 3D Hand Reticles & Two-Hand Scale Tether ─────────────────────────────────
function makeReticle(colorHex, pinchHex) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: reticleVertexShader,
    fragmentShader: reticleFragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uPinch: { value: 0 },
      uFist: { value: 0 },
      uPeace: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uPinchColor: { value: new THREE.Color(pinchHex) },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), mat);
  mesh.renderOrder = 100;
  scene.add(mesh);
  return { mesh, mat, opacity: 0, pinch: 0, fist: 0, peace: 0, pos: new THREE.Vector3() };
}
const reticleLeft = makeReticle(0x38e8ff, 0xff4ea6);   // Cyan = 4D rotation
const reticleRight = makeReticle(0xffe14d, 0xff6230);  // Gold = 3D orbit

// Two-hand energy tether line when both hands are visible
const tetherGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
const tetherMat = new THREE.LineBasicMaterial({
  color: 0xffe14d,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: false,
});
const tetherLine = new THREE.Line(tetherGeo, tetherMat);
tetherLine.renderOrder = 99;
scene.add(tetherLine);

// ── 4D Rotation & Projection Math (zero GC allocs) ───────────────────────────
const rotMat = new Float32Array(16);
const tmpMat = new Float32Array(16);

function identity4(m) {
  m.fill(0);
  m[0] = m[5] = m[10] = m[15] = 1;
}

function mulPlane4(a, b, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  // Post-multiply rotMat by Givens rotation in plane (a, b)
  for (let row = 0; row < 4; row++) {
    const r = row * 4;
    const va = rotMat[r + a];
    const vb = rotMat[r + b];
    tmpMat[r + a] = va * c - vb * s;
    tmpMat[r + b] = va * s + vb * c;
  }
  for (let row = 0; row < 4; row++) {
    const r = row * 4;
    rotMat[r + a] = tmpMat[r + a];
    rotMat[r + b] = tmpMat[r + b];
  }
}

function updateRotMatrix4(xw, yw, zw, xy) {
  identity4(rotMat);
  mulPlane4(0, 3, xw); // XW
  mulPlane4(1, 3, yw); // YW
  mulPlane4(2, 3, zw); // ZW
  mulPlane4(0, 1, xy); // subtle XY twist
}

function project4Dto3D(x, y, z, w, wDist, scale, outArr, outIdx) {
  const rx = rotMat[0] * x + rotMat[1] * y + rotMat[2] * z + rotMat[3] * w;
  const ry = rotMat[4] * x + rotMat[5] * y + rotMat[6] * z + rotMat[7] * w;
  const rz = rotMat[8] * x + rotMat[9] * y + rotMat[10] * z + rotMat[11] * w;
  const rw = rotMat[12] * x + rotMat[13] * y + rotMat[14] * z + rotMat[15] * w;
  const persp = scale / (wDist - rw);
  outArr[outIdx] = rx * persp;
  outArr[outIdx + 1] = ry * persp;
  outArr[outIdx + 2] = rz * persp;
  return rw;
}

// Fast W-spectrum color mirror (matches GLSL wSpectrum) for ghost trails
function wColorRGB(wNorm, out, idx, brightness) {
  const t = Math.min(1, Math.max(0, wNorm));
  let r, g, b;
  if (t < 0.35) {
    const k = t / 0.35;
    r = lerp(0.16, 0.18, k); g = lerp(0.28, 0.86, k); b = lerp(1.00, 1.00, k);
  } else if (t < 0.72) {
    const k = (t - 0.35) / 0.37;
    r = lerp(0.18, 1.00, k); g = lerp(0.86, 0.78, k); b = lerp(1.00, 0.14, k);
  } else {
    const k = (t - 0.72) / 0.28;
    r = lerp(1.00, 1.00, k); g = lerp(0.78, 0.96, k); b = lerp(0.14, 0.76, k);
  }
  out[idx] = r * brightness;
  out[idx + 1] = g * brightness;
  out[idx + 2] = b * brightness;
}

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ── Simulation State ─────────────────────────────────────────────────────────
let currentIdx = 0;
let fromIdx = 0;
let targetIdx = 0;
let morphT = 1.0;
let morphing = false;
let morphFlash = 0;

// 4D orientation & angular velocity (with inertia)
let angXW = 0.45, angYW = 0.22, angZW = 0.15, angXY = 0.0;
let velXW = 0.0, velYW = 0.0, velZW = 0.0;

// 3D camera orbit (spherical)
let orbitTheta = 0.38;
let orbitPhi = 1.38;
let orbitVelTheta = 0.0;
let orbitVelPhi = 0.0;
let camRadius = 8.2;

// Polytope scale (two-hand spread or scroll wheel)
let targetScale = 1.0;
let curScale = 1.0;
let spreadBaseline = null;
let spreadScaleBase = 1.0;

// Explode / reassemble physics
let explode = 0.0;
let prevFist = false;
let pulseRadius = -10;
let pulseAmp = 0;

// Gesture edge detectors
let prevPeace = false;
let peaceCooldown = 0;
let lastLeftPalm = null;
let lastRightPalm = null;
let lastMousePalm = null;
let wasMousePinching = false;

function triggerPulse(amp = 0.9) {
  pulseRadius = 0.2;
  pulseAmp = amp;
}

function updatePolyHUD(idx) {
  const p = POLYTOPES[idx];
  polyNameEl.textContent = p.name;
  polySchlafliEl.textContent = p.schlafli;
  polyCountsEl.textContent = `V${p.verts.length} · E${p.edges.length} · F${p.F} · C${p.C}`;
  polyPills.forEach((btn, i) => btn.classList.toggle('active', i === idx));
}

function switchPolytope(nextIdx) {
  const idx = ((nextIdx % POLYTOPES.length) + POLYTOPES.length) % POLYTOPES.length;
  if (idx === targetIdx && morphing) return;
  if (idx === currentIdx && !morphing) return;
  fromIdx = currentIdx;
  targetIdx = idx;
  morphT = 0.0;
  morphing = true;
  morphFlash = 1.0;
  clearTrails();
  triggerPulse(1.0);
  updatePolyHUD(targetIdx);
}

// Clickable dock buttons + keyboard shortcuts
polyPills.forEach((btn) => {
  btn.addEventListener('click', () => {
    switchPolytope(Number(btn.dataset.idx));
  });
});

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    switchPolytope((morphing ? targetIdx : currentIdx) + 1);
  } else if (e.code === 'Digit1') {
    switchPolytope(0);
  } else if (e.code === 'Digit2') {
    switchPolytope(1);
  } else if (e.code === 'Digit3') {
    switchPolytope(2);
  } else if (e.code === 'Digit4') {
    switchPolytope(3);
  }
});

// Direct wheel zoom for silky desktop control
window.addEventListener('wheel', (e) => {
  targetScale = Math.min(1.85, Math.max(0.55, targetScale - e.deltaY * 0.0008));
}, { passive: true });

// ── Reusable Scratch Objects (zero GC inside render loop) ────────────────────
const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpMid = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpTumble = new THREE.Quaternion();
const tmpAxis = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpMat4 = new THREE.Matrix4();
const curP0 = new Float32Array(3);
const curP1 = new Float32Array(3);
const curV = new Float32Array(3);

// Resize handler (updates camera, renderer, composer, bloomPass, pixelRatio)
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = getPR();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.resolution.set(w, h);
  haloMat.uniforms.uPixelRatio.value = pr;
  starMat.uniforms.uPixelRatio.value = pr;
}
window.addEventListener('resize', handleResize);

// ── Main Render Loop ─────────────────────────────────────────────────────────
const clock = new THREE.Clock();
let elapsed = 0;

function updateReticle(ret, hand, dt, visible) {
  ret.opacity = lerp(ret.opacity, visible ? 0.92 : 0.0, damp(16, dt));
  if (hand && visible) {
    screenToWorld(THREE, camera, hand.palm.x, hand.palm.y, 4.2, tmpA);
    ret.pos.lerp(tmpA, damp(24, dt));
    ret.pinch = lerp(ret.pinch, hand.pinch, damp(22, dt));
    ret.fist = lerp(ret.fist, hand.fist ? 1 : 0, damp(18, dt));
    ret.peace = lerp(ret.peace, hand.peace ? 1 : 0, damp(18, dt));
  }
  ret.mesh.position.copy(ret.pos);
  ret.mesh.quaternion.copy(camera.quaternion);
  const s = 0.88 + ret.pinch * 0.28 + ret.fist * 0.16;
  ret.mesh.scale.setScalar(s);
  ret.mat.uniforms.uTime.value = elapsed;
  ret.mat.uniforms.uPinch.value = ret.pinch;
  ret.mat.uniforms.uFist.value = ret.fist;
  ret.mat.uniforms.uPeace.value = ret.peace;
  ret.mat.uniforms.uOpacity.value = ret.opacity;
  ret.mesh.visible = ret.opacity > 0.01;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 1 / 30);
  elapsed += dt;
  if (peaceCooldown > 0) peaceCooldown -= dt;

  // ── 1. Hand & Mouse Gesture Handling ───────────────────────────────────────
  const hands = tracker.getHands();
  let leftHand = null;
  let rightHand = null;
  let mouseHand = null;

  for (const h of hands) {
    if (h.label === 'Left') leftHand = h;
    else if (h.label === 'Right') rightHand = h;
    else mouseHand = h;
  }

  const anyPeace = hands.some((h) => h.peace);
  if (anyPeace && !prevPeace && peaceCooldown <= 0) {
    switchPolytope((morphing ? targetIdx : currentIdx) + 1);
    peaceCooldown = 0.6;
  }
  prevPeace = anyPeace;

  const anyFist = hands.some((h) => h.fist);
  if (anyFist && !prevFist) {
    triggerPulse(1.25);
  } else if (!anyFist && prevFist) {
    triggerPulse(0.75);
  }
  prevFist = anyFist;

  // Left hand → 4D rotation (XW, YW, ZW)
  if (leftHand) {
    if (leftHand.pinching) {
      if (lastLeftPalm) {
        const dx = leftHand.palm.x - lastLeftPalm.x;
        const dy = leftHand.palm.y - lastLeftPalm.y;
        velXW = lerp(velXW, dx * 22.0, damp(20, dt));
        velYW = lerp(velYW, dy * 22.0, damp(20, dt));
      }
      lastLeftPalm = { x: leftHand.palm.x, y: leftHand.palm.y };
    } else {
      lastLeftPalm = null;
      const ox = (leftHand.palm.x - 0.35) * 2.4;
      const oy = (leftHand.palm.y - 0.5) * 2.4;
      velXW = lerp(velXW, ox * 1.15, damp(12, dt));
      velYW = lerp(velYW, oy * 1.15, damp(12, dt));
      velZW = lerp(velZW, leftHand.roll * 0.65, damp(12, dt));
    }
  } else {
    lastLeftPalm = null;
  }

  // Right hand → 3D camera orbit
  if (rightHand) {
    if (rightHand.pinching) {
      if (lastRightPalm) {
        const dx = rightHand.palm.x - lastRightPalm.x;
        const dy = rightHand.palm.y - lastRightPalm.y;
        orbitVelTheta = lerp(orbitVelTheta, -dx * 16.0, damp(22, dt));
        orbitVelPhi = lerp(orbitVelPhi, -dy * 12.0, damp(22, dt));
      }
      lastRightPalm = { x: rightHand.palm.x, y: rightHand.palm.y };
    } else {
      lastRightPalm = null;
      const targetTheta = (rightHand.palm.x - 0.5) * Math.PI * 1.8;
      const targetPhi = lerp(0.52, 2.05, rightHand.palm.y);
      orbitVelTheta = lerp(orbitVelTheta, (targetTheta - orbitTheta) * 3.8, damp(14, dt));
      orbitVelPhi = lerp(orbitVelPhi, (targetPhi - orbitPhi) * 3.8, damp(14, dt));
    }
  } else {
    lastRightPalm = null;
  }

  // Two-hand spread → elastic scale + energy tether beam
  if (leftHand && rightHand) {
    const spread = Math.hypot(rightHand.palm.x - leftHand.palm.x, rightHand.palm.y - leftHand.palm.y);
    if (spreadBaseline === null) {
      spreadBaseline = Math.max(0.08, spread);
      spreadScaleBase = targetScale;
    } else {
      targetScale = Math.min(1.85, Math.max(0.55, spreadScaleBase * (spread / spreadBaseline)));
    }
    tetherMat.opacity = lerp(tetherMat.opacity, 0.55, damp(14, dt));
    const tPos = tetherGeo.attributes.position;
    tPos.setXYZ(0, reticleLeft.pos.x, reticleLeft.pos.y, reticleLeft.pos.z);
    tPos.setXYZ(1, reticleRight.pos.x, reticleRight.pos.y, reticleRight.pos.z);
    tPos.needsUpdate = true;
  } else {
    spreadBaseline = null;
    tetherMat.opacity = lerp(tetherMat.opacity, 0, damp(16, dt));
  }

  // Mouse fallback (single cursor: drag to grab & spin with inertia, hover steers 4D gently)
  if (mouseHand && !leftHand && !rightHand) {
    if (mouseHand.pinching) {
      if (wasMousePinching && lastMousePalm) {
        const dx = mouseHand.palm.x - lastMousePalm.x;
        const dy = mouseHand.palm.y - lastMousePalm.y;
        orbitVelTheta = lerp(orbitVelTheta, -dx * 18.0, damp(24, dt));
        orbitVelPhi = lerp(orbitVelPhi, -dy * 14.0, damp(24, dt));
        velXW = lerp(velXW, dx * 12.0, damp(20, dt));
        velYW = lerp(velYW, dy * 10.0, damp(20, dt));
      }
      lastMousePalm = { x: mouseHand.palm.x, y: mouseHand.palm.y };
      wasMousePinching = true;
    } else {
      wasMousePinching = false;
      lastMousePalm = null;
      // Gentle steering when hovering without dragging/shattering
      if (!mouseHand.fist) {
        const mx = (mouseHand.palm.x - 0.5) * 0.65;
        const my = (mouseHand.palm.y - 0.5) * 0.65;
        velXW = lerp(velXW, 0.34 + mx * 0.55, damp(3.5, dt));
        velYW = lerp(velYW, 0.19 + my * 0.55, damp(3.5, dt));
      }
    }
  } else {
    wasMousePinching = false;
    lastMousePalm = null;
  }

  // Open palm stabilization (dampens runaway spin)
  const openOnly = hands.length > 0 && hands.every((h) => h.open && !h.pinching);
  const spinDrag = openOnly ? 1.8 : 0.95;

  // Idle attract drift when no hands actively steer 4D
  if (!leftHand && !(mouseHand && mouseHand.pinching)) {
    const idleXW = 0.36 + 0.14 * Math.sin(elapsed * 0.27);
    const idleYW = 0.21 + 0.12 * Math.cos(elapsed * 0.21);
    const idleZW = 0.11 * Math.sin(elapsed * 0.19);
    velXW = lerp(velXW, idleXW, damp(spinDrag * 0.6, dt));
    velYW = lerp(velYW, idleYW, damp(spinDrag * 0.6, dt));
    velZW = lerp(velZW, idleZW, damp(spinDrag * 0.6, dt));
  }
  // Exponential inertia decay on 3D orbit velocity
  const orbitDecay = Math.exp(-3.4 * dt);
  if (!rightHand) {
    orbitVelTheta *= orbitDecay;
    orbitVelPhi *= orbitDecay;
    // Subtle museum camera drift when idle
    if (!(mouseHand && mouseHand.pinching)) {
      orbitTheta += 0.08 * dt;
    }
  }

  // Integrate rotations
  angXW += velXW * dt;
  angYW += velYW * dt;
  angZW += velZW * dt;
  angXY += 0.045 * dt;

  orbitTheta += orbitVelTheta * dt;
  orbitPhi = Math.min(2.15, Math.max(0.42, orbitPhi + orbitVelPhi * dt));

  // Smooth scale & explode
  curScale = lerp(curScale, targetScale, damp(14, dt));
  const explodeTarget = anyFist ? 1.0 : 0.0;
  explode = lerp(explode, explodeTarget, damp(anyFist ? 7.5 : 5.2, dt));

  // Shockwave pulse propagation
  if (pulseAmp > 0.005) {
    pulseRadius += dt * 7.8;
    pulseAmp *= Math.exp(-dt * 2.1);
  }

  // Morph progression
  let eMorph = 1.0;
  if (morphing) {
    morphT = Math.min(1.0, morphT + dt * 1.12);
    eMorph = easeInOutCubic(morphT);
    // Subtle 4D spiral impulse mid-morph
    const swirl = Math.sin(morphT * Math.PI);
    angZW += swirl * dt * 1.15;
    if (morphT >= 1.0) {
      currentIdx = targetIdx;
      morphing = false;
      eMorph = 1.0;
    }
  }
  morphFlash = Math.max(0, morphFlash - dt * 1.45);

  // Camera position from orbit spherical coords
  const breatheY = Math.sin(elapsed * 0.55) * 0.14;
  const sinP = Math.sin(orbitPhi);
  camRadius = lerp(camRadius, 8.2 - (curScale - 1.0) * 0.65, damp(8, dt));
  camera.position.set(
    Math.sin(orbitTheta) * sinP * camRadius,
    Math.cos(orbitPhi) * camRadius + breatheY + 0.15,
    Math.cos(orbitTheta) * sinP * camRadius
  );
  camera.lookAt(0, -0.08, 0);

  // Update hand reticles (mouse maps onto gold reticle discreetly)
  updateReticle(reticleLeft, leftHand, dt, !!leftHand);
  updateReticle(reticleRight, rightHand || mouseHand, dt, !!(rightHand || mouseHand));

  // ── 2. 4D Transform & Projection ───────────────────────────────────────────
  const pFrom = POLYTOPES[fromIdx];
  const pTo = POLYTOPES[targetIdx];
  const pCur = POLYTOPES[currentIdx];

  const activeE = morphing ? Math.max(pFrom.edges.length, pTo.edges.length) : pCur.edges.length;
  const activeV = morphing ? Math.max(pFrom.verts.length, pTo.verts.length) : pCur.verts.length;

  const baseRadius = morphing ? lerp(pFrom.radius, pTo.radius, eMorph) : pCur.radius;
  const baseOrb = morphing ? lerp(pFrom.orb, pTo.orb, eMorph) : pCur.orb;
  const baseIntensity = morphing ? lerp(pFrom.intensity, pTo.intensity, eMorph) : pCur.intensity;

  const wDist = 2.65;
  const projScale = 3.25 * curScale * (1.0 + Math.sin(morphT * Math.PI) * (morphing ? 0.16 : 0));

  updateRotMatrix4(angXW, angYW, angZW, angXY);

  // Subtle hover levitation above the holographic grid floor
  polyGroup.position.y = Math.sin(elapsed * 0.85) * 0.10 + 0.15;

  // Update astrolabe rings & inner beacon
  astrolabeGroup.position.copy(polyGroup.position);
  astrolabeGroup.scale.setScalar(curScale * (1.0 + explode * 0.25));
  astroRingXW.rotation.set(angXW * 0.5, 0, Math.sin(angYW) * 0.35);
  astroRingYW.rotation.set(Math.PI * 0.22 + angYW * 0.45, angZW * 0.5, 0);
  astroRingZW.rotation.set(Math.PI * 0.5, angXW * 0.35, angZW * 0.6);

  coreBeacon.position.copy(polyGroup.position);
  coreBeacon.rotation.set(elapsed * 1.1, elapsed * 0.8, 0);
  const coreS = 0.85 + Math.sin(elapsed * 3.0) * 0.18 + morphFlash * 1.1 + explode * 0.65;
  coreBeacon.scale.setScalar(coreS * curScale);
  coreMat.opacity = 0.34 + morphFlash * 0.4 + explode * 0.25;

  // ── 3. Update Instanced Edges ──────────────────────────────────────────────
  const fromE = pFrom.edges.length;
  const toE = pTo.edges.length;
  const explodeEdgeAmt = explode * explode * 0.92 + explode * 0.08;
  const shouldCaptureTrail = !morphing && explode < 0.08;
  let captureThisFrame = false;
  let trailSlot = 0;
  let trailStride = 1;
  if (shouldCaptureTrail) {
    trailTimer += dt;
    if (trailTimer >= TRAIL_INTERVAL) {
      trailTimer = 0;
      captureThisFrame = true;
      trailSlot = trailHead;
      trailStride = activeE > 250 ? 2 : 1; // keep 120-cell ghost trails gossamer & 60fps
    }
  }
  let snapWrite = 0;

  for (let i = 0; i < activeE; i++) {
    let x0, y0, z0, w0, x1, y1, z1, w1;
    let fade = 1.0;

    if (morphing) {
      const i0 = Math.floor((i * fromE) / activeE);
      const i1 = Math.floor((i * toE) / activeE);
      const ea = pFrom.edges[i0];
      const eb = pTo.edges[i1];
      x0 = lerp(ea[0][0], eb[0][0], eMorph);
      y0 = lerp(ea[0][1], eb[0][1], eMorph);
      z0 = lerp(ea[0][2], eb[0][2], eMorph);
      w0 = lerp(ea[0][3], eb[0][3], eMorph);
      x1 = lerp(ea[1][0], eb[1][0], eMorph);
      y1 = lerp(ea[1][1], eb[1][1], eMorph);
      z1 = lerp(ea[1][2], eb[1][2], eMorph);
      w1 = lerp(ea[1][3], eb[1][3], eMorph);
      // Slight cross-fade glow during dramatic count transitions
      fade = lerp(
        fromE === activeE ? 1.0 : Math.min(1.0, (fromE / activeE) + 0.35),
        toE === activeE ? 1.0 : Math.min(1.0, (toE / activeE) + 0.35),
        eMorph
      );
    } else {
      const e = pCur.edges[i];
      x0 = e[0][0]; y0 = e[0][1]; z0 = e[0][2]; w0 = e[0][3];
      x1 = e[1][0]; y1 = e[1][1]; z1 = e[1][2]; w1 = e[1][3];
    }

    const rw0 = project4Dto3D(x0, y0, z0, w0, wDist, projScale, curP0, 0);
    const rw1 = project4Dto3D(x1, y1, z1, w1, wDist, projScale, curP1, 0);

    const w0Norm = Math.min(1, Math.max(0, rw0 * 0.58 + 0.5));
    const w1Norm = Math.min(1, Math.max(0, rw1 * 0.58 + 0.5));

    // Store clean un-exploded frame into ghost trail snapshot buffer
    if (captureThisFrame && i % trailStride === 0) {
      const sp = trailSnapPos[trailSlot];
      const sw = trailSnapW[trailSlot];
      const pIdx = snapWrite * 6;
      sp[pIdx] = curP0[0]; sp[pIdx + 1] = curP0[1]; sp[pIdx + 2] = curP0[2];
      sp[pIdx + 3] = curP1[0]; sp[pIdx + 4] = curP1[1]; sp[pIdx + 5] = curP1[2];
      sw[snapWrite * 2] = w0Norm;
      sw[snapWrite * 2 + 1] = w1Norm;
      snapWrite++;
    }

    tmpA.set(curP0[0], curP0[1], curP0[2]);
    tmpB.set(curP1[0], curP1[1], curP1[2]);
    tmpMid.addVectors(tmpA, tmpB).multiplyScalar(0.5);
    tmpDir.subVectors(tmpB, tmpA);
    const len = tmpDir.length();
    if (len < 1e-4) {
      edgeFadeArr[i] = 0;
      continue;
    }
    tmpDir.multiplyScalar(1 / len);
    tmpQuat.setFromUnitVectors(UP, tmpDir);

    // FIST fragment explosion: detach, scatter outward, tumble wildly
    if (explode > 0.002) {
      const mag = edgeBurstMag[i] * explodeEdgeAmt * curScale;
      tmpMid.x += edgeBurstDir[i * 3] * mag;
      tmpMid.y += edgeBurstDir[i * 3 + 1] * mag;
      tmpMid.z += edgeBurstDir[i * 3 + 2] * mag;
      tmpAxis.set(edgeBurstAxis[i * 3], edgeBurstAxis[i * 3 + 1], edgeBurstAxis[i * 3 + 2]);
      tmpTumble.setFromAxisAngle(tmpAxis, edgeBurstSpin[i] * explode * 1.45);
      tmpQuat.premultiply(tmpTumble);
    }

    const depthThick = 0.72 + ((w0Norm + w1Norm) * 0.5) * 0.62;
    const rad = baseRadius * curScale * depthThick * (1.0 + explode * 0.25);
    tmpScale.set(rad, len * (1.0 - explode * 0.28), rad);
    tmpMat4.compose(tmpMid, tmpQuat, tmpScale);
    edgeMesh.setMatrixAt(i, tmpMat4);

    edgeWArr[i * 2] = w0Norm;
    edgeWArr[i * 2 + 1] = w1Norm;
    edgeFadeArr[i] = fade;
  }

  edgeMesh.count = activeE;
  edgeMesh.instanceMatrix.needsUpdate = true;
  edgeWAttr.needsUpdate = true;
  edgeFadeAttr.needsUpdate = true;

  // ── 4. Update Instanced Vertex Orbs & Optical Halo Sprites ─────────────────
  const fromV = pFrom.verts.length;
  const toV = pTo.verts.length;

  for (let i = 0; i < activeV; i++) {
    let x, y, z, w;
    let fade = 1.0;

    if (morphing) {
      const i0 = Math.floor((i * fromV) / activeV);
      const i1 = Math.floor((i * toV) / activeV);
      const va = pFrom.verts[i0];
      const vb = pTo.verts[i1];
      x = lerp(va[0], vb[0], eMorph);
      y = lerp(va[1], vb[1], eMorph);
      z = lerp(va[2], vb[2], eMorph);
      w = lerp(va[3], vb[3], eMorph);
      fade = lerp(fromV === activeV ? 1.0 : 0.8, toV === activeV ? 1.0 : 0.8, eMorph);
    } else {
      const v = pCur.verts[i];
      x = v[0]; y = v[1]; z = v[2]; w = v[3];
    }

    const rw = project4Dto3D(x, y, z, w, wDist, projScale, curV, 0);
    const wNorm = Math.min(1, Math.max(0, rw * 0.58 + 0.5));

    let px = curV[0], py = curV[1], pz = curV[2];
    if (explode > 0.002) {
      const mag = vertBurstMag[i] * explodeEdgeAmt * curScale * 1.15;
      px += vertBurstDir[i * 3] * mag;
      py += vertBurstDir[i * 3 + 1] * mag;
      pz += vertBurstDir[i * 3 + 2] * mag;
    }

    const rOrb = baseOrb * curScale * (0.68 + wNorm * 0.78) * (1.0 + morphFlash * 0.25);
    tmpMid.set(px, py, pz);
    tmpQuat.identity();
    tmpScale.setScalar(rOrb);
    tmpMat4.compose(tmpMid, tmpQuat, tmpScale);
    orbMesh.setMatrixAt(i, tmpMat4);

    orbWArr[i] = wNorm;
    orbFadeArr[i] = fade;

    haloPosArr[i * 3] = px;
    haloPosArr[i * 3 + 1] = py;
    haloPosArr[i * 3 + 2] = pz;
    haloWArr[i] = wNorm;
    haloSizeArr[i] = rOrb * 7.8;
    haloFadeArr[i] = fade;
  }

  orbMesh.count = activeV;
  orbMesh.instanceMatrix.needsUpdate = true;
  orbWAttr.needsUpdate = true;
  orbFadeAttr.needsUpdate = true;

  haloGeo.setDrawRange(0, activeV);
  haloPosAttr.needsUpdate = true;
  haloWAttr.needsUpdate = true;
  haloSizeAttr.needsUpdate = true;
  haloFadeAttr.needsUpdate = true;

  // ── 5. Update Ghost Trails ─────────────────────────────────────────────────
  if (captureThisFrame) {
    trailSnapCount[trailSlot] = snapWrite;
    trailHead = (trailHead + 1) % TRAIL_FRAMES;
    if (trailFilled < TRAIL_FRAMES) trailFilled++;
  }

  const trailVis = Math.max(0, 1.0 - explode * 3.0) * (morphing ? 0.0 : 1.0);
  if (trailVis > 0.02 && trailFilled > 1) {
    let writeVert = 0;
    const baseTrailGain = baseIntensity * 0.26 * trailVis;
    // Iterate oldest → newest (skipping newest exact overlap frame)
    for (let age = 1; age < trailFilled; age++) {
      const slot = (trailHead - 1 - age + TRAIL_FRAMES * 2) % TRAIL_FRAMES;
      const cnt = trailSnapCount[slot];
      const sp = trailSnapPos[slot];
      const sw = trailSnapW[slot];
      const falloff = Math.pow(1.0 - age / trailFilled, 1.65) * baseTrailGain;
      for (let k = 0; k < cnt; k++) {
        const sIdx = k * 6;
        const dIdx = writeVert * 3;
        trailPosArr[dIdx] = sp[sIdx];
        trailPosArr[dIdx + 1] = sp[sIdx + 1];
        trailPosArr[dIdx + 2] = sp[sIdx + 2];
        trailPosArr[dIdx + 3] = sp[sIdx + 3];
        trailPosArr[dIdx + 4] = sp[sIdx + 4];
        trailPosArr[dIdx + 5] = sp[sIdx + 5];
        wColorRGB(sw[k * 2], trailColArr, dIdx, falloff);
        wColorRGB(sw[k * 2 + 1], trailColArr, dIdx + 3, falloff);
        writeVert += 2;
      }
    }
    trailGeo.setDrawRange(0, writeVert);
    trailPosAttr.needsUpdate = true;
    trailColAttr.needsUpdate = true;
  } else {
    trailGeo.setDrawRange(0, 0);
  }

  // ── 6. Update Shader Uniforms & Post FX ────────────────────────────────────
  skyMat.uniforms.uTime.value = elapsed;
  starMat.uniforms.uTime.value = elapsed;
  starMat.uniforms.uExplode.value = explode;

  edgeMat.uniforms.uTime.value = elapsed;
  edgeMat.uniforms.uIntensity.value = baseIntensity * 1.15;
  edgeMat.uniforms.uMorphFlash.value = morphFlash;
  edgeMat.uniforms.uExplode.value = explode;

  orbMat.uniforms.uTime.value = elapsed;
  orbMat.uniforms.uIntensity.value = baseIntensity * 1.35;
  orbMat.uniforms.uMorphFlash.value = morphFlash;
  orbMat.uniforms.uExplode.value = explode;

  haloMat.uniforms.uIntensity.value = baseIntensity * 0.62;
  haloMat.uniforms.uMorphFlash.value = morphFlash;
  haloMat.uniforms.uExplode.value = explode;

  gridMat.uniforms.uTime.value = elapsed;
  gridMat.uniforms.uPulseRadius.value = pulseRadius;
  gridMat.uniforms.uPulseAmp.value = pulseAmp;
  gridMat.uniforms.uExplode.value = explode;
  gridMat.uniforms.uPolyScale.value = curScale;

  // Dynamic post-processing reactivity
  const spinEnergy = Math.min(1, (Math.abs(velXW) + Math.abs(velYW) + Math.abs(orbitVelTheta)) * 0.08);
  bloomPass.strength = 0.56 + morphFlash * 0.28 + explode * 0.24 + spinEnergy * 0.12;
  fxPass.uniforms.uTime.value = elapsed;
  fxPass.uniforms.uAberration.value = 0.001 + spinEnergy * 0.0022 + morphFlash * 0.003 + explode * 0.0035;

  // ── 7. Render & Telemetry ──────────────────────────────────────────────────
  composer.render();

  const activePoly = morphing ? pTo : pCur;
  ui.telemetry(tracker, {
    POLYTOPE: `${activePoly.name.toUpperCase()} ${activePoly.schlafli}`,
    'V / E': `${activePoly.verts.length} / ${activePoly.edges.length}`,
    SCALE: `${curScale.toFixed(2)}×`,
    XW: `${(((angXW * 180) / Math.PI) % 360 + 360) % 360 | 0}°`,
    STATE: explode > 0.15 ? 'SHATTER' : morphing ? 'MORPH' : 'LOCK',
  });

  tracker.endFrame();
}

animate();
