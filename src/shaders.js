// ─────────────────────────────────────────────────────────────────────────────
//  shaders.js — Custom GLSL shaders for Tesseract (4D hyper-geometry)
//  W-depth spectral palette: far W (electric sapphire/cyan) → near W (solar gold/white)
// ─────────────────────────────────────────────────────────────────────────────

const W_PALETTE_GLSL = /* glsl */ `
vec3 wSpectrum(float wNorm) {
  float t = clamp(wNorm, 0.0, 1.0);
  // 4-stop hyperdimensional ramp: indigo-blue → electric cyan → amber-gold → incandescent cream
  vec3 c0 = vec3(0.16, 0.28, 1.00);   // deep W-far
  vec3 c1 = vec3(0.18, 0.86, 1.00);   // cyan mid-far
  vec3 c2 = vec3(1.00, 0.78, 0.14);   // solar amber mid-near
  vec3 c3 = vec3(1.00, 0.96, 0.76);   // incandescent W-near
  vec3 col = mix(c0, c1, smoothstep(0.0, 0.38, t));
  col = mix(col, c2, smoothstep(0.32, 0.72, t));
  col = mix(col, c3, smoothstep(0.68, 1.0, t));
  return col;
}
`;

// ── 1. Instanced Edge Filament Shader ────────────────────────────────────────
export const edgeVertexShader = /* glsl */ `
attribute vec2 aW;       // (wStart, wEnd) normalized 0..1
attribute float aSeed;   // per-edge phase seed
attribute float aFade;   // per-edge visibility/intensity scalar

uniform float uTime;
uniform float uExplode;

varying float vW;
varying float vT;
varying float vSeed;
varying float vFade;
varying float vFresnel;
varying float vFogDepth;

void main() {
  vT = uv.y;
  vW = mix(aW.x, aW.y, uv.y);
  vSeed = aSeed;
  vFade = aFade;

  vec4 localPos = vec4(position, 1.0);
  vec4 instPos = instanceMatrix * localPos;
  vec4 mvPos = modelViewMatrix * instPos;
  vFogDepth = -mvPos.z;

  // World-space view-aligned normal for hot filament core effect
  vec3 instNormal = normalize(mat3(instanceMatrix) * normal);
  vec3 vNorm = normalize(normalMatrix * instNormal);
  vec3 viewDir = normalize(-mvPos.xyz);
  vFresnel = abs(dot(vNorm, viewDir));

  gl_Position = projectionMatrix * mvPos;
}
`;

export const edgeFragmentShader = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uMorphFlash;
uniform float uExplode;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying float vW;
varying float vT;
varying float vSeed;
varying float vFade;
varying float vFresnel;
varying float vFogDepth;

${W_PALETTE_GLSL}

void main() {
  if (vFade <= 0.005) discard;

  vec3 base = wSpectrum(vW);
  // Subtle incandescent flare when morphing or exploding
  vec3 hotGold = vec3(1.0, 0.90, 0.42);
  vec3 ember = vec3(1.0, 0.42, 0.12);
  base = mix(base, ember, smoothstep(0.2, 1.0, uExplode) * 0.45);
  base = mix(base, hotGold, uMorphFlash * 0.65);

  // Hot filament center + crisp energy sheath
  float core = pow(clamp(vFresnel, 0.0, 1.0), 1.6);
  float rim = pow(1.0 - clamp(vFresnel, 0.0, 1.0), 2.2);

  // Travelling harmonic data pulse along each edge
  float wave = sin(vT * 9.0 - uTime * (2.6 + vSeed * 1.4) + vSeed * 6.28318);
  float pulse = pow(max(0.0, wave), 8.0) * 0.72;

  // Subtle brightening near edge ends where struts join vertex orbs
  float ends = pow(abs(vT - 0.5) * 2.0, 3.0) * 0.35;

  float depthBoost = mix(0.65, 1.45, vW);
  float lum = uIntensity * vFade * depthBoost * (0.68 + core * 0.95 + rim * 0.25 + pulse + ends + uMorphFlash * 0.9);
  vec3 color = mix(base, vec3(1.0, 0.98, 0.90), clamp(core * 0.58 + pulse * 0.45 + uMorphFlash * 0.35, 0.0, 1.0)) * lum;

  // Exponential depth fade (additive-safe: dim instead of adding fog color)
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  color *= 1.0 - clamp(fogFactor * 0.55, 0.0, 0.85);

  gl_FragColor = vec4(color, 1.0);
}
`;

// ── 2. Instanced Vertex Orb Shader ───────────────────────────────────────────
export const orbVertexShader = /* glsl */ `
attribute float aW;
attribute float aFade;
attribute float aSeed;

varying float vW;
varying float vFade;
varying float vSeed;
varying float vFresnel;
varying float vFogDepth;

void main() {
  vW = aW;
  vFade = aFade;
  vSeed = aSeed;

  vec4 mvPos = modelViewMatrix * (instanceMatrix * vec4(position, 1.0));
  vFogDepth = -mvPos.z;

  vec3 instNormal = normalize(mat3(instanceMatrix) * normal);
  vec3 vNorm = normalize(normalMatrix * instNormal);
  vec3 viewDir = normalize(-mvPos.xyz);
  vFresnel = clamp(dot(vNorm, viewDir), 0.0, 1.0);

  gl_Position = projectionMatrix * mvPos;
}
`;

export const orbFragmentShader = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uMorphFlash;
uniform float uExplode;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying float vW;
varying float vFade;
varying float vSeed;
varying float vFresnel;
varying float vFogDepth;

${W_PALETTE_GLSL}

void main() {
  if (vFade <= 0.005) discard;

  vec3 spec = wSpectrum(vW);
  spec = mix(spec, vec3(1.0, 0.50, 0.14), uExplode * 0.45);
  spec = mix(spec, vec3(1.0, 0.94, 0.62), uMorphFlash * 0.6);

  float breathe = 0.88 + 0.12 * sin(uTime * 3.1 + vSeed * 6.28318);
  float core = pow(vFresnel, 1.4);
  float rim = pow(1.0 - vFresnel, 2.0);
  float lum = uIntensity * vFade * breathe * (0.85 + core * 1.45 + rim * 0.55 + uMorphFlash * 0.85);
  vec3 col = mix(spec, vec3(1.0, 0.99, 0.92), clamp(core * 0.72, 0.0, 1.0)) * lum;

  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  col *= 1.0 - clamp(fogFactor * 0.45, 0.0, 0.8);

  gl_FragColor = vec4(col, 1.0);
}
`;

// ── 3. Additive Vertex Halo / Lens Flare Sprites ─────────────────────────────
export const haloVertexShader = /* glsl */ `
attribute float aW;
attribute float aSize;
attribute float aFade;

uniform float uPixelRatio;

varying float vW;
varying float vFade;

void main() {
  vW = aW;
  vFade = aFade;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / max(1.0, -mvPos.z)), 1.0, 140.0);
  gl_Position = projectionMatrix * mvPos;
}
`;

export const haloFragmentShader = /* glsl */ `
uniform float uIntensity;
uniform float uMorphFlash;
uniform float uExplode;

varying float vW;
varying float vFade;

${W_PALETTE_GLSL}

void main() {
  if (vFade <= 0.005) discard;
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p);
  if (r > 0.5) discard;

  float glow = exp(-r * r * 26.0);
  float soft = pow(max(0.0, 1.0 - r * 2.0), 3.0) * 0.38;
  // Subtle anamorphic diamond cross-flare
  float crossX = exp(-abs(p.y) * 34.0) * exp(-abs(p.x) * 6.5) * 0.28;
  float crossY = exp(-abs(p.x) * 34.0) * exp(-abs(p.y) * 6.5) * 0.28;

  vec3 col = wSpectrum(vW);
  col = mix(col, vec3(1.0, 0.55, 0.16), uExplode * 0.4);
  col = mix(col, vec3(1.0, 0.96, 0.72), uMorphFlash * 0.55);

  float alpha = (glow + soft + crossX + crossY) * vFade * uIntensity;
  gl_FragColor = vec4(col * alpha * 1.15, alpha);
}
`;

// ── 4. Holographic Grid Floor Shader ─────────────────────────────────────────
export const gridVertexShader = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const gridFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uAccent;
uniform vec3 uSecondary;
uniform float uPulseRadius;
uniform float uPulseAmp;
uniform float uExplode;
uniform float uPolyScale;

varying vec3 vWorldPos;

float gridLine(vec2 coord, float spacing, float width) {
  vec2 p = coord / spacing;
  vec2 grid = abs(fract(p - 0.5) - 0.5) / fwidth(p);
  float line = min(grid.x, grid.y);
  return 1.0 - smoothstep(width - 0.5, width + 0.5, line);
}

void main() {
  vec2 xz = vWorldPos.xz;
  float dist = length(xz);

  // Exponential radial fade into horizon void
  float fade = exp(-dist * dist * 0.0082);
  if (fade < 0.003) discard;

  // Multi-scale anti-aliased holographic grid
  float minor = gridLine(xz, 0.75, 0.85) * 0.22;
  float major = gridLine(xz, 3.0, 1.15) * 0.62;

  // Subtle polar astrolabe rings & 8 cardinal radial ticks
  float rRing1 = 1.0 - smoothstep(0.0, 0.045, abs(dist - 2.6 * uPolyScale));
  float rRing2 = 1.0 - smoothstep(0.0, 0.04, abs(dist - 5.4));
  float rRing3 = 1.0 - smoothstep(0.0, 0.035, abs(dist - 9.0));
  float rings = (rRing1 * 0.65 + rRing2 * 0.35 + rRing3 * 0.22);

  float angle = atan(xz.y, xz.x);
  float spokes = smoothstep(0.996, 1.0, abs(cos(angle * 4.0))) * smoothstep(1.2, 2.0, dist) * (1.0 - smoothstep(6.0, 12.0, dist)) * 0.28;

  // Scanning concentric radar sweep
  float sweepR = mod(uTime * 1.85, 16.0);
  float sweep = exp(-pow(dist - sweepR, 2.0) * 1.8) * 0.32 * (1.0 - sweepR / 16.0);

  // Interactive shockwave ripple (triggered on polytope morph / fist explode)
  float wave = exp(-pow(dist - uPulseRadius, 2.0) * 2.2) * uPulseAmp;

  // Warm projected pool of light directly beneath the hovering 4D polytope
  float pool = exp(-dist * dist / max(1.8, 3.6 * uPolyScale * uPolyScale)) * (0.20 + uExplode * 0.14);

  vec3 lineCol = mix(uSecondary, uAccent, smoothstep(8.0, 1.2, dist));
  vec3 col = lineCol * (minor + major + spokes);
  col += uAccent * rings * 0.72;
  col += mix(uSecondary, uAccent, 0.5) * sweep;
  col += mix(uAccent, vec3(1.0, 0.96, 0.8), 0.45) * wave * 1.5;
  col += mix(uAccent, vec3(1.0, 0.48, 0.14), uExplode * 0.5) * pool;

  // Faint floor tint so reflections feel grounded
  vec3 floorTint = vec3(0.012, 0.016, 0.038) * smoothstep(18.0, 0.0, dist);
  col += floorTint;

  float alpha = clamp((minor + major + rings + spokes + sweep + wave + pool * 0.85) * fade * 1.15, 0.0, 1.0);
  gl_FragColor = vec4(col * fade, alpha);
}
`;

// ── 5. Cosmic Studio Backdrop Sphere ─────────────────────────────────────────
export const skyVertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const skyFragmentShader = /* glsl */ `
uniform float uTime;
varying vec3 vDir;

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec3 d = normalize(vDir);
  float y = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);

  // Deep cinematic obsidian-indigo vertical gradient
  vec3 nadir = vec3(0.008, 0.010, 0.028);
  vec3 horizon = vec3(0.024, 0.026, 0.062);
  vec3 zenith = vec3(0.005, 0.007, 0.020);
  vec3 col = mix(nadir, horizon, smoothstep(0.0, 0.44, y));
  col = mix(col, zenith, smoothstep(0.44, 1.0, y));

  // Very subtle golden horizon haze & opposite sapphire nebula band
  float band = exp(-pow(d.y + 0.06, 2.0) * 14.0);
  float glowA = pow(max(0.0, dot(d, normalize(vec3(0.4, 0.15, -0.9)))), 4.0);
  float glowB = pow(max(0.0, dot(d, normalize(vec3(-0.6, 0.28, -0.7)))), 3.0);
  col += vec3(0.18, 0.12, 0.03) * band * glowA * 0.48;
  col += vec3(0.02, 0.09, 0.19) * glowB * 0.52;

  // Ultra-subtle dithering to prevent 8-bit gradient banding
  col += (hash3(d * 200.0) - 0.5) * 0.004;

  gl_FragColor = vec4(col, 1.0);
}
`;

// ── 6. Ambient Hyper-Dust & Starfield Shader ─────────────────────────────────
export const starsVertexShader = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aKind; // 0 = cool distant star, 1 = warm golden mote

uniform float uTime;
uniform float uPixelRatio;
uniform float uExplode;

varying float vAlpha;
varying float vKind;

void main() {
  vKind = aKind;
  vec3 p = position;

  // Gentle orbital drift
  float drift = uTime * (0.04 + aKind * 0.06);
  float cs = cos(drift), sn = sin(drift);
  p.xz = mat2(cs, -sn, sn, cs) * p.xz;
  p.y += sin(uTime * 0.35 + aPhase * 6.28318) * (0.12 + aKind * 0.25);

  vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
  float twinkle = 0.55 + 0.45 * sin(uTime * (1.2 + aKind * 2.2) + aPhase * 12.566);
  vAlpha = twinkle * (aKind > 0.5 ? (0.48 + uExplode * 0.35) : 0.42);
  gl_PointSize = clamp(aSize * uPixelRatio * (180.0 / max(2.0, -mvPos.z)), 1.0, 64.0);
  gl_Position = projectionMatrix * mvPos;
}
`;

export const starsFragmentShader = /* glsl */ `
varying float vAlpha;
varying float vKind;

void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p);
  if (r > 0.5) discard;
  float g = exp(-r * r * 18.0);
  vec3 col = mix(vec3(0.62, 0.82, 1.0), vec3(1.0, 0.86, 0.38), vKind);
  gl_FragColor = vec4(col * g * vAlpha, g * vAlpha);
}
`;

// ── 7. 3D Hand Reticle Shader (ring fills with pinch strength) ───────────────
export const reticleVertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const reticleFragmentShader = /* glsl */ `
uniform float uTime;
uniform float uPinch;
uniform float uFist;
uniform float uPeace;
uniform float uOpacity;
uniform vec3 uColor;
uniform vec3 uPinchColor;

varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float a = atan(p.y, p.x); // -pi..pi

  // Outer dashed precision reticle ring
  float outer = 1.0 - smoothstep(0.0, 0.045, abs(r - 0.84));
  float dash = smoothstep(-0.2, 0.2, sin(a * 6.0 + uTime * 1.4));

  // Inner pinch-progress arc filling clockwise from top
  float normA = mod(1.5707963 - a, 6.2831853) / 6.2831853;
  float arcRing = 1.0 - smoothstep(0.0, 0.065, abs(r - 0.58));
  float arcFill = arcRing * step(normA, max(0.02, uPinch));
  float arcTrack = arcRing * 0.22;

  // Center dot
  float dot = smoothstep(0.18, 0.04, r);

  // Cardinal crosshairs
  float cross = (1.0 - smoothstep(0.0, 0.025, abs(p.x))) * smoothstep(0.24, 0.34, abs(p.y)) * (1.0 - smoothstep(0.92, 0.98, abs(p.y)))
              + (1.0 - smoothstep(0.0, 0.025, abs(p.y))) * smoothstep(0.24, 0.34, abs(p.x)) * (1.0 - smoothstep(0.92, 0.98, abs(p.x)));

  vec3 col = mix(uColor, uPinchColor, smoothstep(0.2, 0.9, uPinch));
  col = mix(col, vec3(1.0, 0.36, 0.14), uFist);
  col = mix(col, vec3(0.75, 1.0, 0.92), uPeace * 0.65);

  float alpha = (outer * (0.45 + 0.55 * dash) + arcFill * 1.15 + arcTrack + dot * (0.7 + uPinch * 0.7) + cross * 0.45) * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * alpha * 1.35, alpha);
}
`;

// ── 8. Subtle Post-Processing Pass (Chromatic Aberration + Vignette + Grain) ─
export const finalFXShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAberration: { value: 0.0012 },
    uVignette: { value: 0.48 },
    uGrain: { value: 0.022 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAberration;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233)) + uTime * 3.17) * 43758.5453);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 offset = centered * dist * uAberration * 2.2;

      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 col = vec3(r, g, b);

      // Cinematic soft radial vignette
      float vig = 1.0 - smoothstep(0.48, 1.18, dist * 1.48) * uVignette;
      col *= vig;

      // Delicate film grain
      float grain = (rand(vUv * vec2(1280.0, 720.0)) - 0.5) * uGrain;
      col += grain;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};
