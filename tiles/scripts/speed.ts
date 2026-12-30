/**
 * Measures how fast a running map service sends the tiles of three cities:
 *
 *   node scripts/speed.ts https://tiles.example.com
 *
 * 100 tiles each, from zoom 12 to 15, six at a time as phones ask for them. First past the CDN, so that the service
 * itself has to answer, then the same once more, and then twice through the CDN.
 */
const address = (process.argv[2] ?? "http://localhost:8080").replace(/\/+$/, "");
const AT_ONCE = 6;

const CITIES: [name: string, lat: number, lng: number][] = [
  ["Berlin", 52.52, 13.405],
  ["İstanbul", 41.0325, 28.9835],
  ["Dublin", 53.3498, -6.2603],
];

const style = await (await fetch(`${address}/styles/light.json?fresh=${Date.now()}`)).json() as {
  sources: { fambrella: { tiles: [string] } };
};
const [template] = style.sources.fambrella.tiles;

const rounds: [name: string, suffix: string][] = [
  ["from the service, first time", `&fresh=${Date.now()}`],
  ["from the service, again", `&fresh=${Date.now() + 1}`],
  ["through the CDN, first time", ""],
  ["through the CDN, again", ""],
];

console.log(`${"".padEnd(10)}${"".padEnd(30)}   half   95 %   99 %  slowest   KB  from the CDN`);
for (const [city, lat, lng] of CITIES) {
  const tiles = tilesAround(lat, lng);
  for (const [round, suffix] of rounds) {
    const times: number[] = [];
    let bytes = 0;
    let hits = 0;
    let coarse = 0;
    const waiting = [...tiles];
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let tile; (tile = waiting.shift()); ) {
        const started = performance.now();
        const response = await fetch(template.replace("{z}/{x}/{y}", tile) + suffix);
        const body = await response.arrayBuffer();
        times.push(performance.now() - started);
        if (!response.ok) throw new Error(`${tile} answered ${response.status}`);
        bytes += Number(response.headers.get("content-length") ?? body.byteLength);
        if (response.headers.get("x-cache") === "HIT") hits++;
        if (response.headers.get("cache-control") === "public, max-age=60") coarse++;
      }
    }));
    times.sort((a, b) => a - b);
    const at = (share: number) => `${times[Math.ceil(times.length * share) - 1]!.toFixed(0)}`;
    const numbers = [at(0.5).padStart(7), at(0.95).padStart(7), at(0.99).padStart(7), at(1).padStart(9)];
    const note = coarse ? `, ${coarse} without detail` : "";
    console.log(`${city.padEnd(10)}${round.padEnd(30)}${numbers.join("")}${(bytes / times.length / 1000).toFixed(0).padStart(5)}  ${hits} of ${times.length}${note}`);
  }
}

/** Five by five tiles around the place at each of four zooms. */
function tilesAround(lat: number, lng: number): string[] {
  return [12, 13, 14, 15].flatMap((zoom) => {
    const size = 2 ** zoom;
    const x = Math.floor(((lng + 180) / 360) * size);
    const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size);
    return Array.from({ length: 25 }, (_, i) => `${zoom}/${x - 2 + (i % 5)}/${y - 2 + Math.floor(i / 5)}`);
  });
}
