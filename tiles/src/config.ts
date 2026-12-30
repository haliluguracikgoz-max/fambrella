/** Every setting comes from the environment. README.md lists them. */
import type { BucketSettings } from "./bucket.ts";
import { type Box, boxShape, type Cells, countryShapes, coveringCells } from "./coverage.ts";

export interface Config {
  port: number;
  /** Address the styles point to, without a slash at the end. */
  publicUrl: string;
  /** The website whose pages may load the map. Unset: those of every website. The app is not affected. */
  allowedOrigin: string | undefined;
  dataDir: string;
  /** Day of the Protomaps build, such as 20261229. Unset: the newest one at the first start, then no change. */
  build: string | undefined;
  /** Where the planet file is copied from. `{build}` is replaced by the day. */
  planetUrl: string;
  /** Lists the days that can be copied. */
  buildsUrl: string;
  worldMaxZoom: number;
  detailMaxZoom: number;
  countries: string[];
  boxes: Box[];
  margin: number;
  /** Copying more than this to the volume is refused. */
  maxGigabytes: number;
  /** Where the detail is kept. Unset: on the volume, next to the world. */
  bucket: BucketSettings | undefined;
  pmtiles: string;
}

type Environment = Record<string, string | undefined>;

export function readConfig(env: Environment): Config {
  const port = integer(env, "PORT", 8080, 1, 65535);
  const domain = text(env, "RAILWAY_PUBLIC_DOMAIN");
  const config: Config = {
    port,
    publicUrl: (text(env, "PUBLIC_URL") ?? (domain ? `https://${domain}` : `http://localhost:${port}`)).replace(/\/+$/, ""),
    allowedOrigin: text(env, "ALLOWED_ORIGIN")?.replace(/\/+$/, ""),
    dataDir: text(env, "DATA_DIR") ?? "/data",
    build: text(env, "DATA_BUILD"),
    planetUrl: text(env, "PLANET_URL") ?? "https://build.protomaps.com/{build}.pmtiles",
    buildsUrl: text(env, "BUILDS_URL") ?? "https://build-metadata.protomaps.dev/builds.json",
    worldMaxZoom: integer(env, "WORLD_MAXZOOM", 10, 0, 15),
    detailMaxZoom: integer(env, "DETAIL_MAXZOOM", 15, 0, 15),
    countries: list(env.DETAIL_COUNTRIES ?? "TR,CY", ",").map((code) => code.toUpperCase()).sort(),
    boxes: list(env.DETAIL_BOXES ?? "", ";").map(readBox),
    margin: integer(env, "DETAIL_MARGIN", 1, 0, 10),
    maxGigabytes: integer(env, "MAX_GIGABYTES", 10, 1, 1000),
    bucket: readBucket(env),
    pmtiles: text(env, "PMTILES_BIN") ?? "pmtiles",
  };
  if (config.build !== undefined && !/^\d{8}$/.test(config.build)) {
    throw new Error(`DATA_BUILD must be a day such as 20261229, not "${config.build}"`);
  }
  if (!/^https?:\/\/[^/]+/.test(config.publicUrl)) throw new Error(`PUBLIC_URL is not an address: "${config.publicUrl}"`);
  if (config.allowedOrigin !== undefined && URL.parse(config.allowedOrigin)?.origin !== config.allowedOrigin) {
    throw new Error(`ALLOWED_ORIGIN must be like https://www.example.com, not "${config.allowedOrigin}"`);
  }
  return config;
}

/** The cells that get full detail, or nothing when the settings ask for the world only. */
export function detailCells(config: Config): Cells | undefined {
  const shapes = [...countryShapes(config.countries), ...config.boxes.map(boxShape)];
  if (shapes.length === 0 || config.detailMaxZoom <= config.worldMaxZoom) return undefined;
  return coveringCells(shapes, config.worldMaxZoom, config.margin);
}

function list(text: string, separator: string): string[] {
  return text.split(separator).map((part) => part.trim()).filter(Boolean);
}

/** A setting without the spaces around it. A blank one counts as missing. */
function text(env: Environment, name: string): string | undefined {
  return env[name]?.trim() || undefined;
}

function integer(env: Environment, name: string, fallback: number, low: number, high: number): number {
  const written = text(env, name);
  const value = Number(written ?? fallback);
  if (!Number.isInteger(value) || value < low || value > high) {
    throw new Error(`${name} must be a whole number from ${low} to ${high}, not "${written}"`);
  }
  return value;
}

/** The names of the bucket's settings are those of the main server. */
function readBucket(env: Environment): BucketSettings | undefined {
  const names = ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  const [endpoint, name, keyId, secret] = names.map((name) => text(env, name));
  if (!endpoint && !name && !keyId && !secret) return undefined;
  const missing = names.filter((name) => !text(env, name));
  if (missing.length > 0) throw new Error(`The bucket also needs ${missing.join(", ")}`);
  const host = URL.parse(endpoint!);
  if (!host) throw new Error("S3_ENDPOINT is not an address");
  return { url: `${host.protocol}//${name}.${host.host}`, region: text(env, "S3_REGION") ?? "auto", keyId: keyId!, secret: secret! };
}

function readBox(text: string): Box {
  const numbers = text.split(",").map((part) => (part.trim() ? Number(part) : NaN));
  const [west, south, east, north] = numbers;
  const valid =
    numbers.length === 4 && numbers.every(Number.isFinite) &&
    west! >= -180 && east! <= 180 && west! < east! && south! >= -85 && north! <= 85 && south! < north!;
  if (!valid) throw new Error(`DETAIL_BOXES needs "west,south,east,north" in degrees, not "${text}"`);
  return [west!, south!, east!, north!];
}
