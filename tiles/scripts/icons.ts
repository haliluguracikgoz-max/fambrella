/**
 * Puts the icons of assets/icons (Phosphor, 256 units wide) on one sheet that MapLibre can colour,
 * so the light and the dark map share it. MapLibre reads the sheet at single and at double size.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { distanceField, Pen } from "./outline.ts";

/** Width of an icon on the map, in points. */
const SIZE = 16;
const BORDER = 3;
const RADIUS = 8;

const source = new URL("../assets/icons/", import.meta.url);
const target = new URL("../assets/sprites/", import.meta.url);
mkdirSync(target, { recursive: true });

for (const pixelRatio of [1, 2]) {
  const border = BORDER * pixelRatio;
  const cell = (SIZE + 2 * BORDER) * pixelRatio;
  const files = readdirSync(source).filter((file) => file.endsWith(".svg")).sort();
  const sheet = new Uint8Array(cell * files.length * cell);
  const index: Record<string, object> = {};
  for (const [column, file] of files.entries()) {
    const field = distanceField(outline(readFileSync(new URL(file, source), "utf8"), pixelRatio), border, RADIUS * pixelRatio);
    if (!field) throw new Error(`${file} is empty`);
    // Every icon keeps its place on the 256 grid, so that they line up with each other.
    for (let row = 0; row < field.height + 2 * border; row++) {
      const from = row * (field.width + 2 * border);
      const line = field.pixels.subarray(from, from + field.width + 2 * border);
      sheet.set(line, (SIZE * pixelRatio - field.top + row) * cell * files.length + column * cell + field.left);
    }
    index[file.replace(".svg", "")] = { x: column * cell, y: 0, width: cell, height: cell, pixelRatio, sdf: true };
  }
  const name = pixelRatio === 1 ? "icons" : "icons@2x";
  writeFileSync(new URL(`${name}.png`, target), png(cell * files.length, cell, sheet));
  writeFileSync(new URL(`${name}.json`, target), JSON.stringify(index));
}

/** Reads the path of an icon. Phosphor draws all round parts as circles, so arcs have one radius. */
function outline(svg: string, pixelRatio: number) {
  const pen = new Pen((SIZE * pixelRatio) / 256);
  let [x, y] = [0, 0];
  let [startX, startY] = [0, 0];
  for (const [, path] of svg.matchAll(/ d="([^"]+)"/g)) {
    let control: [number, number] | undefined;
    for (const [, letter, text] of path!.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
      const command = letter!.toUpperCase();
      const relative = command !== letter;
      const numbers = (text!.match(/-?(?:\d*\.\d+|\d+)/g) ?? []).map(Number);
      const count = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7, Z: 0 }[command];
      if (count === undefined) throw new Error(`Path command ${letter} is not supported`);
      for (let i = 0; i === 0 || i < numbers.length; i += count) {
        const [baseX, baseY] = relative ? [x, y] : [0, 0];
        // SVG measures downwards, the pen upwards.
        const px = (value: number) => baseX + value;
        const py = (value: number) => baseY + value;
        const n = numbers.slice(i, i + count);
        const before = control;
        control = undefined;
        if (command === "Z") {
          pen.close();
          [x, y] = [startX, startY];
          break;
        } else if (command === "H") {
          x = px(n[0]!);
          pen.lineTo(x, 256 - y);
        } else if (command === "V") {
          y = py(n[0]!);
          pen.lineTo(x, 256 - y);
        } else {
          const [endX, endY] = [px(n.at(-2)!), py(n.at(-1)!)];
          if (command === "M" && i === 0) {
            pen.moveTo(endX, 256 - endY);
            [startX, startY] = [endX, endY];
          } else if (command === "M" || command === "L") {
            pen.lineTo(endX, 256 - endY);
          } else if (command === "A") {
            if (n[0] !== n[1]) throw new Error("Only circles are supported");
            pen.arcTo(n[0]!, n[3] === 1, n[4] !== 1, endX, 256 - endY);
          } else if (command === "Q") {
            pen.quadraticTo(px(n[0]!), 256 - py(n[1]!), endX, 256 - endY);
          } else {
            const first = command === "C" ? [px(n[0]!), py(n[1]!)] : before ? [2 * x - before[0], 2 * y - before[1]] : [x, y];
            control = [px(n.at(-4)!), py(n.at(-3)!)];
            pen.cubicTo(first[0]!, 256 - first[1]!, control[0], 256 - control[1], endX, 256 - endY);
          }
          [x, y] = [endX, endY];
        }
      }
    }
    pen.close();
  }
  return pen.segments;
}

/** A black picture whose transparency carries the values. */
function png(width: number, height: number, alpha: Uint8Array): Buffer {
  const rows = Buffer.alloc(height * (1 + width * 4));
  for (let i = 0; i < alpha.length; i++) rows[Math.floor(i / width) * (1 + width * 4) + 1 + (i % width) * 4 + 3] = alpha[i]!;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}
