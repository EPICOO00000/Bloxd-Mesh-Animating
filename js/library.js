// The models you made: kept in this browser, saved to a file, or sent to
// someone else in a link.

import { fromJSON, toJSON } from './scene.js';

const KEY = 'bloxd-mesh-studio.models';

const read = () => {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const write = (list) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    // The browser will not let us keep it: the model is still in the studio.
  }
};

/** Every model kept in this browser, the newest first. */
export function listModels() {
  return read().sort((a, b) => (b.when || 0) - (a.when || 0));
}

/** Keeps a model, or puts it back where it was. */
export function putModel(model, id) {
  const list = read();
  const data = toJSON(model);
  const entry = {
    id: id || `m${Date.now().toString(36)}`,
    name: data.name,
    when: Date.now(),
    data,
  };
  const at = list.findIndex((m) => m.id === entry.id);
  if (at >= 0) list[at] = entry;
  else list.unshift(entry);
  write(list);
  return entry;
}

/** Takes a model out of the browser. */
export function removeModel(id) {
  write(read().filter((m) => m.id !== id));
}

/** A model that was kept earlier. */
export function getModel(id) {
  const entry = read().find((m) => m.id === id);
  return entry ? fromJSON(entry.data) : null;
}

/** A link that holds the model in it. */
export function shareLink(model) {
  const text = JSON.stringify(toJSON(model));
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  const base = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const url = new URL(location.href);
  url.hash = `m=${base}`;
  return url.toString();
}

/** The model in a link, if there is one. */
export function readLink() {
  const hash = location.hash.replace(/^#/, '');
  if (!hash.startsWith('m=')) return null;
  try {
    const base = hash.slice(2).replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const text = new TextDecoder().decode(bytes);
    return fromJSON(JSON.parse(text));
  } catch {
    return null;
  }
}

/** The model as a file to save. */
export function fileOf(model) {
  return JSON.stringify(toJSON(model), null, 2);
}

/** A model that was read from a file. */
export function fromFile(text) {
  return fromJSON(JSON.parse(text));
}
