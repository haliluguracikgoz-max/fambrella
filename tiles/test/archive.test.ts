import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { NotWhole, openBlocks, writeBlocks } from "../src/archive.ts";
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
