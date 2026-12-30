/** PMTiles archives, opened for reading: one file on disk, or many in a bucket that make up one map. */
import { open } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Compression, type Entry, type Header, PMTiles, SharedPromiseCache, type Source } from "pmtiles";
import type { Bucket } from "./bucket.ts";

/** A directory holds up to 4096 entries, about 300 KB in memory. */
const DIRECTORIES_OF_FILE = 24;
const DIRECTORIES_OF_BUCKET = 96;

export interface Archive {
  minZoom: number;
  maxZoom: number;
  /** The decompressed tile, or nothing when the archive does not have it. */
  tile(z: number, x: number, y: number): Promise<Uint8Array | undefined>;
  close(): Promise<void>;
}

export async function openArchive(path: string): Promise<Archive> {
  const file = await open(path, "r");
  const source: Source = {
    getKey: () => path,
    async getBytes(offset, length) {
      const { buffer, bytesRead } = await file.read(new Uint8Array(length), 0, length, offset);
      return { data: buffer.buffer.slice(0, bytesRead) };
    },
  };
  try {
    return await readArchive(source, () => file.close());
  } catch (error) {
    await file.close();
    throw error;
  }
}

export async function readArchive(source: Source, close: () => Promise<void> = async () => {}): Promise<Archive> {
  const archive = new PMTiles(source, new Directories(DIRECTORIES_OF_FILE), decompress);
  const { minZoom, maxZoom } = await archive.getHeader();
  return { minZoom, maxZoom, tile: (z, x, y) => tileOf(archive, z, x, y), close };
}

/** A map in a bucket, cut along the tiles of a low zoom into one archive each. */
export interface Blocks {
  zoom: number;
  minZoom: number;
  maxZoom: number;
  /** By the address of the block, such as "16/10", the name of its file. */
  files: Record<string, string>;
}

/** Reads nothing yet, so this also works while the bucket does not answer. */
export function openBlocks({ zoom, minZoom, maxZoom, files }: Blocks, bucket: Bucket): Archive {
  const directories = new Directories(DIRECTORIES_OF_BUCKET);
  const archives = new Map(Object.entries(files).map(([place, name]) =>
    [place, new PMTiles(sourceIn(bucket, name), directories, decompress)]));
  return {
    minZoom,
    maxZoom,
    async tile(z, x, y) {
      if (z < minZoom || z > maxZoom) return undefined;
      const levels = z - zoom;
      const archive = archives.get(`${x >> levels}/${y >> levels}`);
      return archive && tileOf(archive, z, x, y);
    },
    close: async () => {},
  };
}

/** How many bytes this file in the bucket has when it is whole, as it says itself. */
export async function statedSize(bucket: Bucket, name: string): Promise<number> {
  const header = await new PMTiles(sourceIn(bucket, name), new Directories(2), decompress).getHeader();
  return header.tileDataOffset + header.tileDataLength!;
}

function sourceIn(bucket: Bucket, name: string): Source {
  return { getKey: () => name, getBytes: async (offset, length) => ({ data: await bucket.read(name, offset, length) }) };
}

async function tileOf(archive: PMTiles, z: number, x: number, y: number): Promise<Uint8Array | undefined> {
  const tile = await archive.getZxy(z, x, y);
  return tile && new Uint8Array(tile.data);
}

/** The headers and directories that were used last. The library's own cache would also keep a failed read for good. */
class Directories extends SharedPromiseCache {
  constructor(count: number) {
    super(count, true, decompress);
  }

  override async getHeader(source: Source): Promise<Header> {
    try {
      return await super.getHeader(source);
    } catch (error) {
      this.cache.delete(source.getKey());
      throw error;
    }
  }

  override async getDirectory(source: Source, offset: number, length: number, header: Header): Promise<Entry[]> {
    try {
      return await super.getDirectory(source, offset, length, header);
    } catch (error) {
      const name = `${source.getKey()}|${header.etag ?? ""}|${offset}|${length}`;
      this.cache.delete(name);
      this.pendingFetches.delete(name);
      throw error;
    }
  }
}

async function decompress(data: ArrayBuffer, compression: Compression): Promise<ArrayBuffer> {
  if (compression === Compression.None) return data;
  if (compression !== Compression.Gzip) throw new Error(`Unsupported compression in the archive: ${compression}`);
  const plain = gunzipSync(new Uint8Array(data));
  return plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.byteLength) as ArrayBuffer;
}
