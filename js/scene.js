// The model: what is in it, and how it is put together.
//
// A model is a list of nodes. A node is either a part (a mesh that will be
// built in the game) or a group (only a help for editing: move the group and
// everything in it comes along). Every node has a place, a turn and a size of
// its own, and may have keys that change them later (see motion.js).

import { EASE_IDS, MAX_KEYS, MIN_KEY_GAP } from './motion.js';

/** The kinds of mesh the game can make. */
export const PART_TYPES = ['Box', 'BloxdBlock', 'Person'];
export const POSES = ['standing', 'sitting', 'zombie', 'gliding', 'driving', 'sleeping', 'riding'];

let counter = 0;
/** A name for a new node, so every part can be told apart. */
export function makeId(prefix = 'n') {
  counter += 1;
  return `${prefix}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function makePart(type = 'Box', extra = {}) {
  const node = {
    id: makeId('p'),
    kind: 'part',
    type,
    name: type === 'BloxdBlock' ? 'Stone' : type === 'Person' ? 'Player' : 'Box',
    parent: null,
    pos: [0, 0, 0],
    rot: [0, 0, 0],
    size: type === 'Person' ? [1, 1, 1] : [1, 1, 1],
    color: [200, 200, 200],
    emissive: null,
    blockName: 'Stone',
    texture: '',
    pose: 'standing',
    skin: '',
    keys: [],
    visible: true,
  };
  return { ...node, ...extra };
}

export function makeGroup(extra = {}) {
  return {
    id: makeId('g'),
    kind: 'group',
    name: 'Group',
    parent: null,
    pos: [0, 0, 0],
    rot: [0, 0, 0],
    size: [1, 1, 1],
    keys: [],
    visible: true,
    ...extra,
  };
}

export function newScene(name = 'My mesh') {
  return { name, nodes: [] };
}

const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const vec = (v, fallback) => (Array.isArray(v) && v.length >= 3
  ? [num(v[0]), num(v[1]), num(v[2])]
  : fallback.slice());
const rgb = (v, fallback) => (Array.isArray(v) && v.length >= 3
  ? [num(v[0], fallback[0]), num(v[1], fallback[1]), num(v[2], fallback[2])]
  : fallback.slice());

/** The keys of a node, in order, with every field there and none too close. */
export function sanitizeKeys(raw) {
  const keys = [];
  const list = Array.isArray(raw) ? raw : [];
  const sorted = list
    .filter((k) => k && typeof k === 'object')
    .map((k) => ({
      id: typeof k.id === 'string' && k.id ? k.id : makeId('k'),
      t: num(k.t),
      pos: vec(k.pos, [0, 0, 0]),
      rot: vec(k.rot, [0, 0, 0]),
      size: vec(k.size, [1, 1, 1]),
      color: Array.isArray(k.color) ? rgb(k.color, [0, 0, 0]) : null,
      ease: EASE_IDS.includes(k.ease) ? k.ease : 'smooth',
    }))
    .sort((a, b) => a.t - b.t);
  let last = -Infinity;
  for (const key of sorted) {
    if (key.t < 0) continue;
    if (key.t - last < MIN_KEY_GAP - 1e-9) continue; // too close to the key before
    keys.push(key);
    last = key.t;
    if (keys.length >= MAX_KEYS) break;
  }
  return keys;
}

/** A model that is safe to work with, whatever was in the file. */
export function sanitizeScene(raw) {
  const scene = newScene(typeof raw?.name === 'string' ? raw.name : 'My mesh');
  const nodes = Array.isArray(raw?.nodes) ? raw.nodes : [];
  const ids = new Set();
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const kind = node.kind === 'group' ? 'group' : 'part';
    const type = PART_TYPES.includes(node.type) ? node.type : 'Box';
    let id = typeof node.id === 'string' && node.id ? node.id : makeId();
    while (ids.has(id)) id = makeId();
    ids.add(id);
    const base = kind === 'group' ? makeGroup() : makePart(type);
    scene.nodes.push({
      ...base,
      id,
      kind,
      type: kind === 'part' ? type : undefined,
      name: typeof node.name === 'string' && node.name ? node.name : base.name,
      parent: typeof node.parent === 'string' ? node.parent : null,
      pos: vec(node.pos, [0, 0, 0]),
      rot: vec(node.rot, [0, 0, 0]),
      size: vec(node.size, [1, 1, 1]).map((v) => (v === 0 ? 0.001 : v)),
      color: rgb(node.color, base.color || [200, 200, 200]),
      emissive: Array.isArray(node.emissive) ? rgb(node.emissive, [0, 0, 0]) : null,
      blockName: typeof node.blockName === 'string' ? node.blockName : (base.blockName || ''),
      texture: typeof node.texture === 'string' ? node.texture : '',
      pose: POSES.includes(node.pose) ? node.pose : 'standing',
      skin: typeof node.skin === 'string' ? node.skin : '',
      keys: sanitizeKeys(node.keys),
      visible: node.visible !== false,
    });
  }
  // A node whose group is gone goes back to the top.
  for (const node of scene.nodes) {
    if (node.parent && !scene.nodes.some((n) => n.id === node.parent)) node.parent = null;
  }
  // A group cannot be inside itself.
  for (const node of scene.nodes) {
    let parent = node.parent;
    while (parent) {
      if (parent === node.id) { node.parent = null; break; }
      const up = scene.nodes.find((n) => n.id === parent);
      parent = up ? up.parent : null;
    }
  }
  return scene;
}

export const nodeById = (scene, id) => scene.nodes.find((n) => n.id === id) || null;

/** The nodes inside a group (or at the top when there is no group). */
export function childrenOf(scene, id) {
  return scene.nodes.filter((n) => (id ? n.parent === id : !n.parent));
}

/** The group a node is in, if any. */
export const parentOf = (scene, node) => (node?.parent ? nodeById(scene, node.parent) : null);

/** Every node under a node, the group itself not included. */
export function descendantsOf(scene, id) {
  const out = [];
  const walk = (parent) => {
    for (const child of childrenOf(scene, parent)) {
      out.push(child);
      walk(child.id);
    }
  };
  walk(id);
  return out;
}

/** True when a node is somewhere under another one. */
export function isUnder(scene, id, maybeAncestor) {
  let parent = nodeById(scene, id)?.parent;
  while (parent) {
    if (parent === maybeAncestor) return true;
    parent = nodeById(scene, parent)?.parent;
  }
  return false;
}

/** A name no other node has: "Box", "Box 2", "Box 3" ... */
export function freeName(scene, wanted) {
  const names = new Set(scene.nodes.map((n) => n.name));
  if (!names.has(wanted)) return wanted;
  let i = 2;
  while (names.has(`${wanted} ${i}`)) i += 1;
  return `${wanted} ${i}`;
}

/** The model as a plain object, ready to be saved or sent. */
export function toJSON(scene) {
  return {
    format: 'bloxd-mesh',
    version: 1,
    name: scene.name,
    nodes: scene.nodes.map((n) => {
      const out = { ...n };
      if (n.kind === 'group') {
        delete out.type;
        delete out.color;
        delete out.emissive;
        delete out.blockName;
        delete out.texture;
        delete out.pose;
        delete out.skin;
      }
      return out;
    }),
  };
}

/** The model of a file that was saved earlier. */
export function fromJSON(raw) {
  return sanitizeScene(raw);
}
