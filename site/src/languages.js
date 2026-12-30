// The seven languages, their addresses and how one is chosen for a visitor.

export const LANGUAGES = [
  { code: 'tr', tag: 'tr', name: 'Türkçe', dir: 'ltr', dates: 'tr-TR', og: 'tr_TR' },
  { code: 'en', tag: 'en', name: 'English', dir: 'ltr', dates: 'en-GB', og: 'en_GB' },
  { code: 'fr', tag: 'fr', name: 'Français', dir: 'ltr', dates: 'fr-FR', og: 'fr_FR' },
  { code: 'de', tag: 'de', name: 'Deutsch', dir: 'ltr', dates: 'de-DE', og: 'de_DE' },
  { code: 'es', tag: 'es', name: 'Español', dir: 'ltr', dates: 'es-ES', og: 'es_ES' },
  { code: 'pt', tag: 'pt-BR', name: 'Português', dir: 'ltr', dates: 'pt-BR', og: 'pt_BR' },
  { code: 'ar', tag: 'ar', name: 'العربية', dir: 'rtl', dates: 'ar-u-nu-latn', og: 'ar_AR' },
];

export const DEFAULT = 'tr';
/** For readers whose languages we do not have. */
export const FALLBACK = 'en';

const BY_CODE = new Map(LANGUAGES.map((language) => [language.code, language]));

export const language = (code) => BY_CODE.get(code);
export const isLanguage = (code) => BY_CODE.has(code);

/** Turkish has its own words at the root; every other language uses the English words under its code. */
export const PAGES = {
  home: { tr: '/', slug: '' },
  help: { tr: '/yardim', slug: 'help' },
  privacy: { tr: '/gizlilik', slug: 'privacy' },
  terms: { tr: '/kosullar', slug: 'terms' },
  delete: { tr: '/hesap-sil', slug: 'delete-account', also: '/delete' },
};

export function pathOf(page, code) {
  return code === DEFAULT ? PAGES[page].tr : `/${code}/${PAGES[page].slug}`;
}

/** Best match for an Accept-Language header, or null when the header is missing or empty. */
export function fromHeader(header) {
  if (!header) return null;
  const wanted = header
    .split(',')
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const weight = q ? Number.parseFloat(q.slice(2)) : 1;
      return { code: tag.trim().slice(0, 35).split('-')[0].toLowerCase(), weight: Number.isFinite(weight) ? weight : 0, index };
    })
    .filter((entry) => entry.code && entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  if (wanted.length === 0) return null;
  return wanted.find((entry) => isLanguage(entry.code))?.code ?? FALLBACK;
}

/** Order: the address, the reader's earlier choice, the browser, then `otherwise`. */
export function choose({ query, cookie, header }, otherwise = DEFAULT) {
  if (isLanguage(query)) return query;
  if (isLanguage(cookie)) return cookie;
  return fromHeader(header) ?? otherwise;
}
