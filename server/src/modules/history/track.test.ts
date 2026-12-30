import { describe, expect, it } from 'vitest';
import type { Point } from '../../core/shapes.ts';
import { beside, recording, type Recording } from './recording.ts';
import { metresBetween, readTrack, type Spot, type Track } from './track.ts';

// A made-up family in Istanbul.
const home: Spot = { id: 'home', lat: 40.9836, lng: 29.0268, radiusM: 150 };
const school: Spot = { id: 'school', lat: 41.0025, lng: 29.0447, radiusM: 200 };
const office: Spot = { id: 'office', lat: 41.0777, lng: 29.0128, radiusM: 200 };
const spots = [home, school, office];

/** Every story is told by twenty phones, each with its own errors. */
const phones = Array.from({ length: 20 }, (_, i) => i + 1);
const START = '2027-03-02T07:00:00+03:00';
const on = (phone: number, at: Point = home, start = START) => recording(start, at, phone);

const read = (phone: Recording, more: { spots?: Spot[]; breaks?: Date[] } = {}) => {
  const [first, last] = [phone.fixes[0], phone.fixes.at(-1)];
  if (!first || !last) throw new Error('This phone recorded nothing');
  return readTrack(phone.fixes, { from: first.at, to: new Date(last.at.getTime() + 1), spots, ...more });
};

const where = (track: Track) => track.stays.map((stay) => stay.placeId ?? 'somewhere');
const minutes = (part: { from: Date; to: Date } | undefined) =>
  part ? (part.to.getTime() - part.from.getTime()) / 60_000 : 0;

describe('at home', () => {
  it.each(phones)('a night with a sleeping phone is one stay (phone %i)', (phone) => {
    const track = read(on(phone).rest(9 * 60));
    expect(where(track)).toEqual(['home']);
    expect(track.moves).toEqual([]);
    expect(minutes(track.stays[0])).toBeGreaterThan(8.5 * 60);
  });

  it.each(phones)('hours of trembling while somebody watches are no walks (phone %i)', (phone) => {
    const track = read(on(phone).rest(180, { every: 8, error: 35 }));
    expect(where(track)).toEqual(['home']);
    expect(track.moves).toEqual([]);
  });

  it.each(phones)('a phone deep inside a building is badly wrong and still at rest (phone %i)', (phone) => {
    const building = beside(home, 5000, 0);
    const track = read(on(phone, building).rest(240, { every: 60, error: 90 }));
    expect(where(track)).toEqual(['somewhere']);
    expect(track.moves).toEqual([]);
    expect(metresBetween(track.stays[0] ?? home, building)).toBeLessThan(60);
  });

  it.each(phones)('walking about the flat is no walk, whatever the phone says (phone %i)', (phone) => {
    const cleaning = on(phone)
      .rest(30)
      .rest(40, { every: 45, error: 25, says: 'walking' })
      .rest(60);
    expect(read(cleaning)).toMatchObject({ stays: [{ placeId: 'home' }], moves: [] });
  });
});
