// Photographs the screens.
//   node design/shoot.mjs                      everything
//   node design/shoot.mjs map/home daily       only these screens or slices
//   node design/shoot.mjs map/home --looks=tr,dark
//   node design/shoot.mjs maps [view] [--again]   the views of the map
//   node design/shoot.mjs sheet <name> <screen …>  a contact sheet of pictures that exist
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openChrome } from './lib/chrome.mjs';
import { CHECK, LOOKS, SETTLE, html, rename } from './lib/looks.mjs';
import { capture, mapPages, views } from './lib/maps.mjs';
import { DESIGN, OUT } from './lib/paths.mjs';
import { kit } from './lib/pieces.mjs';
import { serve } from './lib/server.mjs';
import { sheetPage } from './lib/sheet.mjs';

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')).map(([k, v]) => [k, v ?? true]));
const words = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const PNG = path.join(OUT, 'png');

const screens = [];
for (const file of fs.readdirSync(path.join(DESIGN, 'screens')).filter((f) => f.endsWith('.mjs')).sort()) {
  const module = await import(pathToFileURL(path.join(DESIGN, 'screens', file)));
  const slice = module.slice ?? file.slice(0, -4); // several files may add to one slice
  Object.assign(views, module.views ?? {});
  for (const [name, screen] of Object.entries(module.default)) screens.push({ slice, name, id: `${slice}/${name}`, css: module.css, ...screen });
}

const pages = new Map(mapPages);
let jobs = [];
if (words[0] === 'sheet') {
  const files = words.slice(2).flatMap((w) => {
    const dir = path.join(PNG, path.dirname(w));
    const base = path.basename(w);
    if (fs.existsSync(path.join(PNG, `${w}.png`))) return [`${w}.png`];
    return fs.existsSync(path.join(PNG, w)) ? fs.readdirSync(path.join(PNG, w)).filter((f) => f.endsWith('.png')).map((f) => `${w}/${f}`)
      : fs.readdirSync(dir).filter((f) => f.startsWith(base)).map((f) => `${path.dirname(w)}/${f}`);
  });
  const { page, width, height } = sheetPage(files, Number(flags.columns ?? 5), Number(flags.scale ?? 1), Boolean(flags.dark));
  pages.set('/sheet', page);
  jobs = [{ url: '/sheet', file: path.join(OUT, 'sheets', `${words[1]}.png`), width, height, scale: Number(flags.density ?? 1) }];
} else if (words[0] !== 'maps') {
  const wanted = screens.filter((s) => !words.length || words.some((w) => s.id === w || s.slice === w || s.id.startsWith(`${w}*`)));
  if (words.length && !wanted.length) throw new Error(`Nothing called ${words.join(', ')}. There is: ${screens.map((s) => s.id).join(' ')}`);
  for (const s of wanted) for (const look of flags.looks ? flags.looks.split(',') : s.looks ?? ['tr']) {
    const l = LOOKS[look], url = `/page/${s.id}${l.suffix}`;
    pages.set(url, html(rename(s.render(kit(l)), l.names), { ...l, css: s.css, width: s.width, height: s.height }));
    jobs.push({ url, file: path.join(PNG, `${s.id}${l.suffix}.png`), width: s.width, height: s.height, check: true });
  }
}

const server = await serve(pages);
if (words[0] === 'maps') {
  const chrome = await openChrome({ gpu: true });
  try { await capture(chrome, server.base, words.length > 1 ? words.slice(1) : undefined, flags.again); } finally { await chrome.close(); server.close(); }
} else {
  const chrome = await openChrome();
  try {
    for (const job of jobs) {
      await chrome.open(server.base + job.url, job);
      if (job.check) await chrome.run(SETTLE);
      const found = job.check ? await chrome.run(CHECK) : (await chrome.run('Promise.all([...document.images].map((i) => i.decode())).then(() => document.fonts.ready).then(() => null)'), []);
      await chrome.shoot(job.file);
      console.log(path.relative(OUT, job.file).replaceAll('\\', '/'), found?.length ? `\n   ${found.join('\n   ')}` : '');
    }
    for (const line of chrome.log) console.log('  page:', line);
  } finally { await chrome.close(); server.close(); }
}
