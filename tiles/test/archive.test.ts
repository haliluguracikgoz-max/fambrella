import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { SharedPromiseCache, type Source } from "pmtiles";
import { Directories, NotWhole, openBlocks, writeBlocks } from "../src/archive.ts";
import { Bucket } from "../src/bucket.ts";
import { writeArchive } from "./support/archives.ts";
import { FakeBucket } from "./support/bucket.ts";

const MAP = { zoom: 1, minZoom: 2, maxZoom: 3 };
/** Too large for one piece, so that the tiles after it begin in another one. Random bytes cannot be compressed. */
const LARGE = randomBytes(1_500_000);
const WEST = { "2/0/0": LARGE, "3/0/0": Buffer.from("west 1"), "3/1/0": Buffer.from("west 2") };
const EAST = { "2/2/0": Buffer.from("east") };

test("tiles come from the block they lie in, and neighbours need one read of the bucket together", async (t) => {
  const { store, bucket, path } = await setUp(t);
  const map = await openBlocks(path, bucket);
  t.after(() => map.close());
  store.did.length = 0;
  assert.equal(text(await map.tile(3, 0, 0)), "west 1");
  assert.equal(text(await map.tile(3, 1, 0)), "west 2");
  assert.deepEqual(store.did, ["GET west"], "the index is on the volume, and both are in the same piece");
  assert.equal(text(await map.tile(2, 2, 0)), "east");
  assert.deepEqual(store.did, ["GET west", "GET east"]);
});

test("a tile that reaches over several pieces is put together", async (t) => {
  const { bucket, path } = await setUp(t);
  const map = await openBlocks(path, bucket);
  t.after(() => map.close());
  assert.ok(LARGE.equals((await map.tile(2, 0, 0))!));
});

test("where the map has no tile, or no block, nobody asks the bucket", async (t) => {
  const { store, bucket, path } = await setUp(t);
  const map = await openBlocks(path, bucket);
  t.after(() => map.close());
  store.did.length = 0;
  for (const [z, x, y] of [[2, 1, 1], [2, 0, 3], [1, 0, 0], [4, 0, 0]] as const) assert.equal(await map.tile(z, x, y), undefined);
  assert.deepEqual(store.did, []);
});

test("a piece that could not be read is read again for the next request", async (t) => {
  const { store, bucket, path } = await setUp(t);
  const map = await openBlocks(path, bucket);
  t.after(() => map.close());
  store.before = () => 503;
  await assert.rejects(map.tile(3, 0, 0), /503/);
  store.before = () => undefined;
  assert.equal(text(await map.tile(3, 0, 0)), "west 1");
});

test("a file that is not whole does not get into the index", async (t) => {
  const { store, bucket, path } = await setUp(t);
  store.files.set("east", store.files.get("east")!.subarray(0, -1));
  await assert.rejects(writeBlocks(path, MAP, { "0/0": "west", "1/0": "east" }, bucket), (error) => {
    assert.ok(error instanceof NotWhole);
    return error.file === "east";
  });
});

test("when everybody looks somewhere else, sixteen places are read at once, and only so many may wait", async (t) => {
  const { store, bucket, path } = await setUp(t);
  const map = { zoom: 4, minZoom: 4, maxZoom: 4 };
  const names: Record<string, string> = {};
  for (let x = 0; x < 16; x++) {
    for (let y = 0; y < 8; y++) {
      names[`${x}/${y}`] = `${x}-${y}`;
      store.files.set(`${x}-${y}`, writeArchive({ minZoom: 4, maxZoom: 4, tiles: { [`4/${x}/${y}`]: Buffer.from(`${x} ${y}`) } }));
    }
  }
  await writeBlocks(path, map, names, bucket);
  const blocks = await openBlocks(path, bucket);
  t.after(() => blocks.close());
  const ends = await Promise.allSettled(Object.keys(names).map(async (place) => {
    const [x, y] = place.split("/").map(Number) as [number, number];
    assert.equal(text(await blocks.tile(4, x, y)), `${x} ${y}`);
  }));
  const refused = ends.filter((end) => end.status === "rejected");
  assert.equal(refused.length, 128 - 16 - 100);
  for (const { reason } of refused) assert.match(String(reason), /Too many places/);
  assert.ok(store.most > 4 && store.most <= 32, `${store.most} at once`);
});

test("the directories in memory stay within their limit, however often the archives change", async () => {
  const sources = Array.from({ length: 20 }, (_, i): Source => {
    const bytes = writeArchive({ minZoom: 0, maxZoom: 0, tiles: { "0/0/0": Buffer.from(String(i)) } });
    return { getKey: () => String(i), getBytes: async (offset, length) => ({ data: new Uint8Array(bytes.subarray(offset, offset + length)).buffer }) };
  });
  const sizes = [];
  for (const cache of [new Directories(8), new SharedPromiseCache(8)]) {
    for (let round = 0; round < 5; round++) for (const source of sources) await cache.getHeader(source);
    sizes.push(cache.cache.size);
  }
  assert.ok(sizes[0]! <= 8, `${sizes[0]}`);
  assert.ok(sizes[1]! > 8, "once the library does this itself, ours is not needed any more");
});

function text(tile: Uint8Array | undefined): string {
  return Buffer.from(tile!).toString();
}

async function setUp(t: TestContext) {
  const store = await FakeBucket.start(t);
  store.files.set("west", writeArchive({ minZoom: 2, maxZoom: 3, tiles: WEST, leaf: true }));
  store.files.set("east", writeArchive({ minZoom: 2, maxZoom: 3, tiles: EAST }));
  const folder = await mkdtemp(join(tmpdir(), "fambrella-tiles-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const path = join(folder, "map.blocks");
  await writeFile(path, "");
  const bucket = new Bucket(store.settings, new AbortController().signal);
  await writeBlocks(path, MAP, { "0/0": "west", "1/0": "east" }, bucket);
  return { store, bucket, path };
}
