// The code the studio exports has to move the model exactly as the studio
// shows it. This test writes the code, runs it the way the game does (with a
// fake api that remembers what was asked of it) and compares every place with
// the place the studio works out on its own.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { generateCode } from '../js/codegen.js';
import { worldPose } from '../js/motion.js';
import { makeGroup, makePart, newScene } from '../js/scene.js';

const near = (a, b, what, tol = 1e-6) => {
  assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b}`);
};
const near3 = (a, b, what, tol = 1e-6) => {
  assert.equal(a.length, b.length, `${what}: lengths differ`);
  a.forEach((v, i) => near(v, b[i], `${what}[${i}]`, tol));
};

/** Runs the exported code with a fake api and gives back what it did. */
function runCode(code, { worldPos = [0, 0, 0], steps = 40, ms = 50 } = {}) {
  const log = [];
  let nextId = 1;
  const api = {
    attemptCreateMeshEntity: (type, opts) => {
      const id = `e${nextId}`;
      nextId += 1;
      log.push({ what: 'make', id, type, opts });
      return id;
    },
    setPosition: (id, x, y, z) => {
      const p = Array.isArray(x) ? x : [x, y, z];
      log.push({ what: 'move', id, p });
    },
    setEntityRotation: (id, x, y, z) => {
      log.push({ what: 'turn', id, r: [x, y, z] });
    },
    updateMeshEntity: (id, type, opts) => {
      log.push({ what: 'size', id, opts });
    },
    getPlayerFacingInfo: () => ({ dir: [0, 0, 1] }),
  };
  const sandbox = { api, myId: 'p1', thisPos: [10, 64, 10], Math, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  for (let i = 0; i < steps; i += 1) sandbox.tick(ms);
  return { log, sandbox };
}

/** A model with a group that turns and a part inside it that moves. */
function sampleScene() {
  const scene = newScene('Test');
  const group = makeGroup({ name: 'Arm', pos: [1, 2, 3], rot: [0, 90, 0], size: [2, 2, 2] });
  scene.nodes.push(group);
  const part = makePart('Box', {
    name: 'Blade',
    parent: group.id,
    pos: [0, 1, 0],
    rot: [10, 0, 20],
    size: [0.5, 2, 0.25],
    color: [10, 20, 30],
    keys: [
      { t: 0.5, pos: [0, 3, 0], rot: [10, 0, 60], size: [0.5, 2, 0.25], ease: 'smooth' },
      { t: 1.5, pos: [0, 1, 0], rot: [10, 0, 0], size: [1, 1, 1], ease: 'out' },
    ],
  });
  scene.nodes.push(part);
  const other = makePart('BloxdBlock', {
    name: 'Stone',
    pos: [-2, 0, 0],
    rot: [0, 45, 0],
    size: [1, 1, 1],
    blockName: 'Stone',
    keys: [{ t: 1, pos: [-2, 0, 0], rot: [0, 90, 0], size: [1, 1, 1], ease: 'linear' }],
  });
  scene.nodes.push(other);
  return { scene, group, part, other };
}

test('the exported code puts every part where the studio puts it', () => {
  const { scene, part, other } = sampleScene();
  const worldPos = [100, 64, -50];
  const result = generateCode(scene, { target: 'world', worldPos, loop: true, duration: 10 });

  for (const t of [0.05, 0.25, 0.5, 1, 1.5, 2]) {
    const { log } = runCode(result.code, { worldPos, steps: Math.round(t / 0.05) });
    const last = new Map();
    for (const entry of log) {
      if (entry.what === 'move') last.set(entry.id, entry.p);
    }
    assert.equal(last.size, 2, 'both parts should be moved');
    for (const node of [part, other]) {
      const pose = worldPose(scene, node, t);
      const p = pose.pos.map((v, i) => v + worldPos[i]);
      const found = [...last.values()].find((v) => Math.abs(v[0] - p[0]) < 1e-4 && Math.abs(v[1] - p[1]) < 1e-4);
      assert.ok(found, `no mesh near ${p} at ${t}s`);
    }
  }
});

test('the exported code and the studio agree at every moment of the show', () => {
  const { scene, part } = sampleScene();
  const worldPos = [0, 0, 0];
  const result = generateCode(scene, { target: 'world', worldPos, duration: 10 });
  const { log, sandbox } = runCode(result.code, { worldPos, steps: 0 });

  // The id of the mesh of the part: the parts are made in the order of the list.
  const id = log.find((e) => e.what === 'make').id;
  const partIndex = scene.nodes.indexOf(part);

  let time = 0;
  for (let step = 0; step < 40; step += 1) {
    sandbox.tick(50);
    time += 0.05;
    const moved = [...log].reverse().find((e) => e.what === 'move' && e.id === id);
    const turned = [...log].reverse().find((e) => e.what === 'turn' && e.id === id);
    const pose = worldPose(scene, part, time);
    near3(moved.p, pose.pos, `place at ${time}s`, 1e-4);
    near3(turned.r, pose.rot, `turn at ${time}s`, 1e-4);
    assert.ok(partIndex >= 0);
  }
});

test('a code block puts the model in front of the block', () => {
  const { scene, part } = sampleScene();
  const result = generateCode(scene, { target: 'block', clearance: 4, duration: 10 });
  const { log } = runCode(result.code, { steps: 0 });
  const moved = log.find((e) => e.what === 'move');
  // thisPos is [10, 64, 10] and the fake player looks along +Z.
  const pose = worldPose(scene, part, 0);
  near3(moved.p, [10 + pose.pos[0], 64 + pose.pos[1], 14 + pose.pos[2]], 'place', 1e-6);
});

test('the code fits in a code block', () => {
  const { scene } = sampleScene();
  const result = generateCode(scene, { target: 'block', duration: 10 });
  assert.ok(result.chars <= 16000, `the code is ${result.chars} characters long`);
  assert.ok(result.lines <= 500, `the code is ${result.lines} lines long`);
});
