// Builds the block textures the studio shows in the 3D view.
//
// The pictures come from the default Bloxd texture pack (Bloxdy/texture-packs).
// They are cut into one atlas, so the browser loads one picture instead of
// hundreds, and a small JSON says where each block's faces are in it.
//
//   node tools/build-atlas.mjs --textures /path/to/texture-packs/default/textures
//
// The result (assets/atlas.png and assets/blocks.json) is kept in the repository,
// so this only has to be run again when the pack changes.

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const HERE = resolve(new URL('..', import.meta.url).pathname);
const texturesDir = resolve(argOf('textures', join(HERE, 'vendor', 'texture-pack')));
const outDir = resolve(argOf('out', join(HERE, 'assets')));
const TILE = 16; // every block texture is drawn in a 16 by 16 square
const COLS = 32;

/** "Maple Wood Planks" -> "maple_wood_planks" */
const snake = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/**
 * The names a block's picture can have, best first. The game calls a picture by
 * its own name, which is not always the name of the block with the spaces taken
 * out ("Maple Log" is drawn by "log_maple"), so every block gets a few tries.
 */
function candidates(name) {
  const s = snake(name);
  const out = [s];
  const add = (v) => v && !out.includes(v) && out.push(v);
  let m;
  if ((m = /^Block of (.+)$/i.exec(name))) {
    add(`${snake(m[1])}_block`);
    add(snake(m[1]));
  }
  if ((m = /^(.+) Log$/i.exec(name))) add(`log_${snake(m[1])}`);
  if ((m = /^(.+) Wood Planks$/i.exec(name))) add(`planks_${snake(m[1])}`);
  if ((m = /^(.+) Leaves$/i.exec(name))) add(`leaves_${snake(m[1])}`);
  if ((m = /^(.+) (Wool)$/i.exec(name))) {
    add(`wool_colored_${snake(m[1])}`);
    add(`${snake(m[1])}_wool`);
  }
  if ((m = /^(.+) Glass$/i.exec(name))) add(`glass_${snake(m[1])}`);
  if ((m = /^(.+) Baked Clay$/i.exec(name))) add(`baked_clay_${snake(m[1])}`);
  if ((m = /^(.+) Concrete$/i.exec(name))) add(`${snake(m[1])}_concrete`);
  if ((m = /^(.+) Stone Bricks$/i.exec(name))) add(`stone_bricks_${snake(m[1])}`);
  if ((m = /^(.+) (Sandstone|Quartz)$/i.exec(name))) add(`${snake(name)}`);
  if (name === 'Grass Block') {
    add('grass_block_side');
    add('grass_top');
    add('dirt');
  }
  if (name === 'Grass Block Top') {
    add('grass_top');
    add('dirt');
  }
  if (name === 'Stone Bricks') {
    add('stone_bricks');
    add('stone');
  }
  if (name === 'Diorite' || name === 'Smooth Diorite') {
    add('stone_diorite');
    add('stone_diorite_smooth');
  }
  if (name === 'Andesite' || name === 'Smooth Andesite') {
    add('stone_andesite');
    add('stone_andesite_smooth');
  }
  if (name === 'Granite' || name === 'Smooth Granite') {
    add('stone_granite');
    add('stone_granite_smooth');
  }
  if (name === 'Sandstone') add('sandstone_top');
  if (name === 'Smooth Stone') add('stone');
  if (name === 'Diamond Block') add('diamond_block');
  if (name === 'Gold Block') add('gold_block');
  if (name === 'Iron Block') add('iron_block');
  if (name === 'Emerald Block') add('emerald_block');
  if (name === 'Block of Quartz') add('quartz_block');
  if (name === 'Block of Lapis Lazuli') add('lapis_block');
  if (name === 'Block of Coal') add('coal_block');
  return out;
}

const files = new Set(readdirSync(texturesDir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));

const blockNames = readFileSync(join(HERE, 'assets', 'blocks.txt'), 'utf8')
  .split('\n').map((l) => l.trim()).filter(Boolean);

// Which picture each block is drawn by. A block can have different pictures for
// its sides, its top and its bottom; a missing one falls back to the side.
const blocks = {};
const used = new Map(); // picture name -> tile number
const missing = [];

for (const name of blockNames) {
  const names = candidates(name);
  const found = names.find((n) => files.has(n));
  if (!found) {
    missing.push(name);
    continue;
  }
  const side = found;
  const top = names.find((n) => n !== side && files.has(n) && /top/i.test(n)) || side;
  const bottom = names.find((n) => n !== side && files.has(n) && /bottom/i.test(n)) || side;
  blocks[name] = { s: side, t: top, b: bottom };
  for (const n of new Set([side, top, bottom])) {
    if (!used.has(n)) used.set(n, used.size);
  }
}

// Lay the pictures out in a grid, then draw them all on one picture.
const tiles = [...used.keys()];
const rows = Math.ceil(tiles.length / COLS);
const width = COLS * TILE;
const height = Math.max(1, rows) * TILE;

const textures = {};
for (const [name, index] of used) {
  const x = (index % COLS) * TILE;
  const y = Math.floor(index / COLS) * TILE;
  textures[name] = [x, y];
}

mkdirSync(outDir, { recursive: true });
const base = sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });

const composites = [];
for (const [name, [x, y]] of Object.entries(textures)) {
  const png = join(texturesDir, `${name}.png`);
  const buf = await sharp(png)
    .resize(TILE, TILE, { fit: 'fill', kernel: 'nearest' })
    .ensureAlpha()
    .raw()
    .toBuffer();
  composites.push({ input: buf, raw: { width: TILE, height: TILE, channels: 4 }, left: x, top: y });
}

await base.composite(composites).png({ compressionLevel: 9 }).toFile(join(outDir, 'atlas.png'));

writeFileSync(join(outDir, 'blocks.json'), `${JSON.stringify({
  atlas: 'atlas.png',
  tile: TILE,
  width,
  height,
  textures,
  blocks,
}, null, 0)}\n`);

console.log(`${tiles.length} pictures in one ${width}x${height} atlas, ${Object.keys(blocks).length} blocks`);
if (missing.length) console.log(`no picture for ${missing.length} blocks (they are shown as plain colour)`);
