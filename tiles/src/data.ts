/**
 * The map data: which files there should be, getting them there, and reading them.
 *
 * Two files on the volume make up the map. `world-...` holds the whole planet down to WORLD_MAXZOOM,
 * `detail-...` the chosen countries from there on. With a bucket, `detail-....blocks` has only the
 * index of what is kept there, and is written when all of it is. A file that exists is complete and is
 * never copied again. While newer files are being copied the older pair keeps serving.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, rename, rm, statfs, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { type Archive, NotWhole, openArchive, openBlocks, readBlocks, writeBlocks } from "./archive.ts";
import { Bucket } from "./bucket.ts";
import { type Config, detailCells } from "./config.ts";
import { type Cells, describeCells, splitCells, toRegion } from "./coverage.ts";
import { exists, type Extract, Extractor, pmtilesTool, Refused, type Run } from "./extract.ts";

const RETRY_MINUTES = [1, 5, 15, 60];
const CLOSE_AFTER_MS = 30_000;
/** A block is one tile of this zoom: at most 6 GB, and little enough for the copy tool to need 0.2 GB of memory. */
const BLOCK_ZOOM = 5;
const IN_BUCKET = "detail/";

export interface Dataset {
  build: string;
  /** Different for every combination of files. */
  id: string;
  world: Archive;
  detail: Archive | undefined;
}

/** An area to copy: its outline in a file, and a name for it. */
interface Region {
  file: string;
  hash: string;
}

interface Plan {
  build: string;
  world: Extract;
  detail: Extract | undefined;
}

export interface DataStatus {
  ready: boolean;
  build: string | undefined;
  world: string | undefined;
  detail: string | undefined;
  /** What is being copied right now, or why the last attempt failed. */
  copying: string | undefined;
  problem: string | undefined;
}

export class MapData {
  readonly #config: Config;
  readonly #stop = new AbortController();
  readonly #extractor: Extractor;
  #current: Dataset | undefined;
  /** What the detail that is being served covers. */
  #area = "";
  #copying: string | undefined;
  #problem: string | undefined;
  readonly #bucket: Bucket | undefined;
  #region: Region | undefined;
  /** The same area in blocks, by their address. */
  readonly #blocks = new Map<string, Region>();
  /** How many blocks have been copied since the start. */
  #copied = 0;

  constructor(config: Config, run?: Run) {
    this.#config = config;
    this.#extractor = new Extractor(run ?? pmtilesTool(config.pmtiles, this.#stop.signal));
    this.#bucket = config.bucket && new Bucket(config.bucket, this.#stop.signal);
  }

  get current(): Dataset | undefined {
    return this.#current;
  }

  get status(): DataStatus {
    const set = this.#current;
    return {
      ready: set !== undefined,
      build: set?.build,
      world: set && `z0-${set.world.maxZoom}`,
      detail: set?.detail && `z${set.detail.minZoom}-${set.detail.maxZoom} ${this.#area}`,
      copying: this.#copying,
      problem: this.#problem ?? this.#bucket?.problem,
    };
  }

  /** Opens what is there and returns. Missing files are copied in the background. */
  async start(): Promise<void> {
    await mkdir(this.#config.dataDir, { recursive: true });
    await this.#prepareRegion();
    const names = await readdir(this.#config.dataDir);
    await Promise.all(names.filter((name) => name.endsWith(".part")).map((name) => this.#remove(name)));

    const best = await this.#openBest(names);
    if (best && this.#isWanted(best)) await this.#removeAllBut(best);
    if (!best || !this.#isWanted(best) || this.#bucket) void this.#keepTrying();
  }

  /** A file that cannot be read is gone after the first attempt. Then the next best map gets its turn. */
  async #openBest(names: string[]): Promise<Plan | undefined> {
    for (const map of this.#maps(names)) {
      if (!(await exists(this.#path(map.world.name)))) continue;
      try {
        await this.#open(map);
        return map;
      } catch (error) {
        console.error(error);
      }
    }
    return undefined;
  }

  async close(): Promise<void> {
    this.#stop.abort();
    await this.#current?.world.close();
    await this.#current?.detail?.close();
    this.#current = undefined;
  }

  async #keepTrying(): Promise<void> {
    for (let attempt = 0; !this.#stop.signal.aborted; attempt++) {
      const copied = this.#copied;
      try {
        await this.#update();
        this.#problem = undefined;
        return;
      } catch (error) {
        if (this.#stop.signal.aborted) return;
        this.#problem = error instanceof Error ? error.message : String(error);
        console.error(`Copying map data failed: ${this.#problem}`);
        if (error instanceof Refused) return;
        if (this.#copied > copied) attempt = 0;
      } finally {
        this.#copying = undefined;
      }
      const minutes = RETRY_MINUTES[Math.min(attempt, RETRY_MINUTES.length - 1)]!;
      await sleep(minutes * 60_000, undefined, { signal: this.#stop.signal }).catch(() => {});
    }
  }

  async #update(): Promise<void> {
    const plan = this.#plan(await this.#chooseBuild());
    const planet = this.#planet(plan.build);
    const extracts = [plan.world, ...(plan.detail && !this.#bucket ? [plan.detail] : [])];

    this.#copying = "measuring";
    const missing: Extract[] = [];
    for (const extract of extracts) if (!(await exists(this.#path(extract.name)))) missing.push(extract);
    const sizes = await Promise.all(missing.map((extract) => this.#extractor.measure(planet, extract)));
    await this.#checkRoom(sizes.reduce((sum, size) => sum + size, 0));

    for (const extract of extracts) {
      const index = missing.indexOf(extract);
      if (index >= 0) {
        this.#copying = extract.name;
        const started = Date.now();
        console.log(`Copying ${extract.name}, about ${gigabytes(sizes[index]!)} GB`);
        await this.#extractor.copy(planet, extract, this.#path(extract.name));
        console.log(`Copied ${extract.name} in ${Math.round((Date.now() - started) / 1000)} s`);
      }
      // At the very first start a map without detail is better than none.
      if (extract === plan.world && !this.#current) await this.#open({ ...plan, detail: undefined });
    }
    const isNew = this.#bucket && plan.detail && (await this.#fill(this.#bucket, plan.build, plan.detail.name));
    await this.#open(plan, isNew);
    await this.#removeAllBut(plan);
    if (this.#bucket) await this.#sweep(this.#bucket, plan.detail?.name);
    const asked = this.#config.build ?? plan.build;
    if (asked !== plan.build) throw new Refused(`Build ${asked} is no longer offered, the map is of ${plan.build}`);
  }

  /**
   * Copies the blocks that the bucket does not have yet, checks all of them, and then writes their index.
   * Returns whether the index is a new one.
   */
  async #fill(bucket: Bucket, build: string, index: string): Promise<boolean> {
    const { worldMaxZoom, detailMaxZoom } = this.#config;
    const files = this.#blockNames(build);
    const before = await bucket.list(IN_BUCKET);
    const missing = Object.entries(files).filter(([, name]) => !before.has(name));
    if (missing.length === 0 && (await exists(this.#path(index)))) return false;

    await bucket.removeUnfinished();
    for (const [i, [place, name]] of missing.entries()) {
      this.#copying = `detail, block ${i + 1} of ${missing.length}`;
      const started = Date.now();
      // The container's own disk: it is free, and nothing on it outlives a restart.
      const file = join(tmpdir(), "block.pmtiles");
      await this.#extractor.copy(this.#planet(build), this.#detailExtract(name, this.#blocks.get(place)!), file);
      try {
        await bucket.write(name, file);
      } finally {
        await rm(file, { force: true });
      }
      this.#copied++;
      console.log(`Copied ${name}, ${i + 1} of ${missing.length}, in ${Math.round((Date.now() - started) / 1000)} s`);
    }

    this.#copying = "checking";
    const map = { zoom: this.#blockZoom, minZoom: worldMaxZoom + 1, maxZoom: detailMaxZoom };
    const part = `${this.#path(index)}.part`;
    try {
      await writeBlocks(part, map, files, bucket);
    } catch (error) {
      if (error instanceof NotWhole) await bucket.remove(error.file);
      throw error;
    }
    // Not every system replaces a file that is open. If a crash comes in between, the index is just written again.
    await rm(this.#path(index), { force: true });
    await rename(part, this.#path(index));
    return true;
  }

  /** What the blocks are called in the bucket, by their address. */
  #blockNames(build: string): Record<string, string> {
    const folder = `${IN_BUCKET}${build}/z${this.#config.worldMaxZoom + 1}-${this.#config.detailMaxZoom}`;
    const blocks = [...this.#blocks].map(([place, { hash }]) => [place, `${folder}/${place.replace("/", "-")}-${hash}.pmtiles`]);
    return Object.fromEntries(blocks) as Record<string, string>;
  }

  /** Removes the blocks that this index does not name. */
  async #sweep(bucket: Bucket, index: string | undefined): Promise<void> {
    const files = index ? Object.values((await readBlocks(this.#path(index))).files) : [];
    const needed = new Set(files.map(({ name }) => name));
    for (const name of (await bucket.list(IN_BUCKET)).keys()) {
      if (needed.has(name)) continue;
      console.log(`Removing ${name}`);
      await bucket.remove(name);
    }
  }

  async #checkRoom(needed: number): Promise<void> {
    const limit = this.#config.maxGigabytes;
    if (needed > limit * 1e9) {
      throw new Refused(`The chosen area needs ${gigabytes(needed)} GB, MAX_GIGABYTES allows ${limit}. Nothing was copied.`);
    }
    const { bavail, bsize } = await statfs(this.#config.dataDir);
    if (needed * 1.05 > bavail * bsize) {
      throw new Refused(`${gigabytes(needed)} GB needed, ${gigabytes(bavail * bsize)} GB free on the volume. Nothing was copied.`);
    }
  }

  /**
   * DATA_BUILD, or a day that is all there, or the newest that was begun, or the newest of all. Protomaps deletes
   * most days after a week, so the one that was asked for may be gone when something of it is needed again.
   */
  async #chooseBuild(): Promise<string> {
    const there = new Set([...(await readdir(this.#config.dataDir)), ...(await this.#namesInBucket())]);
    const isThere = (day: string) => this.#namesOf(day).every((name) => there.has(name));
    const begun = daysIn([...there]).filter((day) => this.#namesOf(day).some((name) => there.has(name)));
    const asked = this.#config.build;
    if (asked && (isThere(asked) || (await this.#isOffered(asked)))) return asked;
    const complete = begun.find(isThere);
    if (complete) return complete;
    for (const day of begun) if (await this.#isOffered(day)) return day;
    return this.#newestBuild();
  }

  /** The files that the settings ask for, on the volume and in the bucket. */
  #namesOf(build: string): string[] {
    const { world, detail } = this.#plan(build);
    if (!detail) return [world.name];
    return [world.name, ...(this.#bucket ? Object.values(this.#blockNames(build)) : [detail.name])];
  }

  async #namesInBucket(): Promise<Iterable<string>> {
    if (!this.#bucket) return [];
    const files = this.#bucket.list(IN_BUCKET);
    // Without any map the world comes first, whether the bucket answers or not. Else a guess could cost a needless copy.
    return (this.#current ? await files : await files.catch(() => new Map<string, number>())).keys();
  }

  async #isOffered(build: string): Promise<boolean> {
    const response = await fetch(this.#planet(build), { method: "HEAD", signal: AbortSignal.timeout(30_000) });
    if (!response.ok && response.status !== 404) throw new Error(`The planet file answered ${response.status}`);
    return response.ok;
  }

  async #newestBuild(): Promise<string> {
    const response = await fetch(this.#config.buildsUrl, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`The list of builds answered ${response.status}`);
    const builds = (await response.json()) as { key: string }[];
    const days = builds.flatMap(({ key }) => /^(\d{8})\.pmtiles$/.exec(key)?.[1] ?? []).sort();
    if (days.length === 0) throw new Error("The list of builds is empty");
    return days.at(-1)!;
  }

  async #prepareRegion(): Promise<void> {
    const cells = detailCells(this.#config);
    if (!cells) return;
    this.#region = await writeRegion(cells);
    if (!this.#bucket) return;
    for (const [place, part] of splitCells(cells, this.#blockZoom)) this.#blocks.set(place, await writeRegion(part));
  }

  get #blockZoom(): number {
    return Math.min(BLOCK_ZOOM, this.#config.worldMaxZoom);
  }

  #plan(build: string): Plan {
    const { worldMaxZoom, detailMaxZoom } = this.#config;
    const end = this.#bucket ? "blocks" : "pmtiles";
    return {
      build,
      world: { name: `world-${build}-z${worldMaxZoom}.pmtiles`, args: [`--maxzoom=${worldMaxZoom}`] },
      detail: this.#region &&
        this.#detailExtract(`detail-${build}-z${worldMaxZoom + 1}-${detailMaxZoom}-${this.#region.hash}.${end}`, this.#region),
    };
  }

  #detailExtract(name: string, { file }: Region): Extract {
    const { worldMaxZoom, detailMaxZoom } = this.#config;
    return { name, args: [`--region=${file}`, `--minzoom=${worldMaxZoom + 1}`, `--maxzoom=${detailMaxZoom}`] };
  }

  /** The maps that these files make up. What the settings ask for comes first, then detail, then the newest. */
  #maps(names: string[]): Plan[] {
    const maps = names.flatMap((world): Plan[] => {
      const [, build, zoom] = /^world-(\d{8})-z(\d+)\.pmtiles$/.exec(world) ?? [];
      if (build === undefined) return [];
      const start = `detail-${build}-z${Number(zoom) + 1}-`;
      const details = names.filter((name) => name.startsWith(start) && (this.#bucket ? /\.(pmtiles|blocks)$/ : /\.pmtiles$/).test(name));
      return [...details, undefined].map((detail) => ({
        build,
        world: { name: world, args: [] },
        detail: detail === undefined ? undefined : { name: detail, args: [] },
      }));
    });
    return maps.sort((a, b) =>
      Number(this.#isWanted(b)) - Number(this.#isWanted(a)) ||
      Number(b.detail !== undefined) - Number(a.detail !== undefined) ||
      b.world.name.localeCompare(a.world.name, "en", { numeric: true }));
  }

  /** Whether nothing needs to be copied when this map is there. */
  #isWanted(map: Plan): boolean {
    return this.#isComplete(map) && map.build === (this.#config.build ?? map.build);
  }

  /** Whether a map has the area and the zooms of the settings, whatever its day. */
  #isComplete(map: Plan): boolean {
    const { world, detail } = this.#plan(map.build);
    return map.world.name === world.name && map.detail?.name === detail?.name;
  }

  async #open(plan: Plan, isNew = false): Promise<void> {
    const id = idOf(plan);
    if (this.#current?.id === id && !isNew) return;
    const world = await this.#read(plan.world);
    const detail = plan.detail && (await this.#read(plan.detail).catch(async (error: unknown) => {
      await world.close();
      throw error;
    }));
    if (this.#stop.signal.aborted) {
      await Promise.all([world.close(), detail?.close()]);
      this.#stop.signal.throwIfAborted();
    }
    const previous = this.#current;
    this.#current = { build: plan.build, id, world, detail };
    const { countries, boxes } = this.#config;
    this.#area = this.#isComplete(plan) ? [...countries, ...boxes.map(String)].join(" ") : "of earlier settings";
    console.log(`Serving ${plan.world.name}${plan.detail ? ` and ${plan.detail.name}` : ""}`);
    if (previous) {
      // Requests that started on the old files may still be reading.
      setTimeout(() => void Promise.all([previous.world.close(), previous.detail?.close()]), CLOSE_AFTER_MS).unref();
    }
  }

  /** A file that cannot be read is worth nothing. Without it, it is copied again. */
  async #read(extract: Extract): Promise<Archive> {
    try {
      const path = this.#path(extract.name);
      return await (extract.name.endsWith(".blocks") ? openBlocks(path, this.#bucket!) : openArchive(path));
    } catch (error) {
      await this.#remove(extract.name);
      throw new Error(`${extract.name} cannot be read`, { cause: error });
    }
  }

  async #removeAllBut(plan: Plan): Promise<void> {
    const keep = [plan.world.name, plan.detail?.name];
    const names = await readdir(this.#config.dataDir);
    const old = names.filter((name) => /^(world|detail)-\d{8}-/.test(name) && !keep.includes(name));
    await Promise.all(old.map((name) => this.#remove(name)));
  }

  async #remove(name: string): Promise<void> {
    console.log(`Removing ${name}`);
    await rm(this.#path(name), { force: true });
  }

  #planet(build: string): string {
    return this.#config.planetUrl.replace("{build}", build);
  }

  #path(name: string): string {
    return join(this.#config.dataDir, name);
  }
}

/** Days that have files on the volume or in the bucket, newest first. */
function daysIn(names: string[]): string[] {
  const days = names.flatMap((name) => /^(?:world-|detail-|detail\/)(\d{8})[-/].*\.(?:pmtiles|blocks)$/.exec(name)?.[1] ?? []);
  return [...new Set(days)].sort().reverse();
}

/** Different for every combination of files. */
function idOf(plan: Plan): string {
  return shortHash(`${plan.world.name} ${plan.detail?.name}`);
}

async function writeRegion(cells: Cells): Promise<Region> {
  const hash = shortHash(describeCells(cells));
  const file = join(tmpdir(), `region-${hash}.geojson`);
  await writeFile(file, JSON.stringify(toRegion(cells)));
  return { file, hash };
}

function gigabytes(bytes: number): string {
  return (bytes / 1e9).toFixed(1);
}

function shortHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 8);
}
