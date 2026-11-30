// Turns a model into JavaScript for Bloxd: the code of a code block, or the
// World Code of a world.
//
// What the game can do with a mesh is small: a mesh entity is made once, it is
// put somewhere, it is turned, and it can be made bigger or smaller. So a
// model is a list of mesh entities, and a movement is a list of keyframes that
// says where every one of them is at every moment.
//
// The code the studio writes carries the keyframes of every node of the model
// and the little bit of maths needed to work out where a part ends up when it
// is inside a group that moves as well. The same maths is in motion.js, so
// what the studio shows and what the game does are the same thing (there is a
// test for that).

import { EASE_CODES } from './motion.js';
import { keysOf } from './motion.js';

/** The limits of the editor in the game. */
export const LIMITS = { chars: 16000, lines: 500, width: 80 };

/** How exact the numbers in the code are. */
export const PRECISIONS = [
  { scale: 100, label: '0.01 block (exact)' },
  { scale: 20, label: '0.05 block (smaller code)' },
  { scale: 10, label: '0.1 block (smallest code)' },
];

const r = (v, scale) => {
  const n = Number(Number(v * scale).toFixed(4)) / scale;
  return Object.is(n, -0) ? 0 : n;
};
const num = (v, scale) => String(r(v, scale));
const list = (a, scale) => `[${a.map((v) => num(v, scale)).join(', ')}]`;
const rgb = (a) => `[${a.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(', ')}]`;

const codeOf = (ease) => (EASE_CODES[ease] ?? 0);

/**
 * The helpers the exported code needs. They are written out in full, so the
 * code can be pasted into Bloxd as it is.
 */
const RUNTIME = `// The little bit of maths the model needs. Every part of the model has a
// list of keyframes: [time, x, y, z, rx, ry, rz, sx, sy, sz, how it gets there].
const msEase = (f, e) => {
  if (f <= 0) return 0;
  if (f >= 1) return 1;
  if (e === 1) return f;
  if (e === 2) return f * f;
  if (e === 3) return 1 - (1 - f) * (1 - f);
  if (e === 4) return 0;
  return f < 0.5 ? 2 * f * f : 1 - 2 * (1 - f) * (1 - f);
};
const msLerp = (a, b, u) => a + (b - a) * u;
const msLerp3 = (a, b, u) => [msLerp(a[0], b[0], u), msLerp(a[1], b[1], u), msLerp(a[2], b[2], u)];
const msAngleStep = (a, b) => ((b - a + 540) % 360) - 180;
const msLerpRot = (a, b, u) => [
  a[0] + msAngleStep(a[0], b[0]) * u,
  a[1] + msAngleStep(a[1], b[1]) * u,
  a[2] + msAngleStep(a[2], b[2]) * u,
];
// Where a part is at a moment.
const msPose = (k, t) => {
  if (t <= k[0][0]) return k[0];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const a = k[i - 1], b = k[i];
      const u = (b[0] - a[0]) > 0 ? (t - a[0]) / (b[0] - a[0]) : 1;
      const e = msEase(u, b[10]);
      const p = msLerp3([a[1], a[2], a[3]], [b[1], b[2], b[3]], e);
      const r = msLerpRot([a[4], a[5], a[6]], [b[4], b[5], b[6]], e);
      const s = msLerp3([a[7], a[8], a[9]], [b[7], b[8], b[9]], e);
      return [t, p[0], p[1], p[2], r[0], r[1], r[2], s[0], s[1], s[2]];
    }
  }
  return k[k.length - 1];
};
// Angles in degrees, as a turn.
const msQ = (r) => {
  const h = Math.PI / 360;
  const c1 = Math.cos(r[0] * h), s1 = Math.sin(r[0] * h);
  const c2 = Math.cos(r[1] * h), s2 = Math.sin(r[1] * h);
  const c3 = Math.cos(r[2] * h), s3 = Math.sin(r[2] * h);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
};
const msQM = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const msQR = (q, v) => {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + (y * tz - z * ty),
    v[1] + w * ty + (z * tx - x * tz),
    v[2] + w * tz + (x * ty - y * tx),
  ];
};
// A turn, as the three angles the game wants.
const msE = (q) => {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w);
  const m21 = 2 * (x * y + z * w), m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w);
  const m31 = 2 * (x * z - y * w), m32 = 2 * (y * z + x * w), m33 = 1 - 2 * (x * x + y * y);
  const p = Math.asin(Math.max(-1, Math.min(1, m13)));
  if (Math.abs(m13) < 0.9999999) {
    return [
      Math.atan2(-m23, m33) * 180 / Math.PI,
      p * 180 / Math.PI,
      Math.atan2(-m12, m11) * 180 / Math.PI,
    ];
  }
  return [Math.atan2(m32, m22) * 180 / Math.PI, p * 180 / Math.PI, 0];
};
// The size of a mesh, in the way its kind of mesh wants it.
const msSize = (type, s) => {
  if (type === "Box") return { width: s[0], height: s[1], depth: s[2] };
  if (type === "BloxdBlock") return { size: [s[0], s[1], s[2]] };
  return { size: s[0] };
};
const msSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
`;

/**
 * The keyframes of one node: its own place first, then its keys.
 *
 * When the first key is at 0 seconds there is no room for the place of the
 * part before it: the key itself is the first row of the track, so the code
 * shows the same thing the studio shows.
 */
function trackOf(node, scale) {
  const keys = keysOf(node);
  const rows = [];
  const first = keys[0];
  if (!first || first.t > 0) {
    rows.push([0, ...node.pos, ...node.rot, ...node.size, codeOf(first ? first.ease : 'smooth')]);
  }
  for (const key of keys) {
    rows.push([
      r(key.t, 100),
      ...key.pos, ...key.rot, ...key.size,
      codeOf(key.ease),
    ]);
  }
  return rows.map((row) => `[${row.map((v, i) => (i === 0 ? String(v) : num(v, scale))).join(', ')}]`).join(', ');
}

/** The options a mesh entity is made with. */
function optionsOf(node, scale) {
  if (node.type === 'BloxdBlock') {
    return `{ blockName: ${JSON.stringify(node.blockName || 'Stone')}, size: ${list(node.size, scale)} }`;
  }
  if (node.type === 'Person') {
    const textures = node.skin ? `{ head: ${JSON.stringify(node.skin)} }` : null;
    return `{ size: ${num(node.size[0], scale)}, pose: ${JSON.stringify(node.pose || 'standing')}`
      + `${textures ? `, textures: ${textures}` : ''} }`;
  }
  const fields = [
    `width: ${num(node.size[0], scale)}`,
    `height: ${num(node.size[1], scale)}`,
    `depth: ${num(node.size[2], scale)}`,
    `diffuseColor: ${rgb(node.color)}`,
  ];
  if (node.emissive && node.emissive.some((v) => v > 0)) fields.push(`emissiveColor: ${rgb(node.emissive)}`);
  if (node.texture) fields.push(`texture: ${JSON.stringify(node.texture)}`);
  return `{ ${fields.join(', ')} }`;
}

/** The nodes of the model in the order they are built: a group before its parts. */
export function orderedNodes(scene) {
  const out = [];
  const walk = (parent) => {
    for (const node of scene.nodes.filter((n) => n.parent === parent)) {
      out.push(node);
      if (node.kind === 'group') walk(node.id);
    }
  };
  walk(null);
  // Any node whose group was not found still has to be in the list.
  for (const node of scene.nodes) if (!out.includes(node)) out.push(node);
  return out;
}

/** The parts of the model and the groups they are in. */
function buildData(scene, scale) {
  const nodes = [];
  const meshes = [];
  const indexOf = new Map();
  for (const node of orderedNodes(scene)) {
    const index = nodes.length;
    indexOf.set(node.id, index);
    const parent = node.parent && indexOf.has(node.parent) ? indexOf.get(node.parent) : -1;
    nodes.push({ p: parent, k: trackOf(node, scale), node });
    if (node.kind === 'part') {
      meshes.push({ n: index, t: node.type, o: optionsOf(node, scale), node });
    }
  }
  return { nodes, meshes };
}

/** The lines that put every mesh where it belongs at a moment. */
function drawLines(indent = '  ') {
  return [
    `${indent}const w = msWorld[m.n];`,
    `${indent}api.setPosition(m.e, MS_POS[0] + w.pos[0], MS_POS[1] + w.pos[1], MS_POS[2] + w.pos[2]);`,
    `${indent}const rot = msE(w.quat);`,
    `${indent}api.setEntityRotation(m.e, rot[0], rot[1], rot[2]);`,
    `${indent}const s = msSize(m.t, w.size);`,
    `${indent}if (!msSame(s, m.last)) {`,
    `${indent}  api.updateMeshEntity(m.e, m.t, Object.assign({}, m.o, s));`,
    `${indent}  m.last = s;`,
    `${indent}}`,
  ];
}

/**
 * The code of the model.
 *
 * options:
 *   target    'world' (World Code, it keeps moving), 'block' (a code block: the
 *             model appears when it is clicked) or 'function' (World Code with
 *             a function to call)
 *   worldPos  where the model stands in the world
 *   clearance how far in front of a code block the model stands, in blocks
 *   loop      whether the model starts again at the end
 *   duration  how long one run of the model lasts, in seconds
 *   precision how exact the numbers are
 *   name      the name of the function (target 'function')
 */
export function generateCode(scene, options = {}) {
  const opts = {
    target: 'world',
    worldPos: [0, 0, 0],
    clearance: 4,
    loop: true,
    duration: 0,
    precision: 100,
    name: 'msPlay',
    ...options,
  };
  const scale = opts.precision > 0 ? opts.precision : 100;
  const { nodes, meshes } = buildData(scene, scale);
  const seconds = opts.duration > 0 ? opts.duration : Math.max(1, Math.ceil(sceneEnd(scene) * 100) / 100);
  const parts = scene.nodes.filter((n) => n.kind === 'part').length;

  const dataLines = [
    `// The nodes of the model: a group and the parts in it.`,
    `const MS_NODES = [`,
    ...nodes.map((n) => `  { p: ${n.p}, k: [${n.k}] },`),
    `];`,
    `// The meshes of the model: which node each one belongs to.`,
    `const MS_MESHES = [`,
    ...meshes.map((m) => `  { n: ${m.n}, t: ${JSON.stringify(m.t)}, o: ${m.o} },`),
    `];`,
  ];

  if (!nodes.length) {
    return {
      code: '// Bloxd Mesh Studio: the model is empty.\n',
      chars: 40,
      lines: 2,
      parts: 0,
      seconds,
    };
  }

  let head = '';
  let body = '';

  if (opts.target === 'block') {
    // A code block has no tick: the model appears where the player is looking
    // and stays as it is.
    head = [
      `// Bloxd Mesh Studio: ${parts} part${parts === 1 ? '' : 's'}.`,
      `// Click the block: the model appears in front of it and stays there.`,
      `// (A model that moves needs the World Code: press F8 in the world.)`,
      `const msFace = api.getPlayerFacingInfo(myId).dir`,
      `const msClear = ${r(opts.clearance, 100)}`,
      `const MS_POS = [thisPos[0] + msFace[0] * msClear, thisPos[1], thisPos[2] + msFace[2] * msClear]`,
    ].join('\n');
    body = [
      ...dataLines,
      `const msWorld = MS_NODES.map(() => ({ pos: [0, 0, 0], quat: [0, 0, 0, 1], size: [1, 1, 1] }));`,
      `for (let i = 0; i < MS_NODES.length; i++) {`,
      `  const node = MS_NODES[i];`,
      `  const pose = msPose(node.k, 0);`,
      `  const par = node.p >= 0 ? msWorld[node.p] : null;`,
      `  const q = msQ([pose[4], pose[5], pose[6]]);`,
      `  if (!par) {`,
      `    msWorld[i].pos = [pose[1], pose[2], pose[3]];`,
      `    msWorld[i].quat = q;`,
      `    msWorld[i].size = [pose[7], pose[8], pose[9]];`,
      `  } else {`,
      `    const s = par.size;`,
      `    const t = msQR(par.quat, [pose[1] * s[0], pose[2] * s[1], pose[3] * s[2]]);`,
      `    msWorld[i].pos = [par.pos[0] + t[0], par.pos[1] + t[1], par.pos[2] + t[2]];`,
      `    msWorld[i].quat = msQM(par.quat, q);`,
      `    msWorld[i].size = [par.size[0] * pose[7], par.size[1] * pose[8], par.size[2] * pose[9]];`,
      `  }`,
      `}`,
      `for (const m of MS_MESHES) {`,
      `  m.e = api.attemptCreateMeshEntity(m.t, m.o);`,
      `  if (m.e === null) continue;`,
      ...drawLines('  '),
      `}`,
    ].join('\n');
  } else if (opts.target === 'function') {
    const name = /^[A-Za-z_$][\w$]*$/.test(opts.name) ? opts.name : 'msPlay';
    head = [
      `// Bloxd Mesh Studio: ${parts} part${parts === 1 ? '' : 's'}.`,
      `// Paste this in the World Code (F8). ${name}(pos) puts the model`,
      `// somewhere and starts it moving. pos is [x, y, z]: the place the`,
      `// middle of the floor of the model goes.`,
      `// ${name} gives back the model: msStop(model) takes it away again.`,
      `const MS_DUR = ${Math.round(seconds * 1000)}`,
      `const MS_LOOP = ${opts.loop ? 'true' : 'false'}`,
    ].join('\n');
    body = [
      ...dataLines,
      `const msModels = [];`,
      `const ${name} = (pos) => {`,
      `  const model = {`,
      `    nodes: MS_NODES.map((n) => ({ p: n.p, k: n.k })),`,
      `    meshes: MS_MESHES.map((m) => ({ n: m.n, t: m.t, o: m.o, e: null, last: null })),`,
      `    time: 0,`,
      `    pos: pos || [0, 0, 0],`,
      `  };`,
      `  for (const m of model.meshes) m.e = api.attemptCreateMeshEntity(m.t, m.o);`,
      `  msModels.push(model);`,
      `  return model;`,
      `};`,
      `const msStop = (model) => {`,
      `  if (!model) return;`,
      `  for (const m of model.meshes) {`,
      `    if (m.e === null) continue;`,
      `    api.deleteMeshEntity(m.e);`,
      `    m.e = null;`,
      `  }`,
      `  const at = msModels.indexOf(model);`,
      `  if (at >= 0) msModels.splice(at, 1);`,
      `};`,
      `// A world has only one tick. If the world code already has one, both`,
      `// run: the old one first, then this one.`,
      `const msOldTick = typeof tick === 'function' ? tick : null;`,
      `const msStep = (model, ms) => {`,
      `  model.time += ms;`,
      `  if (model.time >= MS_DUR) model.time = MS_LOOP ? model.time % MS_DUR : MS_DUR;`,
      `  const t = model.time / 1000;`,
      `  const MS_POS = model.pos;`,
      `  const msWorld = model.nodes.map(() => ({ pos: [0, 0, 0], quat: [0, 0, 0, 1], size: [1, 1, 1] }));`,
      `  for (let i = 0; i < model.nodes.length; i++) {`,
      `    const node = model.nodes[i];`,
      `    const pose = msPose(node.k, t);`,
      `    const par = node.p >= 0 ? msWorld[node.p] : null;`,
      `    const q = msQ([pose[4], pose[5], pose[6]]);`,
      `    if (!par) {`,
      `      msWorld[i].pos = [pose[1], pose[2], pose[3]];`,
      `      msWorld[i].quat = q;`,
      `      msWorld[i].size = [pose[7], pose[8], pose[9]];`,
      `    } else {`,
      `      const s = par.size;`,
      `      const p = msQR(par.quat, [pose[1] * s[0], pose[2] * s[1], pose[3] * s[2]]);`,
      `      msWorld[i].pos = [par.pos[0] + p[0], par.pos[1] + p[1], par.pos[2] + p[2]];`,
      `      msWorld[i].quat = msQM(par.quat, q);`,
      `      msWorld[i].size = [par.size[0] * pose[7], par.size[1] * pose[8], par.size[2] * pose[9]];`,
      `    }`,
      `  }`,
      `  for (const m of model.meshes) {`,
      `    if (m.e === null) continue;`,
      ...drawLines('    '),
      `  }`,
      `};`,
      `tick = (ms) => {`,
      `  if (msOldTick) msOldTick(ms);`,
      `  for (const model of msModels) msStep(model, ms);`,
      `};`,
    ].join('\n');
  } else {
    const [x, y, z] = opts.worldPos;
    head = [
      `// Bloxd Mesh Studio: ${parts} part${parts === 1 ? '' : 's'}.`,
      `// Paste this in the World Code of your world (press F8).`,
      `// MS_POS is where the model stands: the middle of the floor of the`,
      `// model goes there. MS_DUR is how long one run of the model lasts.`,
      `const MS_POS = [${num(x, scale)}, ${num(y, scale)}, ${num(z, scale)}]`,
      `const MS_DUR = ${Math.round(seconds * 1000)}`,
      `const MS_LOOP = ${opts.loop ? 'true' : 'false'}`,
    ].join('\n');
    body = [
      ...dataLines,
      `const msWorld = MS_NODES.map(() => ({ pos: [0, 0, 0], quat: [0, 0, 0, 1], size: [1, 1, 1] }));`,
      `for (const m of MS_MESHES) m.e = api.attemptCreateMeshEntity(m.t, m.o);`,
      `// A world has only one tick. If the world code already has one, both`,
      `// run: the old one first, then this one.`,
      `const msOldTick = typeof tick === 'function' ? tick : null;`,
      `let msTime = 0;`,
      `tick = (ms) => {`,
      `  if (msOldTick) msOldTick(ms);`,
      `  msTime += ms;`,
      `  if (msTime >= MS_DUR) msTime = MS_LOOP ? msTime % MS_DUR : MS_DUR;`,
      `  const t = msTime / 1000;`,
      `  for (let i = 0; i < MS_NODES.length; i++) {`,
      `    const node = MS_NODES[i];`,
      `    const pose = msPose(node.k, t);`,
      `    const par = node.p >= 0 ? msWorld[node.p] : null;`,
      `    const q = msQ([pose[4], pose[5], pose[6]]);`,
      `    if (!par) {`,
      `      msWorld[i].pos = [pose[1], pose[2], pose[3]];`,
      `      msWorld[i].quat = q;`,
      `      msWorld[i].size = [pose[7], pose[8], pose[9]];`,
      `    } else {`,
      `      const s = par.size;`,
      `      const p = msQR(par.quat, [pose[1] * s[0], pose[2] * s[1], pose[3] * s[2]]);`,
      `      msWorld[i].pos = [par.pos[0] + p[0], par.pos[1] + p[1], par.pos[2] + p[2]];`,
      `      msWorld[i].quat = msQM(par.quat, q);`,
      `      msWorld[i].size = [par.size[0] * pose[7], par.size[1] * pose[8], par.size[2] * pose[9]];`,
      `    }`,
      `  }`,
      `  for (const m of MS_MESHES) {`,
      `    if (m.e === null) continue;`,
      ...drawLines('    '),
      `  }`,
      `};`,
    ].join('\n');
  }
  // The World Code goes into a world that may have other code in it, so it is
  // put in a block of its own: the names inside cannot clash with the names
  // of the rest of the world code.
  const code = opts.target === 'world'
    ? ['{', head, RUNTIME, body, '}'].join('\n\n')
    : [head, RUNTIME, body].join('\n\n');
  return {
    code,
    chars: code.length,
    lines: code.split('\n').length,
    parts,
    meshes: meshes.length,
    seconds,
  };
}

/** The last moment of the model. */
function sceneEnd(scene) {
  let end = 0;
  for (const node of scene.nodes) {
    for (const key of node.keys || []) end = Math.max(end, key.t);
  }
  return end;
}
