/**
 * Tiles with nothing but lakes. The names of the lakes tell where a tile came from, also after it was
 * enlarged, because a lake that covers a tile covers every piece of it.
 */
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { encodeTile } from "../../src/mvt.ts";
import { area } from "./shapes.ts";

type Box = readonly [left: number, top: number, right: number, bottom: number];

/** A tile under one lake that reaches over its edges. */
export function lake(name: string): Uint8Array {
  return lakes({ [name]: [-64, -64, 4160, 4160] });
}

export function lakes(boxes: Record<string, Box>): Uint8Array {
  const features = Object.values(boxes).map(([left, top, right, bottom], index) => ({
    ...area([[left, top], [right, top], [right, bottom], [left, bottom]])[0]!.features[0]!,
    tags: [0, 0, 1, index + 1],
  }));
  const values = ["lake", ...Object.keys(boxes)];
  return encodeTile([{ name: "water", extent: 4096, keys: ["kind", "name"], values, features }]);
}

export function lakesIn(tile: Uint8Array): unknown[] {
  const { water } = new VectorTile(new PbfReader(tile)).layers;
  return water ? Array.from({ length: water.length }, (_, index) => water.feature(index).properties.name) : [];
}
