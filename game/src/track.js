// track.js — the circuit as a sampled closed loop. The control points in
// config.js are joined with a Catmull-Rom spline and sampled densely; every
// sample carries its position, tangent and normal, so cars can ask "where
// am I on the track, how far off the asphalt, which way does the road go?"
// in one local search around their last answer.

import { CIRCUIT_POINTS, TRACK } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled loop once. Returns the track object the game uses. */
export function buildTrack() {
  const pts = CIRCUIT_POINTS;
  const n = pts.length;
  const per = TRACK.samplesPerSegment;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, k / per);
      samples.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0 });
    }
  }
  const count = samples.length;
  // Tangents from neighbours, normals to the left of travel.
  for (let i = 0; i < count; i++) {
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + 1) % count];
    let tx = b.x - a.x;
    let ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const s = samples[i];
    s.tx = tx;
    s.ty = ty;
    s.nx = -ty;
    s.ny = tx;
  }
  // Cumulative arc length, for the minimap and for speed-independent math.
  let total = 0;
  for (let i = 0; i < count; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    a.dist = total;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  // The bounding box, so the renderer can frame the whole circuit.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x);
    maxY = Math.max(maxY, s.y);
  }
  return {
    samples,
    count,
    length: total,
    bounds: { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY },
    startIndex: 0,
  };
}

/**
 * The sample nearest (x, y), searching a window around `hint` so a car
 * never jumps to the far side of the loop. Returns { index, dist, lateral }
 * where lateral is the signed distance from the centre line (positive to
 * the left of travel) and dist the straight distance to the sample.
 */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  const window = 48;
  let best = hint;
  let bestDist = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (((hint + k) % count) + count) % count;
    const s = samples[i];
    const dx = x - s.x;
    const dy = y - s.y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  const s = samples[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, dist: Math.sqrt(bestDist), lateral };
}

/** True when (x, y) is on the asphalt (inside the half width). */
export function onAsphalt(track, x, y, hint) {
  const near = nearestSample(track, x, y, hint);
  return Math.abs(near.lateral) <= TRACK.halfWidth;
}

/** The sample `ahead` samples in front of index, wrapping the loop. */
export function sampleAhead(track, index, ahead) {
  return track.samples[(((index + ahead) % track.count) + track.count) % track.count];
}

/**
 * How sharply the road bends `ahead` samples in front of index: the angle
 * between the tangent here and the tangent there, in radians. The AI
 * driver brakes on this, and the renderer paints chevron boards on it.
 */
export function bendAhead(track, index, ahead) {
  const here = track.samples[(((index) % track.count) + track.count) % track.count];
  const there = sampleAhead(track, index, ahead);
  const cross = here.tx * there.ty - here.ty * there.tx;
  const dot = here.tx * there.tx + here.ty * there.ty;
  return Math.atan2(cross, dot);
}
