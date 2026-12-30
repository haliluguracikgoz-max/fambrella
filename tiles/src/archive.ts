/** PMTiles archives, opened for reading: one file on disk, or many in a bucket that make up one map. */
import { open, stat } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Compression, type Entry, type Header, PMTiles, SharedPromiseCache, type Source } from "pmtiles";
import type { Bucket } from "./bucket.ts";

/** A directory holds up to 4096 entries, about 300 KB in memory. */
const DIRECTORIES_OF_FILE = 24;
const DIRECTORIES_OF_BUCKET = 96;
/**
 * The bucket needs 0.2 seconds for any read, whether of 30 KB or of 1 MB. Tiles that are neighbours on the map are so
 * in the file as well, so with one such piece most of what a phone shows is there. This many stay in memory.
 */
const PIECE = 1024 * 1024;
const PIECES = 48;
/** So many are read at once, each perhaps asked for twice. More would not fit into the memory. */
const READS = 16;
/** So many more may wait for their turn, a few seconds at most. */
const WAITING = 100;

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
  /** By the address of the block, such as "16/10". */
  files: Record<string, BlockFile>;
}

interface BlockFile {
  /** In the bucket. */
  name: string;
  /** How many bytes come before the tiles, and where a copy of them begins in the file on the volume. */
  index: number;
  start: number;
}

/**
 * Writes down which files in the bucket make up a map, after checking that all of them are whole. Their indexes come
 * first and the list last, with its length in the last four bytes, so a tile never needs more than one read of the bucket.
 */
export async function writeBlocks(
  path: string,
  map: Omit<Blocks, "files">,
  names: Record<string, string>,
  bucket: Bucket,
): Promise<void> {
  const sizes = await bucket.list("");
  const files: Record<string, BlockFile> = {};
  const file = await open(path, "w");
  try {
    let start = 0;
    for (const [place, name] of Object.entries(names)) {
      const source: Source = {
        getKey: () => name,
        getBytes: async (offset, length) => ({ data: bufferOf(await bucket.read(name, offset, length, 60_000)) }),
      };
      const { tileDataOffset, tileDataLength } = await new PMTiles(source, new Directories(2), decompress).getHeader();
      if (sizes.get(name) !== tileDataOffset + tileDataLength!) throw new NotWhole(name);
      const index = await bucket.read(name, 0, tileDataOffset, 60_000);
      await file.writeFile(index);
      files[place] = { name, index: index.length, start };
      start += index.length;
    }
    const list = Buffer.from(JSON.stringify({ ...map, files }));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(list.length);
    await file.writeFile(Buffer.concat([list, length]));
    await file.sync();
  } finally {
    await file.close();
  }
}

/** A file in the bucket that is shorter or longer than it says itself. */
export class NotWhole extends Error {
  readonly file: string;

  constructor(file: string) {
    super(`${file} is not whole`);
    this.file = file;
  }
}

export async function readBlocks(path: string): Promise<Blocks> {
  const { size } = await stat(path);
  const file = await open(path);
  try {
    const length = (await file.read(Buffer.alloc(4), 0, 4, size - 4)).buffer.readUInt32LE();
    return JSON.parse((await file.read(Buffer.alloc(length), 0, length, size - 4 - length)).buffer.toString()) as Blocks;
  } finally {
    await file.close();
  }
}

/** Reads nothing from the bucket yet, so this also works while it does not answer. */
export async function openBlocks(path: string, bucket: Bucket): Promise<Archive> {
  const { zoom, minZoom, maxZoom, files } = await readBlocks(path);
  const file = await open(path);
  const pieces = new Pieces(bucket);
  const directories = new Directories(DIRECTORIES_OF_BUCKET);
  const sourceOf = ({ name, index, start }: BlockFile): Source => ({
    getKey: () => name,
    async getBytes(offset, length) {
      if (offset >= index) return { data: bufferOf(await pieces.read(name, offset, length)) };
      const wanted = Math.min(length, index - offset);
      return { data: bufferOf((await file.read(new Uint8Array(wanted), 0, wanted, start + offset)).buffer) };
    },
  });
  const archives = new Map(Object.entries(files).map(([place, block]) =>
    [place, new PMTiles(sourceOf(block), directories, decompress)]));
  return {
    minZoom,
    maxZoom,
    async tile(z, x, y) {
      if (z < minZoom || z > maxZoom) return undefined;
      const levels = z - zoom;
      const archive = archives.get(`${x >> levels}/${y >> levels}`);
      return archive && tileOf(archive, z, x, y);
    },
    close: () => file.close(),
  };
}

/** Reads files in the bucket in large pieces and keeps those that were used last. */
class Pieces {
  readonly #bucket: Bucket;
  readonly #known = new Map<string, Promise<Uint8Array>>();
  readonly #waiting: (() => void)[] = [];
  #reading = 0;

  constructor(bucket: Bucket) {
    this.#bucket = bucket;
  }

  async read(name: string, offset: number, length: number): Promise<Uint8Array> {
    const first = Math.floor(offset / PIECE);
    const last = Math.floor((offset + length - 1) / PIECE);
    const pieces = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => this.#piece(name, first + i)));
    const start = offset - first * PIECE;
    const bytes = (pieces.length === 1 ? pieces[0]! : Buffer.concat(pieces)).subarray(start, start + length);
    if (bytes.length < length) throw new Error(`${name} ends too early`);
    return bytes;
  }

  #piece(name: string, number: number): Promise<Uint8Array> {
    const key = `${name} ${number}`;
    const piece = this.#known.get(key) ?? this.#load(name, number);
    this.#known.delete(key);
    this.#known.set(key, piece);
    piece.catch(() => this.#known.delete(key));
    if (this.#known.size > PIECES) this.#known.delete(this.#known.keys().next().value!);
    return piece;
  }

  async #load(name: string, number: number): Promise<Uint8Array> {
    if (this.#waiting.length >= WAITING) throw new Error("Too many places are asked for at once");
    if (this.#reading >= READS) await new Promise<void>((go) => this.#waiting.push(go));
    else this.#reading++;
    try {
      return await this.#bucket.read(name, number * PIECE, PIECE);
    } finally {
      const next = this.#waiting.shift();
      if (next) next();
      else this.#reading--;
    }
  }
}

/** The library wants a buffer with nothing else in it. */
function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function tileOf(archive: PMTiles, z: number, x: number, y: number): Promise<Uint8Array | undefined> {
  const tile = await archive.getZxy(z, x, y);
  return tile && new Uint8Array(tile.data);
}

/**
 * The headers and directories that were used last. The library's own cache keeps a failed read for good, and
 * outgrows its limit with every header that comes back, because it then adds two entries and removes one.
 */
export class Directories extends SharedPromiseCache {
  constructor(count: number) {
    super(count, true, decompress);
  }

  override prune(): void {
    while (this.cache.size >= this.maxCacheEntries) super.prune();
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
