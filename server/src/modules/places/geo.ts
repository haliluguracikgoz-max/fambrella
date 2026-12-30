import type { Point } from '../../core/shapes.ts';

const EARTH_M = 6_371_000;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Metres between two points on the ground, as the crow flies. */
export function metresBetween(a: Point, b: Point): number {
  const north = Math.sin(radians(b.lat - a.lat) / 2);
  const east = Math.sin(radians(b.lng - a.lng) / 2);
  const h = north ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * east ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The point that lies this many metres to the east and north. For distances within a city. */
export function moved({ lat, lng }: Point, east: number, north: number): Point {
  const perDegree = radians(1) * EARTH_M;
  return { lat: lat + north / perDegree, lng: lng + east / (perDegree * Math.cos(radians(lat))) };
}
