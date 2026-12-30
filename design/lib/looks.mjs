// How a picture is taken. The first one has no suffix.
export const LOOKS = {
  tr: { suffix: '', lang: 'tr' },
  dark: { suffix: '-dark', lang: 'tr', dark: true },
  en: { suffix: '-en', lang: 'en' },
  ar: { suffix: '-ar', lang: 'ar' },
  big: { suffix: '-big', lang: 'tr', scale: 1.3 },
  // The hard cases: the longest words, the longest names.
  de: { suffix: '-de', lang: 'de', scale: 1.3 },
  // The languages without a text of their own in `t` read English there; pages with a table of words have them all.
  fr: { suffix: '-fr', lang: 'fr' }, es: { suffix: '-es', lang: 'es' }, pt: { suffix: '-pt', lang: 'pt' },
  huge: { suffix: '-200', lang: 'tr', scale: 2 }, 'de-huge': { suffix: '-de-200', lang: 'de', scale: 2 }, 'ar-huge': { suffix: '-ar-200', lang: 'ar', scale: 2 },
  long: { suffix: '-long', lang: 'tr', names: { Mehmet: 'Maximilian-Alexander', Nermin: 'Büyükanneannem Nermin' } },
  many: { suffix: '-many', lang: 'tr', many: true },
  'many-big': { suffix: '-many-big', lang: 'tr', scale: 1.3, many: true },
  'long-big': { suffix: '-long-big', lang: 'tr', scale: 1.3, names: { Mehmet: 'Maximilian-Alexander', Nermin: 'Büyükanneannem Nermin' } },
};
/** Puts the long names into sentences that were written with the short ones. */
export const rename = (body, names) => Object.entries(names ?? {}).reduce((s, [short, long]) => s.replace(new RegExp(`(?<!${long.split(' ')[0]} |[\\p{L}-])${short}(?!\\p{L})`, 'gu'), long), body);
/** What the five leading screens are shown in. */
export const ALL = ['tr', 'dark', 'ar', 'big', 'en'];

export const html = (body, { lang, dark, scale = 1, css = '', width = 360, height = 800 }) => `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" data-theme="${dark ? 'dark' : 'light'}" style="--s:${scale}">
<head><meta charset="utf-8"><title>Fambrella</title><link rel="stylesheet" href="/design/style.css"><style>
html, body { width: ${width}px; height: ${height}px; } .phone { width: ${width}px; height: ${height}px; }
${css}</style></head><body><main class="phone">${body}</main></body></html>`;

/** Runs inside the page before the picture: what a layout in the app decides by measuring. */
export const SETTLE = `(async () => {
  await document.fonts.ready;
  // The four words of the tab bar have one size: the largest at which the longest of them fits its place.
  const tabs = [...document.querySelectorAll('.tab > .caption')];
  if (tabs.length) {
    const wide = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; };
    const room = Math.min(...tabs.map((t) => t.parentElement.clientWidth)) - 2, most = Math.max(...tabs.map(wide)), size = parseFloat(getComputedStyle(tabs[0]).fontSize);
    if (most > room) for (const t of tabs) t.style.fontSize = Math.max(11, Math.floor(size * room / most * 10) / 10) + 'px';
  }
  // The chosen chip stands in the middle of its row, as far as the ends of the row allow.
  for (const on of document.querySelectorAll('.chip.on')) {
    const row = on.parentElement, a = row.getBoundingClientRect(), b = on.getBoundingClientRect();
    if (row.scrollWidth > row.clientWidth + 1) row.scrollLeft += (b.left + b.right - a.left - a.right) / 2;
  }
  // No word is broken: a title gets smaller until its longest word fits the line.
  for (const title of document.querySelectorAll('.title, .display')) for (let i = 0; i < 40 && title.scrollWidth > title.clientWidth + 1 && getComputedStyle(title).display !== 'inline'; i++) title.style.cssText += ';font-size:' + (parseFloat(getComputedStyle(title).fontSize) - .5) + 'px';
  // A bubble is as wide as its longest line, not as wide as it may be.
  for (const b of document.querySelectorAll('.bubble')) {
    const r = document.createRange(); r.selectNodeContents(b);
    const css = getComputedStyle(b), lines = new Map(); // words and numbers of one Arabic line are several boxes
    for (const { top, left, right } of r.getClientRects()) { const at = [...lines.keys()].find((y) => Math.abs(y - top) < 8) ?? top, [l, e] = lines.get(at) ?? [left, right]; lines.set(at, [Math.min(l, left), Math.max(e, right)]); }
    if (lines.size > 1 && !b.querySelector('*')) b.style.width = Math.ceil(Math.max(...[...lines.values()].map(([l, e]) => e - l)) + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight)) + 'px';
  }
  // More below the edge: the page fades above its buttons.
  for (const s of document.querySelectorAll('.scroll')) if (s.scrollHeight > s.clientHeight + 1 && s.nextElementSibling?.matches('.bottom, .foot, .answers-row')) s.classList.add('more');
  // A number stays with the word that belongs to it.
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode()); ) if (/\\d[.%]? \\p{L}/u.test(node.data)) node.data = node.data.replace(/(\\d[.%]?) (?=\\p{L})/gu, '$1\u00a0');
})()`;

/** Runs inside the page: finds what the eye may miss. */
export const CHECK = `(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
  const urls = [...document.querySelectorAll('.map')].map((m) => getComputedStyle(m).backgroundImage.match(/url\\("(.+?)"\\)/)?.[1]).filter(Boolean);
  const found = [];
  for (const u of urls) if (!(await fetch(u)).ok) found.push('no map ' + u.split('/').pop());
  const phone = document.querySelector('.phone').getBoundingClientRect();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode()); ) {
    const words = node.data.trim(), el = node.parentElement;
    if (!words || el.closest('.ph, .face, .statusbar, svg, style, .loose')) continue;
    const css = getComputedStyle(el), size = parseFloat(css.fontSize);
    if (size < 13) found.push(size + 'px "' + words.slice(0, 24) + '"');
    const range = document.createRange(); range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (!el.closest('.canopy') && (box.left < phone.left - .5 || box.right > phone.right + .5)) found.push('outside "' + words.slice(0, 24) + '"');
    for (let up = el; up && up !== document.body; up = up.parentElement) {
      const c = getComputedStyle(up);
      if (c.overflowX === 'visible' && c.overflowY === 'visible') continue;
      const b = up.getBoundingClientRect();
      if (c.textOverflow === 'ellipsis' && up.scrollWidth > up.clientWidth + 1) { found.push('cut "' + words.slice(0, 24) + '"'); break; }
      if (!up.matches('.phone, .scroll, .loose') && (box.right > b.right + 1 || box.left < b.left - 1)) { found.push('cut "' + words.slice(0, 24) + '"'); break; }
    }
  }
  for (const tap of document.querySelectorAll('[data-tap]')) {
    const b = tap.getBoundingClientRect();
    if (b.width < 47.5 || (b.height < 47.5 && !tap.matches('.dense'))) found.push('small target ' + Math.round(b.width) + 'x' + Math.round(b.height) + ' "' + tap.innerText.replace(/\\s+/g, ' ').slice(0, 20) + '"');
  }
  return [...new Set(found)];
})()`;
