// Makes the files of the Christmas presents, so they can be opened with the
// Open button of the studio, and used somewhere else.
//
//   node tools/build-presents.mjs

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { EXAMPLES } from '../js/presents.js';
import { toJSON } from '../js/scene.js';

const here = dirname(fileURLToPath(import.meta.url));
const folder = join(here, '..', 'models', 'presents');
await mkdir(folder, { recursive: true });

const fileName = (name) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`;

for (const example of EXAMPLES) {
  const file = join(folder, fileName(example.name));
  const text = `${JSON.stringify(toJSON(example.build()), null, 2)}\n`;
  await writeFile(file, text);
  console.log(`wrote ${file} (${text.length} characters)`);
}
