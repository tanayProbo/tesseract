// ─────────────────────────────────────────────────────────────────────────────
//  polytopes.js — exact regular 4‑polytopes generated from coordinates.
//  Every polytope is normalised to circumradius 1. Edges are detected as the
//  vertex pairs at the minimum non‑zero distance (true for all regular ones).
// ─────────────────────────────────────────────────────────────────────────────
const PHI = (1 + Math.sqrt(5)) / 2;
const IPHI = 1 / PHI;
const S5 = Math.sqrt(5);

function permutations(arr) {
  if (arr.length <= 1) return [arr.slice()];
  const out = [];
  arr.forEach((v, i) => {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const p of permutations(rest)) out.push([v, ...p]);
  });
  return out;
}
const PERMS = permutations([0, 1, 2, 3]);
const parity = (p) => {
  let inv = 0;
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) inv++;
  return inv % 2;
};
const EVEN = PERMS.filter((p) => parity(p) === 0);

/** Add every sign combination × permutation (all or even) of `base`. */
function expand(set, base, even = false) {
  const perms = even ? EVEN : PERMS;
  for (let mask = 0; mask < 16; mask++) {
    const s = base.map((v, i) => ((mask >> i) & 1 ? -v : v));
    for (const p of perms) {
      const v = [s[p[0]], s[p[1]], s[p[2]], s[p[3]]];
      const key = v.map((x) => Math.round(x * 1e5)).join(',');
      if (!set.has(key)) set.set(key, v);
    }
  }
}

function build(name, info, vertsRaw) {
  const R = Math.hypot(...vertsRaw[0]);
  const verts = vertsRaw.map((v) => v.map((x) => x / R));
  let min = Infinity;
  for (let i = 1; i < verts.length; i++) {
    const d = dist(verts[0], verts[i]);
    if (d > 1e-6 && d < min) min = d;
  }
  const edges = [];
  for (let i = 0; i < verts.length; i++)
    for (let j = i + 1; j < verts.length; j++)
      if (Math.abs(dist(verts[i], verts[j]) - min) < 1e-4) edges.push([i, j]);

  // Sort vertices & edges by a spatial key so morphs map neighbourhoods together.
  const key = (p) => Math.atan2(p[1], p[0]) * 4 + p[2] * 1.3 + p[3] * 0.7;
  const order = verts.map((v, i) => [key(v), i]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  const vSorted = order.map((i) => verts[i]);
  const eSorted = edges
    .map(([a, b]) => {
      const m = verts[a].map((x, k) => (x + verts[b][k]) / 2);
      return [key(m), verts[a], verts[b]];
    })
    .sort((x, y) => x[0] - y[0])
    .map((e) => [e[1], e[2]]);
  return { name, ...info, verts: vSorted, edges: eSorted, edgeLength: min };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]);

export function tesseract() {
  const m = new Map();
  expand(m, [1, 1, 1, 1]);
  return build('Tesseract', { alias: '8‑cell · hypercube', schlafli: '{4,3,3}', F: 24, C: 8, radius: 0.02, orb: 0.11, intensity: 1.0 }, [...m.values()]);
}
export function cell16() {
  const m = new Map();
  expand(m, [1, 0, 0, 0]);
  return build('16‑Cell', { alias: 'hexadecachoron · orthoplex', schlafli: '{3,3,4}', F: 32, C: 16, radius: 0.019, orb: 0.12, intensity: 1.0 }, [...m.values()]);
}
export function cell24() {
  const m = new Map();
  expand(m, [1, 1, 0, 0]);
  return build('24‑Cell', { alias: 'icositetrachoron · octaplex', schlafli: '{3,4,3}', F: 96, C: 24, radius: 0.014, orb: 0.09, intensity: 0.85 }, [...m.values()]);
}
export function cell120() {
  const m = new Map();
  const p2 = PHI * PHI, ip2 = IPHI * IPHI;
  expand(m, [0, 0, 2, 2]);
  expand(m, [1, 1, 1, S5]);
  expand(m, [ip2, PHI, PHI, PHI]);
  expand(m, [IPHI, IPHI, IPHI, p2]);
  expand(m, [0, ip2, 1, p2], true);
  expand(m, [0, IPHI, PHI, S5], true);
  expand(m, [IPHI, 1, PHI, 2], true);
  return build('120‑Cell', { alias: 'hecatonicosachoron · dodecaplex', schlafli: '{5,3,3}', F: 720, C: 120, radius: 0.0065, orb: 0.035, intensity: 0.5 }, [...m.values()]);
}

export function allPolytopes() {
  return [tesseract(), cell16(), cell24(), cell120()];
}
