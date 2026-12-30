/**
 * Makes the two label fonts of the map, so that it is set in the same letters as the app: Latin from
 * Figtree, Arabic from IBM Plex Sans Arabic, every other script from Noto Sans.
 *
 * node scripts/glyphs.ts <folder with the .ttf files> <folder with the Noto Sans glyph files>
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Font, parse } from "opentype.js/dist/opentype.mjs";
import { PbfReader, PbfWriter } from "pbf";
import { distanceField, type Field, Pen } from "./outline.ts";

/** MapLibre's glyph files are drawn at 24 pixels ... */
const SIZE = 24;
/** ... and the ones for Noto Sans have their baseline 25 pixels below zero. */
const BASELINE = 25;
/** MapLibre on phones ignores letters that are larger. */
const LARGEST = 127;

const ARABIC = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufefc]/;

const [typefaces, noto] = process.argv.slice(2);
if (!typefaces || !noto) throw new Error("Usage: node scripts/glyphs.ts <typefaces> <noto>");

for (const weight of ["Regular", "Medium"]) {
  const latin = readFont(`Figtree-${weight}.ttf`);
  const arabic = readFont(`IBMPlexSansArabic-${weight}.ttf`);
  const name = `Fambrella ${weight}`;
  const target = new URL(`../assets/fonts/${name}/`, import.meta.url);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });

  let drawn = 0;
  for (const file of readdirSync(join(noto, `Noto Sans ${weight}`))) {
    const range = file.replace(".pbf", "");
    const glyphs = readGlyphs(readFileSync(join(noto, `Noto Sans ${weight}`, file)));
    for (let code = Number.parseInt(range, 10), end = code + 256; code < end; code++) {
      const letter = String.fromCodePoint(code);
      const font = [latin, ...(ARABIC.test(letter) ? [arabic] : [])].find((each) => each.charToGlyphIndex(letter) > 0);
      const glyph = font && draw(font, code, letter);
      if (glyph) glyphs.set(code, glyph);
      if (glyph) drawn++;
    }
    writeFileSync(new URL(file, target), writeGlyphs(name, range, glyphs));
  }
  console.log(`${name}: ${drawn} letters from Figtree and Plex, the rest from Noto Sans`);
}

function readFont(file: string): Font {
  const { buffer, byteOffset, byteLength } = readFileSync(join(typefaces!, file));
  return parse(buffer.slice(byteOffset, byteOffset + byteLength));
}

/** One letter as the message a glyph file holds, or nothing when it does not fit the format. */
function draw(font: Font, code: number, letter: string): Uint8Array | undefined {
  const glyph = font.charToGlyph(letter);
  const scale = SIZE / font.unitsPerEm;
  const pen = new Pen(scale);
  for (const command of glyph.path.commands) {
    if (command.type === "M") pen.moveTo(command.x, command.y);
    else if (command.type === "L") pen.lineTo(command.x, command.y);
    else if (command.type === "Q") pen.quadraticTo(command.x1, command.y1, command.x, command.y);
    else if (command.type === "C") pen.cubicTo(command.x1, command.y1, command.x2, command.y2, command.x, command.y);
    else pen.close();
  }
  const field = distanceField(pen.segments);
  const advance = Math.round(glyph.advanceWidth * scale);
  if (Math.max(advance, field?.width ?? 0, field?.height ?? 0) > LARGEST) return undefined;
  return writeGlyph(code, advance, field);
}

/** Phones only accept a letter when every number is there, zeros too. */
function writeGlyph(code: number, advance: number, field: Field | undefined): Uint8Array {
  const pbf = new PbfWriter();
  pbf.writeVarintField(1, code);
  if (field) pbf.writeBytesField(2, field.pixels);
  pbf.writeVarintField(3, field?.width ?? 0);
  pbf.writeVarintField(4, field?.height ?? 0);
  pbf.writeSVarintField(5, field?.left ?? 0);
  pbf.writeSVarintField(6, (field?.top ?? 0) - BASELINE);
  pbf.writeVarintField(7, advance);
  return pbf.finish();
}

/** The letters of a glyph file by code point, each still as its raw message. */
function readGlyphs(file: Uint8Array): Map<number, Uint8Array> {
  const glyphs = new Map<number, Uint8Array>();
  new PbfReader(file).readFields((stackTag, _, stacks) => {
    if (stackTag !== 1) return;
    stacks.readMessage((tag, __, stack) => {
      if (tag !== 3) return;
      const message = stack.readBytes();
      const id = new PbfReader(message).readFields((field, found: { id: number }, glyph) => {
        if (field === 1) found.id = glyph.readVarint();
      }, { id: -1 }).id;
      glyphs.set(id, message);
    }, null);
  }, null);
  return glyphs;
}

function writeGlyphs(name: string, range: string, glyphs: Map<number, Uint8Array>): Uint8Array {
  const pbf = new PbfWriter();
  pbf.writeMessage(1, (_, stack) => {
    stack.writeStringField(1, name);
    stack.writeStringField(2, range);
    for (const [, glyph] of [...glyphs].sort(([a], [b]) => a - b)) stack.writeBytesField(3, glyph);
  }, null);
  return pbf.finish();
}
