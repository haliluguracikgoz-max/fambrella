/**
 * What a tile keeps on its way out.
 *
 * The Protomaps tiles carry names in forty languages, every shop and bench, and land use down to
 * the last lawn. The map is meant to be quiet and draws little of that, so the rest is left out
 * here: tiles become about half as large, which is what a phone downloads and has to parse.
 *
 * The styles may only use what is listed. `test/recipe.test.ts` fails when they ask for more.
 */
import { withoutUnusedTags } from "./enlarge.ts";
import { area, readPaths, simplify, writePaths } from "./geometry.ts";
import { LANGUAGES } from "./languages.ts";
import { type Feature, LINE, type Layer, POINT, POLYGON, type Value, valueOf } from "./mvt.ts";

const NAMES = ["name", "name2", "name3", "script", "script2", "script3", ...LANGUAGES.map((code) => `name:${code}`)];

export const GREEN = [
  "allotments", "cemetery", "forest", "garden", "golf_course", "grass", "grassland", "meadow", "national_park",
  "nature_reserve", "orchard", "park", "playground", "protected_area", "recreation_ground", "scrub",
  "village_green", "wood", "zoo",
] as const;

export const CAMPUS = ["aerodrome", "college", "hospital", "school", "university"] as const;

/** Places a family looks for: the zoom from which each is worth a label, and its icon in assets/icons. */
export const POIS: Record<string, readonly [zoom: number, icon: string]> = {
  aerodrome: [11, "airport"],
  attraction: [15, "dot"],
  beach: [14, "beach"],
  bus_station: [14, "bus"],
  clinic: [16, "hospital"],
  college: [15, "school"],
  ferry_terminal: [13, "ferry"],
  garden: [15, "park"],
  hospital: [13, "hospital"],
  kindergarten: [16, "school"],
  library: [15, "library"],
  mall: [14, "mall"],
  marina: [14, "marina"],
  museum: [15, "museum"],
  park: [14, "park"],
  pharmacy: [17, "pharmacy"],
  place_of_worship: [16, "dot"],
  police: [15, "police"],
  school: [15, "school"],
  stadium: [14, "stadium"],
  station: [13, "train"],
  theme_park: [14, "dot"],
  townhall: [15, "museum"],
  university: [14, "school"],
  zoo: [14, "park"],
};

/** A place of worship says in `kind_detail` whose it is. */
export const WORSHIP: Record<string, string> = { christian: "church", muslim: "mosque" };

/** Side streets that are drawn thinnest. */
export const LANES = ["alley", "driveway", "parking_aisle", "service", "track"] as const;

/** The zoom from which each kind of way is worth drawing. Before that it would be thinner than a hair. */
export const WAYS = {
  motorway: 5, trunk: 5, primary: 5, secondary: 9, tertiary: 11, link: 12, street: 12, lane: 13, path: 15,
  rail: 10, tram: 14, runway: 11, ferry: 13,
};

const GREEN_KINDS: readonly string[] = GREEN;
const CAMPUS_KINDS: readonly string[] = CAMPUS;
const LANE_KINDS: readonly string[] = LANES;

/** Patches of green smaller than this many square pixels are specks, not places. */
const SMALLEST_PATCH = 48;
/** How far, in pixels, the outline of a patch may move to save corners. */
const OUTLINE_TOLERANCE = 0.5;
const TILE_PIXELS = 512;

type Get = (key: string) => Value | undefined;

/** The zooms at which a tile is on the screen, without the last one. The deepest tiles serve all beyond. */
export interface Shown {
  from: number;
  to: number;
}

interface Rule {
  keep: readonly string[];
  wants(get: Get, type: number, shown: Shown): boolean;
  /** Whether small patches and fine detail of the outlines may go while a larger tile follows. */
  coarse?: boolean;
}

export const RECIPE: Record<string, Rule> = {
  boundaries: {
    keep: ["kind", "disputed"],
    // Regions of level 4 are provinces. Those of level 3 are groups of them, unless they are disputed.
    wants(get) {
      const kind = get("kind");
      if (kind !== "region") return kind === "country" || kind === "unrecognized_country";
      return get("kind_detail") === 4 || (get("kind_detail") === 3 && get("disputed") !== undefined);
    },
  },
  buildings: {
    keep: ["addr_housenumber"],
    wants: (_get, _type, { to }) => to > 15,
  },
  earth: {
    keep: ["kind", ...NAMES],
    wants: (_get, type) => type === POINT,
  },
  landuse: {
    keep: ["kind"],
    coarse: true,
    wants(get, type, { from, to }) {
      const kind = String(get("kind"));
      if (type !== POLYGON) return false;
      if (kind === "residential") return from <= 12 && to > 7;
      if (kind === "pedestrian" || kind === "pier" || kind === "beach") return to > 12;
      if (CAMPUS_KINDS.includes(kind)) return to > (kind === "aerodrome" ? 10 : 13);
      return GREEN_KINDS.includes(kind);
    },
  },
  places: {
    keep: ["kind", "min_zoom", "population_rank", "sort_key", ...NAMES],
    wants: (get) => ["country", "locality", "macrohood", "neighbourhood"].includes(String(get("kind"))),
  },
  pois: {
    keep: ["kind", "kind_detail", "min_zoom", ...NAMES],
    wants(get, _type, { to }) {
      const first = POIS[String(get("kind"))]?.[0];
      return get("name") !== undefined && first !== undefined && to > first;
    },
  },
  roads: {
    keep: ["kind", "kind_detail", "is_link", "is_tunnel", "min_zoom", "ref", "sort_rank", ...NAMES],
    wants(get, _type, { to }) {
      const way = wayOf(get);
      return way !== undefined && to > WAYS[way];
    },
  },
  water: {
    keep: ["kind", "min_zoom", ...NAMES],
    wants(get, type) {
      const kind = get("kind");
      if (kind === "swimming_pool" || kind === "fountain") return false;
      return type !== LINE || kind === "river" || kind === "canal" || kind === "stream";
    },
  },
};

function wayOf(get: Get): keyof typeof WAYS | undefined {
  const detail = String(get("kind_detail"));
  switch (get("kind")) {
    case "highway":
    case "major_road":
    case "minor_road":
    case "other":
      if (get("is_link") !== undefined) return "link";
      if (detail === "motorway" || detail === "trunk" || detail === "primary" || detail === "secondary" || detail === "tertiary") return detail;
      return LANE_KINDS.includes(detail) ? "lane" : "street";
    case "path":
      return detail === "sidewalk" || detail === "crossing" || detail === "corridor" ? undefined : "path";
    case "rail":
      if (get("is_tunnel") !== undefined || get("service") !== undefined) return undefined;
      return detail === "rail" ? "rail" : "tram";
    case "aeroway":
      return "runway";
    case "ferry":
      return "ferry";
    default:
      return undefined;
  }
}

/** The layers of a tile with everything taken out that the styles do not use at the zooms where it is shown. */
export function thin(layers: readonly Layer[], shown: Shown): Layer[] {
  return layers.flatMap((layer) => {
    const rule = RECIPE[layer.name];
    if (!rule) return [];
    const kept = new Set(layer.keys.flatMap((key, index) => (rule.keep.includes(key) ? [index] : [])));
    const isCoarse = rule.coarse && shown.to !== Infinity;
    const features = layer.features.flatMap((feature): Feature[] => {
      if (!rule.wants((key) => valueOf(layer, feature, key), feature.type, shown)) return [];
      const geometry = isCoarse ? withoutSpecks(feature.geometry, layer.extent) : feature.geometry;
      if (geometry.length === 0) return [];
      const tags: number[] = [];
      for (let i = 0; i < feature.tags.length; i += 2) {
        if (kept.has(feature.tags[i]!)) tags.push(feature.tags[i]!, feature.tags[i + 1]!);
      }
      return [{ ...feature, tags, geometry }];
    });
    return features.length > 0 ? [withoutUnusedTags({ ...layer, features })] : [];
  });
}

/** Only whole patches are left out. One that goes on in the next tile would end in a straight cut there. */
function withoutSpecks(geometry: readonly number[], extent: number): number[] {
  const pixel = extent / TILE_PIXELS;
  const rings = readPaths(geometry).flatMap((ring) => {
    const isWhole = ring.every((position) => position >= 0 && position <= extent);
    if (isWhole && Math.abs(area(ring)) < 2 * SMALLEST_PATCH * pixel ** 2) return [];
    const simple = simplify([...ring, ring[0]!, ring[1]!], OUTLINE_TOLERANCE * pixel);
    // A sliver that turns over would make holes of the patches after it.
    return area(simple) * area(ring) > 0 ? [simple] : [];
  });
  return writePaths(rings, true);
}
