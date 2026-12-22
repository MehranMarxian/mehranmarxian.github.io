// Models the walking figure of v4d-making-of.html and bakes it to
// Images/V4D/making-of/walker.bin, which js/v4d-walk.js reads.
//
//   node scripts/make_walker.mjs
//
// The body is a signed distance field (smoothly joined ellipsoids and tapered
// capsules). Points are spread evenly over its skin, coarse to fine, so any
// first part of the list covers the whole body. One walking cycle is baked as
// a matrix per bone, with feet that stay put while they carry weight.
//
// File: u32 points, u32 bones, u32 cycle samples, f32 metres per cycle, then
// points (12 bytes each: 3 x i16 position in 1/16000 m, 3 x i8 normal, u8 bone
// A, u8 bone B, u8 weight of A), then f32 bones[sample][bone][3 rows][4].
import { writeFileSync } from "node:fs";

const COUNT = 24000, SAMPLES = 64, STRIDE = 1.21;
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// Bones
const PEL = 0, CHE = 1, HEAD = 2, UAL = 3, FAL = 4, UAR = 5, FAR = 6, THL = 7, SHL = 8, FTL = 9, THR = 10, SHR = 11, FTR = 12;
const BONES = 13;

// Rest-pose joints: x forward, y up, z to the figure's left.
const J = {
  pelvis: [0, 0.95, 0], waist: [0, 1.08, 0], neck: [-0.005, 1.47, 0],
  sh: (s) => [-0.01, 1.41, 0.178 * s], el: (s) => [-0.015, 1.125, 0.222 * s], wr: (s) => [0.02, 0.88, 0.24 * s],
  hip: (s) => [0, 0.92, 0.088 * s], kn: (s) => [0.012, 0.5, 0.092 * s], an: (s) => [-0.012, 0.085, 0.094 * s],
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.sqrt(dot(a, a));
const E = (g, b, c, r) => ({ g, b, d: (p) => {
  const q = sub(p, c), k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]), k1 = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2);
  return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
} });
const C = (g, b, a, e, ra, rb) => ({ g, b, d: (p) => {
  const pa = sub(p, a), ba = sub(e, a), h = Math.max(0, Math.min(1, dot(pa, ba) / dot(ba, ba)));
  return len([pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h]) - (ra + (rb - ra) * h);
} });

// Groups blend smoothly inside themselves; different groups only touch.
const P = [
  E("t", PEL, [-0.012, 0.95, 0], [0.108, 0.115, 0.158]),
  E("t", PEL, [0.004, 1.06, 0], [0.09, 0.12, 0.132]),
  E("t", CHE, [0.004, 1.2, 0], [0.1, 0.16, 0.142]),
  E("t", CHE, [0.0, 1.315, 0], [0.112, 0.135, 0.162]),
  E("t", CHE, [0.045, 1.33, 0.07], [0.07, 0.06, 0.075]), E("t", CHE, [0.045, 1.33, -0.07], [0.07, 0.06, 0.075]),
  C("t", CHE, [-0.02, 1.425, 0.13], [-0.02, 1.425, -0.13], 0.05, 0.05),
  C("t", CHE, [-0.025, 1.44, 0], [0.0, 1.53, 0], 0.062, 0.05),
  E("t", HEAD, [-0.002, 1.668, 0], [0.098, 0.098, 0.075]),
  E("t", HEAD, [0.03, 1.604, 0], [0.056, 0.078, 0.052]),
  C("t", HEAD, [0.09, 1.65, 0], [0.101, 1.632, 0], 0.006, 0.01),
];
for (const s of [1, -1]) {
  const L = s > 0, ua = L ? UAL : UAR, fa = L ? FAL : FAR, th = L ? THL : THR, sh = L ? SHL : SHR, ft = L ? FTL : FTR;
  const a = L ? "al" : "ar", l = L ? "ll" : "lr";
  P.push(
    E("t", ua, [-0.012, 1.395, 0.178 * s], [0.06, 0.066, 0.052]),
    C(a, ua, J.sh(s), J.el(s), 0.05, 0.037), E(a, ua, [0.004, 1.27, 0.2 * s], [0.048, 0.085, 0.042]),
    C(a, fa, J.el(s), J.wr(s), 0.039, 0.025), E(a, fa, [-0.004, 1.06, 0.226 * s], [0.042, 0.075, 0.037]),
    E(a, fa, [0.034, 0.815, 0.243 * s], [0.04, 0.06, 0.02]), C(a, fa, [0.05, 0.79, 0.243 * s], [0.058, 0.725, 0.238 * s], 0.019, 0.013),
    C(a, fa, [0.052, 0.84, 0.238 * s], [0.082, 0.785, 0.225 * s], 0.014, 0.011),
    E(l, th, [-0.05, 0.915, 0.075 * s], [0.085, 0.09, 0.078]),
    C(l, th, J.hip(s), J.kn(s), 0.084, 0.052), E(l, th, [0.022, 0.72, 0.092 * s], [0.074, 0.17, 0.07]),
    E(l, sh, [0.026, 0.505, 0.092 * s], [0.043, 0.055, 0.045]),
    C(l, sh, J.kn(s), J.an(s), 0.05, 0.034), E(l, sh, [-0.03, 0.36, 0.094 * s], [0.05, 0.125, 0.05]),
    C(l, ft, [-0.045, 0.043, 0.094 * s], [0.1, 0.036, 0.1 * s], 0.04, 0.036), C(l, ft, [0.09, 0.03, 0.102 * s], [0.165, 0.026, 0.106 * s], 0.034, 0.024),
    C(l, ft, [-0.01, 0.085, 0.094 * s], [0.07, 0.05, 0.098 * s], 0.036, 0.034),
  );
}
const K = { t: 0.036, al: 0.022, ar: 0.022, ll: 0.03, lr: 0.03 };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
function sdf(p) {
  const g = {};
  for (const q of P) { const d = q.d(p); g[q.g] = g[q.g] === undefined ? d : smin(g[q.g], d, K[q.g]); }
  let d = smin(smin(g.t, g.al, 0.02), g.ar, 0.02);
  // Legs join the pelvis softly but not each other.
  return Math.min(smin(d, g.ll, 0.035), smin(d, g.lr, 0.035));
}
function grad(p) {
  const e = 0.0015, d = [0, 1, 2].map((i) => { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; return sdf(a) - sdf(b); });
  const l = len(d) || 1; return d.map((v) => v / l);
}

// Candidates on the skin
const cand = [];
while (cand.length < 170000) {
  let p = [rnd() * 0.42 - 0.18, rnd() * 1.8 - 0.01, rnd() * 0.62 - 0.31], d = sdf(p);
  if (Math.abs(d) > 0.02) continue;
  for (let i = 0; i < 4; i++) { const n = grad(p); p = p.map((v, k) => v - n[k] * d); d = sdf(p); }
  if (Math.abs(d) < 0.0008) cand.push(p);
}
// Coarse to fine: keep a candidate only if nothing kept lies within r, then shrink r.
const cells = new Map(), kept = [], used = new Uint8Array(cand.length), H = 0.03;
const key = (p) => p.map((v) => Math.floor(v / H)).join();
for (let r = H; kept.length < COUNT; r *= 0.93) {
  for (let i = 0; i < cand.length && kept.length < COUNT; i++) {
    if (used[i]) continue;
    const p = cand[i], c = p.map((v) => Math.floor(v / H)); let ok = true;
    for (let x = -1; ok && x < 2; x++) for (let y = -1; ok && y < 2; y++) for (let z = -1; ok && z < 2; z++)
      for (const q of cells.get([c[0] + x, c[1] + y, c[2] + z].join()) || []) if (len(sub(p, q)) < r) { ok = false; break; }
    if (!ok) continue;
    used[i] = 1; kept.push(p); const k = key(p); cells.has(k) ? cells.get(k).push(p) : cells.set(k, [p]);
  }
}

// Bone weights: the two nearest bones, softly.
const GROUP_OK = (g, side) => !side || g === "t" || g.endsWith(side);
function weights(p) {
  const best = new Array(BONES).fill(1e9), side = Math.abs(p[2]) < 0.004 ? "" : p[2] > 0 ? "l" : "r";
  for (const q of P) if (GROUP_OK(q.g, side)) best[q.b] = Math.min(best[q.b], q.d(p));
  const o = best.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0]), a = o[0], b = o[1];
  const w = Math.exp(-Math.max(0, b[0] - a[0]) / 0.022);
  return [a[1], b[1], 1 / (1 + w)];
}

// One cycle
const T = Math.PI * 2, rad = Math.PI / 180;
const ANKLE = [[0, 0.335, 0.1, -18], [0.08, 0.238, 0.085, 0], [0.24, 0.045, 0.085, 0], [0.4, -0.149, 0.086, 2], [0.5, -0.268, 0.102, 12], [0.6, -0.372, 0.165, 36], [0.67, -0.36, 0.225, 52], [0.78, -0.1, 0.235, 30], [0.88, 0.17, 0.15, -2], [0.95, 0.3, 0.115, -16]];
function key3(ph) {
  ph -= Math.floor(ph); const n = ANKLE.length, at = (i) => { const k = ANKLE[((i % n) + n) % n], w = Math.floor(i / n); return [k[0] + w, k[1], k[2], k[3]]; };
  let i = n - 1; for (let j = 0; j < n; j++) if (ANKLE[j][0] <= ph) i = j;
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), h = c[0] - b[0], u = (ph - b[0]) / h;
  return [1, 2, 3].map((k) => {
    const m0 = ((c[k] - a[k]) / (c[0] - a[0])) * h, m1 = ((d[k] - b[k]) / (d[0] - b[0])) * h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * m1;
  });
}
const mul = (a, b) => [0, 1, 2].map((r) => [0, 1, 2].map((c) => a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c]));
const app = (m, v) => m.map((r) => dot(r, v));
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const Rz = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
const Ry = (t) => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];
const Rx = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
const about = (R, rest, posed) => { const o = sub(posed, app(R, rest)); return R.map((r, i) => [...r, o[i]]); };

const poses = new Float32Array(SAMPLES * BONES * 12);
for (let s = 0; s < SAMPLES; s++) {
  const ph = s / SAMPLES, M = [];
  const sway = 0.018 * Math.sin(T * (ph - 0.05)), bob = 0.017 * Math.cos(2 * T * (ph - 0.3)) - 0.022;
  const pel = add(J.pelvis, [0, bob, sway]);
  const Rp = mul(Ry(-5 * rad * Math.cos(T * ph) * -1), Rx(2.5 * rad * Math.sin(T * (ph - 0.05))));
  M[PEL] = about(Rp, J.pelvis, pel);
  const waist = add(pel, app(Rp, sub(J.waist, J.pelvis)));
  const Rc = mul(mul(Ry(-7 * rad * Math.cos(T * ph)), Rz(-3.5 * rad)), Rx(-1.5 * rad * Math.sin(T * (ph - 0.05))));
  M[CHE] = about(Rc, J.waist, waist);
  const neck = add(waist, app(Rc, sub(J.neck, J.waist)));
  M[HEAD] = about(mul(Ry(-1.5 * rad * Math.cos(T * ph)), Rz(-1 * rad + 1.2 * rad * Math.cos(2 * T * ph))), J.neck, neck);
  for (const side of [1, -1]) {
    const L = side > 0, q = ph + (L ? 0 : 0.5), swing = Math.cos(T * q);
    // The arm swings against the leg on its side.
    const shp = add(waist, app(Rc, sub(J.sh(side), J.waist)));
    const Ru = mul(Rz((-4 - 21 * swing) * rad), Rx(-1.5 * side * rad));
    M[L ? UAL : UAR] = about(Ru, J.sh(side), shp);
    const elp = add(shp, app(Ru, sub(J.el(side), J.sh(side))));
    M[L ? FAL : FAR] = about(mul(Ru, Rz((20 - 12 * swing) * rad)), J.el(side), elp);
    // The leg: the ankle is given, the knee follows.
    const hip = add(pel, app(Rp, sub(J.hip(side), J.pelvis))), [ax, ay, pitch] = key3(q);
    const an = [ax - 0.012, ay, 0.088 * side * 0.8 + sway * 0.25];
    const l1 = len(sub(J.kn(side), J.hip(side))), l2 = len(sub(J.an(side), J.kn(side)));
    const dx = an[0] - hip[0], dy = an[1] - hip[1], d = Math.min(Math.hypot(dx, dy), (l1 + l2) * 0.998);
    const base = Math.atan2(dx, -dy), k = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)), k2 = Math.acos((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d));
    const r1 = Math.atan2(J.kn(side)[0] - J.hip(side)[0], J.hip(side)[1] - J.kn(side)[1]), r2 = Math.atan2(J.an(side)[0] - J.kn(side)[0], J.kn(side)[1] - J.an(side)[1]);
    const lat = Rx(-Math.atan2(an[2] - hip[2], -dy)); // small sideways lean of the whole leg
    const R1 = mul(lat, Rz(base + k - r1)), R2 = mul(lat, Rz(base - k2 - r2));
    M[L ? THL : THR] = about(R1, J.hip(side), hip);
    const knp = add(hip, app(R1, sub(J.kn(side), J.hip(side))));
    M[L ? SHL : SHR] = about(R2, J.kn(side), knp);
    const anp = add(knp, app(R2, sub(J.an(side), J.kn(side))));
    M[L ? FTL : FTR] = about(Rz(-pitch * rad), J.an(side), anp);
  }
  M.forEach((m, b) => m.forEach((r, i) => r.forEach((v, c) => { poses[(s * BONES + b) * 12 + i * 4 + c] = v; })));
}

const head = 16, buf = Buffer.alloc(head + COUNT * 12 + poses.byteLength);
buf.writeUInt32LE(COUNT, 0); buf.writeUInt32LE(BONES, 4); buf.writeUInt32LE(SAMPLES, 8); buf.writeFloatLE(STRIDE, 12);
kept.forEach((p, i) => {
  const o = head + i * 12, n = grad(p), [a, b, w] = weights(p);
  p.forEach((v, k) => buf.writeInt16LE(Math.round(v * 16000), o + k * 2));
  n.forEach((v, k) => buf.writeInt8(Math.round(v * 127), o + 6 + k));
  buf.writeUInt8(a, o + 9); buf.writeUInt8(b, o + 10); buf.writeUInt8(Math.round(w * 255), o + 11);
});
Buffer.from(poses.buffer).copy(buf, head + COUNT * 12);
writeFileSync(new URL("../Images/V4D/making-of/walker.bin", import.meta.url), buf);
console.log(`${COUNT} points, ${BONES} bones, ${SAMPLES} samples, ${(buf.length / 1024).toFixed(0)} KB`);
