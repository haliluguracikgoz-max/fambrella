import { html, safe } from '../html.js';
import { down, check } from '../icons.js';
import { LANGUAGES, language, pathOf } from '../languages.js';

/**
 * The frame of every page.
 *
 * `site` holds config, files and the texts of the whole site; `page` is a name from PAGES, or null for pages that exist once
 * for all languages (invitation, wrong address). `self` is the address those pages use to switch the language.
 */
export function layout({ site, code, page = null, self = '/', style, over = false, script = null, body, ...head }) {
  const { config, files } = site;
  const texts = site.content[code].site;
  const lang = language(code);
  // Long words carry soft hyphens for narrow screens. In a tab or a link preview they could become visible.
  const [title, description] = [head.title, head.description].map((text) => text.replaceAll('\u00AD', ''));
  const address = (path) => `${config.publicUrl}${path}`;
  const other = (target) => (page ? `${pathOf(page, target)}?lang=${target}` : `${self}?lang=${target}`);
  const fonts = ['/fonts/figtree.woff2', ...(code === 'ar' ? ['/fonts/arabic-400.woff2', '/fonts/arabic-600.woff2'] : [])];

  return html`<!DOCTYPE html>
<html lang="${lang.tag}" dir="${lang.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
${
  page
    ? html`<link rel="canonical" href="${address(pathOf(page, code))}">
${LANGUAGES.map((l) => html`<link rel="alternate" hreflang="${l.code}" href="${address(pathOf(page, l.code))}">\n`)}<link rel="alternate" hreflang="x-default" href="${address(pathOf(page, 'en'))}">`
    : html`<meta name="robots" content="noindex">`
}
${fonts.map((font) => html`<link rel="preload" href="${files.url(font)}" as="font" type="font/woff2" crossorigin>\n`)}<style>${safe(style.css)}</style>
<meta name="theme-color" content="${over ? '#141e33' : '#f6f7fa'}" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="${over ? '#1b2740' : '#0b1220'}" media="(prefers-color-scheme: dark)">
<link rel="icon" href="${files.url('/brand/favicon.ico')}" sizes="32x32">
<link rel="icon" href="${files.url('/brand/favicon.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${files.url('/brand/apple-touch-icon.png')}">
<meta property="og:site_name" content="Fambrella">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:locale" content="${lang.og}">
${page && html`<meta property="og:url" content="${address(pathOf(page, code))}">`}
<meta property="og:image" content="${address(files.url(`/brand/og-${code}.png`))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${site.content[code].home.hero.title}">
<meta name="twitter:card" content="summary_large_image">
</head>
<body>
<a class="skip" href="#main">${texts.skip}</a>
<header class="${over ? 'top over' : 'top'} wrap">
<a class="brand" href="${pathOf('home', code)}" aria-label="${texts.homeLink}">${over ? name(files) : lockup(files)}</a>
<button class="language" type="button" popovertarget="languages" data-short="${code.toUpperCase()}" aria-label="${texts.language} ${lang.name}"><span>${lang.name}</span>${down}</button>
<div class="languages" id="languages" popover>
<ul>
${LANGUAGES.map((l) => html`<li><a href="${other(l.code)}" hreflang="${l.code}" lang="${l.code}" rel="nofollow"${l.code === code && safe(' aria-current="true"')}>${l.name}${l.code === code && check}</a></li>\n`)}</ul>
</div>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
<div class="wrap">
<ul class="links">
${['help', 'privacy', 'terms', 'delete'].map((name) => html`<li><a href="${pathOf(name, code)}"${name === page && safe(' aria-current="page"')}>${texts[name]}</a></li>\n`)}<li>${mail(config)}</li>
</ul>
<p>© ${site.year} Fambrella</p>
<nav aria-label="${texts.language}">
<ul>
${LANGUAGES.map((l) => html`<li><a href="${other(l.code)}" hreflang="${l.code}" lang="${l.code}" rel="nofollow"${l.code === code && safe(' aria-current="true"')}>${l.name}</a></li>\n`)}</ul>
</nav>
</div>
</footer>
${script && html`<script src="${files.url(script)}" type="module"></script>`}
</body>
</html>
`;
}

/** Turns the addresses in our texts into real ones: `page:privacy#kvkk` is a place on this site, in the same language. */
export const links = (code) => (href) => {
  const inside = /^page:(\w+)(#[a-z0-9-]+)?$/.exec(href);
  return inside ? `${pathOf(inside[1], code)}${inside[2] ?? ''}` : href;
};

/** The support address as a link. If it has to break, it breaks after the @. */
export function mail({ support }) {
  const [name, host] = support.split('@');
  return html`<a href="mailto:${support}">${name}@<wbr>${host}</a>`;
}

// The files in public/brand carry the names they have in brand/logo, so a new logo is a copy.

/** The name alone, for the header over the umbrella: the umbrella itself is already there. */
function name(files) {
  return html`<img src="${files.url('/brand/wordmark-dark.svg')}" width="107" height="20" alt="">`;
}

function lockup(files) {
  return html`<picture><source srcset="${files.url('/brand/lockup-horizontal-dark.svg')}" media="screen and (prefers-color-scheme: dark)"><img src="${files.url('/brand/lockup-horizontal.svg')}" width="154" height="30" alt=""></picture>`;
}

/** "Coming soon" until PLAY_URL is set, then the way to the store. */
export function store(site, code) {
  const texts = site.content[code].site;
  return site.config.playUrl
    ? html`<div class="store"><a class="button" href="${site.config.playUrl}" rel="noopener">${texts.get}</a><p>${texts.getNote}</p></div>`
    : html`<div class="store"><p><strong>${texts.soon}</strong>${texts.soonNote}</p></div>`;
}
