import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

/** Writes the service worker, with a list of every file of the finished site. */
export const offline = () => ({
  name: 'offline',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const found = await readdir(dir, { recursive: true, withFileTypes: true });
      const names = found
        .filter((entry) => entry.isFile())
        .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('//', '/').slice(dir.pathname.length))
        .sort();
      const worker = await readFile(new URL('worker.js', import.meta.url), 'utf8');
      const hash = createHash('sha256').update(worker);
      for (const name of names) hash.update(name).update(await readFile(new URL(name, dir)));
      const files = names.map((name) => `./${name.replace(/index\.html$/, '')}`);
      const head = `const VERSION = '${hash.digest('hex').slice(0, 12)}';\nconst FILES = ${JSON.stringify(files)};\n`;
      await writeFile(new URL('sw.js', dir), head + worker);
    },
  },
});
