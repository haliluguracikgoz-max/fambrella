/** Writes small PMTiles archives (version 3). The `pmtiles` package can only read them. */
import { gzipSync } from "node:zlib";
import { PbfWriter } from "pbf";
import { Compression, TileType, zxyToTileId } from "pmtiles";
import { type Archive, readArchive } from "../../src/archive.ts";

export interface Content {
  minZoom: number;
  maxZoom: number;
  /** By address, such as "3/4/2". */
  tiles: Record<string, Uint8Array>;
  /** Lists the tiles in a directory of their own, away from the header, as every large archive does. */
  leaf?: boolean;
}

interface Entry {
  id: number;
  /** How many tiles in a row share the content. Zero marks a further directory. */
  run: number;
  offset: number;
  length: number;
}

const HEADER_LENGTH = 127;

export function writeArchive({ minZoom, maxZoom, tiles, leaf = false }: Content): Uint8Array {
  const contents = Object.entries(tiles)
    .map(([place, tile]) => ({ id: tileId(place), body: gzipSync(tile) }))
    .sort((a, b) => a.id - b.id);
  let offset = 0;
  const entries = contents.map(({ id, body }): Entry => {
    offset += body.length;
    return { id, run: 1, offset: offset - body.length, length: body.length };
  });
  const list = directory(entries);
  const root = leaf ? directory([{ id: 0, run: 0, offset: 0, length: list.length }]) : list;
  const metadata = gzipSync("{}");
  const leaves = leaf ? list : Buffer.alloc(0);
  const data = Buffer.concat(contents.map(({ body }) => body));

  const header = Buffer.alloc(HEADER_LENGTH);
  header.write("PMTiles");
  header.writeUInt8(3, 7);
  let start = HEADER_LENGTH;
  for (const [index, section] of [root, metadata, leaves, data].entries()) {
    header.writeBigUInt64LE(BigInt(start), 8 + index * 16);
    header.writeBigUInt64LE(BigInt(section.length), 16 + index * 16);
    start += section.length;
  }
  for (const position of [72, 80, 88]) header.writeBigUInt64LE(BigInt(entries.length), position);
  header.set([1, Compression.Gzip, Compression.Gzip, TileType.Mvt, minZoom, maxZoom], 96);
  return Buffer.concat([header, root, metadata, leaves, data]);
}

/** An archive in memory. `beforeRead` sees every read, and may throw to make it fail. */
export function openInMemory(content: Content, beforeRead: (offset: number) => void = () => {}): Promise<Archive> {
  const bytes = new Uint8Array(writeArchive(content));
  return readArchive({
    getKey: () => "memory",
    async getBytes(offset, length) {
      beforeRead(offset);
      return { data: bytes.slice(offset, offset + length).buffer };
    },
  });
}

function directory(entries: readonly Entry[]): Buffer {
  const pbf = new PbfWriter();
  pbf.writeVarint(entries.length);
  for (const [index, { id }] of entries.entries()) pbf.writeVarint(id - (entries[index - 1]?.id ?? 0));
  for (const { run } of entries) pbf.writeVarint(run);
  for (const { length } of entries) pbf.writeVarint(length);
  for (const { offset } of entries) pbf.writeVarint(offset + 1);
  return gzipSync(pbf.finish());
}

function tileId(place: string): number {
  const [z, x, y] = place.split("/").map(Number);
  return zxyToTileId(z!, x!, y!);
}
