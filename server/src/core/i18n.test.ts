import { expect, test } from 'vitest';
import { createTranslate, LANGS, type Lang } from './i18n.ts';

const t = createTranslate();

test('Spanish says "e" before a name with the sound i, and "y" before all others', () => {
  const two = (first: string, second: string) => t('es', 'meds.two', { first, second });
  expect(two('Magnesio', 'Ibuprofeno')).toBe('Magnesio e Ibuprofeno');
  expect(two('Ana', 'Íñigo')).toBe('Ana e Íñigo');
  expect(two('Ana', 'Hilda')).toBe('Ana e Hilda');
  expect(two('Agua', 'Hielo')).toBe('Agua y Hielo');
  expect(two('Ibuprofeno', 'Magnesio')).toBe('Ibuprofeno y Magnesio');
  expect(two('Magnesio', '2 Ibuprofeno')).toBe('Magnesio y 2 Ibuprofeno');
});

test('Arabic has its own comma between names', () => {
  const now = (lang: Lang) => t(lang, 'families.nowFirst', { names: { row: ['Ayşe', 'Mehmet', 'Can'] } });
  expect(now('en')).toContain('Ayşe, Mehmet, Can');
  expect(now('ar')).toContain('Ayşe، Mehmet، Can');
});

test('the first of a month is written the way each language does', () => {
  const on = (lang: Lang, day: string) => t(lang, 'calendar.day', { day: { day } });
  expect(LANGS.map((lang) => on(lang, '2027-03-01'))).toEqual([
    '1 Mart Pazartesi',
    'Monday, March 1',
    'Le lundi 1er mars',
    'Montag, 1. März',
    'El lunes, 1 de marzo',
    'segunda-feira, 1º de março',
    'الاثنين، 1 مارس',
  ]);
  // Only the first, and not every day that ends with a one.
  expect(['2027-03-02', '2027-03-11', '2027-03-21', '2027-03-31'].map((day) => on('fr', day))).toEqual([
    'Le mardi 2 mars',
    'Le jeudi 11 mars',
    'Le dimanche 21 mars',
    'Le mercredi 31 mars',
  ]);
  const at = new Date('2027-01-31T23:30:00Z');
  expect(t({ lang: 'pt', timezone: 'Europe/Istanbul' }, 'calendar.day', { day: { dateTime: at } })).toBe(
    'segunda-feira, 1º de fevereiro às 02:30',
  );
});
