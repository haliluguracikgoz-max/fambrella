import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Extractor, pmtilesTool } from "../src/extract.ts";
import { FakeBucket } from "./support/bucket.ts";
import { aMoment, until } from "./support/until.ts";
import { archiveNamed, emptyVolume, filledVolume, served, type Volume } from "./support/volume.ts";

const OLD = "20261201";
const NEW = "20261229";
const COMPLETE = [`detail-${NEW}-z11-15-<area>.pmtiles`, `world-${NEW}-z10.pmtiles`];

test("the first start copies the world, serves it, and then adds the detail", async (t) => {
  const volume = await emptyVolume(t, [OLD, NEW, "20261215"]);
  const detail = volume.tool.pauseAt(`copy detail ${NEW}`);

  const data = await volume.start();
  assert.equal(data.current, undefined);
  assert.equal(data.status.ready, false);

  await detail.reached();
  assert.deepEqual(await served(data), [`world ${NEW}`]);
  assert.match(data.status.copying!, /^detail-/);
  const worldOnly = data.current!;

  detail.goOn();
  await until(() => data.status.copying === undefined, "everything is copied");
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
  assert.notEqual(data.current!.id, worldOnly.id);
  assert.deepEqual(volume.tool.did, commands(
    NEW, "measure world", "measure detail", "copy world", "verify world", "copy detail", "verify detail",
  ));
  assert.deepEqual(await volume.files(), COMPLETE);
  assert.deepEqual(data.status, {
    ready: true, build: NEW, world: "z0-10", detail: "z11-15 CY TR", copying: undefined, problem: undefined,
  });
});

test("a restart with complete files needs neither the tool nor the network, also when there are newer days", async (t) => {
  const volume = await filledVolume(t, OLD);
  volume.planet.offered = [NEW];
  const data = await volume.start();
  assert.deepEqual(await served(data), [`world ${OLD}`, `detail ${OLD}`]);
  volume.wait(24 * 60);
  await aMoment();
  assert.deepEqual(volume.tool.did, []);
  assert.deepEqual(volume.planet.requests, []);
});

for (const step of ["copy world", "verify world", "copy detail", "verify detail"]) {
  test(`when "${step}" fails, no file gets its real name and the reason is told`, async (t) => {
    const volume = await emptyVolume(t, [NEW]);
    volume.tool.before = (command) => {
      if (command.startsWith(step)) throw new Error("connection reset by peer");
    };
    const data = await volume.start();
    await until(() => data.status.problem !== undefined, "the problem is told");
    assert.equal(data.status.problem, "connection reset by peer");
    assert.equal(data.status.copying, undefined);
    assert.match(volume.errors().join(), /connection reset by peer/);
    assert.deepEqual(await volume.files(), step.endsWith("world") ? [] : [`world-${NEW}-z10.pmtiles`]);
  });
}

test("half a file from a crash is thrown away and copied from the start", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  await volume.put(`world-${NEW}-z10.pmtiles.part`, "PMTiles, but the power went ou");
  const measuring = volume.tool.pauseAt(`measure world ${NEW}`);
  const data = await volume.start();
  await measuring.reached();
  assert.equal(data.current, undefined);
  assert.deepEqual(await volume.files(), []);

  measuring.goOn();
  await until(() => data.current?.detail !== undefined, "everything is copied");
  assert.deepEqual(await volume.files(), COMPLETE);
});

test("a failed copy is tried again after 1, 5, 15 and 60 minutes, and then every hour", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  volume.tool.before = () => {
    throw new Error("no route to host");
  };
  await volume.start();
  let attempts = 1;
  await until(() => volume.errors().length === attempts, "the first attempt has failed");
  for (const minutes of [1, 5, 15, 60, 60]) {
    volume.wait(minutes - 0.01);
    await aMoment();
    assert.equal(volume.errors().length, attempts, `too early for attempt ${attempts + 1}`);
    volume.wait(0.01);
    attempts++;
    await until(() => volume.errors().length === attempts, `attempt ${attempts} has failed, ${minutes} minutes later`);
  }
});

test("the next attempt copies only what is missing, and then the problem is over", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  volume.tool.before = (command) => {
    if (command.startsWith("copy detail")) throw new Error("connection reset by peer");
  };
  const data = await volume.start();
  await until(() => data.status.problem !== undefined, "the detail has failed");
  assert.deepEqual(await served(data), [`world ${NEW}`]);

  volume.tool.did.length = 0;
  volume.tool.before = () => {};
  volume.wait(1);
  await until(() => data.status.problem === undefined, "the problem is over");
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
  assert.deepEqual(volume.tool.did, commands(NEW, "measure detail", "copy detail", "verify detail"));
});

test("an area that needs more than MAX_GIGABYTES is refused for good, and nothing is copied", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  volume.tool.size = "6.1 GB";
  const data = await volume.start({ MAX_GIGABYTES: "12" });
  await until(() => data.status.problem !== undefined, "it is refused");
  assert.match(data.status.problem!, /needs 12\.2 GB, MAX_GIGABYTES allows 12/);
  await assertNothingWasCopied(volume);
});

test("without enough room on the volume nothing is copied", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  volume.tool.size = "900 TB";
  const data = await volume.start({}, { maxGigabytes: Infinity });
  await until(() => data.status.problem !== undefined, "it is refused");
  assert.match(data.status.problem!, /1800000\.0 GB needed, [\d.]+ GB free on the volume/);
  await assertNothingWasCopied(volume);
});

test("for other countries only the detail is copied, and the old one serves until then", async (t) => {
  const volume = await filledVolume(t, NEW);
  const detail = volume.tool.pauseAt(`verify detail ${NEW}`);
  const data = await volume.start({ DETAIL_COUNTRIES: "TR,CY,GE" });
  const before = data.current!;
  await detail.reached();
  assert.equal(data.current, before);
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);

  detail.goOn();
  await until(() => data.status.copying === undefined, "the old file is gone");
  assert.notEqual(data.current!.id, before.id);
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
  assert.deepEqual(await volume.files(), COMPLETE);
  assert.deepEqual(volume.tool.did, commands(NEW, "measure detail", "copy detail", "verify detail"));
});

test("for another day both files are copied, and the old pair serves until then", async (t) => {
  const volume = await filledVolume(t, OLD);
  await volume.put("notes.txt", "not ours");
  volume.planet.offered = [NEW];
  const detail = volume.tool.pauseAt(`verify detail ${NEW}`);
  const data = await volume.start({ DATA_BUILD: NEW });
  const before = data.current!;
  await detail.reached();
  assert.deepEqual(await served(data), [`world ${OLD}`, `detail ${OLD}`]);

  detail.goOn();
  await until(() => data.status.copying === undefined, "the old files are gone");
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
  assert.deepEqual(await volume.files(), [...COMPLETE, "notes.txt"].sort());

  volume.wait(0.4);
  assert.ok(await before.detail!.tile(11, 0, 0), "a request that began on the old files can finish");
  volume.wait(0.1);
  await assert.rejects(before.detail!.tile(11, 0, 0), "half a minute later the old files are closed");
});

test("without detail in the settings its file goes at the next start, and the world stays", async (t) => {
  const volume = await filledVolume(t, NEW);
  const data = await volume.start({ DETAIL_COUNTRIES: "" });
  assert.deepEqual(await served(data), [`world ${NEW}`]);
  assert.deepEqual(await volume.files(), [`world-${NEW}-z10.pmtiles`]);
  assert.deepEqual(volume.tool.did, []);
});

test("a restart during the first copy goes on with the day it began, also when there is a newer one", async (t) => {
  const volume = await emptyVolume(t, [OLD, NEW]);
  await volume.put(`world-${OLD}-z10.pmtiles`, archiveNamed(`world ${OLD}`, 0, 10));
  const data = await volume.start();
  assert.deepEqual(await served(data), [`world ${OLD}`]);
  await until(() => data.current?.detail !== undefined, "the detail is copied");
  assert.deepEqual(await served(data), [`world ${OLD}`, `detail ${OLD}`]);
  assert.deepEqual(volume.tool.did, commands(OLD, "measure detail", "copy detail", "verify detail"));
});

test("a restart in the middle of an update goes on with the old pair, not with half of the new one", async (t) => {
  const volume = await filledVolume(t, OLD);
  await volume.put(`world-${NEW}-z10.pmtiles`, archiveNamed(`world ${NEW}`, 0, 10));
  volume.planet.offered = [NEW];
  volume.tool.size = "900 GB";
  const data = await volume.start({ DATA_BUILD: NEW });
  await until(() => data.status.problem !== undefined, "the update is given up");
  assert.deepEqual(await served(data), [`world ${OLD}`, `detail ${OLD}`]);
});

test("a restart in the middle of a change of WORLD_MAXZOOM goes on with the old pair as well", async (t) => {
  const volume = await filledVolume(t, NEW, { WORLD_MAXZOOM: "9" });
  await volume.put(`world-${NEW}-z10.pmtiles`, archiveNamed(`deeper world ${NEW}`, 0, 10));
  const data = await volume.start({ WORLD_MAXZOOM: "10" });
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
});

test("a world file that cannot be read is copied again, and the detail that is fine is kept", async (t) => {
  const volume = await filledVolume(t, NEW);
  await volume.spoil("world");
  const data = await volume.start();
  assert.equal(data.current, undefined);
  assert.match(volume.errors().join(), /world-20261229-z10\.pmtiles cannot be read/);

  await until(() => data.current?.detail !== undefined, "the world is copied");
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
  assert.deepEqual(volume.tool.did, commands(NEW, "measure world", "copy world", "verify world"));
  assert.deepEqual(await volume.files(), COMPLETE);
});

test("the detail that is fine is kept also when there is a newer day", async (t) => {
  const volume = await filledVolume(t, OLD);
  await volume.spoil("world");
  volume.planet.offered = [OLD, NEW];
  const data = await volume.start();
  await until(() => data.current?.detail !== undefined, "the world is copied");
  assert.deepEqual(await served(data), [`world ${OLD}`, `detail ${OLD}`]);
});

test("a detail file that cannot be read is copied again, and the world serves alone until then", async (t) => {
  const volume = await filledVolume(t, NEW);
  await volume.spoil("detail");
  const detail = volume.tool.pauseAt(`copy detail ${NEW}`);
  const data = await volume.start();
  assert.match(volume.errors().join(), /detail-20261229-.* cannot be read/);
  await detail.reached();
  assert.deepEqual(await served(data), [`world ${NEW}`]);

  detail.goOn();
  await until(() => data.status.copying === undefined, "the detail is copied");
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
  assert.deepEqual(volume.tool.did, commands(NEW, "measure detail", "copy detail", "verify detail"));
  assert.deepEqual(await volume.files(), COMPLETE);
});

test("the world serves alone at once, also when its day is no longer offered or the planet is out of reach", async (t) => {
  const volume = await filledVolume(t, OLD);
  await volume.spoil("detail");
  volume.planet.offered = [NEW];
  const data = await volume.start();
  assert.deepEqual(await served(data), [`world ${OLD}`]);
});

test("new files that turn out to be unreadable leave the old map as it is", async (t) => {
  const volume = await filledVolume(t, OLD);
  const before = await volume.files();
  volume.planet.offered = [NEW];
  volume.tool.before = async (command) => {
    if (command === `verify world ${NEW}`) await volume.put(`world-${NEW}-z10.pmtiles.part`, "This is not a map.");
  };
  const data = await volume.start({ DATA_BUILD: NEW });
  await until(() => data.status.problem !== undefined, "the problem is told");
  assert.equal(data.status.problem, `world-${NEW}-z10.pmtiles cannot be read`);
  assert.deepEqual(await served(data), [`world ${OLD}`, `detail ${OLD}`]);
  for (const name of before) assert.ok((await volume.files()).includes(name), `${name} is gone`);
});

test("while other countries are being copied, the status does not name them yet", async (t) => {
  const volume = await filledVolume(t, NEW);
  const detail = volume.tool.pauseAt(`copy detail ${NEW}`);
  const data = await volume.start({ DETAIL_COUNTRIES: "TR", DETAIL_MAXZOOM: "14" });
  await detail.reached();
  assert.equal(data.status.detail, "z11-15 of earlier settings");

  detail.goOn();
  await until(() => data.status.copying === undefined, "the new detail is copied");
  assert.equal(data.status.detail, "z11-14 TR");
});

test("a day that is no longer offered is replaced by the newest one while the volume is empty", async (t) => {
  const volume = await emptyVolume(t, ["20261215", NEW, "20261222"]);
  const data = await volume.start({ DATA_BUILD: OLD });
  await until(() => data.current?.detail !== undefined, "everything is copied");
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
  assert.deepEqual(volume.planet.requests, [`HEAD /${OLD}.pmtiles`, "GET /builds.json"]);
});

test("a day that is no longer offered changes nothing while there is a complete map", async (t) => {
  const volume = await filledVolume(t, OLD);
  volume.planet.offered = [NEW];
  const data = await volume.start({ DATA_BUILD: "20261210" });
  await until(() => data.status.problem !== undefined, "the problem is told");
  assert.match(data.status.problem!, /20261210 is no longer offered, the map is of 20261201/);
  assert.deepEqual(await served(data), [`world ${OLD}`, `detail ${OLD}`]);
  assert.deepEqual(volume.tool.did, []);
});

test("a planet that is out of order for a while is no reason to take another day", async (t) => {
  const volume = await emptyVolume(t, [OLD, NEW]);
  volume.planet.status = 503;
  const data = await volume.start({ DATA_BUILD: OLD });
  await until(() => data.status.problem !== undefined, "the problem is told");
  assert.equal(data.status.problem, "The planet file answered 503");

  volume.planet.status = undefined;
  volume.wait(1);
  await until(() => data.current?.detail !== undefined, "everything is copied");
  assert.equal(data.current!.build, OLD);
});

test("closing while a file is copied leaves nothing of it, and nobody complains or tries again", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  const world = volume.tool.pauseAt(`copy world ${NEW}`);
  const data = await volume.start();
  await world.reached();
  await data.close();
  world.fail(new DOMException("The operation was aborted", "AbortError"));
  await aMoment();
  volume.wait(24 * 60);
  await aMoment();
  assert.deepEqual(await volume.files(), []);
  assert.deepEqual(volume.errors(), []);
  assert.deepEqual(volume.tool.did, commands(NEW, "measure world", "measure detail", "copy world"));
});

test("a copy that is finished during closing is not opened any more", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  const lastCommand = volume.tool.pauseAt(`verify detail ${NEW}`);
  const data = await volume.start();
  await lastCommand.reached();
  await data.close();
  lastCommand.goOn();
  await aMoment();
  assert.equal(data.current, undefined);
});

test("with a bucket the detail moves there in blocks, and the file on the volume serves until all are there", async (t) => {
  const volume = await filledVolume(t, NEW);
  const store = await FakeBucket.start(t);
  store.files.set("notes.txt", Buffer.from("not ours"));
  let atTheEnd: unknown;
  store.before = (request) => {
    if (request.startsWith("GET detail/")) atTheEnd ??= [data.status.detail, store.files.size];
    return undefined;
  };
  const data = await volume.start({}, { bucket: store.settings });
  assert.deepEqual(await served(data), [`world ${NEW}`, `detail ${NEW}`]);
  const before = data.current!;

  await until(() => data.current !== before && data.status.copying === undefined, "the detail has moved");
  const blocks = [...store.files.keys()].filter((name) => name !== "notes.txt");
  assert.deepEqual(atTheEnd, ["z11-15 of earlier settings", blocks.length + 1], "only the check comes after the last block");
  assert.ok(blocks.every((name) => /^detail\/20261229\/z11-15\/\d+-\d+-[0-9a-f]{8}\.pmtiles$/.test(name)), blocks.join());
  assert.deepEqual(volume.tool.did, blocks.flatMap(() => [`copy block ${NEW}`, "verify block"]));
  assert.deepEqual(await served(data), [`world ${NEW}`, `block ${NEW}`]);
  assert.equal(await data.current!.detail!.tile(11, 0, 0), undefined, "outside of all blocks there is nothing");
  assert.deepEqual(await volume.files(), [`detail-${NEW}-z11-15-<area>.blocks`, `world-${NEW}-z10.pmtiles`]);
  assert.ok(store.files.has("notes.txt"));
  assert.equal(data.status.detail, "z11-15 CY TR");
  assert.equal(data.status.problem, undefined);
});

test("a restart with everything in the bucket needs one look at its list, and serves without waiting for it", async (t) => {
  const { volume, store } = await filledBucket(t);
  const blocks = store.files.size;
  store.before = () => 503;
  const data = await volume.start({}, { bucket: store.settings });
  await until(() => data.status.problem !== undefined, "the bucket was asked");
  await assert.rejects(data.current!.detail!.tile(11, 1210, 775), /503/);

  store.before = () => undefined;
  assert.deepEqual(await served(data), [`world ${NEW}`, `block ${NEW}`], "as soon as it answers again");
  volume.wait(1);
  await until(() => data.status.problem === undefined, "the list was read");
  assert.deepEqual(volume.tool.did, []);
  assert.deepEqual(volume.planet.requests, []);
  assert.equal(store.files.size, blocks);
});

test("after a failure or a restart only the blocks that are still missing are copied", async (t) => {
  const { volume, store } = await filledBucket(t);
  const names = [...store.files.keys()];
  await volume.remove("detail");
  for (const name of names.slice(0, 2)) store.files.delete(name);
  store.uploads.set("lost", { name: names[0]!, pieces: new Map() });
  let copies = 0;
  volume.tool.before = (command) => {
    if (command.startsWith("copy") && ++copies === 2) throw new Error("connection reset by peer");
  };
  const data = await volume.start({}, { bucket: store.settings });
  await until(() => data.status.problem !== undefined, "the second block has failed");
  assert.equal(data.current!.detail, undefined, "half of the detail is not shown");
  assert.equal(store.uploads.size, 0, "the remains of the lost upload are gone");
  volume.wait(1);
  await until(() => data.current?.detail !== undefined, "the second block is there");
  assert.equal(copies, 3);
  assert.deepEqual([...store.files.keys()].sort(), names.sort());
});

test("a block that got lost or is not whole is copied again", async (t) => {
  const { volume, store } = await filledBucket(t);
  const [lost, short] = [...store.files.keys()] as [string, string];
  const size = store.files.get(short)!.length;
  store.files.delete(lost);
  store.files.set(short, store.files.get(short)!.subarray(0, -1));
  const data = await volume.start({}, { bucket: store.settings });
  await until(() => data.status.problem !== undefined, "the short one is found");
  assert.match(data.status.problem!, /is not whole/);
  volume.wait(1);
  await until(() => data.status.problem === undefined && data.status.copying === undefined, "both are there");
  assert.equal(store.files.get(short)!.length, size);
  assert.ok(store.files.has(lost));
  assert.deepEqual(await served(data), [`world ${NEW}`, `block ${NEW}`]);
});

test("while all blocks are there, a lost index is written again without the planet, however old the day is", async (t) => {
  const { volume, store } = await filledBucket(t);
  const blocks = [...store.files.keys()];
  await volume.spoil("detail");
  volume.planet.offered = ["20270115"];
  const data = await volume.start({}, { bucket: store.settings });
  await until(() => data.current?.detail !== undefined && data.status.copying === undefined, "the index is there again");
  assert.deepEqual(await served(data), [`world ${NEW}`, `block ${NEW}`]);
  assert.deepEqual([...store.files.keys()], blocks);
  assert.deepEqual([volume.tool.did, volume.planet.requests], [[], []]);
});

test("a lost block of a day that is no longer offered brings the newest day, and the old one serves until then", async (t) => {
  const { volume, store } = await filledBucket(t);
  store.files.delete([...store.files.keys()][0]!);
  volume.planet.offered = ["20270115"];
  const last = volume.tool.pauseAt("copy block 20270115");
  const data = await volume.start({ DATA_BUILD: NEW }, { bucket: store.settings });
  await last.reached();
  assert.equal(data.current!.build, NEW);
  last.goOn();
  await until(() => data.status.problem !== undefined, "the new day is there");
  assert.deepEqual(await served(data), ["world 20270115", "block 20270115"]);
  assert.match(data.status.problem!, /20261229 is no longer offered, the map is of 20270115/);
  assert.ok([...store.files.keys()].every((name) => name.startsWith("detail/20270115/")), "the old blocks are gone");
});

test("a copy that stands in for a day that is gone goes on with its own day, also when there is a newer one", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  const store = await FakeBucket.start(t);
  let copies = 0;
  volume.tool.before = (command) => {
    if (command.startsWith("copy block") && ++copies === 3) throw new Error("connection reset by peer");
  };
  const data = await volume.start({ DATA_BUILD: OLD }, { bucket: store.settings });
  await until(() => data.status.problem !== undefined, "the third block has failed");
  volume.planet.offered = [NEW, "20270115"];
  volume.wait(1);
  await until(() => data.current?.detail !== undefined, "the detail is there");
  assert.equal(data.current!.build, NEW);
  assert.equal(copies, store.files.size + 1);
});

test("a bucket that does not answer does not keep an empty volume from getting the world", async (t) => {
  const volume = await emptyVolume(t, [NEW]);
  const store = await FakeBucket.start(t);
  store.before = () => 503;
  const data = await volume.start({}, { bucket: store.settings });
  await until(() => data.status.problem !== undefined, "the bucket was asked");
  assert.deepEqual(await served(data), [`world ${NEW}`]);
});

test("for a larger area only the blocks that change are copied, and the old ones go afterwards", async (t) => {
  const { volume, store } = await filledBucket(t);
  const before = [...store.files.keys()];
  const data = await volume.start({ DETAIL_COUNTRIES: "TR,CY,GE" }, { bucket: store.settings });
  assert.equal(data.status.detail, "z11-15 of earlier settings");
  await until(() => data.status.detail === "z11-15 CY GE TR" && data.status.copying === undefined, "the new area is there");
  const after = [...store.files.keys()];
  const kept = after.filter((name) => before.includes(name));
  assert.ok(kept.length > 0 && kept.length < before.length);
  assert.equal(volume.tool.did.filter((command) => command.startsWith("copy")).length, after.length - kept.length);
});

test("the size of an extract is read from the report of the tool", async () => {
  const measure = (report: string) => new Extractor(async () => report).measure("planet", { name: "world", args: [] });
  const sizes = { "45 B": 45, "834 kB": 834e3, "82 MB": 82e6, "1.5 GB": 1.5e9, "2 TB": 2e12 };
  for (const [size, bytes] of Object.entries(sizes)) {
    assert.equal(await measure(`Extract transferred 9 kB (overfetch 0.05) for an archive size of ${size}\n`), bytes);
  }
  await assert.rejects(measure("Completed in 3s"), /Could not read the size of world from: Completed in 3s/);
});

test("the tool gives back what it printed, and the end of it when it fails", async () => {
  const { signal } = new AbortController();
  const run = pmtilesTool(process.execPath, signal);
  assert.equal(await run(["-p", "'archive size of 82 MB'"]), "archive size of 82 MB\n");
  const failing = "console.log('fetching'); console.error('Failed to extract, no such host'); process.exitCode = 3";
  await assert.rejects(run(["-e", failing]), /ended with 3: .*Failed to extract, no such host/);
  await assert.rejects(pmtilesTool("no-such-tool", signal)(["version"]), { code: "ENOENT" });
});

test("closing stops the tool", async () => {
  const closing = new AbortController();
  const running = pmtilesTool(process.execPath, closing.signal)(["-e", "setInterval(() => {}, 1000)"]);
  closing.abort();
  await assert.rejects(running, { name: "AbortError" });
});

/** The map of this day with its detail in the bucket, copied by an earlier start. */
async function filledBucket(t: TestContext): Promise<{ volume: Volume; store: FakeBucket }> {
  const volume = await filledVolume(t, NEW);
  const store = await FakeBucket.start(t);
  const data = await volume.start({}, { bucket: store.settings });
  await until(() => data.current?.detail !== undefined && data.status.detail === "z11-15 CY TR" && !data.status.copying, "the bucket is filled");
  await data.close();
  volume.tool.did.length = 0;
  volume.planet.requests.length = 0;
  return { volume, store };
}

function commands(day: string, ...steps: string[]): string[] {
  return steps.map((step) => `${step} ${day}`);
}

async function assertNothingWasCopied(volume: Volume): Promise<void> {
  volume.wait(24 * 60);
  await aMoment();
  assert.deepEqual(volume.tool.did, commands(NEW, "measure world", "measure detail"));
  assert.deepEqual(await volume.files(), []);
}
