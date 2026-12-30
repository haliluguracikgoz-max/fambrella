import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { Bucket, sign } from "../src/bucket.ts";
import { FakeBucket } from "./support/bucket.ts";

const { signal } = new AbortController();

test("requests are signed as in the example of the S3 documentation", () => {
  const settings = {
    url: "https://examplebucket.s3.amazonaws.com",
    region: "us-east-1",
    keyId: "AKIAIOSFODNN7EXAMPLE",
    secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  };
  const url = new URL("/test.txt", settings.url);
  const { authorization } = sign(settings, "GET", url, { range: "bytes=0-9" }, "", new Date("2013-05-24T00:00:00Z"));
  assert.equal(authorization, "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request," +
    "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date," +
    "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
});

test("a file of several pieces arrives as it was, and can be read in parts", async (t) => {
  const { store, bucket, fileOf } = await setUp(t);
  const content = randomBytes(17 * 1024 * 1024 + 5);
  await bucket.write("detail/a", await fileOf(content));
  assert.ok(content.equals(store.files.get("detail/a")!));
  assert.equal(store.uploads.size, 0);
  const part = await bucket.read("detail/a", 9_000_000, 1000);
  assert.ok(content.subarray(9_000_000, 9_001_000).equals(part));
  assert.equal((await bucket.read("detail/a", content.length - 5, 1000)).byteLength, 5, "less where the file ends");
});

test("a piece that got lost is sent once more", async (t) => {
  const { store, bucket, fileOf } = await setUp(t);
  let lost = false;
  store.before = (request) => (request.startsWith("PUT") && !lost ? ((lost = true), 500) : undefined);
  await bucket.write("detail/a", await fileOf(Buffer.from("map")));
  assert.equal(Buffer.from(store.files.get("detail/a")!).toString(), "map");
});

test("a file of which a piece cannot be sent does not appear, and its remains can be removed", async (t) => {
  const { store, bucket, fileOf } = await setUp(t);
  store.before = (request) => (request.startsWith("PUT") ? 503 : undefined);
  await assert.rejects(bucket.write("detail/a", await fileOf(randomBytes(33 * 1024 * 1024))), /answered 503 to PUT/);
  assert.equal(store.did.filter((request) => request.startsWith("PUT")).length, 12, "four at once, three times each, and not the fifth");
  assert.equal(store.files.size, 0);
  assert.equal(store.uploads.size, 1);
  await bucket.removeUnfinished();
  assert.equal(store.uploads.size, 0);
});

test("the list has the files of all pages, and only those that were asked for", async (t) => {
  const { store, bucket } = await setUp(t);
  for (let i = 0; i < 12; i++) store.files.set(`detail/${i}`, new Uint8Array(i));
  store.files.set("notes.txt", new Uint8Array(1));
  const files = await bucket.list("detail/");
  assert.equal(files.size, 12);
  assert.equal(files.get("detail/11"), 11);
  await bucket.remove("detail/11");
  assert.equal((await bucket.list("detail/")).has("detail/11"), false);
});

test("a read is tried twice, whether the connection breaks or the bucket has a bad moment", async (t) => {
  const { store, bucket } = await setUp(t);
  store.files.set("a", Buffer.from("map"));
  for (const trouble of [() => 503, () => { throw new Error("hang up"); }]) {
    let first = true;
    store.before = () => (first ? ((first = false), trouble()) : undefined);
    assert.equal(Buffer.from(await bucket.read("a", 0, 3)).toString(), "map");
    assert.equal(bucket.problem, undefined);
  }
});

test("a slow answer is overtaken by a second request", async (t) => {
  const { store, bucket } = await setUp(t);
  store.files.set("a", Buffer.from("map"));
  store.slowFirst = 5000;
  const started = performance.now();
  assert.equal(Buffer.from(await bucket.read("a", 0, 3)).toString(), "map");
  assert.ok(performance.now() - started < 2000);
  assert.equal(store.did.length, 2);
});

test("after five failures in a row nobody asks for a while, and one success ends the problem", async (t) => {
  const { store, bucket } = await setUp(t);
  store.files.set("a", Buffer.from("map"));
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  store.before = () => 503;
  for (let i = 0; i < 8; i++) await assert.rejects(bucket.read("a", 0, 3), /503/);
  assert.equal(store.did.length, 10, "five reads, each tried twice");
  assert.match(bucket.problem!, /The detail cannot be read: The bucket answered 503/);

  store.before = () => undefined;
  now += 16_000;
  assert.equal((await bucket.read("a", 0, 3)).byteLength, 3);
  assert.equal(bucket.problem, undefined);
});

test("a file that is not there does not keep anybody from reading the others", async (t) => {
  const { store, bucket } = await setUp(t);
  store.files.set("a", Buffer.from("map"));
  for (let i = 0; i < 8; i++) await assert.rejects(bucket.read("lost", 0, 3), /404/);
  assert.equal(Buffer.from(await bucket.read("a", 0, 3)).toString(), "map");
});

test("a bucket that answers with the whole file instead of a part is refused", async (t) => {
  const { store, bucket } = await setUp(t);
  store.before = () => 200;
  await assert.rejects(bucket.read("a", 0, 3), /answered 200 to GET/);
});

async function setUp(t: TestContext) {
  const store = await FakeBucket.start(t);
  const folder = await mkdtemp(join(tmpdir(), "fambrella-tiles-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const fileOf = async (content: Uint8Array) => {
    await writeFile(join(folder, "file"), content);
    return join(folder, "file");
  };
  return { store, bucket: new Bucket(store.settings, signal), fileOf };
}
