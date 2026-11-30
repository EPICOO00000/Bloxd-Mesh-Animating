// Checks on the studio before it is put out: the files parse, the page asks
// for files that are there, the blocks and their pictures line up, and the
// code the studio writes runs.
//
// Run it with: node tools/check.mjs

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const notes = [];

const say = (ok, text, detail = '') => {
  console.log(`${ok ? ' ok ' : 'FAIL'}  ${text}${detail ? `  ${detail}` : ''}`);
  if (!ok) problems.push(text);
};

// ------------------------------------------------------------ the files parse

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith('.js') || name.endsWith('.mjs')) files.push(path);
  }
};
walk(join(root, 'js'));
walk(join(root, 'tools'));
walk(join(root, 'tests'));

for (const path of files) {
  const rel = path.slice(root.length + 1);
  try {
    execFileSync(process.execPath, ['--check', path], { stdio: 'pipe' });
    say(true, rel, 'parses');
  } catch (err) {
    say(false, rel, String(err.stderr || err).split('\n').slice(0, 3).join(' '));
  }
}

// -------------------------------------------------- the page asks for what is there

const html = readFileSync(join(root, 'index.html'), 'utf8');
const wanted = [
  ...[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]),
];
for (const ref of wanted) {
  if (/^(https?:|data:|#|mailto:)/.test(ref)) continue;
  const path = join(root, ref.split('?')[0].split('#')[0]);
  let there = true;
  try { statSync(path); } catch { there = false; }
  say(there, `the page can find ${ref}`);
}

// --------------------------------------------------------- the blocks and the atlas

const names = readFileSync(join(root, 'assets/blocks.txt'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const atlas = JSON.parse(readFileSync(join(root, 'assets/blocks.json'), 'utf8'));
say(names.length > 1000, 'the list of blocks is there', `${names.length} names`);
say(new Set(names).size === names.length, 'every block name is there once');
say(Object.keys(atlas.textures).length > 0, 'the atlas has pictures', `${Object.keys(atlas.textures).length} pictures`);
say(Object.keys(atlas.blocks).length > 0, 'the atlas knows its blocks', `${Object.keys(atlas.blocks).length} blocks`);

let withoutPicture = 0;
for (const [name, faces] of Object.entries(atlas.blocks)) {
  if (!atlas.textures[faces.s] || !atlas.textures[faces.t] || !atlas.textures[faces.b]) withoutPicture += 1;
}
say(withoutPicture === 0, 'every block in the atlas has all its pictures', `${withoutPicture} without`);

// ------------------------------------------------------------ the code runs

const { generateCode } = await import('../js/codegen.js');
const { makePart, newScene } = await import('../js/scene.js');

const scene = newScene('Check');
const part = makePart('Box', {
  name: 'Box',
  pos: [0, 0.5, 0],
  keys: [{ t: 1, pos: [2, 1, 0], rot: [0, 90, 0], size: [1, 1, 1], ease: 'smooth' }],
});
scene.nodes.push(part);

for (const target of ['world', 'block', 'function']) {
  const result = generateCode(scene, { target, duration: 5 });
  say(result.chars <= 16000, `the ${target} code fits in a code block`, `${result.chars} characters`);
  say(result.lines <= 500, `the ${target} code is not too long`, `${result.lines} lines`);
  try {
    execFileSync(process.execPath, ['--check', '-'], {
      input: result.code,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    say(true, `the ${target} code is good JavaScript`);
  } catch (err) {
    say(false, `the ${target} code is good JavaScript`, String(err.stderr || err).split('\n').slice(0, 3).join(' '));
  }
}

// ------------------------------------------------------------- the presents

const { EXAMPLES, PRESENT_FORMATS } = await import('../js/presents.js');
const { toJSON } = await import('../js/scene.js');

for (const example of EXAMPLES) {
  const scene = example.build();
  const parts = scene.nodes.filter((n) => n.kind === 'part');
  // Every present is six boxes; all of them together are more.
  const wanted = example.name === 'All the presents' ? PRESENT_FORMATS.length * 6 : 6;
  say(parts.length === wanted, `${example.name} is made of ${wanted} boxes`, `${parts.length}`);
  const result = generateCode(scene, { target: 'world', duration: 1 });
  say(result.chars <= 16000, `${example.name} fits in a code block`, `${result.chars} characters`);
}

// The files of the presents are the same as the ones the studio builds.
const folder = join(root, 'models', 'presents');
const fileName = (name) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`;
let allThere = true;
for (const example of EXAMPLES) {
  const path = join(folder, fileName(example.name));
  let same = false;
  try {
    const written = readFileSync(path, 'utf8');
    same = written.trim() === JSON.stringify(toJSON(example.build()), null, 2);
  } catch {
    same = false;
  }
  if (!same) allThere = false;
  say(same, `the file of ${example.name} is up to date`);
}
say(PRESENT_FORMATS.length === 7, 'there are seven presents', `${PRESENT_FORMATS.length}`);
say(allThere, 'the files of the presents are up to date');

// ------------------------------------------------------------------- the end

console.log('');
if (problems.length) {
  console.log(`${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exit(1);
}
console.log('Everything is in order.');
for (const note of notes) console.log(`  ${note}`);
