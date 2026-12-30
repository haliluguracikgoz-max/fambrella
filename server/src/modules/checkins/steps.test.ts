import { describe, expect, test } from 'vitest';
import { allSteps, nextStep } from './steps.ts';

const at = (time: string) => new Date(`2027-03-01T${time}:00.000Z`);
const USUAL = { louderMin: 5, closeMin: 10, familyMin: 20 };

describe('the steps of a question', () => {
  test('all count from the first question', () => {
    expect(nextStep(1, at('12:00'), USUAL)).toEqual(at('12:05'));
    expect(nextStep(2, at('12:05'), USUAL)).toEqual(at('12:10'));
    expect(nextStep(3, at('12:10'), USUAL)).toEqual(at('12:20'));
    expect(nextStep(4, at('12:20'), USUAL)).toBe(null);
  });

  test('a step that comes late moves the others, so that there is time to answer', () => {
    expect(nextStep(2, at('13:30'), USUAL)).toEqual(at('13:35'));
  });

  test('the screen shows what has happened as it was and what will happen as it is planned', () => {
    expect(allSteps([at('12:00')], at('12:05'), USUAL)).toEqual(['12:00', '12:05', '12:10', '12:20'].map(at));
    expect(allSteps([at('12:00'), at('13:30')], at('13:35'), USUAL)).toEqual(
      ['12:00', '13:30', '13:35', '13:45'].map(at),
    );
    expect(allSteps([at('12:00'), at('12:05'), at('12:10'), at('12:20')], null, USUAL)).toEqual(
      ['12:00', '12:05', '12:10', '12:20'].map(at),
    );
  });
});
