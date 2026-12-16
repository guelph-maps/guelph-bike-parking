// Minify the selected release's scripts in place, keeping their URLs and load
// order intact. DevTools can fetch the original source from the separate maps.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { minify } from 'terser';

const dir = '_site/js';
for (const name of readdirSync(dir)) {
  if (!name.endsWith('.js')) continue;
  const file = join(dir, name);
  const source = readFileSync(file, 'utf8');
  const { code, map } = await minify({ [name]: source }, {
    sourceMap: { filename: name, url: `${name}.map`, includeSources: true }
  });
  writeFileSync(file, code);
  writeFileSync(`${file}.map`, map);
}
