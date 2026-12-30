/**
 * The HTTP side. Everything is public and read-only.
 *
 * Requests are not logged: which tiles somebody loads tells where their family is.
 */
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import type { Asset, Assets } from "./assets.ts";
import type { DataStatus, Dataset } from "./data.ts";
import { pickLanguage } from "./languages.ts";
import { buildStyle } from "./style/index.ts";
import { THEMES, type Theme } from "./style/palette.ts";
import { TILE_CODE_VERSION, TileReader } from "./tiles.ts";

export interface Services {
  publicUrl: string;
  /** The website whose pages may load the map. Unset: those of every website. */
  allowedOrigin?: string | undefined;
  /** Up to here every tile is answered, enlarged if need be, also while the detail is still missing. */
  detailMaxZoom: number;
  data: { readonly current: Dataset | undefined; readonly status: DataStatus };
  assets: Assets;
}

interface Reply {
  status: number;
  type?: string;
  body?: Uint8Array | string;
  cache: string;
  gzip?: boolean;
  headers?: Record<string, string>;
}

/** The address changes when the content does. */
const FOR_GOOD = "public, max-age=31536000, immutable";
/** The address stays, so ask again now and then; an old copy is fine meanwhile and during restarts. */
const FOR_A_DAY = "public, max-age=86400, stale-while-revalidate=604800, stale-if-error=2592000";
const FOR_MINUTES = "public, max-age=300, stale-while-revalidate=86400, stale-if-error=2592000";
/** Phones keep a tile without `max-age` for good, so `no-store` would not do. With this they soon ask again by themselves. */
const FOR_A_MINUTE = "public, max-age=60";
const NEVER = "no-store";

const METHODS = "GET, HEAD, OPTIONS";

export function createTileServer(services: Services): Server {
  const reader = new TileReader();
  const { allowedOrigin = "*" } = services;
  return createServer((request, response) => {
    answer(services, reader, request)
      .catch((error: unknown): Reply => {
        console.error("Request failed:", error);
        return problem(500, "Something went wrong");
      })
      .then((reply) => send(request, response, reply, allowedOrigin));
  });
}

export function tileVersion(set: Dataset): string {
  return `${set.build}-${set.id}-${TILE_CODE_VERSION}`;
}

async function answer(services: Services, reader: TileReader, request: IncomingMessage): Promise<Reply> {
  if (request.method === "OPTIONS") return { status: 204, cache: FOR_A_DAY };
  if (request.method !== "GET" && request.method !== "HEAD") {
    return { ...problem(405, "Only GET is possible here"), headers: { Allow: METHODS } };
  }
  const url = URL.parse(request.url ?? "/", "http://localhost");
  if (!url) return problem(400, "This is not an address");
  const [area, ...rest] = url.pathname.split("/").slice(1).map(decode);
  const versioned = url.searchParams.get("v");

  if (area === "tiles" && rest.length === 3) return tile(services, reader, rest, versioned);
  if (area === "styles" && rest.length === 1) return style(services, rest[0]!, url.searchParams.get("lang"));
  if (area === "fonts" && rest.length === 2) {
    return asset(await services.assets.glyphs(rest[0]!, rest[1]!), versioned === services.assets.version);
  }
  if (area === "sprites" && rest.length === 2) {
    return asset(await services.assets.sprite(rest[1]!), rest[0] === services.assets.version);
  }
  if (area === "health" && rest.length === 0) return json(200, services.data.status, NEVER);
  if (area === "" && rest.length === 0) return asset(await services.assets.preview("index.html"), false, FOR_MINUTES);
  if (area === "preview" && rest.length === 1) return asset(await services.assets.preview(rest[0]!), false);
  return problem(404, "Not found");
}

async function tile(services: Services, reader: TileReader, path: string[], version: string | null): Promise<Reply> {
  const match = /^(\d{1,2})\/(\d{1,5})\/(\d{1,5})\.mvt$/.exec(path.join("/"));
  const [z, x, y] = (match?.slice(1) ?? []).map(Number);
  const set = services.data.current;
  const deepest = Math.max(services.detailMaxZoom, set ? maxZoomOf(set) : 0);
  if (z === undefined || z > deepest || x! >= 2 ** z || y! >= 2 ** z) return problem(404, "No such tile");
  if (!set) return { ...problem(503, "The map data is being prepared"), headers: { "Retry-After": "30" } };
  const { data, isMakeshift } = await reader.read(set, z, x!, y!);
  const isCurrent = version === tileVersion(set);
  // Without the detail that another version of the map had, or will have in a moment, this is makeshift as well.
  const isCoarse = isMakeshift || (!isCurrent && !set.detail && z > set.world.maxZoom);
  return {
    status: 200,
    type: "application/vnd.mapbox-vector-tile",
    body: data,
    gzip: true,
    cache: isCoarse ? FOR_A_MINUTE : isCurrent ? FOR_GOOD : FOR_A_DAY,
  };
}

function style(services: Services, file: string, lang: string | null): Reply {
  const theme = THEMES.find((name) => `${name}.json` === file);
  if (!theme) return problem(404, "There is light.json and dark.json");
  const set = services.data.current;
  if (!set) return { ...problem(503, "The map data is being prepared"), headers: { "Retry-After": "30" } };
  return json(200, styleFor(services, set, theme, lang), FOR_MINUTES);
}

function styleFor(services: Services, set: Dataset, theme: Theme, lang: string | null) {
  return buildStyle(theme, pickLanguage(lang), {
    publicUrl: services.publicUrl,
    tileVersion: tileVersion(set),
    assetVersion: services.assets.version,
    maxZoom: maxZoomOf(set),
  });
}

function maxZoomOf(set: Dataset): number {
  return (set.detail ?? set.world).maxZoom;
}

function asset(found: Asset | undefined, unchanging: boolean, cache = FOR_A_DAY): Reply {
  if (!found) return problem(404, "Not found");
  return { status: 200, ...found, cache: unchanging ? FOR_GOOD : cache, gzip: found.type !== "image/png" };
}

function json(status: number, value: unknown, cache: string): Reply {
  return { status, type: "application/json; charset=utf-8", body: JSON.stringify(value), cache, gzip: true };
}

function problem(status: number, message: string): Reply {
  return json(status, { error: message }, NEVER);
}

function send(request: IncomingMessage, response: ServerResponse, reply: Reply, allowedOrigin: string): void {
  let body = typeof reply.body === "string" ? Buffer.from(reply.body) : reply.body;
  const headers: Record<string, string | number> = {
    // The same whoever asks: Railway's CDN has one copy for all and pays no attention to "Vary: Origin".
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": METHODS,
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Max-Age": 86400,
    "Cache-Control": reply.cache,
    "Timing-Allow-Origin": "*",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    ...reply.headers,
  };
  if (reply.type) headers["Content-Type"] = reply.type;
  if (reply.gzip) headers.Vary = "Accept-Encoding";
  if (body && reply.status === 200 && reply.cache !== NEVER) {
    const tag = `"${createHash("sha256").update(body).digest("base64url").slice(0, 16)}"`;
    headers.ETag = tag;
    if (request.headers["if-none-match"]?.includes(tag)) {
      response.writeHead(304, headers).end();
      return;
    }
  }
  if (body && reply.gzip && acceptsGzip(String(request.headers["accept-encoding"] ?? ""))) {
    headers["Content-Encoding"] = "gzip";
    body = gzipSync(body, { level: 7 });
  }
  if (body) headers["Content-Length"] = body.length;
  response.writeHead(reply.status, headers);
  response.end(request.method === "HEAD" ? undefined : body);
}

/** `gzip;q=0` means no. */
function acceptsGzip(accepted: string): boolean {
  return /\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/.test(accepted);
}

/** What cannot be decoded matches nothing. */
function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return "%";
  }
}
