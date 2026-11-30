// More about the exported code: the shapes it must have, and the corners of
// the keyframe system that are easy to get wrong.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { generateCode } from '../js/codegen.js';
import { MAX_KEYS, localPose } from '../js/motion.js';
import { makePart, newScene } from '../js/scene.js';

/** A model with one part that has a key at the very first moment. */
function keyAtZeroScene() {
  const scene = newScene('At zero');
  const part = makePart('Box', {
    name: 'Box',
    pos: [5, 5, 5],
    size: [1, 1, 1],
    keys: [
      { t: 0, pos: [0, 2, 0], rot: [0, 90, 0], size: [1, 1, 1], ease: 'smooth' },
      { t: 1, pos: [4, 2, 0], rot: [0, 0, 0], size: [1, 1, 1], ease: 'linear' },
    ],
  });
  scene.nodes.push(part);
  return { scene, part };
}

/** Runs the exported code with a fake api and gives back what it did. */
function runCode(code, { steps = 1, ms = 50 } = {}) {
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
      log.push({ what: 'move', id, p: Array.isArray(x) ? x : [x, y, z] });
    },
    setEntityRotation: (id, x, y, z) => log.push({ what: 'turn', id, r: [x, y, z] }),
    updateMeshEntity: (id, type, opts) => log.push({ what: 'size', id, opts }),
    getPlayerFacingInfo: () => ({ dir: [0, 0, 1] }),
  };
  const sandbox = { api, myId: 'p1', thisPos: [10, 64, 10], Math, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  for (let i = 0; i < steps; i += 1) sandbox.tick(ms);
  return { log, sandbox };
}

test('a key at the first moment is the one that is used', () => {
  const { scene, part } = keyAtZeroScene();
  // The studio puts the part where the key says, not where it was before.
  const pose = localPose(part, 0);
  assert.deepEqual(pose.pos, [0, 2, 0]);
  assert.deepEqual(pose.rot, [0, 90, 0]);

  // And the exported code does the same.
  const result = generateCode(scene, { target: 'world', duration: 4 });
  const { log } = runCode(result.code, { steps: 1, ms: 0 });
  const moved = log.find((e) => e.what === 'move');
  const turned = log.find((e) => e.what === 'turn');
  assert.ok(Math.abs(moved.p[1] - 2) < 1e-6, `the part is at ${moved.p[1]}, not 2`);
  assert.ok(Math.abs(moved.p[0]) < 1e-6, `the part is at ${moved.p[0]}, not 0`);
  assert.ok(Math.abs(turned.r[1] - 90) < 1e-6, `the part is turned ${turned.r[1]}, not 90`);
});

test('the code of a function does not say the same name twice', () => {
  const { scene } = keyAtZeroScene();
  for (const target of ['world', 'block', 'function']) {
    const result = generateCode(scene, { target, duration: 4 });
    // The names the code uses have to be there once and once only.
    const names = [...result.code.matchAll(/^(?:const|let|function)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
    const twice = names.filter((n, i) => names.indexOf(n) !== i);
    assert.deepEqual(twice, [], `the name is used twice in the ${target} code`);
    // And the code has to run without a complaint.
    const sandbox = {
      api: {
        attemptCreateMeshEntity: () => 'e1',
        setPosition: () => {},
        setEntityRotation: () => {},
        updateMeshEntity: () => {},
        getPlayerFacingInfo: () => ({ dir: [0, 0, 1] }),
      },
      myId: 'p1',
      thisPos: [0, 64, 0],
      Math,
      console,
    };
    vm.createContext(sandbox);
    assert.doesNotThrow(() => vm.runInContext(result.code, sandbox), `the ${target} code does not run`);
  }
});

test('the place of a mesh is set with three numbers', () => {
  const { scene } = keyAtZeroScene();
  const result = generateCode(scene, { target: 'world', duration: 4 });
  const calls = [...result.code.matchAll(/api\.setPosition\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(calls.length, 'the code should move the meshes');
  for (const call of calls) {
    const args = call.split(',').map((a) => a.trim());
    assert.equal(args.length, 4, `setPosition should have an id and three numbers: ${call}`);
    assert.ok(!args[1].startsWith('['), 'the place should not be an array');
  }
});

test('a part may have twelve keys', () => {
  assert.equal(MAX_KEYS, 12);
});

test('the function code can take the model away again', () => {
  const { scene } = keyAtZeroScene();
  const result = generateCode(scene, { target: 'function', duration: 4 });
  const deleted = [];
  const sandbox = {
    api: {
      attemptCreateMeshEntity: () => 'e1',
      setPosition: () => {},
      setEntityRotation: () => {},
      updateMeshEntity: () => {},
      deleteMeshEntity: (id) => deleted.push(id),
      getPlayerFacingInfo: () => ({ dir: [0, 0, 1] }),
    },
    myId: 'p1',
    thisPos: [0, 64, 0],
    Math,
    console,
  };
  vm.createContext(sandbox);
  // The names in the code are not on the outside, so the code is asked to
  // call them itself.
  vm.runInContext(`${result.code}\n;msStop(msPlay([1, 2, 3]));`, sandbox);
  assert.deepEqual(deleted, ['e1'], 'the mesh should be taken away');
});

test('the World Code stands on its own', () => {
  const { scene } = keyAtZeroScene();
  const result = generateCode(scene, { target: 'world', duration: 4 });
  // The World Code of a world may have other code in it, so the model keeps
  // its names to itself.
  assert.ok(result.code.trimStart().startsWith('{'), 'the world code should be in a block of its own');
  assert.ok(result.code.trimEnd().endsWith('}'), 'the world code should be in a block of its own');
});

test('the World Code keeps the tick the world already has', () => {
  const { scene } = keyAtZeroScene();
  const result = generateCode(scene, { target: 'world', duration: 4 });
  let called = 0;
  const sandbox = {
    api: {
      attemptCreateMeshEntity: () => 'e1',
      setPosition: () => {},
      setEntityRotation: () => {},
      updateMeshEntity: () => {},
      getPlayerFacingInfo: () => ({ dir: [0, 0, 1] }),
    },
    myId: 'p1',
    thisPos: [0, 64, 0],
    Math,
    console,
    // The world already had a tick of its own.
    tick: () => { called += 1; },
  };
  vm.createContext(sandbox);
  vm.runInContext(result.code, sandbox);
  sandbox.tick(50);
  assert.equal(called, 1, 'the tick of the world should still run');
});
