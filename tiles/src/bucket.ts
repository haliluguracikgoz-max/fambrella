/** Files in a bucket with the S3 interface. Only what the map needs of it. */
import { createHash, createHmac } from "node:crypto";
import { open } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

export interface BucketSettings {
  /** Address of the bucket itself, such as https://my-bucket.storage.example.com */
  url: string;
  region: string;
  keyId: string;
  secret: string;
}

interface Request {
  query?: Record<string, string | number>;
  headers?: Record<string, string>;
  body?: Uint8Array | string;
  milliseconds?: number;
}

const PIECE = 8 * 1024 * 1024;
const PIECES_AT_ONCE = 4;
/** An upload of gigabytes should not fail because of one bad moment. */
const PAUSES_MS = [500, 3000];
/** Somebody is waiting for their map, so a read that takes longer is given up. */
const READ_MS = 3000;
/** Most reads take 0.2 seconds and a few ten times as long. A second one usually overtakes such a slow one. */
const SLOW_MS = 250;
/** After so many failures in a row nobody waits for the bucket for a while. */
const FAILURES = 5;
const REST_MS = 15_000;

export class Bucket {
  readonly #settings: BucketSettings;
  readonly #stop: AbortSignal;
  #failures = 0;
  #restUntil = 0;
  /** Why the last read failed. Gone with the next one that works. */
  problem: string | undefined;

  constructor(settings: BucketSettings, stop: AbortSignal) {
    this.#settings = settings;
    this.#stop = stop;
  }

  /** Part of a file, or less if it ends before. Asks twice if the first answer is slow or none. */
  async read(name: string, offset: number, length: number, milliseconds = READ_MS): Promise<Uint8Array> {
    if (Date.now() < this.#restUntil) throw new Error(this.problem);
    const request = { headers: { range: `bytes=${offset}-${offset + length - 1}` }, milliseconds };
    const read = async () => new Uint8Array(await (await this.#send("GET", name, request, 206)).arrayBuffer());
    try {
      const first = read();
      const isThere = Promise.race([first.then(() => true, () => false), sleep(SLOW_MS, false, { ref: false })]);
      const second = isThere.then((there) => (there ? first : read()));
      const bytes = await Promise.any([first, second]).catch(({ errors }: AggregateError) => {
        throw errors[0];
      });
      this.#failures = 0;
      this.#restUntil = 0;
      this.problem = undefined;
      return bytes;
    } catch (error) {
      this.problem = `The detail cannot be read: ${error instanceof Error ? error.message : error}`;
      // One file that is not there says nothing about the others.
      if (error instanceof Refusal && error.status === 404) throw error;
      if (++this.#failures >= FAILURES) this.#restUntil = Date.now() + REST_MS;
      throw error;
    }
  }

  /** Names and sizes of all files whose name starts like this. */
  async list(prefix: string): Promise<Map<string, number>> {
    const files = new Map<string, number>();
    let next: string | undefined;
    do {
      const query = { "list-type": 2, prefix, ...(next && { "continuation-token": next }) };
      const page = await this.#ask("GET", "", { query });
      for (const file of elements(page, "Contents")) files.set(element(file, "Key")!, Number(element(file, "Size")));
      next = element(page, "NextContinuationToken");
    } while (next);
    return files;
  }

  /** Uploads a file in pieces. The bucket shows it only once all of it is there, and checks every piece. */
  async write(name: string, path: string): Promise<void> {
    const uploadId = element(await this.#ask("POST", name, { query: { uploads: "" } }), "UploadId");
    if (!uploadId) throw new Error("The bucket did not begin the upload");
    const file = await open(path);
    try {
      const pieces = Math.ceil((await file.stat()).size / PIECE);
      const tags: string[] = [];
      let next = 0;
      const upload = async () => {
        while (next < pieces) {
          const piece = next++;
          const { buffer, bytesRead } = await file.read(Buffer.allocUnsafeSlow(PIECE), 0, PIECE, piece * PIECE);
          const request = { query: { partNumber: piece + 1, uploadId }, body: buffer.subarray(0, bytesRead) };
          const response = await this.#insist(() => this.#send("PUT", name, request, 200));
          await response.arrayBuffer();
          tags[piece] = response.headers.get("etag")!;
        }
      };
      const orGiveUp = (error: unknown) => {
        next = pieces;
        throw error;
      };
      const ends = await Promise.allSettled(Array.from({ length: PIECES_AT_ONCE }, () => upload().catch(orGiveUp)));
      for (const end of ends) if (end.status === "rejected") throw end.reason;
      const list = tags.map((tag, piece) => `<Part><PartNumber>${piece + 1}</PartNumber><ETag>${tag}</ETag></Part>`);
      const body = `<CompleteMultipartUpload>${list.join("")}</CompleteMultipartUpload>`;
      const answer = await this.#ask("POST", name, { query: { uploadId }, body });
      // This one request can be answered with 200 and fail all the same.
      if (element(answer, "Code")) throw new Error(`The bucket did not finish the upload: ${element(answer, "Code")}`);
    } finally {
      await file.close();
    }
  }

  async #insist<T>(attempt: () => Promise<T>): Promise<T> {
    for (const pause of PAUSES_MS) {
      try {
        return await attempt();
      } catch {
        await sleep(pause, undefined, { signal: this.#stop });
      }
    }
    return attempt();
  }

  async remove(name: string): Promise<void> {
    await this.#send("DELETE", name, {}, 204);
  }

  /** Pieces of uploads that a crash or a lost connection has ended. They cost money and nobody sees them. */
  async removeUnfinished(): Promise<void> {
    const page = await this.#ask("GET", "", { query: { uploads: "" } });
    for (const upload of elements(page, "Upload")) {
      await this.#send("DELETE", element(upload, "Key")!, { query: { uploadId: element(upload, "UploadId")! } }, 204);
    }
  }

  #ask(method: string, name: string, request: Request): Promise<string> {
    return this.#send(method, name, request, 200).then((response) => response.text());
  }

  async #send(method: string, name: string, request: Request, expected: number): Promise<Response> {
    const { query = {}, body, milliseconds = 60_000 } = request;
    const search = Object.entries(query).map(([key, value]) => `${key}=${encode(value)}`).sort().join("&");
    const url = new URL(`${this.#settings.url}/${name}${search && `?${search}`}`);
    const headers = sign(this.#settings, method, url, request.headers ?? {}, body ?? "");
    const signal = AbortSignal.any([this.#stop, AbortSignal.timeout(milliseconds)]);
    const response = await fetch(url, { method, headers, body: body ?? null, signal });
    if (response.status === expected) return response;
    await response.body?.cancel();
    throw new Refusal(response.status, method);
  }
}

class Refusal extends Error {
  readonly status: number;

  constructor(status: number, method: string) {
    super(`The bucket answered ${status} to ${method}`);
    this.status = status;
  }
}

/** The signature needs a few more characters encoded than JavaScript does. */
function encode(value: string | number): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** The headers together with those of AWS Signature Version 4. The bucket refuses a body that does not fit them. */
export function sign(
  { region, keyId, secret }: BucketSettings,
  method: string,
  url: URL,
  headers: Record<string, string>,
  body: Uint8Array | string,
  now = new Date(),
): Record<string, string> {
  const time = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const scope = [time.slice(0, 8), region, "s3", "aws4_request"];
  const content = sha256(body);
  const own = { ...headers, "x-amz-content-sha256": content, "x-amz-date": time };
  const signed: Record<string, string> = { ...own, host: url.host };
  const names = Object.keys(signed).sort();
  const lines = names.map((name) => `${name}:${signed[name]}\n`).join("");
  const request = [method, url.pathname, url.search.slice(1), lines, names.join(";"), content].join("\n");
  const text = ["AWS4-HMAC-SHA256", time, scope.join("/"), sha256(request)].join("\n");
  const key = scope.reduce<Buffer | string>((key, part) => createHmac("sha256", key).update(part).digest(), `AWS4${secret}`);
  const signature = createHmac("sha256", key).update(text).digest("hex");
  const authorization = `AWS4-HMAC-SHA256 Credential=${keyId}/${scope.join("/")},SignedHeaders=${names.join(";")},Signature=${signature}`;
  return { ...own, authorization };
}

function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/** The answers are flat lists without anything unusual in them, so there is no need for a real XML reader. */
function elements(xml: string, name: string): string[] {
  return [...xml.matchAll(new RegExp(`<${name}>(.*?)</${name}>`, "gs"))].map(([, content]) => content!);
}

function element(xml: string, name: string): string | undefined {
  return elements(xml, name)[0];
}
