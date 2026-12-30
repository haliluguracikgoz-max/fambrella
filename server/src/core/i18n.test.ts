import { expect, test } from 'vitest';
import { createTranslate } from './i18n.ts';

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
