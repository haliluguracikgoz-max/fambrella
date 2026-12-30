/** An empty volume, a planet file to copy from and a tool that copies: all small, local and fast. */
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { syncBuiltinESMExports } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { TestContext } from "node:test";
import { type Config, readConfig } from "../../src/config.ts";
import { MapData } from "../../src/data.ts";
import { writeArchive } from "./archives.ts";
import { lake, lakesIn } from "./lakes.ts";
import { until } from "./until.ts";

export interface Volume {
  planet: Planet;
  tool: FakeTool;
  /** Starts the data side of the service on this volume. The end of the test closes it. */
  start(environment?: Record<string, string>, more?: Partial<Config>): Promise<MapData>;
  /** Lets time pass for everything that waits with `setTimeout`. Nothing else does. */
  wait(minutes: number): void;
  /** File names, without the hash that stands for the detail area. */
  files(): Promise<string[]>;
  put(name: string, content: string | Uint8Array): Promise<void>;
  /** Replaces the content of this file, so that it cannot be opened any more. */
  spoil(kind: "world" | "detail"): Promise<void>;
  remove(kind: "world" | "detail"): Promise<void>;
  /** What was written to the error output. */
  errors(): string[];
}

export async function emptyVolume(t: TestContext, offered: string[]): Promise<Volume> {
  const root = await mkdtemp(join(tmpdir(), "fambrella-tiles-"));
  const [folder, temporary] = [join(root, "data"), join(root, "temporary")];
  await mkdir(temporary);
  // The outline of the detail area is written to the folder for temporary files.
  const restore = ["TMPDIR", "TEMP", "TMP"].map((name) => setVariable(name, temporary));

  const [, , error] = (["log", "warn", "error"] as const).map((level) => t.mock.method(console, level, () => {}));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // data.ts imports its `sleep` by name. This hands it the mocked one.
  syncBuiltinESMExports();

  const planet = new Planet(offered);
  const address = await planet.listen();
  const tool = new FakeTool();
  const started: MapData[] = [];

  t.after(async () => {
    for (const data of started) await data.close();
    t.mock.timers.runAll();
    t.mock.timers.reset();
    syncBuiltinESMExports();
    planet.close();
    for (const putBack of restore) putBack();
    await rm(root, { recursive: true, force: true });
  });

  return {
    planet,
    tool,
    async start(environment = {}, more = {}) {
      const addresses = { PLANET_URL: `${address}/{build}.pmtiles`, BUILDS_URL: `${address}/builds.json` };
      const data = new MapData({ ...readConfig({ DATA_DIR: folder, ...addresses, ...environment }), ...more }, tool.run);
      started.push(data);
      await data.start();
      return data;
    },
    wait: (minutes) => t.mock.timers.tick(minutes * 60_000),
    async files() {
      const names = await readdir(folder);
      return names.map((name) => name.replace(/-[0-9a-f]{8}\.(pmtiles|blocks)$/, "-<area>.$1")).sort();
    },
    async put(name, content) {
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, name), content);
    },
    async spoil(kind) {
      const name = (await readdir(folder)).find((name) => name.startsWith(kind))!;
      await writeFile(join(folder, name), "This is not a map.");
    },
    async remove(kind) {
      const name = (await readdir(folder)).find((name) => name.startsWith(kind))!;
      await rm(join(folder, name));
    },
    errors: () => error!.mock.calls.map((call) => String(call.arguments[0])),
  };
}

/** Returns how to undo it. Replacing `process.env` as a whole would not reach `os.tmpdir()`. */
function setVariable(name: string, value: string): () => void {
  const before = process.env[name];
  process.env[name] = value;
  return () => {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  };
}

/** A volume on which everything for this day has been copied by an earlier start. */
export async function filledVolume(t: TestContext, day: string, environment = {}): Promise<Volume> {
  const volume = await emptyVolume(t, [day]);
  const data = await volume.start(environment);
  await until(() => data.current?.detail !== undefined && data.status.copying === undefined, "the volume is filled");
  await data.close();
  volume.tool.did.length = 0;
  volume.planet.requests.length = 0;
  return volume;
}

/** Ankara, for the tools and tests that need a place within the detail. */
const ANKARA = [11, 1210, 775] as const;

/** The names of the archives that are being served, the world first. */
export async function served({ current }: MapData): Promise<unknown[]> {
  const names = [];
  for (const archive of [current?.world, current?.detail]) {
    if (archive) names.push(...lakesIn((await archive.tile(archive.minZoom, 0, 0) ?? await archive.tile(...ANKARA))!));
  }
  return names;
}

/** A small archive that can be recognised by `served`. */
export function archiveNamed(name: string, minZoom: number, maxZoom: number): Uint8Array {
  const place = name.startsWith("block") ? ANKARA.join("/") : `${minZoom}/0/0`;
  return writeArchive({ minZoom, maxZoom, tiles: { [place]: lake(name) } });
}

/** Answers like Protomaps: which days there are, and whether one of them can still be copied. */
class Planet {
  offered: string[];
  /** Given instead of the honest answer when somebody asks for a day. */
  status: number | undefined;
  readonly requests: string[] = [];
  readonly #server: Server = createServer((request, response) => {
    this.requests.push(`${request.method} ${request.url}`);
    const day = /^\/(\d{8})\.pmtiles$/.exec(request.url!)?.[1];
    if (day) response.writeHead(this.status ?? (this.offered.includes(day) ? 200 : 404)).end();
    else response.end(JSON.stringify([{ key: "readme.txt" }, ...this.offered.map((day) => ({ key: `${day}.pmtiles` }))]));
  });

  constructor(offered: string[]) {
    this.offered = offered;
  }

  async listen(): Promise<string> {
    await once(this.#server.listen(0, "127.0.0.1"), "listening");
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  close(): void {
    this.#server.close();
    this.#server.closeAllConnections();
  }
}

/** Stands in for the `pmtiles` tool. What it copies is a small archive that is named after its origin. */
class FakeTool {
  /**
   * Every command so far, such as "measure world 20261229", "copy detail 20261229" or "verify detail 20261229".
   * What goes to the bucket is a "block", and to verify one the tool is not told of which day it is.
   */
  readonly did: string[] = [];
  /** Asked before a command ends. Throw to make it fail, wait to make it slow. */
  before: (command: string) => unknown = () => {};
  /** How large it says that each archive will be. */
  size = "8.2 kB";

  readonly run = async (args: string[]): Promise<string> => {
    const [action, from, to] = args as [string, string, string];
    const options = Object.fromEntries(args.filter((arg) => arg.startsWith("--")).map((arg) => arg.slice(2).split("=")));
    const verb = "dry-run" in options ? "measure" : action === "extract" ? "copy" : action;
    const isBlock = [from, to].some((path) => basename(path ?? "").startsWith("block."));
    const kind = isBlock ? "block" : verb === "verify" ? basename(from).split("-")[0]! : options.region ? "detail" : "world";
    const name = `${kind} ${/\d{8}/.exec(basename(from))?.[0] ?? ""}`.trim();
    this.did.push(`${verb} ${name}`);
    if (options.region) JSON.parse(await readFile(options.region, "utf8"));
    if (verb === "copy") await writeFile(to, "PMTiles, but only the first h");
    await this.before(`${verb} ${name}`);
    if (verb === "copy") await writeFile(to, archiveNamed(name, Number(options.minzoom ?? 0), Number(options.maxzoom)));
    return `Extract transferred 9 kB (overfetch 0.05) for an archive size of ${this.size}\n`;
  };

  /** Makes this command wait. Once `reached` it can be told how to end. */
  pauseAt(command: string): { reached: () => Promise<void>; goOn: () => void; fail: (error: Error) => void } {
    let isRunning = false;
    const end = Promise.withResolvers<void>();
    this.before = (current) => {
      if (current !== command) return;
      isRunning = true;
      return end.promise;
    };
    return { reached: () => until(() => isRunning, `"${command}" is running`), goOn: end.resolve, fail: end.reject };
  }
}
