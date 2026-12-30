/**
 * The line across Cyprus.
 *
 * Maps draw a border that not everybody agrees on as a dashed line, and the data marks nearly all of
 * them as `disputed`. The one across Cyprus it only calls a region of level 3, which in Türkiye is a
 * group of provinces and nothing to draw. At low zooms both even sit in one feature. So what runs
 * across the island gets a feature of its own here, marked like the other disputed borders.
 */
import { type Path, readPaths, writePaths } from "./geometry.ts";
import { type Feature, type Layer, valueOf } from "./mvt.ts";

const [WEST, SOUTH, EAST, NORTH] = [32, 34.3, 35, 35.8];

export function markCyprus(layers: readonly Layer[], z: number, x: number, y: number): Layer[] {
  const size = 2 ** z;
  const isElsewhere =
    longitude(x / size) > EAST || longitude((x + 1) / size) < WEST ||
    latitude(y / size) < SOUTH || latitude((y + 1) / size) > NORTH;
  if (isElsewhere) return [...layers];

  return layers.map((layer) => {
    if (layer.name !== "boundaries") return layer;
    const [keys, values] = [[...layer.keys], [...layer.values]];
    const isOnIsland = (px: number, py: number) =>
      liesOnIsland(longitude((x + px / layer.extent) / size), latitude((y + py / layer.extent) / size));

    const marked = layer.features.flatMap((feature): Feature[] => {
      const get = (key: string) => valueOf(layer, feature, key);
      if (get("kind") !== "region" || get("kind_detail") !== 3 || get("disputed") !== undefined) return [];
      const parts = readPaths(feature.geometry).flatMap((path) => partsWhere(isOnIsland, path));
      const geometry = writePaths(parts, false);
      if (geometry.length === 0) return [];
      return [{ ...feature, geometry, tags: [...feature.tags, indexOf(keys, "disputed"), indexOf(values, true)] }];
    });
    return marked.length > 0 ? { ...layer, keys, values, features: [...layer.features, ...marked] } : layer;
  });
}

function liesOnIsland(east: number, north: number): boolean {
  const isAround = east > WEST && east < EAST && north > SOUTH && north < NORTH;
  // In the north-west the line goes on out to sea, where it would look like a mistake.
  const isAtSea = east < 32.72 && north > 35.187;
  return isAround && !isAtSea;
}

/** The stretches of a line whose points all are where they should be. */
function partsWhere(isThere: (x: number, y: number) => boolean, path: Path): Path[] {
  const parts: Path[] = [[]];
  for (let i = 0; i < path.length; i += 2) {
    const [x, y] = [path[i]!, path[i + 1]!];
    if (isThere(x, y)) parts.at(-1)!.push(x, y);
    else parts.push([]);
  }
  return parts.filter((part) => part.length > 2);
}

/** The place of `item` in the list, where it is added if need be. */
function indexOf<T>(list: T[], item: T): number {
  const index = list.indexOf(item);
  return index >= 0 ? index : list.push(item) - 1;
}

/** Degrees of a place on the square world map, which reaches from 0 to 1. */
function longitude(across: number): number {
  return across * 360 - 180;
}

function latitude(down: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * down))) * 180) / Math.PI;
}
