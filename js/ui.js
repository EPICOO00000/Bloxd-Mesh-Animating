// Small helpers for making the panels of the studio. Nothing here knows what a
// mesh is: they only put elements on the page and remember what was typed.

/** An element: el('div', { class: 'x', onclick }, 'text', child) */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'value') node.value = value;
    else if (key === 'checked') node.checked = !!value;
    else if (key === 'selected') node.selected = !!value;
    else if (key === 'disabled') node.disabled = !!value;
    else if (key === 'hidden') node.hidden = !!value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** A button with a label and a title. */
export const button = (label, onclick, opts = {}) => el('button', {
  type: 'button',
  onclick,
  class: opts.class || '',
  title: opts.title || '',
  disabled: opts.disabled,
}, label);

export const row = (...children) => el('div', { class: 'row' }, ...children);

export const label = (text, ...children) => el('label', { class: 'label' }, el('span', { class: 'label-text' }, text), ...children);

/**
 * A number box that says when it is being typed in.
 *
 * The box keeps itself: while it is being typed in the model changes with
 * every sign, and the value is only written down when the box is left. That
 * way one drag of the mouse is one thing to undo, not twenty.
 */
export function numberInput({
  get, set, min = -1e6, max = 1e6, step = 0.1, label: text = '', disabled, onfocus, oncommit,
}) {
  const input = el('input', {
    type: 'number',
    min,
    max,
    step,
    value: round(get()),
    disabled,
    'aria-label': text,
    oninput: () => {
      const value = Number(input.value);
      if (Number.isFinite(value)) set(value);
    },
    onchange: () => {
      input.value = round(get());
      oncommit?.();
    },
    onfocus: () => onfocus?.(),
  });
  input.addEventListener('focus', () => input.select());
  input._get = get; // so the studio can write the current value back into it
  return input;
}

export const round = (v) => String(Number(Number(v).toFixed(3)));

/**
 * A colour box with a colour picker.
 *
 * The picker gives the colour back as "#rrggbb", so that is what `set` is
 * given. The box keeps itself the way the number boxes do: the model changes
 * with every pick, and the way back is only written down when the picker is
 * closed, so one colour is one thing to undo.
 */
export function colorInput({ get, set, label: text = '', onfocus, oncommit }) {
  const input = el('input', {
    type: 'color',
    value: hex(get()),
    'aria-label': text,
    oninput: () => set(input.value),
    onchange: () => oncommit?.(),
    onfocus: () => onfocus?.(),
  });
  return input;
}

/**
 * A colour the way the browser wants it: "#rrggbb".
 *
 * It takes the three numbers a colour is made of, or a colour that is
 * already written this way.
 */
export const hex = (rgb) => {
  if (typeof rgb === 'string') return rgb;
  const parts = Array.isArray(rgb) ? rgb : [0, 0, 0];
  return '#' + parts.map((v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))).toString(16).padStart(2, '0')).join('');
};

export const rgbOf = (text) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(text).trim());
  if (!m) return [200, 200, 200];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** A drop-down. */
export function select({ value, options, onchange, label: text = '' }) {
  const node = el('select', {
    'aria-label': text,
    onchange: () => onchange(node.value),
  }, options.map((o) => el('option', { value: o.value, selected: o.value === value }, o.name)));
  node.value = value;
  return node;
}

/** A tick box with a label. */
export function check({ checked, onchange, text, title }) {
  const input = el('input', { type: 'checkbox', checked, onchange: () => onchange(input.checked) });
  const wrap = el('label', { class: 'check', title }, input, el('span', {}, text));
  return wrap;
}

/**
 * Which sections are open, by name. The inspector is built again every time
 * something is picked, so without this a section would close itself the
 * moment you pick another part.
 */
const foldState = new Map();

/**
 * Makes a section fold away when its head is clicked.
 *
 * The head is a button: it opens the section or closes it again. Every
 * section of the studio works this way, so they all feel the same. Give a
 * section a name and it stays open or closed the way you left it.
 */
export function fold(section, name = '') {
  const head = section.querySelector('.cat-head');
  const body = section.querySelector('.cat-body');
  if (!head || !body) return;
  const show = (open) => {
    section.classList.toggle('open', open);
    body.hidden = !open;
    head.setAttribute('aria-expanded', String(open));
    if (name) foldState.set(name, open);
  };
  head.addEventListener('click', () => show(!section.classList.contains('open')));
  const start = name && foldState.has(name)
    ? foldState.get(name)
    : section.classList.contains('open');
  show(start);
}

/** A section that can be folded away. */
export function category(title, summary, body, opts = {}) {
  const bodyBox = el('div', { class: 'cat-body' }, body);
  const chev = el('span', { class: 'chev', 'aria-hidden': 'true' });
  // The summary may be a node of its own, so it can be kept up to date.
  const sum = summary instanceof Element
    ? summary
    : el('span', { class: 'cat-sum' }, summary);
  const head = el('button', {
    type: 'button',
    class: 'cat-head',
  }, chev, el('span', { class: 'cat-title' }, title), sum);
  const name = opts.name || title;
  const start = foldState.has(name) ? foldState.get(name) : !!opts.open;
  const wrap = el('section', { class: `cat${start ? ' open' : ''}` }, head, bodyBox);
  fold(wrap, name);
  return wrap;
}

/** A short note under a setting. */
export const note = (...children) => el('p', { class: 'note' }, ...children);

/** Shows a message under the timeline for a moment. */
export function say(node, text, ms = 2600) {
  if (!node) return;
  node.textContent = text;
  node.classList.add('show');
  clearTimeout(node._timer);
  node._timer = setTimeout(() => node.classList.remove('show'), ms);
}
