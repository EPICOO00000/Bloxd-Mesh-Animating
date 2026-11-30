// Time: when a part is somewhere else, and how it gets there.
//
// A part (or a group) has its own place, turn and size, and a list of keys.
// A key says: at this many seconds, the part is here, with this turn and this
// size, and it gets here in this way ("ease"). The list is kept in order of
// time; the first key is the first change, the base place of the part is where
// it is before that.
//
// Everything here is pure maths with no screen in it, so the studio and the
// code it exports always agree (see tests/codegen.test.mjs).

import { composeEuler, decompose, eulerOf, lerpAngle } from './mat.js';

/** How a part travels to a key. */
export const EASES = [
  { id: 'smooth', name: 'Smooth' },
  { id: 'linear', name: 'Steady' },
  { id: 'in', name: 'Speed up' },
  { id: 'out', name: 'Slow down' },
  { id: 'jump', name: 'Jump' },
];
export const EASE_IDS = EASES.map((e) => e.id);
export const isEase = (v) => EASE_IDS.includes(v);

/** The numbers the exported code uses for the ways of travelling. */
export const EASE_CODES = { smooth: 0, linear: 1, in: 2, out: 3, jump: 4 };
export const EASE_BY_CODE = Object.fromEntries(Object.entries(EASE_CODES).map(([k, v]) => [v, k]));

/** Most keys one part may have. */
export const MAX_KEYS = 12;
/** Keys of one part are at least this many seconds apart. */
export const MIN_KEY_GAP = 0.1;
/** The step the timeline moves in, in seconds. */
export const SNAP = 0.05;
/** The longest a show may be, in seconds. */
export const MAX_SECONDS = 300;

/**
 * How far along the way to a key a part is, for a fraction f of the time.
 * "jump" keeps the old place until the key and then changes at once.
 */
export function easeProgress(ease, f) {
  if (f <= 0) return 0;
  if (f >= 1) return 1;
  switch (ease) {
    case 'linear': return f;
    case 'in': return f * f;
    case 'out': return 1 - (1 - f) * (1 - f);
    case 'jump': return 0;
    default: return f < 0.5 ? 2 * f * f : 1 - 2 * (1 - f) * (1 - f);
  }
}

const mix = (a, b, u) => a + (b - a) * u;
const mix3 = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)];
const mixRot = (a, b, u) => [lerpAngle(a[0], b[0], u), lerpAngle(a[1], b[1], u), lerpAngle(a[2], b[2], u)];

/** Two poses, a part of the way from one to the other. */
export function blend(a, b, u) {
  if (u <= 0) return { pos: a.pos.slice(), rot: a.rot.slice(), size: a.size.slice() };
  if (u >= 1) return { pos: b.pos.slice(), rot: b.rot.slice(), size: b.size.slice() };
  return { pos: mix3(a.pos, b.pos, u), rot: mixRot(a.rot, b.rot, u), size: mix3(a.size, b.size, u) };
}

/** The keys of a part, in order of time. */
export const keysOf = (node) => (node.keys || []).slice().sort((a, b) => a.t - b.t);

/**
 * Where a part is at a moment: its own place, turned and sized, with the keys
 * taken into account. The keys of a group do not change the part itself: they
 * move the group, and the part comes along.
 */
export function localPose(node, t) {
  const keys = keysOf(node);
  const base = { pos: node.pos, rot: node.rot, size: node.size };
  if (!keys.length) return base;
  const first = keys[0];
  if (t <= first.t) {
    const u = first.t > 0 ? Math.max(0, Math.min(1, t / first.t)) : 1;
    return blend(base, first, easeProgress(first.ease, u));
  }
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    if (t <= b.t) {
      const a = keys[i - 1];
      const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      return blend(a, b, easeProgress(b.ease, u));
    }
  }
  const last = keys[keys.length - 1];
  return { pos: last.pos.slice(), rot: last.rot.slice(), size: last.size.slice() };
}

/** The matrix of a part in the world at a moment, its groups taken into account. */
export function worldMatrix(scene, node, t) {
  const pose = localPose(node, t);
  const local = composeEuler(pose.pos, pose.rot, pose.size);
  const parent = node.parent ? scene.nodes.find((n) => n.id === node.parent) : null;
  if (!parent) return local;
  return multiply(worldMatrix(scene, parent, t), local);
}

/** The matrix of a part in the world at a moment. */
export function multiply(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4]
        + a[4 + r] * b[c * 4 + 1]
        + a[8 + r] * b[c * 4 + 2]
        + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

/** Where a part is in the world at a moment: place, turn in degrees and size. */
export function worldPose(scene, node, t) {
  const { pos, quat, scale } = decompose(worldMatrix(scene, node, t));
  return { pos, rot: eulerOf(quat), size: scale };
}

/** The last moment of the show: the latest key of any part. */
export function sceneDuration(scene) {
  let end = 0;
  for (const node of scene.nodes) {
    for (const key of node.keys || []) end = Math.max(end, key.t);
  }
  return end;
}

/** The key at a moment, or null when there is none there. */
export function keyAt(node, t, tolerance = 0.02) {
  const keys = keysOf(node);
  for (let i = 0; i < keys.length; i++) {
    if (Math.abs(keys[i].t - t) <= tolerance) return { key: keys[i], index: i };
  }
  return null;
}

/** The key that comes just before a moment. */
export function keyBefore(node, t) {
  const keys = keysOf(node);
  let found = null;
  for (const key of keys) {
    if (key.t <= t + 1e-9) found = key;
  }
  return found;
}
