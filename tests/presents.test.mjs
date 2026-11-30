// The Christmas presents: the size that was asked for, the colours, and the
// code they make.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

import { generateCode } from '../js/codegen.js';
import { EXAMPLES, PRESENT_FORMATS, buildPresent, buildPresentSet, presentParts } from '../js/presents.js';
import { fromJSON } from '../js/scene.js';

/** The parts of a present, without the group around them. */
const partsOf = (scene) => scene.nodes.filter((n) => n.kind === 'part');

/** The lowest and highest point of a part, and its width and depth. */
function boxOf(node) {
  return {
    low: node.pos[1] - node.size[1] / 2,
    high: node.pos[1] + node.size[1] / 2,
    wide: node.size[0],
    deep: node.size[2],
  };
}

test('every present is made of six boxes', () => {
  for (const format of PRESENT_FORMATS) {
    const scene = buildPresent(format);
    const parts = partsOf(scene);
    assert.equal(parts.length, 6, `${format.name} should have six parts`);
    assert.equal(scene.nodes.filter((n) => n.kind === 'group').length, 1);
  }
});

test('a present is the size that was asked for', () => {
  for (const format of PRESENT_FORMATS) {
    const parts = partsOf(buildPresent(format));
    const boxes = parts.map(boxOf);
    // The lid is as wide as the base, and the bow reaches the top.
    const wide = Math.max(...boxes.map((b) => b.wide));
    const deep = Math.max(...boxes.map((b) => b.deep));
    const high = Math.max(...boxes.map((b) => b.high));
    const low = Math.min(...boxes.map((b) => b.low));
    assert.ok(Math.abs(wide - format.w) < 1e-9, `${format.name} should be ${format.w} wide`);
    assert.ok(Math.abs(deep - format.d) < 1e-9, `${format.name} should be ${format.d} deep`);
    assert.ok(Math.abs(high - format.h) < 1e-9, `${format.name} should be ${format.h} high`);
    // It stands on the floor.
    assert.ok(Math.abs(low) < 1e-9, `${format.name} should stand on the floor`);
  }
});

test('the seven formats are the ones that were asked for', () => {
  const sizes = PRESENT_FORMATS.map((f) => [f.w, f.d, f.h]);
  assert.deepEqual(sizes, [
    [0.5, 0.5, 0.5],
    [0.75, 0.75, 1.25],
    [0.9, 0.9, 0.9],
    [3, 3, 3],
    [4, 4, 4],
    [5, 5, 7],
    [6, 6, 6],
  ]);
});

test('every present has a colour of its own', () => {
  const colours = PRESENT_FORMATS.map((f) => f.colour.join(','));
  assert.equal(new Set(colours).size, PRESENT_FORMATS.length, 'the colours must all be different');
  // The box of a present is in the colour of its format.
  for (const format of PRESENT_FORMATS) {
    const box = partsOf(buildPresent(format)).find((n) => n.name === 'Box');
    assert.deepEqual(box.color, format.colour);
  }
});

test('nothing about a present is animated', () => {
  for (const format of PRESENT_FORMATS) {
    for (const node of buildPresent(format).nodes) {
      assert.equal(node.keys.length, 0, `${format.name} should not move`);
    }
  }
});

test('the ribbons and the bow are in colours of their own', () => {
  const parts = presentParts(PRESENT_FORMATS[3]);
  const box = parts.find((p) => p.name === 'Box');
  const lid = parts.find((p) => p.name === 'Lid');
  const ribbons = parts.filter((p) => p.name.startsWith('Ribbon'));
  const bows = parts.filter((p) => p.name.startsWith('Bow'));
  assert.equal(ribbons.length, 2);
  assert.equal(bows.length, 2);
  assert.notDeepEqual(lid.colour, box.colour, 'the lid should be a shade of its own');
  assert.notDeepEqual(ribbons[0].colour, box.colour, 'a ribbon should not be the colour of the box');
  assert.deepEqual(ribbons[0].colour, ribbons[1].colour);
  assert.deepEqual(bows[0].colour, bows[1].colour);
});

test('all the presents stand side by side, without touching', () => {
  const scene = buildPresentSet();
  const groups = scene.nodes.filter((n) => n.kind === 'group');
  assert.equal(groups.length, PRESENT_FORMATS.length);
  for (let i = 1; i < groups.length; i += 1) {
    const before = groups[i - 1];
    const here = groups[i];
    const endOfBefore = before.pos[0] + before.size[0] / 2 + PRESENT_FORMATS[i - 1].w / 2;
    const startOfHere = here.pos[0] - PRESENT_FORMATS[i].w / 2;
    assert.ok(startOfHere > endOfBefore, 'the presents must not touch');
  }
});

test('the code of a present makes the six boxes of that present', () => {
  for (const format of PRESENT_FORMATS) {
    const code = generateCode(buildPresent(format), { target: 'world', duration: 1 }).code;
    const made = [];
    const api = {
      attemptCreateMeshEntity: (type, opts) => {
        made.push({ type, opts });
        return `e${made.length}`;
      },
      setPosition: () => {},
      setEntityRotation: () => {},
      updateMeshEntity: () => {},
      getPlayerFacingInfo: () => ({ dir: [0, 0, 1] }),
    };
    const sandbox = { api, myId: 'p1', thisPos: [0, 64, 0], Math, console };
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    assert.equal(made.length, 6, `${format.name} should make six meshes`);
    assert.ok(made.every((m) => m.type === 'Box'));
    // The colours of the game are the colours of the studio.
    // (The colours come out of the sandbox, so they are compared as text.)
    const wanted = presentParts(format);
    assert.equal(
      made.map((m) => m.opts.diffuseColor.join()).join('|'),
      wanted.map((p) => p.colour.join()).join('|'),
      `${format.name} should keep its colours`,
    );
    // The size of the box is the size that was asked for.
    const box = wanted.find((p) => p.name === 'Box');
    const madeBox = made.find((m) => m.opts.diffuseColor.join() === wanted[0].colour.join());
    assert.ok(madeBox);
    assert.ok(Math.abs(madeBox.opts.width - box.size[0]) < 1e-6);
  }
});

test('the code of every present fits in a code block', () => {
  for (const format of PRESENT_FORMATS) {
    const result = generateCode(buildPresent(format), { target: 'block' });
    assert.ok(result.chars <= 16000, `${format.name} is too long`);
    assert.ok(result.lines <= 500);
  }
  const all = generateCode(buildPresentSet(), { target: 'world' });
  assert.ok(all.chars <= 16000, 'all the presents together are too long');
});

test('the studio has an example for every present', () => {
  assert.equal(EXAMPLES.length, PRESENT_FORMATS.length + 1);
  for (const format of PRESENT_FORMATS) {
    const example = EXAMPLES.find((e) => e.name === format.name);
    assert.ok(example, `${format.name} should be an example`);
    const scene = example.build();
    assert.equal(partsOf(scene).length, 6);
  }
});

test('a present is always the same model', () => {
  for (const format of PRESENT_FORMATS) {
    const one = buildPresent(format);
    const two = buildPresent(format);
    // The names inside a present do not change from one build to the next,
    // so the file of a present is always the model the studio builds.
    assert.deepEqual(one.nodes.map((n) => n.id), two.nodes.map((n) => n.id));
    const ids = one.nodes.map((n) => n.id);
    assert.equal(new Set(ids).size, ids.length, 'the names inside must all be different');
  }
});

test('the file of a present is the model the studio builds', () => {
  const root = new URL('../', import.meta.url);
  for (const format of PRESENT_FORMATS) {
    const name = `${format.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`;
    const text = readFileSync(new URL(`models/presents/${name}`, root), 'utf8');
    const fromFile = fromJSON(JSON.parse(text));
    const built = buildPresent(format);
    assert.deepEqual(fromFile.nodes.map((n) => n.id), built.nodes.map((n) => n.id));
    assert.deepEqual(fromFile.nodes.map((n) => n.name), built.nodes.map((n) => n.name));
  }
});
