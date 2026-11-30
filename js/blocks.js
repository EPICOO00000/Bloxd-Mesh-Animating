// The blocks of Bloxd: the names you can pick in the Add panel and the pictures
// they are drawn with.
//
// The names are the ones the game knows (the list comes from the Bloxd API
// documentation). The pictures come from the default texture pack of the game,
// cut into one atlas by tools/build-atlas.mjs. A block with no picture is shown
// in a plain colour instead.

let names = [];
let faces = {};
let textures = {};
let atlas = null;

/** Reads the list of blocks and the atlas. */
export async function loadBlocks(base = 'assets') {
  const [listText, json] = await Promise.all([
    fetch(`${base}/blocks.txt`).then((r) => (r.ok ? r.text() : '')),
    fetch(`${base}/blocks.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  names = listText.split('\n').map((l) => l.trim()).filter(Boolean);
  if (json) {
    faces = json.blocks || {};
    textures = json.textures || {};
    atlas = json;
  }
  return atlas;
}

/** Every name of a block, in order. */
export const blockNames = () => names;

/** The pictures of a block: its sides, its top and its bottom. */
export const facesOf = (name) => faces[name] || null;

/** The atlas: where it is, how big it is and where each picture is in it. */
export const atlasInfo = () => atlas;

/** The blocks whose name has the words in it. */
export function searchBlocks(words, limit = 200) {
  const q = String(words || '').trim().toLowerCase();
  if (!q) return names.slice(0, limit);
  const words_ = q.split(/\s+/);
  const found = [];
  for (const name of names) {
    const lower = name.toLowerCase();
    if (words_.every((w) => lower.includes(w))) {
      found.push(name);
      if (found.length >= limit) break;
    }
  }
  return found;
}

/** Where the picture of a block is in the atlas, or null when it has none. */
export function swatchOf(name) {
  if (!atlas) return null;
  const faces = facesOf(name);
  if (!faces) return null;
  const rect = textures[faces.t] || textures[faces.s] || textures[faces.b];
  if (!rect) return null;
  return { x: rect[0], y: rect[1], tile: atlas.tile, width: atlas.width, height: atlas.height, file: atlas.atlas };
}

/**
 * The style of a little picture of a block. A block with no picture gets a
 * plain colour of its own.
 */
export function swatchStyle(name, size = 16) {
  const at = swatchOf(name);
  if (!at) {
    const c = colourOf(name);
    return { background: `rgb(${c[0]}, ${c[1]}, ${c[2]})`, width: `${size}px`, height: `${size}px` };
  }
  const scale = size / at.tile;
  return {
    backgroundImage: `url(assets/${at.file})`,
    backgroundSize: `${at.width * scale}px ${at.height * scale}px`,
    backgroundPosition: `-${at.x * scale}px -${at.y * scale}px`,
    width: `${size}px`,
    height: `${size}px`,
    imageRendering: 'pixelated',
  };
}

/** A colour for a block that has no picture, so it still looks like something. */
export function colourOf(name) {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum = (sum * 31 + name.charCodeAt(i)) >>> 0;
  const hue = sum % 360;
  return hsl(hue, 0.35, 0.55);
}

function hsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const seg = Math.floor(h / 60) % 6;
  const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][seg];
  return rgb.map((v) => Math.round((v + m) * 255));
}
