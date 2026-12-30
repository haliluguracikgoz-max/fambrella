// A small QR encoder for the pictures: version 3, level M, bytes. Room for 42 characters, enough for a link of ours.
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

/** Reed-Solomon: `count` correction bytes for `data`. */
export function correction(data, count) {
  let poly = [1];
  for (let i = 0; i < count; i++) poly = [...poly, 0].map((c, j) => c ^ mul(poly[j - 1] ?? 0, EXP[i]));
  const rest = [...data, ...Array(count).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rest[i]; if (f) poly.forEach((c, j) => { rest[i + j] ^= mul(c, f); }); }
  return rest.slice(data.length);
}
/** The 15 bits that say level M and which mask. */
export function format(mask) {
  let r = mask;
  for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
  return ((mask << 10) | r) ^ 0x5412;
}

export function matrix(text, mask = 0) {
  const size = 29, bytes = [...new TextEncoder().encode(text)];
  if (bytes.length > 42) throw new Error('Too long for this code');
  const bits = `0100${bytes.length.toString(2).padStart(8, '0')}${bytes.map((b) => b.toString(2).padStart(8, '0')).join('')}0000`;
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < 44; i++) data.push(i % 2 ? 0x11 : 0xec);
  const stream = [...data, ...correction(data, 26)];
  const on = Array.from({ length: size }, () => Array(size).fill(false)), fixed = on.map((r) => r.map(() => false));
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < size && y < size) { on[y][x] = v; fixed[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(22 + dx, 22 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  const f = format(mask), bit = (i) => Boolean((f >>> i) & 1);
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - v : v;
      if (fixed[y][x]) continue;
      const b = i < stream.length * 8 ? (stream[i >>> 3] >>> (7 - (i & 7))) & 1 : 0; i++;
      on[y][x] = Boolean(b) !== ((x + y) % 2 === 0);
    }
  }
  return on;
}

/** As one path, always dark on light, also in the dark theme: cameras want it so. */
export function qr(text, size) {
  const m = matrix(text), n = m.length;
  const d = m.flatMap((row, y) => row.map((v, x) => (v ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" style="display:block"><path d="${d}" fill="#141E33"/></svg>`;
}
