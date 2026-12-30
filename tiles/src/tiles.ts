/** Turns a tile address into the bytes to send. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Archive } from "./archive.ts";
import { markCyprus } from "./cyprus.ts";
import { enlarge } from "./enlarge.ts";
import { decodeTile, encodeTile, type Layer } from "./mvt.ts";
import { RECIPE, type Shown, thin } from "./recipe.ts";

export interface Archives {
  world: Archive;
  detail: Archive | undefined;
}

/** Enlarging needs the parent again for every neighbour, so the last few stay decoded. */
const REMEMBERED_PARENTS = 6;

/** Changes with the code that shapes the tiles. */
export const TILE_CODE_VERSION = createHash("sha256")
  .update(["cyprus", "enlarge", "geometry", "languages", "mvt", "recipe", "tiles"].map((name) => readFileSync(new URL(`./${name}.ts`, import.meta.url))).join())
  .digest("hex")
  .slice(0, 6);

export class TileReader {
  readonly #parents = new Map<string, Promise<Layer[]>>();
  #parentsOf: Archive | undefined;

  /** The finished tile, not yet compressed. Empty when there is nothing at that place. */
  async read(from: Archives, z: number, x: number, y: number): Promise<Uint8Array> {
    const shown = { from: z, to: z < (from.detail ?? from.world).maxZoom ? z + 1 : Infinity };
    const deepest = from.world.maxZoom;
    if (z <= deepest) return encodeTile(await load(from.world, z, x, y, shown));
    const detailed = await from.detail?.tile(z, x, y);
    if (detailed) return encodeTile(prepare(detailed, z, x, y, shown));
    const levels = z - deepest;
    const parent = await this.#parent(from.world, x >> levels, y >> levels);
    const mask = 2 ** levels - 1;
    return encodeTile(enlarge(parent, levels, x & mask, y & mask));
  }

  #parent(world: Archive, x: number, y: number): Promise<Layer[]> {
    if (this.#parentsOf !== world) {
      this.#parents.clear();
      this.#parentsOf = world;
    }
    const key = `${x}/${y}`;
    const parent = this.#parents.get(key) ?? load(world, world.maxZoom, x, y, { from: world.maxZoom + 1, to: Infinity });
    this.#parents.delete(key);
    this.#parents.set(key, parent);
    parent.catch(() => this.#parents.delete(key));
    if (this.#parents.size > REMEMBERED_PARENTS) this.#parents.delete(this.#parents.keys().next().value!);
    return parent;
  }
}

async function load(archive: Archive, z: number, x: number, y: number, shown: Shown): Promise<Layer[]> {
  const tile = await archive.tile(z, x, y);
  return tile ? prepare(tile, z, x, y, shown) : [];
}

function prepare(tile: Uint8Array, z: number, x: number, y: number, shown: Shown): Layer[] {
  return thin(markCyprus(decodeTile(tile, (name) => name in RECIPE), z, x, y), shown);
}
