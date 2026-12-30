import { describe, expect, test } from 'vitest';
import { afterQuiet, hoursAt, nextHours, type Hours } from './hours.ts';

const DAY: Hours = { from: '09:00', to: '22:00' };
const ISTANBUL = 'Europe/Istanbul'; // three hours ahead of UTC all year
const BERLIN = 'Europe/Berlin'; // an hour ahead, two from 28 March 2027 on
const at = (text: string) => new Date(text);
/** Four quiet hours, as in the default settings. */
const ask = (now: string, since: string, timezone = ISTANBUL, hours = DAY) =>
  afterQuiet(at(now), at(since), '4h', hours, timezone)?.toISOString();

describe('when somebody has been quiet for too long', () => {
  test('four hours count from the last sign', () => {
    expect(ask('2027-03-01T09:10:00Z', '2027-03-01T09:00:00Z')).toBe('2027-03-01T13:00:00.000Z');
  });

  test('the first question comes at one in the afternoon at the earliest', () => {
    // Last seen at ten in the evening, or not at all since yesterday at noon.
    expect(ask('2027-03-02T03:00:00Z', '2027-03-01T19:00:00Z')).toBe('2027-03-02T10:00:00.000Z');
    expect(ask('2027-03-02T06:30:00Z', '2027-03-01T09:00:00Z')).toBe('2027-03-02T10:00:00.000Z');
  });

  test('what would fall into the night waits for the next day and starts anew', () => {
    // Last seen at half past six: four hours later it is half past ten in the evening.
    expect(ask('2027-03-01T15:30:00Z', '2027-03-01T15:30:00Z')).toBe('2027-03-02T10:00:00.000Z');
    // At six in the evening it is still possible, exactly at ten.
    expect(ask('2027-03-01T15:00:00Z', '2027-03-01T15:00:00Z')).toBe('2027-03-01T19:00:00.000Z');
  });

  test('what is overdue is now, but never at night', () => {
    // The server was down, or the phone was not connected.
    expect(ask('2027-03-01T14:00:00Z', '2027-03-01T09:00:00Z')).toBe('2027-03-01T14:00:00.000Z');
    expect(ask('2027-03-01T19:00:01Z', '2027-03-01T09:00:00Z')).toBe('2027-03-02T10:00:00.000Z');
  });

  test('summer time changes the clock, not the four hours', () => {
    // On 28 March the clocks in Berlin go from two to three. Nine o'clock is an hour earlier than the day before.
    expect(ask('2027-03-27T05:00:00Z', '2027-03-26T20:00:00Z', BERLIN)).toBe('2027-03-27T12:00:00.000Z');
    expect(ask('2027-03-28T05:00:00Z', '2027-03-27T20:00:00Z', BERLIN)).toBe('2027-03-28T11:00:00.000Z');
    // Four hours over the jump are four real hours, although the clock says five.
    const night: Hours = { from: '00:00', to: '08:00' };
    expect(ask('2027-03-27T23:00:00Z', '2027-03-27T23:00:00Z', BERLIN, night)).toBe(
      '2027-03-28T03:00:00.000Z',
    );
  });

  test('in another time zone the day begins somewhere else', () => {
    // Noon in Istanbul is four in the morning in New York, and the clock there decides.
    expect(ask('2027-03-01T09:00:00Z', '2027-03-01T08:00:00Z', 'America/New_York')).toBe(
      '2027-03-01T18:00:00.000Z',
    );
  });

  test('hours that are too short for it never lead to a question', () => {
    expect(
      ask('2027-03-01T09:00:00Z', '2027-03-01T09:00:00Z', ISTANBUL, { from: '09:00', to: '11:00' }),
    ).toBe(undefined);
  });
});

test('the hours a moment lies in, and when they begin again', () => {
  expect(hoursAt(at('2027-03-01T05:59:00Z'), DAY, ISTANBUL)).toBe(null);
  expect(hoursAt(at('2027-03-01T06:00:00Z'), DAY, ISTANBUL)).toEqual({
    from: at('2027-03-01T06:00:00Z'),
    to: at('2027-03-01T19:00:00Z'),
  });
  expect(nextHours(at('2027-03-01T05:00:00Z'), DAY, ISTANBUL)).toEqual(at('2027-03-01T06:00:00Z'));
  expect(nextHours(at('2027-03-01T06:00:00Z'), DAY, ISTANBUL)).toEqual(at('2027-03-02T06:00:00Z'));
  expect(nextHours(at('2027-03-01T05:00:00Z'), DAY, ISTANBUL, '2027-03-09')).toEqual(
    at('2027-03-09T06:00:00Z'),
  );
});
