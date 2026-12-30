/** The few things scripts/glyphs.ts uses. The package comes without types. */
declare module "opentype.js/dist/opentype.mjs" {
  type Command =
    | { type: "M" | "L"; x: number; y: number }
    | { type: "Q"; x1: number; y1: number; x: number; y: number }
    | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
    | { type: "Z" };

  export interface Font {
    unitsPerEm: number;
    charToGlyphIndex(letter: string): number;
    charToGlyph(letter: string): { advanceWidth: number; path: { commands: Command[] } };
  }

  export function parse(file: ArrayBufferLike): Font;
}
