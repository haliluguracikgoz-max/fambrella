/** A bucket in memory that answers like S3, for uploads in pieces, lists of pages and parts of files. */
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { TestContext } from "node:test";
import { setImmediate, setTimeout as sleep } from "node:timers/promises";
import type { BucketSettings } from "../../src/bucket.ts";

interface Answer {
  status: number;
  body?: string | Uint8Array;
  headers?: Record<string, string>;
}

const PAGE = 5;

export class FakeBucket {
  readonly files = new Map<string, Uint8Array>();
  /** Uploads that were begun and not finished, by their id. */
  readonly uploads = new Map<string, { name: string; pieces: Map<number, Uint8Array> }>();
  /** Every request so far, such as "GET detail/a.pmtiles". */
  readonly did: string[] = [];
  /** Asked before a request is answered. Returns a status to answer with instead, or throws to hang up. */
  before: (request: string) => number | undefined = () => undefined;
  /** So many milliseconds the next answer takes, and only that one. */
  slowFirst = 0;
  /** How many reads there were at the same time, at most. */
  most = 0;
  #reading = 0;
  settings!: BucketSettings;
  readonly #server: Server = createServer((request, response) => {
    void this.#answer(request).then(
      ({ status, body, headers }) => response.writeHead(status, headers).end(body),
      () => request.destroy(),
    );
  });

  static async start(t: TestContext): Promise<FakeBucket> {
    const bucket = new FakeBucket();
    await once(bucket.#server.listen(0, "127.0.0.1"), "listening");
    t.after(() => {
      bucket.#server.close();
      bucket.#server.closeAllConnections();
    });
    const { port } = bucket.#server.address() as AddressInfo;
    bucket.settings = { url: `http://127.0.0.1:${port}`, region: "auto", keyId: "id", secret: "secret" };
    return bucket;
  }

  async #answer(request: IncomingMessage): Promise<Answer> {
    const url = new URL(request.url!, "http://bucket");
    const name = url.pathname.slice(1);
    const query = url.searchParams;
    const body = Buffer.concat(await request.toArray());
    const what = `${request.method} ${name}`;
    this.did.push(what);
    const delay = this.slowFirst;
    this.slowFirst = 0;
    if (delay) await sleep(delay, undefined, { ref: false });
    if (request.method === "GET" && this.files.has(name)) {
      this.most = Math.max(this.most, ++this.#reading);
      await setImmediate();
      this.#reading--;
    }
    const status = this.before(what);
    if (status) return { status };
    if (!request.headers.authorization?.startsWith("AWS4-HMAC-SHA256 Credential=id/")) return { status: 403 };
    if (request.headers["x-amz-content-sha256"] !== createHash("sha256").update(body).digest("hex")) return { status: 400 };

    const upload = this.uploads.get(query.get("uploadId") ?? "");
    if (request.method === "GET" && query.has("list-type")) return this.#list(query);
    if (request.method === "GET" && query.has("uploads")) {
      const all = [...this.uploads].map(([id, { name }]) => `<Upload><Key>${name}</Key><UploadId>${id}</UploadId></Upload>`);
      return { status: 200, body: `<ListMultipartUploadsResult>${all.join("")}</ListMultipartUploadsResult>` };
    }
    if (request.method === "GET") return this.#read(name, request.headers.range);
    if (request.method === "POST" && query.has("uploads")) {
      const id = `upload+${this.did.length}`;
      this.uploads.set(id, { name, pieces: new Map() });
      return { status: 200, body: `<Result><Key>${name}</Key><UploadId>${id}</UploadId></Result>` };
    }
    if (request.method === "PUT" && upload) {
      upload.pieces.set(Number(query.get("partNumber")), body);
      return { status: 200, headers: { ETag: `"${query.get("partNumber")}"` } };
    }
    if (request.method === "POST" && upload) {
      const listed = [...body.toString().matchAll(/<PartNumber>(\d+)<\/PartNumber><ETag>"\1"<\/ETag>/g)].map(([, number]) => Number(number));
      if (listed.length !== upload.pieces.size) return { status: 200, body: "<Error><Code>InvalidPart</Code></Error>" };
      this.files.set(name, Buffer.concat(listed.map((number) => upload.pieces.get(number)!)));
      this.uploads.delete(query.get("uploadId")!);
      return { status: 200, body: `<Result><Key>${name}</Key></Result>` };
    }
    if (request.method === "DELETE") {
      if (upload) this.uploads.delete(query.get("uploadId")!);
      else this.files.delete(name);
      return { status: 204 };
    }
    return { status: 404 };
  }

  #list(query: URLSearchParams): Answer {
    const names = [...this.files.keys()].filter((name) => name.startsWith(query.get("prefix")!)).sort();
    const start = Number(query.get("continuation-token") ?? 0);
    const files = names.slice(start, start + PAGE).map((name) =>
      `<Contents><Key>${name}</Key><LastModified>2026-12-30T10:00:00.000Z</LastModified><Size>${this.files.get(name)!.length}</Size></Contents>`);
    const next = start + PAGE < names.length ? `<NextContinuationToken>${start + PAGE}</NextContinuationToken>` : "";
    return { status: 200, body: `<ListBucketResult>${next}${files.join("\n")}</ListBucketResult>` };
  }

  #read(name: string, range = ""): Answer {
    const file = this.files.get(name);
    const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(range) ?? [];
    if (!file) return { status: 404 };
    return { status: 206, body: file.subarray(Number(first), Number(last) + 1) };
  }
}
