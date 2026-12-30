/** Fonts, icons and the preview page: files that ship with the service. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const FALLBACK_FONT = "Fambrella Regular";

const TYPES: Record<string, string> = {
  css: "text/css; charset=utf-8",
  html: "text/html; charset=utf-8",
  json: "application/json; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  pbf: "application/x-protobuf",
  png: "image/png",
  svg: "image/svg+xml",
};

export interface Asset {
  type: string;
  body: Uint8Array;
}

export class Assets {
  /** Changes when a font or an icon changes. */
  readonly version: string;
  readonly #root: string;
  readonly #fonts: Set<string>;

  constructor(root: string) {
    this.#root = root;
    this.#fonts = new Set(readdirSync(join(root, "fonts"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name));
    const hash = createHash("sha256");
    for (const folder of [...[...this.#fonts].sort().map((font) => join("fonts", font)), "sprites"]) {
      for (const file of readdirSync(join(root, folder)).sort()) hash.update(readFileSync(join(root, folder, file)));
    }
    this.version = hash.digest("hex").slice(0, 8);
  }

  /** A block of 256 characters. Of several fonts asked for, the first one that exists is used. */
  async glyphs(stack: string, range: string): Promise<Asset | undefined> {
    const block = /^(\d{1,5})-(\d{1,5})\.pbf$/.exec(range);
    if (!block || Number(block[1]) % 256 !== 0 || Number(block[2]) !== Number(block[1]) + 255) return undefined;
    const font = stack.split(",").map((name) => name.trim()).find((name) => this.#fonts.has(name)) ?? FALLBACK_FONT;
    return this.#file("fonts", font, range);
  }

  async sprite(file: string): Promise<Asset | undefined> {
    return /^icons(@2x)?\.(json|png)$/.test(file) ? this.#file("sprites", file) : undefined;
  }

  async preview(file: string): Promise<Asset | undefined> {
    return /^[a-z-]+\.(css|html|mjs|svg)$/.test(file) ? this.#file("preview", file) : undefined;
  }

  async #file(...path: string[]): Promise<Asset | undefined> {
    const type = TYPES[path.at(-1)!.split(".").at(-1)!];
    if (!type) return undefined;
    const body = await readFile(join(this.#root, ...path)).catch(() => undefined);
    return body && { type, body };
  }
}
