// Christmas presents: a gift box in seven sizes, each in a colour of its own.
//
// A present is made of six boxes: the box itself, the lid that sits on top of
// it, two ribbons that cross it, and the two halves of the bow. Nothing is
// animated: every part is where it is.
//
// The sizes are the ones a present is asked for: the size of the base, and
// how high it is. A present stands on the floor, so its lowest part is at
// y = 0 and the middle of it is the middle of the floor.

import { makeGroup, makePart, newScene } from './scene.js';

/** The colour of the ribbons, and of the bow. */
const RIBBON = [248, 244, 226];
const BOW = [222, 178, 60];

/**
 * The seven formats, smallest first.
 *
 * `w` and `d` are the size of the base, `h` is how high it stands. Each one
 * has a colour of its own, so the presents can be told apart.
 */
export const PRESENT_FORMATS = [
  { name: 'Present 0.5', slug: 'present-0-5', w: 0.5, d: 0.5, h: 0.5, colour: [200, 46, 46] },
  { name: 'Present 0.75 × 1.25', slug: 'present-0-75-1-25', w: 0.75, d: 0.75, h: 1.25, colour: [46, 125, 64] },
  { name: 'Present 0.9', slug: 'present-0-9', w: 0.9, d: 0.9, h: 0.9, colour: [44, 86, 170] },
  { name: 'Present 3 × 3 × 3', slug: 'present-3-3-3', w: 3, d: 3, h: 3, colour: [226, 170, 40] },
  { name: 'Present 4 × 4 × 4', slug: 'present-4-4-4', w: 4, d: 4, h: 4, colour: [122, 64, 158] },
  { name: 'Present 5 × 7 × 5', slug: 'present-5-7-5', w: 5, d: 5, h: 7, colour: [216, 108, 38] },
  { name: 'Present 6 × 6 × 6', slug: 'present-6-6-6', w: 6, d: 6, h: 6, colour: [32, 150, 152] },
];

/** A colour a little darker, for the lid of a present. */
const darker = (colour, amount = 0.76) => colour.map((v) => Math.round(v * amount));

/**
 * The six parts of one present.
 *
 * The size that is asked for is the size of the whole present: the lid is
 * exactly as wide as the base, and the bow reaches exactly as high as the
 * present is tall. The box under the lid is a little smaller, so the lid
 * stands out over it.
 *
 * The ribbons are thin. They go from the floor to the top of the lid, so
 * they cross it, and they are a little wider than the box, so they show on
 * its sides. The bow is two halves that lean away from each other.
 */
export function presentParts(format) {
  const { w, d, h, colour } = format;
  const small = Math.min(w, d);
  const t = Math.max(0.01, small * 0.07);   // how far the lid stands out
  const r = Math.max(0.008, small * 0.05);  // how thick the ribbons are
  const lidH = Math.max(0.03, h * 0.16);    // how thick the lid is
  const bowH = Math.max(0.03, h * 0.09);    // how high the bow is
  const bodyH = h - lidH - r - bowH;        // how high the box itself is
  const bowW = Math.max(0.05, w * 0.17);
  const bowD = Math.max(0.05, d * 0.17);
  const bowX = bowW * 0.72;                // how far the bow is from the middle
  const lid = darker(colour);
  return [
    {
      id: 'box',
      name: 'Box',
      size: [w - 2 * t, bodyH, d - 2 * t],
      pos: [0, bodyH / 2, 0],
      colour,
    },
    {
      id: 'lid',
      name: 'Lid',
      size: [w, lidH, d],
      pos: [0, bodyH + lidH / 2, 0],
      colour: lid,
    },
    {
      id: 'ribbon-across',
      name: 'Ribbon across',
      size: [w - 2 * t + 2 * r, h - bowH, r],
      pos: [0, (h - bowH) / 2, 0],
      colour: [...RIBBON],
    },
    {
      id: 'ribbon-along',
      name: 'Ribbon along',
      size: [r, h - bowH, d - 2 * t + 2 * r],
      pos: [0, (h - bowH) / 2, 0],
      colour: [...RIBBON],
    },
    {
      id: 'bow-left',
      name: 'Bow left',
      size: [bowW, bowH, bowD],
      pos: [-bowX, h - bowH / 2, 0],
      rot: [0, 0, -20],
      colour: [...BOW],
    },
    {
      id: 'bow-right',
      name: 'Bow right',
      size: [bowW, bowH, bowD],
      pos: [bowX, h - bowH / 2, 0],
      rot: [0, 0, 20],
      colour: [...BOW],
    },
  ];
}

/** One present: a group with its six parts in it. */
export function buildPresent(format) {
  const scene = newScene(format.name);
  const group = makeGroup({ id: `${format.slug}-group`, name: format.name });
  scene.nodes.push(group);
  for (const part of presentParts(format)) {
    scene.nodes.push(makePart('Box', {
      id: `${format.slug}-${part.id}`,
      name: part.name,
      parent: group.id,
      pos: part.pos,
      size: part.size,
      rot: part.rot || [0, 0, 0],
      color: part.colour,
    }));
  }
  return scene;
}

/** Every present, in a row on the floor, the small ones first. */
export function buildPresentSet() {
  const scene = newScene('Christmas presents');
  const gap = 1;
  let x = 0;
  for (const format of PRESENT_FORMATS) {
    const one = buildPresent(format);
    const group = one.nodes[0];
    const parts = one.nodes.slice(1);
    // The group moves the present along the floor.
    group.pos = [x + format.w / 2, 0, 0];
    scene.nodes.push(group, ...parts);
    x += format.w + gap;
  }
  // Put the row in the middle, so it is easy to look at.
  const middle = x / 2;
  for (const node of scene.nodes) {
    if (node.kind === 'group') node.pos[0] -= middle;
  }
  return scene;
}

/**
 * The examples the studio has: the presents, and all of them together.
 *
 * Each one is built when it is opened, so nothing is kept in the browser
 * until the user asks for it.
 */
export const EXAMPLES = [
  ...PRESENT_FORMATS.map((format) => ({
    name: format.name,
    about: `A present of ${format.w} × ${format.d} on the base and ${format.h} high.`,
    build: () => buildPresent(format),
  })),
  {
    name: 'All the presents',
    about: 'Every present, in a row on the floor.',
    build: () => buildPresentSet(),
  },
];
