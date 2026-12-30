import assert from "node:assert/strict";
import { appendFile, cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Archive } from "../src/archive.ts";
import { type Archives, TILE_CODE_VERSION, TileReader } from "../src/tiles.ts";
import { openInMemory } from "./support/archives.ts";
import { lake, lakes, lakesIn } from "./support/lakes.ts";

const PROJECT = fileURLToPath(new URL("..", import.meta.url));

test("down to its last zoom the world is shown as it is", async () => {
  const from = { world: await worldOf("world"), detail: undefined };
  assert.deepEqual(await show(from, 0, 0, 0), ["world 0/0/0"]);
  assert.deepEqual(await show(from, 2, 3, 1), ["world 2/3/1"]);
});

test("deeper, the detail is shown where there is some, and the enlarged world everywhere else", async () => {
  const tiles = { "3/2/3": lake("detail 3/2/3"), "4/5/6": lake("detail 4/5/6") };
  const detail = await openInMemory({ minZoom: 3, maxZoom: 4, tiles });
  const from = { world: await worldOf("world"), detail };
  assert.deepEqual(await show(from, 3, 2, 3), ["detail 3/2/3"]);
  assert.deepEqual(await show(from, 4, 5, 6), ["detail 4/5/6"]);
  assert.deepEqual(await show(from, 4, 6, 6), ["world 2/1/1"]);
  assert.deepEqual(await show(from, 4, 15, 0), ["world 2/3/0"]);
  assert.deepEqual(await show({ ...from, detail: undefined }, 4, 5, 6), ["world 2/1/1"]);
});

test("an enlarged tile shows its own part of the parent", async () => {
  const parent = lakes({
    "north west": [500, 500, 1500, 1500],
    "north east": [2500, 500, 3500, 1500],
    "south west": [500, 2500, 1500, 3500],
  });
  const from = { world: await openInMemory({ minZoom: 0, maxZoom: 2, tiles: { "2/1/2": parent } }), detail: undefined };
  assert.deepEqual(await show(from, 3, 2, 4), ["north west"]);
  assert.deepEqual(await show(from, 3, 3, 4), ["north east"]);
  assert.deepEqual(await show(from, 3, 2, 5), ["south west"]);
  assert.deepEqual(await show(from, 3, 3, 5), []);
});

test("where there is nothing, the tile is empty", async () => {
  const world = await openInMemory({ minZoom: 0, maxZoom: 2, tiles: { "0/0/0": lake("somewhere") } });
  const from = { world, detail: undefined };
  assert.equal((await new TileReader().read(from, 2, 1, 1)).data.length, 0);
  assert.equal((await new TileReader().read(from, 5, 9, 9)).data.length, 0);
});

test("while the detail cannot be read the enlarged world stands in for it, and says so", async (t) => {
  const complaints = t.mock.method(console, "error", () => {});
  const detail = await openInMemory({ minZoom: 3, maxZoom: 4, tiles: { "4/5/6": lake("detail 4/5/6") } });
  let fail = true;
  const shaky: Archive = { ...detail, tile: (z, x, y) => (fail ? Promise.reject(new Error("timeout")) : detail.tile(z, x, y)) };
  const from = { world: await worldOf("world"), detail: shaky };
  const reader = new TileReader();
  for (let i = 0; i < 3; i++) {
    const { data, isMakeshift } = await reader.read(from, 4, 5, 6);
    assert.deepEqual([lakesIn(data), isMakeshift], [["world 2/1/1"], true]);
  }
  assert.equal(complaints.mock.callCount(), 1, "not one line for every tile");
  assert.equal((await reader.read(from, 2, 1, 1)).isMakeshift, false, "the world does not need the detail");
  fail = false;
  const { data, isMakeshift } = await reader.read(from, 4, 5, 6);
  assert.deepEqual([lakesIn(data), isMakeshift], [["detail 4/5/6"], false]);
});

test("the last six parents are remembered, and the others read again", async () => {
  const world = counted(await worldOf("world"));
  const reader = new TileReader();
  const showPieceOf = async (x: number, y: number) =>
    assert.deepEqual(await show({ world, detail: undefined }, 4, 4 * x + 1, 4 * y + 2, reader), [`world 2/${x}/${y}`]);

  for (const x of [0, 1, 2, 3]) await showPieceOf(x, 0);
  for (const x of [0, 1]) await showPieceOf(x, 1);
  await showPieceOf(0, 0);
  assert.equal(world.reads.length, 6, "all six are remembered");

  await showPieceOf(2, 1);
  await showPieceOf(0, 0);
  assert.equal(world.reads.length, 7, "the one that was used a moment ago is still there");
  await showPieceOf(1, 0);
  assert.equal(world.reads.length, 8, "the one that was not used for longest is gone");
});

test("requests for neighbours at the same time read their parent once", async () => {
  const world = counted(await worldOf("world"));
  const reader = new TileReader();
  const shown = await Promise.all([4, 5, 6, 7].map((x) => show({ world, detail: undefined }, 4, x, 4, reader)));
  assert.deepEqual(shown, Array(4).fill(["world 2/1/1"]));
  assert.deepEqual(world.reads, ["2/1/1"]);
});

test("a parent that could not be read is read again for the next request", async () => {
  const world = await worldOf("world");
  let fail = true;
  const shaky: Archive = { ...world, tile: (z, x, y) => (fail ? Promise.reject(new Error("EIO")) : world.tile(z, x, y)) };
  const reader = new TileReader();
  await assert.rejects(show({ world: shaky, detail: undefined }, 4, 5, 6, reader), /EIO/);
  fail = false;
  assert.deepEqual(await show({ world: shaky, detail: undefined }, 4, 5, 6, reader), ["world 2/1/1"]);
});

test("a directory that could not be read is read again for the next request", async () => {
  let fail = false;
  const archive = await openInMemory({ minZoom: 0, maxZoom: 0, tiles: { "0/0/0": lake("world") }, leaf: true }, () => {
    if (fail) throw new Error("EIO");
  });
  fail = true;
  await assert.rejects(archive.tile(0, 0, 0), /EIO/);
  fail = false;
  assert.deepEqual(lakesIn((await archive.tile(0, 0, 0))!), ["world"]);
});

test("after the data was exchanged nobody gets an old parent, and late requests finish on the old data", async () => {
  const reader = new TileReader();
  const before = { world: await worldOf("old"), detail: undefined };
  const after = { world: await worldOf("new"), detail: undefined };
  assert.deepEqual(await show(before, 4, 5, 6, reader), ["old 2/1/1"]);
  assert.deepEqual(await show(after, 4, 5, 6, reader), ["new 2/1/1"]);
  const mixed = await Promise.all([before, after, before, after].map((from) => show(from, 4, 5, 7, reader)));
  assert.deepEqual(mixed.flat(), ["old 2/1/1", "new 2/1/1", "old 2/1/1", "new 2/1/1"]);
});

test("a change in any file that shapes the tiles gives them new addresses, as phones keep old ones for good", async (t) => {
  const copy = await mkdtemp(join(tmpdir(), "fambrella-tiles-"));
  t.after(() => rm(copy, { recursive: true, force: true }));
  for (const part of ["package.json", "src", "node_modules/pbf"]) {
    await cp(join(PROJECT, part), join(copy, part), { recursive: true });
  }
  let runs = 0;
  const version = async () => (await import(`${pathToFileURL(join(copy, "src/tiles.ts"))}?run=${++runs}`)).TILE_CODE_VERSION;

  const forgotten: string[] = [];
  let before = await version();
  assert.equal(before, TILE_CODE_VERSION);
  for (const name of await filesBehind("tiles.ts")) {
    await appendFile(join(copy, "src", name), "// changed\n");
    const after = await version();
    if (after === before) forgotten.push(name);
    before = after;
  }
  assert.deepEqual(forgotten, []);
});

/** This file of `src` and all that it imports, except where it only wants the types. */
async function filesBehind(name: string, found = new Set<string>()): Promise<Set<string>> {
  found.add(name);
  const source = await readFile(join(PROJECT, "src", name), "utf8");
  for (const [, imported] of source.matchAll(/^import (?!type )[^;]* from "\.\/(.+)";$/gm)) {
    if (!found.has(imported!)) await filesBehind(imported!, found);
  }
  return found;
}

/** What one can see on a tile. */
async function show(from: Archives, z: number, x: number, y: number, reader = new TileReader()): Promise<unknown[]> {
  return lakesIn((await reader.read(from, z, x, y)).data);
}

/** A world down to zoom 2 in which each tile shows its own address. */
function worldOf(name: string): Promise<Archive> {
  const addresses = [0, 1, 2].flatMap((z) => {
    const steps = Array.from({ length: 2 ** z }, (_, index) => index);
    return steps.flatMap((x) => steps.map((y) => `${z}/${x}/${y}`));
  });
  const tiles = Object.fromEntries(addresses.map((address) => [address, lake(`${name} ${address}`)]));
  return openInMemory({ minZoom: 0, maxZoom: 2, tiles });
}

function counted(archive: Archive): Archive & { reads: string[] } {
  const reads: string[] = [];
  return {
    ...archive,
    reads,
    tile(z, x, y) {
      reads.push(`${z}/${x}/${y}`);
      return archive.tile(z, x, y);
    },
  };
}
