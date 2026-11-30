// The timeline: a row for every part and every group, and the keys on them.
//
// The time runs to the right. A key is a little diamond: click it to jump to
// that moment, drag it to another time. The line that moves is the time
// marker: drag it on the ruler to see the model at another moment.
//
// This file only draws and says what the pointer does; app.js owns the model
// and works out what changes.

const NAMES = 168; // the width of the name column, in pixels
const PAD = 14; // room before the first second, so a key at 0 is not cut
const SNAP = 0.05; // dragging moves in steps of this many seconds
const STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120]; // the ruler

const el = (className, parent, tag = 'div') => {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
};

/**
 * root : the element the timeline lives in
 * on   : {
 *   seek(time)                the time marker was put somewhere
 *   select(id)                a row was clicked
 *   drag(id, keyId, time)     a key is being dragged (not yet let go)
 *   key(id, keyId, time)      a key was dragged to another time
 * }
 */
export function createTimeline(root, on) {
  const scroll = root.querySelector('#tl-scroll');
  const canvas = root.querySelector('#tl-canvas');
  const ruler = root.querySelector('#tl-ruler');
  const rowsEl = root.querySelector('#tl-rows');
  const head = root.querySelector('#tl-head');

  const rows = new Map(); // id -> { row, name, label, keys: [], sig: '' }
  let model = { rows: [], time: 0, duration: 0, selected: null };
  let zoom = 1;
  let pps = 60; // pixels per second
  let rulerKey = '';
  let held = false; // a drag is on: the scale stays as it is
  let shown = null; // the row that was last brought into sight

  const x = (t) => NAMES + PAD + t * pps;
  const timeAt = (clientX) => Math.max(0, (clientX - canvas.getBoundingClientRect().left - NAMES - PAD) / pps);
  const snap = (t) => Math.round(t / SNAP) * SNAP;

  // The names of the parts stay where they are when the time is scrolled.
  scroll.addEventListener('scroll', () => {
    canvas.style.setProperty('--name-shift', `${scroll.scrollLeft}px`);
  });

  /**
   * Follows the pointer from a press until it is let go. The listeners are on
   * the window, so the diamond can be drawn again while it is being dragged.
   */
  function drag(e, { move, up }) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    let moved = false;
    held = true;
    const onMove = (ev) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      moved = true;
      move(ev, (ev.clientX - startX) / pps);
    };
    const onUp = (ev) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      held = false;
      up(ev, moved);
      api.render(model);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  const seek = (e) => on.seek(Math.max(0, snap(timeAt(e.clientX))));

  ruler.addEventListener('pointerdown', (e) => {
    seek(e);
    drag(e, { move: seek, up: () => {} });
  });

  function makeRow(id) {
    const row = el('tl-row', rowsEl);
    const name = el('tl-name', row, 'span');
    const label = el('tl-label', name, 'span');
    const entry = { row, name, label, keys: [], sig: '' };
    label.addEventListener('click', (e) => { e.stopPropagation(); on.select(id); });
    row.addEventListener('pointerdown', (e) => {
      if (e.target !== row) return;
      on.select(id);
      seek(e);
      drag(e, { move: seek, up: () => {} });
    });
    return entry;
  }

  function makeKey(entry, rowId, keyId) {
    const key = el('tl-key', entry.row);
    key.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      on.select(rowId);
      const from = entry.data.keys.find((k) => k.id === keyId);
      if (!from) return;
      on.seek(from.t);
      let at = from.t;
      drag(e, {
        move: (ev, dt) => {
          at = Math.max(0, snap(from.t + dt));
          on.drag(rowId, keyId, at);
        },
        up: (ev, moved) => { if (moved) on.key(rowId, keyId, at); },
      });
    });
    return key;
  }

  function drawRuler(extent) {
    const step = STEPS.find((s) => s * pps >= 56) || STEPS[STEPS.length - 1];
    const key = `${step}:${pps.toFixed(3)}:${extent.toFixed(2)}`;
    if (key === rulerKey) return;
    rulerKey = key;
    ruler.replaceChildren();
    // The cap over the names: it stays put when the time is scrolled.
    const cap = el('tl-cap', ruler);
    cap.style.width = `${NAMES}px`;
    for (let i = 0; i * step <= extent + 1e-9; i++) {
      const tick = el('tick', ruler);
      tick.style.left = `${x(i * step)}px`;
      tick.textContent = String(Number((i * step).toFixed(2)));
    }
  }

  const api = {
    /**
     * model : { rows: [{ id, name, depth, group, selected, keys: [{ id, t }], here }],
     *           time, duration, selected }
     */
    render(next) {
      model = next;
      const extent = Math.max(6, model.duration * 1.25, model.duration + 2, model.time + 1);
      const room = Math.max(120, scroll.clientWidth - NAMES - PAD - 24);
      if (!held) pps = Math.max(2, (room / extent) * zoom);
      canvas.style.width = `${Math.ceil(x(extent) + 16)}px`;
      drawRuler(extent);

      const seen = new Set();
      model.rows.forEach((data, order) => {
        seen.add(data.id);
        let entry = rows.get(data.id);
        if (!entry) {
          entry = makeRow(data.id);
          rows.set(data.id, entry);
        }
        entry.data = data;
        if (rowsEl.children[order] !== entry.row) rowsEl.insertBefore(entry.row, rowsEl.children[order] || null);
        // The diamonds are made again when the keys of the part are not the
        // same keys in the same order.
        const sig = data.keys.map((k) => k.id).join(',');
        if (entry.sig !== sig) {
          entry.sig = sig;
          for (const k of entry.keys) k.remove();
          entry.keys = data.keys.map((k) => makeKey(entry, data.id, k.id));
        }
        entry.row.className = `tl-row${data.selected ? ' selected' : ''}${data.group ? ' group' : ''}`;
        entry.row.dataset.id = data.id;
        entry.name.style.paddingLeft = `${6 + data.depth * 12}px`;
        entry.name.title = data.name;
        if (entry.label.textContent !== data.name) entry.label.textContent = data.name;
        data.keys.forEach((at, i) => {
          const diamond = entry.keys[i];
          if (!diamond) return;
          diamond.style.left = `${x(at.t)}px`;
          diamond.classList.toggle('on', data.here === i);
          diamond.title = `Key ${i + 1} at ${Number(at.t.toFixed(2))} s. Drag it to another time.`;
        });
      });
      for (const [id, entry] of rows) {
        if (!seen.has(id)) {
          entry.row.remove();
          rows.delete(id);
        }
      }
      // A part that is picked: bring its row into sight.
      if (model.selected !== shown) {
        shown = model.selected;
        const entry = rows.get(shown);
        if (entry) {
          const top = entry.row.offsetTop - ruler.offsetHeight;
          const bottom = entry.row.offsetTop + entry.row.offsetHeight;
          if (top < scroll.scrollTop) scroll.scrollTop = top;
          else if (bottom > scroll.scrollTop + scroll.clientHeight) scroll.scrollTop = bottom - scroll.clientHeight;
        }
      }
      api.setTime(model.time, false);
    },
    /** Moves the time marker only (cheap, used while playing). */
    setTime(time, follow) {
      model.time = time;
      head.style.left = `${x(time)}px`;
      if (follow) {
        const left = x(time) - scroll.scrollLeft;
        if (left > scroll.clientWidth - 40 || left < NAMES) scroll.scrollLeft = Math.max(0, x(time) - NAMES - PAD - 40);
      }
    },
    /** Shows more time, or less. */
    zoomBy(factor) {
      const before = zoom;
      zoom = Math.min(64, Math.max(1, zoom * factor));
      if (zoom === before) return;
      const centre = model.time;
      api.render(model);
      scroll.scrollLeft = Math.max(0, x(centre) - scroll.clientWidth / 2);
    },
  };
  return api;
}
