// Puts headline and screen together: the pictures of the Google Play listing.
//
//   node store/tool/pictures.mjs <folder> [<language> ...] [--out=<folder>]
//
// <folder>/<language>/<picture>.png is a photograph of the app, for example `tr-TR/map.png`. Which
// pictures there are, in which order and with which headline: `store/listing/<language>/pictures.json`;
// what each of them shows: `store/screenshots/plan.md`.
//
// Google takes 1080 x 1920 without transparency. A photograph in the shape of 9:16 fills the
// picture best (`adb shell wm size 1080x1920`, `adb shell wm density 420`); others get narrower.
// `sheet.png` shows everything at a glance.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome } from '../../design/lib/chrome.mjs';
import { serve } from '../../design/lib/server.mjs';

const STORE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LANGUAGES = ['tr-TR', 'en-US', 'fr-FR', 'de-DE', 'es-ES', 'pt-BR', 'ar'];
const WIDTH = 1080;
const HEIGHT = 1920;
const TOP = 384; // a fifth: more words are not allowed, https://support.google.com/googleplay/android-developer/answer/9866151

const image = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const face = (family, weight, file) => `@font-face { font-family: ${family}; font-weight: ${weight}; src: url(/app/assets/fonts/${file}.ttf); }`;

const page = (language, body, css) => `<!doctype html>
<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><style>
${face('Figtree', 600, 'Figtree-SemiBold')}
${face('Plex', 600, 'IBMPlexSansArabic-SemiBold')}
* { margin: 0; box-sizing: border-box; }
body { background: #E3E7EF; color: #141E33; font: 600 72px/1.15 Figtree, Plex; }
${css}</style>${body}</html>`;

const picture = (language, headline, file) => page(language, `<h1>${escape(headline)}</h1><img src="${image(file)}">`, `
body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; display: flex; flex-direction: column; align-items: center; }
h1 { width: 864px; height: ${TOP}px; padding-bottom: 60px; display: flex; align-items: flex-end; font: inherit; letter-spacing: ${language === 'ar' ? 0 : '-.02em'}; text-wrap: balance; white-space: pre-line; }
img { height: ${HEIGHT - TOP}px; border-radius: 40px 40px 0 0; box-shadow: 0 24px 72px rgb(20 30 51 / .16); }`);

const sheet = (rows) => page('en', rows.map((files) => `<div>${files.map((file) => `<img src="${image(file)}">`).join('')}</div>`).join(''), `
body { width: max-content; padding: 24px; background: #fff; }
div { display: flex; gap: 16px; margin-bottom: 24px; } img { width: 270px; height: 480px; border-radius: 12px; }`);

/** Runs in the page: how many lines the headline has, and whether everything has been loaded. */
const LINES = `(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((one) => one.decode()));
  const range = document.createRange();
  const head = document.querySelector('h1');
  if (!head) return 0;
  range.selectNodeContents(head);
  return new Set([...range.getClientRects()].map((box) => Math.round(box.bottom / 40))).size;
})()`;

const words = process.argv.slice(2).filter((word) => !word.startsWith('--'));
const out = resolve(process.argv.find((word) => word.startsWith('--out='))?.slice(6) ?? join(STORE, 'out', 'pictures'));
if (!words.length) {
  console.error('node store/tool/pictures.mjs <folder> [<language> ...] [--out=<folder>]');
  process.exit(2);
}
const [folder, ...only] = words;
const languages = only.length ? only : LANGUAGES;

const jobs = languages.flatMap((language) => {
  const { headline } = JSON.parse(readFileSync(join(STORE, 'listing', language, 'pictures.json'), 'utf8'));
  return Object.entries(headline).map(([name, text], index) => ({ language, name, text, from: join(resolve(folder), language, `${name}.png`), file: join(out, language, `${index + 1}-${name}.png`) }));
});
const missing = jobs.filter(({ from }) => !existsSync(from));
const problems = missing.map(({ language, name }) => `${language}/${name}.png is missing`);

const pages = new Map();
const server = await serve(pages);
const chrome = await openChrome();
try {
  const taken = jobs.filter((job) => !missing.includes(job));
  for (const { language, name, text, from, file } of taken) {
    pages.set('/picture', picture(language, text, from));
    await chrome.open(`${server.base}/picture`, { width: WIDTH, height: HEIGHT, scale: 1 });
    const lines = await chrome.run(LINES);
    if (lines > 2) problems.push(`${language}, ${name}: the headline has ${lines} lines, at most 2`);
    await chrome.shoot(file);
  }
  const rows = languages.map((language) => taken.filter((job) => job.language === language).map(({ file }) => file)).filter((row) => row.length);
  if (rows.length) {
    pages.set('/sheet', sheet(rows));
    await chrome.open(`${server.base}/sheet`, { width: 48 + 8 * 286 - 16, height: 24 + rows.length * 504, scale: 1 });
    await chrome.run(LINES);
    await chrome.shoot(join(out, 'sheet.png'));
  }
  console.log(`${taken.length} pictures in ${out}`);
} finally {
  await chrome.close();
  server.close();
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
