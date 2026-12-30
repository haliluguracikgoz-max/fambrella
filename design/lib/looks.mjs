// How a picture is taken. The first one has no suffix.
export const LOOKS = {
  tr: { suffix: '', lang: 'tr' },
  dark: { suffix: '-dark', lang: 'tr', dark: true },
  en: { suffix: '-en', lang: 'en' },
  ar: { suffix: '-ar', lang: 'ar' },
  big: { suffix: '-big', lang: 'tr', scale: 1.3 },
};
/** What the five leading screens are shown in. */
export const ALL = ['tr', 'dark', 'ar', 'big', 'en'];

export const html = (body, { lang, dark, scale = 1, css = '', width = 360, height = 800 }) => `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" data-theme="${dark ? 'dark' : 'light'}" style="--s:${scale}">
<head><meta charset="utf-8"><title>Fambrella</title><link rel="stylesheet" href="/design/style.css"><style>
html, body { width: ${width}px; height: ${height}px; } .phone { width: ${width}px; height: ${height}px; }
${css}</style></head><body><main class="phone">${body}</main></body></html>`;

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
