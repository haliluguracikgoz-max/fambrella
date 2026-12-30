// Just enough geometry to walk through a city.

const RADIUS = 6_371_008.8;
const rad = (degrees) => (degrees * Math.PI) / 180;
const deg = (radians) => (radians * 180) / Math.PI;

/** In metres. */
export function distance(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * RADIUS * Math.asin(Math.sqrt(h));
}

/** 0 north, 90 east. */
export function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** So many metres further north and east. */
export function shift({ lat, lng }, north, east = 0) {
  return { lat: lat + deg(north / RADIUS), lng: lng + deg(east / (RADIUS * Math.cos(rad(lat)))) };
}

/** A way through the streets, given by its corners. */
export class Track {
  #marks = [0];

  constructor(corners) {
    this.corners = corners.map(([lat, lng]) => ({ lat, lng }));
    for (let i = 1; i < corners.length; i++) {
      this.#marks.push(this.#marks[i - 1] + distance(this.corners[i - 1], this.corners[i]));
    }
  }

  get length() {
    return this.#marks.at(-1);
  }

  /** Where somebody is after so many metres. */
  at(metres) {
    const m = Math.min(Math.max(metres, 0), this.length);
    const i = Math.max(1, this.#marks.findIndex((mark) => mark >= m));
    const [a, b] = [this.corners[i - 1], this.corners[i]];
    const part = (m - this.#marks[i - 1]) / (this.#marks[i] - this.#marks[i - 1] || 1);
    return { lat: a.lat + (b.lat - a.lat) * part, lng: a.lng + (b.lng - a.lng) * part, heading: bearing(a, b) };
  }

  back() {
    return new Track(this.corners.map(({ lat, lng }) => [lat, lng]).reverse());
  }
}
