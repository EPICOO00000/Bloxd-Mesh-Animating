// The studio: the model, the panels, the timeline and the code that goes into
// Bloxd.
//
// The model is the one thing that is kept: a list of nodes, every node with a
// place, a turn, a size and a list of keys (see scene.js and motion.js).
// Everything else on the page is a way of changing it.

import { createViewport } from './viewport.js';
import { createTimeline } from './timeline.js';
import { generateCode, LIMITS, PRECISIONS } from './codegen.js';
import {
  EASES, MAX_KEYS, MIN_KEY_GAP, SNAP, keyAt, keysOf, localPose, sceneDuration,
} from './motion.js';
import { eulerOf, quatMul, quatOf } from './mat.js';
import {
  POSES, childrenOf, descendantsOf, freeName, makeGroup, makeId, makePart, newScene,
  nodeById, sanitizeScene,
} from './scene.js';
import { blockNames, loadBlocks, searchBlocks, swatchStyle } from './blocks.js';
import { EXAMPLES } from './presents.js';
import * as ui from './ui.js';
import * as Library from './library.js';

const $ = (id) => document.getElementById(id);
const round3 = (v) => Math.round(v * 1000) / 1000;

const state = {
  scene: newScene(),
  selected: null,
  time: 0,
  playing: false,
  mode: 'translate',
  snap: false,
  loop: true,
  history: [],
  future: [],
  lastFrame: 0,
  moved: null,
};

let viewport = null;
let timeline = null;

// ---------------------------------------------------------------- the model

/** Remembers the model as it was, so Ctrl+Z can go back. */
function commit() {
  state.history.push(JSON.stringify(state.scene));
  if (state.history.length > 100) state.history.shift();
  state.future.length = 0;
  $('undo').disabled = false;
  $('redo').disabled = true;
}

function restore(text) {
  state.scene = sanitizeScene(JSON.parse(text));
  if (!nodeById(state.scene, state.selected)) state.selected = null;
  refresh();
  keep();
}

function undo() {
  if (!state.history.length) return;
  state.future.push(JSON.stringify(state.scene));
  restore(state.history.pop());
  $('redo').disabled = false;
  $('undo').disabled = !state.history.length;
}

function redo() {
  if (!state.future.length) return;
  state.history.push(JSON.stringify(state.scene));
  restore(state.future.pop());
  $('redo').disabled = !state.future.length;
  $('undo').disabled = false;
}

/** Changes the model and shows it again. */
function edit(change, { undoable = true, full = true } = {}) {
  if (undoable) commit();
  change(state.scene);
  if (full) refresh();
  else {
    renderTimeline();
    if (viewport) viewport.setTime(state.time);
  }
  refreshSummaries();
  keep();
}

/**
 * The words a closed section shows on its head, so it still says what is
 * inside. They are kept up to date when a number is changed.
 */
const summaries = new Map();

/** The summary of a section, as a node that can be changed later. */
function summary(name, text) {
  const node = ui.el('span', { class: 'cat-sum' }, text);
  summaries.set(name, node);
  return node;
}

/** Puts the newest numbers in the summaries of the sections. */
function refreshSummaries() {
  const node = selectedNode();
  const shape = summaries.get('Shape');
  const place = summaries.get('Place');
  if (node && shape && place) {
    const pose = editTarget(node).pose;
    shape.replaceChildren(
      `${round3(pose.size[0])} × ${round3(pose.size[1])} × ${round3(pose.size[2])}`,
    );
    place.replaceChildren(
      `X ${round3(pose.pos[0])}  Y ${round3(pose.pos[1])}  Z ${round3(pose.pos[2])}`,
    );
  }
  const model = $('cat-model-sum');
  if (model) {
    const parts = state.scene.nodes.filter((n) => n.kind === 'part').length;
    const groups = state.scene.nodes.filter((n) => n.kind === 'group').length;
    model.textContent = parts || groups
      ? `${parts} part${parts === 1 ? '' : 's'}${groups ? `, ${groups} group${groups === 1 ? '' : 's'}` : ''}`
      : 'what is in it';
  }
}

/**
 * Keeps the model in the browser, so it is there the next time the studio is
 * opened. It is written a moment after the last change, not every time.
 */
let keepTimer = 0;
function keep() {
  clearTimeout(keepTimer);
  keepTimer = setTimeout(() => {
    if (state.scene.nodes.length) Library.putModel(state.scene, 'current');
    else Library.removeModel('current');
  }, 400);
}

const selectedNode = () => (state.selected ? nodeById(state.scene, state.selected) : null);

/**
 * What the numbers change: the key at the time marker, or the part itself
 * when there is no key there.
 */
function editTarget(node) {
  if (!node) return null;
  const at = keyAt(node, state.time);
  if (at) return { kind: 'key', index: at.index, key: at.key, pose: at.key };
  return { kind: 'base', key: null, index: -1, pose: node };
}

// ------------------------------------------------------------------ panels

function refresh() {
  renderModelList();
  renderSettings();
  renderTimeline();
  updateCount();
  refreshSummaries();
  if (viewport) {
    viewport.setModel(state.scene);
    viewport.setTime(state.time);
    viewport.setSelected(state.selected);
  }
}

function updateCount() {
  const parts = state.scene.nodes.filter((n) => n.kind === 'part').length;
  const groups = state.scene.nodes.filter((n) => n.kind === 'group').length;
  $('count').textContent = `${parts} part${parts === 1 ? '' : 's'}`
    + (groups ? `, ${groups} group${groups === 1 ? '' : 's'}` : '');
}

/** The list of what is in the model, with the groups holding their parts. */
function renderModelList() {
  const box = $('model-list');
  box.replaceChildren();
  const rows = [];
  const walk = (parent, depth) => {
    for (const node of childrenOf(state.scene, parent)) {
      rows.push({ node, depth });
      if (node.kind === 'group') walk(node.id, depth + 1);
    }
  };
  walk(null, 0);
  if (!rows.length) {
    box.append(ui.note('The model is empty. Use Add to put something in it.'));
    return;
  }
  for (const { node, depth } of rows) {
    const row = ui.el('div', {
      class: `model-row${node.id === state.selected ? ' selected' : ''}${node.kind === 'group' ? ' group' : ''}`,
      'data-id': node.id,
      onclick: () => select(node.id),
    },
    ui.el('span', { class: 'model-dot', style: dotStyle(node) }),
    ui.el('span', { class: 'model-name' }, node.name),
    ui.el('span', { class: 'model-kind' }, node.kind === 'group' ? 'group' : kindName(node)),
    ui.el('button', {
      class: 'model-del',
      type: 'button',
      title: `Take ${node.name} away (Delete)`,
      'aria-label': `Take ${node.name} away`,
      onclick: (e) => {
        e.stopPropagation();
        deleteNode(node.id);
      },
    }, '×'),
    );
    row.style.paddingLeft = `${8 + depth * 14}px`;
    box.append(row);
  }
  $('model-delete').disabled = !state.selected;
  $('model-duplicate').disabled = !state.selected;
}

const kindName = (node) => (node.type === 'BloxdBlock' ? node.blockName : node.type === 'Person' ? 'player' : 'box');

/** The little picture of a part in the list of the model. */
function dotStyle(node) {
  if (node.kind === 'group') return { background: '#8fa6d6' };
  if (node.type === 'BloxdBlock') return swatchStyle(node.blockName, 10);
  if (node.type === 'Person') return { background: '#6b8cba' };
  return { background: `rgb(${node.color[0]}, ${node.color[1]}, ${node.color[2]})` };
}

/** The settings of the part that is picked. */
function renderSettings() {
  const box = $('settings');
  box.replaceChildren();
  const node = selectedNode();
  if (!node) {
    box.append(ui.el('div', { class: 'empty-note' }, ui.note(
      'Nothing is picked. Click a part in the view, or a name in the list on the left.',
    )));
    return;
  }
  const target = editTarget(node);
  const pose = target.pose;
  const group = node.kind === 'group';

  // ---- The part that is picked, and a way to take it away.
  box.append(ui.el('div', { class: 'part-head' },
    ui.el('span', { class: 'part-dot', 'data-part-dot': node.id, style: dotStyle(node) }),
    ui.el('span', { class: 'part-name', 'data-part-name': node.id }, node.name),
    ui.el('span', { class: 'part-kind' }, group ? 'group' : kindName(node)),
    ui.el('button', {
      class: 'danger',
      type: 'button',
      title: 'Take this part out of the model (Delete)',
      onclick: () => deleteNode(node.id),
    }, 'Delete'),
  ));

  // ---- Look: how the part looks. A key does not change the look.
  const look = [];
  if (!group) {
    if (node.type === 'Box') {
      look.push(ui.row(
        ui.label('Colour', ui.colorInput({
          get: () => node.color,
          set: (v) => {
            takeSnapshot();
            edit(() => {
              node.color = ui.rgbOf(v);
              refreshModelDot(node);
            }, { undoable: false, full: false });
          },
          onfocus: () => { takeSnapshot(); },
          oncommit: () => { commitSnapshot(); },
          label: 'Colour',
        })),
      ));
      look.push(ui.row(
        ui.label('Glow', ui.check({
          checked: !!node.emissive,
          text: 'lights up',
          onchange: (on) => edit(() => { node.emissive = on ? [255, 220, 120] : null; }, { full: false }),
        })),
      ));
      look.push(ui.row(
        ui.label('Look like', ui.el('input', {
          type: 'text',
          list: 'block-names',
          value: node.texture || '',
          placeholder: 'no texture',
          'aria-label': 'The block the box looks like',
          onfocus: () => { takeSnapshot(); },
          onchange: () => { commitSnapshot(); },
          oninput: (e) => edit(() => { node.texture = e.target.value.trim(); }, { undoable: false, full: false }),
        })),
      ));
    } else if (node.type === 'BloxdBlock') {
      look.push(ui.row(
        ui.label('Block', ui.el('input', {
          type: 'text',
          list: 'block-names',
          value: node.blockName,
          'aria-label': 'The block',
          onfocus: () => { takeSnapshot(); },
          onchange: () => { commitSnapshot(); },
          oninput: (e) => edit(() => { node.blockName = e.target.value.trim() || 'Stone'; }, { undoable: false, full: false }),
        })),
      ));
    } else {
      look.push(ui.row(
        ui.label('Pose', ui.select({
          value: node.pose,
          options: POSES.map((p) => ({ value: p, name: p })),
          onchange: (v) => edit(() => { node.pose = v; }),
          label: 'Pose',
        })),
      ));
      look.push(ui.row(
        ui.label('Skin', ui.el('input', {
          type: 'text',
          value: node.skin,
          placeholder: 'the skin of the game',
          'aria-label': 'The skin',
          onfocus: () => { takeSnapshot(); },
          onchange: () => { commitSnapshot(); },
          oninput: (e) => edit(() => { node.skin = e.target.value.trim(); }, { undoable: false, full: false }),
        })),
      ));
    }
  }
  box.append(ui.category('Look', group ? 'a group' : kindName(node),
    look.length ? look : ui.note('A group has no look of its own.')));

  // ---- Shape: how big it is.
  const shape = [];
  shape.push(ui.row(
    ui.label('Name', ui.el('input', {
      type: 'text',
      value: node.name,
      'aria-label': 'The name of the part',
      onfocus: () => { takeSnapshot(); },
      onchange: () => { commitSnapshot(); },
      oninput: (e) => edit(() => {
        node.name = e.target.value;
        refreshModelName(node);
      }, { undoable: false, full: false }),
    })),
  ));
  if (group || node.type === 'Person') {
    shape.push(ui.row(
      ui.label('Size', field(
        () => pose.size[0],
        (v) => setSize(node, [v, v, v]),
        { min: 0.05, max: 64, step: 0.05, label: 'Size' },
      )),
    ));
    shape.push(ui.note(group
      ? 'A group is made bigger or smaller the same way on all sides.'
      : 'A player of Bloxd is one block big by default.'));
  } else {
    shape.push(ui.row(
      ui.label('Width', field(
        () => pose.size[0],
        (v) => setSize(node, [v, pose.size[1], pose.size[2]]),
        { min: 0.05, max: 64, step: 0.05, label: 'Width' },
      )),
      ui.label('Height', field(
        () => pose.size[1],
        (v) => setSize(node, [pose.size[0], v, pose.size[2]]),
        { min: 0.05, max: 64, step: 0.05, label: 'Height' },
      )),
      ui.label('Depth', field(
        () => pose.size[2],
        (v) => setSize(node, [pose.size[0], pose.size[1], v]),
        { min: 0.05, max: 64, step: 0.05, label: 'Depth' },
      )),
    ));
  }
  box.append(ui.category('Shape', summary('Shape',
    `${round3(pose.size[0])} × ${round3(pose.size[1])} × ${round3(pose.size[2])}`), shape));

  // ---- Place: where it is.
  const place = [];
  place.push(ui.row(
    ui.label('X', field(
      () => pose.pos[0], (v) => setPos(node, 0, v), { step: 0.25, label: 'X' },
    )),
    ui.label('Y', field(
      () => pose.pos[1], (v) => setPos(node, 1, v), { step: 0.25, label: 'Y' },
    )),
    ui.label('Z', field(
      () => pose.pos[2], (v) => setPos(node, 2, v), { step: 0.25, label: 'Z' },
    )),
  ));
  place.push(ui.row(
    ui.label('Turn X', field(
      () => pose.rot[0], (v) => setRot(node, 0, v), { step: 5, label: 'Turn around X' },
    )),
    ui.label('Turn Y', field(
      () => pose.rot[1], (v) => setRot(node, 1, v), { step: 5, label: 'Turn around Y' },
    )),
    ui.label('Turn Z', field(
      () => pose.rot[2], (v) => setRot(node, 2, v), { step: 5, label: 'Turn around Z' },
    )),
  ));
  const groups = state.scene.nodes.filter((n) => n.kind === 'group' && n.id !== node.id);
  if (groups.length) {
    place.push(ui.row(
      ui.label('In the group', ui.select({
        value: node.parent || '',
        options: [{ value: '', name: 'nothing' }, ...groups.map((g) => ({ value: g.id, name: g.name }))],
        onchange: (v) => edit(() => { node.parent = v || null; }),
        label: 'The group',
      })),
    ));
  }
  place.push(ui.note(node.parent
    ? 'This part is in a group: it goes with the group when the group moves.'
    : 'A part in a group goes with the group when it moves.'));
  box.append(ui.category('Place', summary('Place',
    `X ${round3(pose.pos[0])}  Y ${round3(pose.pos[1])}  Z ${round3(pose.pos[2])}`), place));

  // ---- Keys: when it is somewhere else.
  const keys = [];
  const keyList = keysOf(node);
  keys.push(ui.row(ui.label('Keys', ui.el('span', { class: 'keys-count' },
    keyList.length ? `${keyList.length} of ${MAX_KEYS}` : 'none'))));
  if (target.kind === 'key') {
    keys.push(ui.note(`This key is at ${Number(target.key.t.toFixed(2))} s. The numbers above change it.`));
    keys.push(ui.row(
      ui.label('Gets there', ui.select({
        value: target.key.ease,
        options: EASES.map((e) => ({ value: e.id, name: e.name })),
        onchange: (v) => edit(() => { target.key.ease = v; }),
        label: 'How it gets there',
      })),
    ));
    keys.push(ui.row(ui.button('Take the key away', deleteKeyAtTime, { class: 'danger', title: 'Shift+Delete' })));
  } else {
    keys.push(ui.note('There is no key at this time: the numbers above change the part itself. Press K to make a key here.'));
  }
  keys.push(ui.row(
    ui.button('+ Add key here', addKey),
    ui.button('Take all the keys away', () => edit(() => { node.keys = []; }), { class: 'danger' }),
  ));
  box.append(ui.category('Keys', summary('Keys', keyList.length ? `${keyList.length}` : 'none'), keys));
}

/** A number in the settings is changed. */
function setPos(node, axis, value) {
  edit(() => {
    const target = editTarget(node);
    target.pose.pos[axis] = round3(value);
  }, { undoable: false, full: false });
}

function setRot(node, axis, value) {
  edit(() => {
    const target = editTarget(node);
    target.pose.rot[axis] = round3(value);
  }, { undoable: false, full: false });
}

function setSize(node, size) {
  edit(() => {
    const target = editTarget(node);
    let s = size.map((v) => round3(Math.max(0.02, v)));
    if (node.kind === 'group' || node.type === 'Person') s = [s[0], s[0], s[0]];
    target.pose.size = s;
  }, { undoable: false, full: false });
}

/**
 * A number box in the settings. The model changes while it is being typed in,
 * and the change is written down once, when the box is left.
 */
let snapshot = null;

/** Remembers the model as it is now, so it can be gone back to. */
function takeSnapshot() {
  if (snapshot === null) snapshot = JSON.stringify(state.scene);
}

/** Writes the remembered model down, if something changed since. */
function commitSnapshot() {
  if (snapshot === null) return;
  if (snapshot !== JSON.stringify(state.scene)) {
    state.history.push(snapshot);
    if (state.history.length > 100) state.history.shift();
    state.future.length = 0;
    $('undo').disabled = false;
    $('redo').disabled = true;
  }
  snapshot = null;
}

function field(get, set, opts = {}) {
  return ui.numberInput({
    get,
    set,
    ...opts,
    onfocus: () => { takeSnapshot(); },
    oncommit: () => { commitSnapshot(); },
  });
}

/** The numbers of the settings again, without touching the rest of the page. */
function refreshSettingsOnly() {
  for (const input of document.querySelectorAll('#settings input[type="number"]')) {
    if (input._get) input.value = ui.round(input._get());
  }
}

/** The name of a part, in the list and at the top of the inspector. */
function refreshModelName(node) {
  const row = document.querySelector(`#model-list .model-row[data-id="${node.id}"]`);
  if (row) {
    const name = row.querySelector('.model-name');
    if (name) name.textContent = node.name;
    const del = row.querySelector('.model-del');
    if (del) {
      del.title = `Take ${node.name} away (Delete)`;
      del.setAttribute('aria-label', `Take ${node.name} away`);
    }
  }
  const head = document.querySelector(`#settings .part-name[data-part-name="${node.id}"]`);
  if (head) head.textContent = node.name;
}

/** The little dot of a part, so it shows the new colour at once. */
function refreshModelDot(node) {
  const style = dotStyle(node);
  const dots = document.querySelectorAll(`#model-list .model-row[data-id="${node.id}"] .model-dot`);
  for (const dot of dots) Object.assign(dot.style, style);
  const head = document.querySelector(`#settings .part-dot[data-part-dot="${node.id}"]`);
  if (head) Object.assign(head.style, style);
}

// ---------------------------------------------------------------- timeline

function renderTimeline() {
  if (!timeline) return;
  const rows = [];
  const walk = (parent, depth) => {
    for (const node of childrenOf(state.scene, parent)) {
      const keys = keysOf(node);
      const at = keyAt(node, state.time);
      rows.push({
        id: node.id,
        name: node.name,
        depth,
        group: node.kind === 'group',
        selected: node.id === state.selected,
        keys: keys.map((k) => ({ id: k.id, t: k.t })),
        here: at ? at.index : -1,
      });
      if (node.kind === 'group') walk(node.id, depth + 1);
    }
  };
  walk(null, 0);
  timeline.render({
    rows,
    time: state.time,
    duration: sceneDuration(state.scene),
    selected: state.selected,
  });
  $('tl-total').textContent = `/ ${Number(sceneDuration(state.scene).toFixed(2))} s`;
  const timeInput = $('tl-time');
  if (document.activeElement !== timeInput) timeInput.value = Number(state.time.toFixed(2));
  // The way the part travels to the key at this time.
  const node = selectedNode();
  const at = node ? keyAt(node, state.time) : null;
  const ease = $('tl-ease');
  if (at) ease.value = at.key.ease;
  else if (!ease.value) ease.value = EASES[0].id;
  // The buttons of the keys know what they can do.
  const keyButton = $('tl-key');
  const delButton = $('tl-del');
  keyButton.disabled = !node || !!at;
  keyButton.title = !node
    ? 'Pick a part first'
    : at ? 'There is already a key at this time' : 'The picked part is somewhere else at this time (K)';
  delButton.disabled = !at;
  delButton.title = at ? 'Take the key at this time away (Shift+Delete)' : 'There is no key at this time';
}

// ------------------------------------------------------------------- keys

/** A key at the time marker for the part that is picked. */
function addKey() {
  const node = selectedNode();
  if (!node) return hint('Pick a part first.');
  if (keysOf(node).length >= MAX_KEYS) return hint(`A part can have ${MAX_KEYS} keys at most.`);
  if (keyAt(node, state.time)) return hint('There is already a key at this time.');
  const pose = localPose(node, state.time);
  edit(() => {
    node.keys.push({
      id: makeId('k'),
      t: round3(state.time),
      pos: pose.pos.slice(),
      rot: pose.rot.slice(),
      size: pose.size.slice(),
      color: null,
      ease: 'smooth',
    });
    node.keys.sort((a, b) => a.t - b.t);
  });
  hint('Key added.');
}

function deleteKeyAtTime() {
  const node = selectedNode();
  if (!node) return;
  const at = keyAt(node, state.time);
  if (!at) return hint('There is no key at this time.');
  edit(() => {
    node.keys = keysOf(node).filter((k) => k !== at.key);
  });
  hint('Key taken away.');
}

// ------------------------------------------------------------- the handles

/** The handles moved something: write it into the model. */
function onEdit(change) {
  const node = selectedNode();
  if (!node) return;
  const target = editTarget(node);
  const pose = target.pose;
  if (change.kind === 'move') {
    const delta = change.delta;
    let pos = pose.pos.map((v, i) => round3(v + delta[i]));
    if (state.snap) pos = pos.map((v) => Math.round(v * 4) / 4);
    pose.pos = pos;
  } else if (change.kind === 'rotate') {
    const next = quatMul(change.delta, quatOf(pose.rot));
    let rot = eulerOf(next).map((v) => round3(v));
    if (state.snap) rot = rot.map((v) => Math.round(v / 15) * 15);
    pose.rot = rot;
  } else if (change.kind === 'size') {
    const factor = change.factor;
    let size = pose.size.map((v, i) => v * factor[i]);
    if (node.kind === 'group' || node.type === 'Person') {
      const s = (size[0] + size[1] + size[2]) / 3;
      size = [s, s, s];
    }
    pose.size = size.map((v) => round3(Math.max(0.02, v)));
  }
  refreshSettingsOnly();
  renderTimeline();
  if (viewport) viewport.setTime(state.time);
}

/** The handles are let go: the change can be undone. */
function endDrag() {
  if (viewport) viewport.setDragging(null);
  if (state.moved === null) return;
  const now = JSON.stringify(state.scene);
  if (now !== state.moved) {
    state.history.push(state.moved);
    if (state.history.length > 100) state.history.shift();
    state.future.length = 0;
    $('undo').disabled = false;
    $('redo').disabled = true;
  }
  state.moved = null;
}

// ------------------------------------------------------------- adding parts

function addNode(node, parentId = null) {
  edit(() => {
    node.name = freeName(state.scene, node.name);
    node.parent = parentId;
    // A new part stands on the floor of the model, in the middle of the code
    // block, so it is easy to find and to move.
    node.pos = [0, floorOf(node), 0];
    state.scene.nodes.push(node);
    state.selected = node.id;
  });
}

/** How high off the floor the middle of a part is. */
function floorOf(node) {
  if (node.type === 'Person') return 0; // a player stands on its own feet
  return node.size[1] / 2;
}

function addBox() {
  addNode(makePart('Box', { color: [214, 138, 74], size: [1, 1, 1] }), groupUnderCursor());
}

function addPerson() {
  addNode(makePart('Person', { size: [1, 1, 1] }), groupUnderCursor());
}

function addBlock(name) {
  addNode(makePart('BloxdBlock', { blockName: name, name, size: [1, 1, 1] }), groupUnderCursor());
}

function addGroup() {
  addNode(makeGroup({ name: 'Group' }), groupUnderCursor());
}

/** The group a new part goes in: the group that is picked. */
function groupUnderCursor() {
  const node = selectedNode();
  if (!node) return null;
  return node.kind === 'group' ? node.id : node.parent;
}

/**
 * Takes a part (or a group, with everything in it) out of the model.
 */
function deleteNode(id) {
  const node = nodeById(state.scene, id);
  if (!node) return;
  const kids = descendantsOf(state.scene, id);
  const gone = kids.length ? ` and ${kids.length} more` : '';
  edit(() => {
    state.scene.nodes = state.scene.nodes.filter((n) => n.id !== id && !kids.some((k) => k.id === n.id));
    if (state.selected === id || kids.some((k) => k.id === state.selected)) state.selected = null;
  });
  hint(`${node.name}${gone} taken away.`);
}

/** Takes the part that is picked out of the model. */
function deleteSelected() {
  if (!state.selected) {
    hint('Nothing is picked. Click a part in the view, or a name in the list on the left.');
    return;
  }
  deleteNode(state.selected);
}

function duplicateSelected() {
  const node = selectedNode();
  if (!node) return;
  const copy = JSON.parse(JSON.stringify(node));
  copy.id = makeId('p');
  copy.keys = (copy.keys || []).map((k) => ({ ...k, id: makeId('k') }));
  copy.name = freeName(state.scene, `${node.name} copy`);
  copy.pos = [copy.pos[0] + 1, copy.pos[1], copy.pos[2] + 1];
  addNode(copy, node.parent);
}

// ----------------------------------------------------------------- the show

function setTime(t) {
  state.time = Math.max(0, t);
  renderTimeline();
  if (viewport) viewport.setTime(state.time);
  $('tl-time').value = Number(state.time.toFixed(2));
}

function play() {
  state.playing = true;
  state.lastFrame = performance.now();
  $('play').textContent = 'Pause';
  $('tl-play').textContent = 'Pause';
  requestAnimationFrame(tickPlay);
}

function pause() {
  state.playing = false;
  $('play').textContent = 'Play';
  $('tl-play').textContent = 'Play';
}

function tickPlay(now) {
  if (!state.playing) return;
  const dt = Math.min(0.1, (now - state.lastFrame) / 1000);
  state.lastFrame = now;
  const total = Math.max(0.5, sceneDuration(state.scene));
  let t = state.time + dt;
  if (t > total) {
    if (state.loop) t = t % total;
    else { t = total; pause(); }
  }
  state.time = t;
  renderTimeline();
  if (viewport) viewport.setTime(state.time);
  $('tl-time').value = Number(state.time.toFixed(2));
  requestAnimationFrame(tickPlay);
}

// ---------------------------------------------------------------- the code

function openExport() {
  const dialog = $('export-dialog');
  const target = $('ex-target');
  const build = () => {
    const value = target.value;
    $('ex-world-row').hidden = value !== 'world';
    $('ex-clear-row').hidden = value !== 'block';
    $('ex-name-row').hidden = value !== 'function';
    const result = generateCode(state.scene, {
      target: value,
      worldPos: [$('ex-wx').value, $('ex-wy').value, $('ex-wz').value].map(Number),
      clearance: Number($('ex-clear').value),
      loop: $('ex-loop').checked,
      name: $('ex-name').value,
      precision: Number($('ex-precision').value),
    });
    $('ex-code').value = result.code;
    const over = result.chars > LIMITS.chars || result.lines > LIMITS.lines;
    $('ex-meter').textContent = `${result.chars} characters, ${result.lines} lines`;
    $('ex-meter').classList.toggle('over', over);
    $('ex-status').textContent = over
      ? 'This code is too big for a code block. Take some parts away, or use the World Code.'
      : '';
    const steps = $('ex-steps');
    steps.replaceChildren();
    const list = value === 'block'
      ? ['In Bloxd, place a Code Block (search for it in the creative menu).',
        'Right-click it to open the code editor, then paste this code into it.',
        'Press Submit Code and close the editor.',
        'Click the block (do not crouch while you do): the model appears in front of it and stays there.',
        'Click it again to run it once more.']
      : value === 'function'
        ? ['Open a world of your own and press F8 to open the World Code.',
          'Select everything that is there and paste this code instead.',
          'Press Submit Code. Nothing happens yet: the model is made when you call it.',
          'From any code, call msPlay([x, y, z]) to put the model somewhere and start it moving.',
          'Call msStop(model) to take the model away again.']
        : ['Open a world of your own and press F8 to open the World Code.',
          'Select everything that is there and paste this code instead.',
          'Press Submit Code. The model is there now, and it keeps moving.',
          'Where it stands: the place you put in MS_POS above is the middle of the floor of the model.'];
    for (const text of list) steps.append(ui.el('li', {}, text));
    const note = $('ex-note');
    note.textContent = value === 'block'
      ? 'A code block has no timer, so a model that moves keeps the pose it starts in. For movement, use the World Code. A code block holds 16,000 characters and 500 lines.'
      : 'A world has only one tick. This code keeps the one you already have: both run, the old one first. A world holds 16,000 characters.';
  };
  target.onchange = build;
  for (const id of ['ex-wx', 'ex-wy', 'ex-wz', 'ex-clear', 'ex-name', 'ex-loop', 'ex-precision']) {
    $(id).onchange = build;
    $(id).oninput = build;
  }
  build();
  dialog.showModal();
}

function copyExport() {
  const code = $('ex-code').value;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(code).then(
      () => ui.say($('ex-status'), 'Copied to the clipboard.', 2000),
      () => {
        $('ex-code').select();
        ui.say($('ex-status'), 'Press Ctrl+C to copy.', 3000);
      },
    );
  } else {
    $('ex-code').select();
    ui.say($('ex-status'), 'Press Ctrl+C to copy.', 3000);
  }
}

function downloadExport() {
  const blob = new Blob([$('ex-code').value], { type: 'text/javascript' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bloxd-mesh.js';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// -------------------------------------------------------------- my models

/** Puts a model on the screen, and forgets what came before it. */
function showModel(model) {
  state.history.length = 0;
  state.future.length = 0;
  state.scene = model;
  state.selected = null;
  state.time = 0;
  refresh();
  keep();
  for (const id of ['models-dialog', 'examples-dialog']) {
    const dialog = $(id);
    if (dialog.open) dialog.close();
  }
}

// -------------------------------------------------------------- the examples

/**
 * The examples the studio has, each with a small picture of it.
 *
 * The picture is taken from the view itself, so it is the model as it
 * really looks, and the view is put back as it was afterwards.
 */
function openExamples() {
  const grid = $('examples-grid');
  grid.replaceChildren();
  for (const example of EXAMPLES) {
    const scene = example.build();
    let picture = '';
    try {
      picture = viewport ? viewport.preview(scene) : '';
    } catch {
      picture = '';
    }
    grid.append(ui.el('div', { class: 'example-card' },
      ui.el('button', {
        class: 'example-pick',
        title: `Put ${example.name} in the studio`,
        onclick: () => showModel(scene),
      },
      picture ? ui.el('img', { class: 'example-picture', src: picture, alt: '' }) : null,
      ui.el('span', { class: 'example-name' }, example.name),
      ),
      ui.el('span', { class: 'example-about' }, example.about),
    ));
  }
  $('examples-dialog').showModal();
}

function openModels() {
  const grid = $('models-grid');
  grid.replaceChildren();
  const list = Library.listModels();
  const keepButton = ui.button('Keep the model you are making', () => {
    Library.putModel(state.scene);
    openModels();
  });
  grid.append(ui.el('div', { class: 'model-card keep' },
    keepButton,
    ui.el('span', { class: 'model-card-when' }, 'A copy of the model on the screen, to come back to later.'),
  ));
  if (!list.length) {
    grid.append(ui.note('No models yet.'));
  }
  for (const entry of list) {
    grid.append(ui.el('div', { class: 'model-card' },
      ui.el('button', {
        class: 'model-card-name',
        onclick: () => {
          const model = Library.getModel(entry.id);
          if (!model) return;
          showModel(model);
        },
      }, entry.id === 'current' ? 'The model you are making' : (entry.name || 'A model')),
      ui.el('span', { class: 'model-card-when' }, new Date(entry.when || 0).toLocaleString()),
      ui.el('button', {
        class: 'danger',
        onclick: () => {
          Library.removeModel(entry.id);
          openModels();
        },
      }, 'Delete'),
    ));
  }
  $('models-dialog').showModal();
}

// ------------------------------------------------------------------- setup

function hint(text) {
  ui.say($('tl-hint'), text);
}

function select(id) {
  state.selected = id;
  renderModelList();
  renderSettings();
  renderTimeline();
  if (viewport) viewport.setSelected(id);
}

function setMode(mode) {
  state.mode = mode;
  for (const button of $('modes').children) button.classList.toggle('on', button.dataset.mode === mode);
  if (viewport) viewport.setMode(mode);
}

function keyDown(e) {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if (typing) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && key === 'y') { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && key === 'd') { e.preventDefault(); duplicateSelected(); return; }
  if ((e.ctrlKey || e.metaKey) && key === 's') { e.preventDefault(); saveFile(); return; }
  switch (key) {
    case ' ': e.preventDefault(); if (state.playing) pause(); else play(); break;
    case 'w': setMode('translate'); break;
    case 'e': setMode('rotate'); break;
    case 'r': setMode('scale'); break;
    case 'k': addKey(); break;
    case 'f': viewport?.focus(); break;
    case 'delete':
    case 'backspace':
      e.preventDefault();
      // Delete takes the picked part away. Shift+Delete takes the key at the
      // time marker away.
      if (e.shiftKey) deleteKeyAtTime();
      else deleteSelected();
      break;
    case 'arrowleft': e.preventDefault(); setTime(state.time - (e.shiftKey ? 1 : SNAP)); break;
    case 'arrowright': e.preventDefault(); setTime(state.time + (e.shiftKey ? 1 : SNAP)); break;
    case 'arrowup': e.preventDefault(); nudge(0, 1, 0); break;
    case 'arrowdown': e.preventDefault(); nudge(0, -1, 0); break;
    default: break;
  }
}

function nudge(x, y, z) {
  const node = selectedNode();
  if (!node) return;
  const step = state.snap ? 1 : 0.25;
  edit(() => {
    const target = editTarget(node);
    target.pose.pos = target.pose.pos.map((v, i) => round3(v + [x, y, z][i] * step));
  }, { undoable: false, full: false });
  refreshSettingsOnly();
}

function saveFile() {
  const blob = new Blob([Library.fileOf(state.scene)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(state.scene.name || 'mesh').replace(/\s+/g, '-').toLowerCase()}.bloxdmesh.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      state.history.length = 0;
      state.future.length = 0;
      state.scene = Library.fromFile(String(reader.result));
      state.selected = null;
      state.time = 0;
      refresh();
    } catch {
      ui.say($('models-status'), 'That file is not a Bloxd mesh model.', 3000);
    }
  };
  reader.readAsText(file);
}

async function main() {
  await loadBlocks();
  document.body.append(ui.el('datalist', { id: 'block-names' },
    blockNames().map((name) => ui.el('option', { value: name }))));

  // The sections of the panels fold away when their head is clicked. They
  // start closed, so the studio is clean until a button is pressed.
  for (const section of document.querySelectorAll('#left .cat')) ui.fold(section, section.id);

  viewport = createViewport($('view'), {
    onSelect: (id) => select(id),
    onEdit,
    onDragStart: () => {
      // The model as it was before the drag: it is what undo goes back to.
      state.moved = JSON.stringify(state.scene);
      if (viewport) viewport.setDragging(state.selected);
    },
    onDragEnd: endDrag,
  });

  timeline = createTimeline($('timeline'), {
    seek: (time) => setTime(time),
    select: (id) => select(id),
    drag: (id, keyId, time) => moveKey(id, keyId, time, false),
    key: (id, keyId, time) => moveKey(id, keyId, time, true),
  });

  // ---- the top bar
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('modes').onclick = (e) => {
    const button = e.target.closest('button[data-mode]');
    if (button) setMode(button.dataset.mode);
  };
  $('snap').onchange = (e) => { state.snap = e.target.checked; };
  $('play').onclick = () => (state.playing ? pause() : play());
  $('focus').onclick = () => viewport?.focus();
  $('export').onclick = openExport;
  $('models').onclick = openModels;
  $('examples').onclick = openExamples;
  $('keys').onclick = () => $('keys-dialog').showModal();
  $('new').onclick = () => {
    state.history.length = 0;
    state.future.length = 0;
    state.scene = newScene();
    state.selected = null;
    state.time = 0;
    refresh();
    keep();
  };
  $('save').onclick = saveFile;
  $('open').onclick = () => $('file').click();
  $('file').onchange = (e) => {
    const file = e.target.files?.[0];
    if (file) openFile(file);
    e.target.value = '';
  };
  $('share').onclick = () => {
    $('share-link').value = Library.shareLink(state.scene);
    $('share-dialog').showModal();
  };
  $('share-copy').onclick = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText($('share-link').value).then(
        () => ui.say($('share-status'), 'Copied to the clipboard.', 2000),
        () => ui.say($('share-status'), 'Select the link and press Ctrl+C.', 3000),
      );
    } else {
      $('share-link').select();
    }
  };

  // ---- the add panel
  $('add-box').onclick = addBox;
  $('add-person').onclick = addPerson;
  $('add-group').onclick = addGroup;
  $('model-add-group').onclick = addGroup;
  $('model-duplicate').onclick = duplicateSelected;
  $('model-delete').onclick = deleteSelected;
  const search = $('block-search');
  const list = $('block-list');
  const drawBlocks = () => {
    list.replaceChildren();
    const found = searchBlocks(search.value, 120);
    if (!found.length) {
      list.append(ui.note('No block has that name.'));
      return;
    }
    for (const name of found) {
      list.append(ui.el('button', {
        class: 'block-item',
        type: 'button',
        onclick: () => addBlock(name),
      },
      ui.el('span', { class: 'block-swatch', style: swatchStyle(name, 16) }),
      ui.el('span', {}, name),
      ));
    }
  };
  search.oninput = drawBlocks;
  drawBlocks();

  // ---- the timeline bar
  $('tl-play').onclick = () => (state.playing ? pause() : play());
  $('tl-time').onchange = (e) => setTime(Number(e.target.value) || 0);
  $('tl-loop').onchange = (e) => { state.loop = e.target.checked; };
  $('tl-key').onclick = addKey;
  $('tl-del').onclick = deleteKeyAtTime;
  $('tl-zoom-in').onclick = () => timeline.zoomBy(1.4);
  $('tl-zoom-out').onclick = () => timeline.zoomBy(1 / 1.4);
  const easeSelect = $('tl-ease');
  easeSelect.replaceChildren(...EASES.map((e) => ui.el('option', { value: e.id }, e.name)));
  easeSelect.onchange = () => {
    const node = selectedNode();
    if (!node) return;
    const at = keyAt(node, state.time);
    if (!at) { hint('There is no key at this time.'); return; }
    edit(() => { at.key.ease = easeSelect.value; });
  };

  // ---- the export panel
  $('ex-precision').replaceChildren(...PRECISIONS.map((p) => ui.el('option', { value: p.scale }, p.label)));
  $('ex-precision').value = '100';
  $('ex-copy').onclick = copyExport;
  $('ex-download').onclick = downloadExport;

  document.addEventListener('keydown', keyDown);

  // ---- the model that was shared, or the one that was here last time
  const shared = Library.readLink();
  if (shared) {
    state.scene = shared;
    hint('A model was opened from the link.', 3000);
  } else {
    const kept = Library.getModel('current');
    if (kept) state.scene = kept;
  }
  // A link that comes in while the studio is open opens that model.
  window.addEventListener('hashchange', () => {
    const model = Library.readLink();
    if (!model) return;
    state.history.length = 0;
    state.future.length = 0;
    state.scene = model;
    state.selected = null;
    state.time = 0;
    refresh();
    hint('A model was opened from the link.', 3000);
  });
  setMode('translate');
  refresh();
}

/** A key is dragged to another time. */
let dragSnapshot = null;
function moveKey(id, keyId, time, done) {
  const node = nodeById(state.scene, id);
  if (!node) return;
  const keys = keysOf(node);
  const key = keys.find((k) => k.id === keyId);
  if (!key) return;
  const others = keys.filter((k) => k !== key);
  if (others.some((k) => Math.abs(k.t - time) < MIN_KEY_GAP - 1e-9)) {
    if (done) {
      hint('There is already a key at that time.');
      renderTimeline();
    }
    return;
  }
  if (!done) {
    // The model as it was before the key was dragged: it is what undo goes
    // back to.
    if (dragSnapshot === null) dragSnapshot = JSON.stringify(state.scene);
  } else if (dragSnapshot !== null) {
    state.history.push(dragSnapshot);
    if (state.history.length > 100) state.history.shift();
    state.future.length = 0;
    $('undo').disabled = false;
    $('redo').disabled = true;
    dragSnapshot = null;
  }
  key.t = round3(time);
  node.keys.sort((a, b) => a.t - b.t);
  state.time = time; // the time marker goes with the key
  renderTimeline();
  keep();
  if (viewport) viewport.setTime(state.time);
}

main();
