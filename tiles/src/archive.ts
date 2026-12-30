/** One PMTiles file on disk, opened for reading. */
import { open } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Compression, type Header, PMTiles, SharedPromiseCache, type Source } from "pmtiles";

/** A directory holds up to 4096 entries, about 300 KB in memory. */
const CACHED_DIRECTORIES = 24;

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
  const read = () => new PMTiles(source, new SharedPromiseCache(CACHED_DIRECTORIES, true, decompress), decompress);
  let archive = read();
  const header: Header = await archive.getHeader();
  return {
    minZoom: header.minZoom,
    maxZoom: header.maxZoom,
    async tile(z, x, y) {
      if (z < header.minZoom || z > header.maxZoom) return undefined;
      try {
        const tile = await archive.getZxy(z, x, y);
        return tile && new Uint8Array(tile.data);
      } catch (error) {
        // The library also remembers a directory that it failed to read. So start afresh.
        archive = read();
        throw error;
      }
    },
    close,
  };
}

async function decompress(data: ArrayBuffer, compression: Compression): Promise<ArrayBuffer> {
  if (compression === Compression.None) return data;
  if (compression !== Compression.Gzip) throw new Error(`Unsupported compression in the archive: ${compression}`);
  const plain = gunzipSync(new Uint8Array(data));
  return plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.byteLength) as ArrayBuffer;
}
