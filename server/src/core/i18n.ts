import { readdirSync, readFileSync } from 'node:fs';
import { IntlMessageFormat } from 'intl-messageformat';
import { LANGS, type Lang } from '../db/schema/users.ts';
import type { TextKey } from '../i18n/index.ts';

export { LANGS, type Lang, type TextKey };

/** A sentence that is not in a language yet. It is written when we know who reads it. */
export interface Text {
  key: TextKey;
  params?: TextParams;
}
export type TextParams = Record<string, TextParam>;
/** Times and days are written in the reader's own time zone, a `Text` and what stands in a `row` in their language. */
export type TextParam =
  string | number | { time: Date } | { day: string } | { dateTime: Date } | { row: string[] } | Text;

export interface Reader {
  lang: Lang;
  timezone: string;
}
export type Translate = (reader: Lang | Reader, key: TextKey, params?: TextParams) => string;

/** Western digits in Arabic, Brazilian Portuguese; the rest as they are. */
const LOCALE: Record<Lang, string> = {
  tr: 'tr',
  en: 'en',
  fr: 'fr',
  de: 'de',
  es: 'es',
  pt: 'pt-BR',
  ar: 'ar-u-nu-latn',
};

export const isRightToLeft = (lang: Lang) => lang === 'ar';
/** Between names and things in a row. Arabic has its own. */
export const comma = (lang: Lang) => (isRightToLeft(lang) ? '، ' : ', ');

/** Spanish says "e" instead of "y" before this sound: "Ana e Isabel", but "agua y hielo". */
const SOUND_I = /^[^\p{L}\p{N}]*h?[iíİ](?![aeoáéó])/iu;
/** Which of the two it is depends on the name that stands there, so it becomes a value of its own. */
const withAnd = (text: string) => text.replace(/ y (\{(\w+)\})/g, ' {$2_and} $1');

type Catalog = Map<string, string>;

/** Reads `src/i18n/<lang>/<module>.json`. Keys that start with `@` are descriptions for translators. */
export function loadCatalog(lang: Lang): Catalog {
  const folder = new URL(`../i18n/${lang}/`, import.meta.url);
  const catalog: Catalog = new Map();
  for (const file of readdirSync(folder)) {
    if (!file.endsWith('.json')) continue;
    const texts = JSON.parse(readFileSync(new URL(file, folder), 'utf8')) as Record<string, unknown>;
    for (const [key, text] of Object.entries(texts)) {
      if (typeof text === 'string') catalog.set(`${file.slice(0, -5)}.${key}`, text);
    }
  }
  return catalog;
}

const DAY: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
/** The first of a month is the only day that is not a plain number: "1er mars", "1º de março". The app does the same. */
const FIRST: Partial<Record<Lang, string>> = { fr: '1er', pt: '1º' };
const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };

export function createTranslate(onMissing: (lang: Lang, key: string) => void = () => {}): Translate {
  const catalogs = new Map(LANGS.map((lang) => [lang, loadCatalog(lang)]));
  const messages = new Map<string, IntlMessageFormat>();
  const dates = new Map<string, Intl.DateTimeFormat>();

  const message = (lang: Lang, key: string): IntlMessageFormat => {
    const id = `${lang}:${key}`;
    let found = messages.get(id);
    if (!found) {
      const own = catalogs.get(lang)?.get(key);
      if (own === undefined) onMissing(lang, key);
      const text = own ?? catalogs.get('en')?.get(key);
      if (text === undefined) throw new Error(`No text for ${key}`);
      const locale = own === undefined ? LOCALE.en : LOCALE[lang];
      found = new IntlMessageFormat(lang === 'es' ? withAnd(text) : text, locale, undefined, {
        ignoreTag: true,
      });
      messages.set(id, found);
    }
    return found;
  };

  const write = (at: Date, reader: Reader, options: Intl.DateTimeFormatOptions): string => {
    const id = `${reader.lang}:${reader.timezone}:${Object.keys(options).join()}`;
    let format = dates.get(id);
    if (!format) {
      format = new Intl.DateTimeFormat(LOCALE[reader.lang], { ...options, timeZone: reader.timezone });
      dates.set(id, format);
    }
    const first = FIRST[reader.lang] ?? '1';
    return format
      .formatToParts(at)
      .map(({ type, value }) => (type === 'day' && value === '1' ? first : value))
      .join('');
  };

  const value = (param: TextParam, reader: Reader): string | number => {
    if (typeof param !== 'object') return param;
    if ('row' in param) return param.row.join(comma(reader.lang));
    if ('time' in param) return write(param.time, reader, TIME);
    if ('dateTime' in param) return write(param.dateTime, reader, { ...DAY, ...TIME });
    if ('day' in param) return write(new Date(`${param.day}T12:00:00Z`), { ...reader, timezone: 'UTC' }, DAY);
    return translate(reader, param.key, param.params);
  };

  const translate: Translate = (to, key, params = {}) => {
    const reader = typeof to === 'string' ? { lang: to, timezone: 'UTC' } : to;
    const values: Record<string, string | number> = {};
    for (const [name, param] of Object.entries(params)) {
      const written = value(param, reader);
      values[name] = written;
      if (reader.lang === 'es') values[`${name}_and`] = SOUND_I.test(String(written)) ? 'e' : 'y';
    }
    return String(message(reader.lang, key).format(values));
  };
  return translate;
}

/** The best of our languages for an `Accept-Language` header, English when none fits. */
export function langFromHeader(header: string | undefined): Lang {
  const wanted = (header ?? '')
    .split(',')
    .map((part) => {
      const [tag = '', ...rest] = part.trim().split(';');
      const quality = rest.map((r) => /^\s*q=([\d.]+)/.exec(r)?.[1]).find(Boolean);
      return { lang: tag.toLowerCase().split('-')[0], quality: quality === undefined ? 1 : Number(quality) };
    })
    .filter((w) => w.quality > 0)
    .sort((a, b) => b.quality - a.quality);
  return wanted.map((w) => LANGS.find((lang) => lang === w.lang)).find((lang) => lang !== undefined) ?? 'en';
}
