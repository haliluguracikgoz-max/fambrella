/**
 * The map itself, from the ground up.
 *
 * Started from the layers of @protomaps/basemaps (BSD-3-Clause, see NOTICE) and reduced: land,
 * water, streets and names, so that the people on top are what one sees. Lower layers come first.
 * Among the labels, later ones win when two would overlap.
 */
import type {
  ExpressionSpecification,
  LayerSpecification,
  LineLayerSpecification,
} from "@maplibre/maplibre-gl-style-spec";
import type { Language } from "../languages.ts";
import { CAMPUS, GREEN, LANES, POIS, WORSHIP } from "../recipe.ts";
import { placeName, readableName, streetName } from "./names.ts";
import type { Palette } from "./palette.ts";

export const SOURCE = "fambrella";

type Expression = ExpressionSpecification;
type Stop = readonly [zoom: number, value: number | string | Expression];

const REGULAR = ["Fambrella Regular"];
const MEDIUM = ["Fambrella Medium"];

export function mapLayers(color: Palette, language: Language): LayerSpecification[] {
  return [...ground(color), ...streets(color), ...borders(color), ...labels(color, language)];
}

function ground(color: Palette): LayerSpecification[] {
  return [
    { id: "land", type: "background", paint: { "background-color": color.land } },
    {
      id: "built",
      type: "fill",
      ...from("landuse", 7, 13),
      filter: kindIs("residential"),
      paint: { "fill-color": color.built, "fill-opacity": linear([7, 0], [8.5, 1], [11.5, 1], [13, 0]) },
    },
    {
      id: "green",
      type: "fill",
      ...from("landuse"),
      filter: kindIs(...GREEN),
      // From far away forests are many small patches. Paler, they stay in the background.
      paint: { "fill-color": color.green, "fill-opacity": linear([5, 0.45], [9, 0.75], [12, 1]) },
    },
    {
      id: "campus",
      type: "fill",
      ...from("landuse", 10),
      filter: kindIs(...CAMPUS),
      paint: { "fill-color": color.campus },
    },
    { id: "sand", type: "fill", ...from("landuse", 12), filter: kindIs("beach"), paint: { "fill-color": color.sand } },
    { id: "water", type: "fill", ...from("water"), filter: isArea, paint: { "fill-color": color.water } },
    {
      id: "river",
      type: "line",
      ...from("water", 8),
      filter: ["all", isLine, ["any", kindIs("river", "canal"), [">=", ["zoom"], 13]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": color.water,
        "line-width": growing(
          [8, ["match", ["get", "kind"], "river", 0.6, 0]],
          [12, ["match", ["get", "kind"], "river", 1.6, 0.8]],
          [18, ["match", ["get", "kind"], "river", 12, "canal", 8, 3]],
        ),
      },
    },
    { id: "pier", type: "fill", ...from("landuse", 13), filter: kindIs("pier"), paint: { "fill-color": color.land } },
    {
      id: "square",
      type: "fill",
      ...from("landuse", 14),
      filter: kindIs("pedestrian"),
      paint: { "fill-color": color.path, "fill-opacity": linear([14, 0], [15, 0.7]) },
    },
    {
      id: "runway",
      type: "line",
      ...from("roads", 11),
      filter: kindIs("aeroway"),
      paint: {
        "line-color": color.road,
        "line-width": growing(
          [11, ["match", ["get", "kind_detail"], "runway", 2, 0.5]],
          [18, ["match", ["get", "kind_detail"], "runway", 60, 16]],
        ),
      },
    },
    {
      id: "building",
      type: "fill",
      ...from("buildings", 15),
      filter: isArea,
      paint: { "fill-color": color.building, "fill-opacity": linear([15, 0], [15.6, 1]) },
    },
  ];
}

const isLink: Expression = ["has", "is_link"];
const isTunnel: Expression = ["has", "is_tunnel"];
const detailIs = (...details: string[]): Expression => ["in", ["get", "kind_detail"], ["literal", details]];

/** Width by importance: motorway, main road, through road, local road, street, service lane. */
function widths(motorway: number, main: number, through: number, local: number, street: number, lane: number): Expression {
  const full: Expression = [
    "match",
    ["get", "kind_detail"],
    "motorway", motorway,
    ["trunk", "primary"], main,
    "secondary", through,
    "tertiary", local,
    [...LANES], lane,
    street,
  ];
  return ["case", isLink, (through + local) / 2.4, full];
}

/** Where streets stop being thin grey lines and start to become roads with an edge. */
const TURN = 12;
const AT_TURN = widths(2.8, 2.2, 1.3, 0.9, 0, 0);

const ROAD: [zoom: number, width: Expression][] = [
  [13, widths(3.6, 3, 2.2, 1.8, 0.8, 0)],
  [15, widths(7, 6, 5, 4.4, 3, 1.4)],
  [16, widths(11, 9.5, 8.5, 7.5, 5.5, 2.8)],
  [18, widths(30, 27, 25, 23, 18, 9)],
];

/**
 * From far away streets are grey lines, darker than the land; near by they are lighter than it.
 * Fading from one to the other would make them vanish on the way. So the line stays, turns into
 * the edge, and the road grows inside it.
 */
function streets(color: Palette): LayerSpecification[] {
  const major: Expression = kindIs("highway", "major_road");
  const drivable: Expression = kindIs("highway", "major_road", "minor_road", "other");
  const open: Expression = ["all", drivable, ["!", isTunnel]];
  const layout: LineLayerSpecification["layout"] = {
    "line-cap": "round",
    "line-join": "round",
    "line-sort-key": ["get", "sort_rank"],
  };
  return [
    {
      id: "ferry",
      type: "line",
      ...from("roads", 13),
      filter: kindIs("ferry"),
      layout: { "line-cap": "round" },
      paint: {
        "line-color": color.ferry,
        "line-width": 1,
        "line-dasharray": [0.5, 5],
        "line-opacity": linear([13, 0], [14, 1]),
      },
    },
    {
      id: "street-far",
      type: "line",
      ...from("roads", 5, TURN),
      filter: ["all", major, ["!", isLink]],
      layout,
      paint: {
        "line-color": color.roadFar,
        "line-opacity": linear([5, 0], [6, 1]),
        "line-width": growing(
          [5, widths(0.5, 0, 0, 0, 0, 0)],
          [8, widths(1.2, 0.7, 0, 0, 0, 0)],
          [9, widths(1.5, 0.95, 0.35, 0, 0, 0)],
          [10, widths(1.8, 1.2, 0.6, 0, 0, 0)],
          [11, widths(2.3, 1.7, 0.95, 0.45, 0, 0)],
          [TURN, AT_TURN],
        ),
      },
    },
    {
      id: "tunnel",
      type: "line",
      ...from("roads", TURN),
      filter: ["all", drivable, isTunnel],
      layout: { "line-join": "round" },
      paint: {
        "line-color": linear([TURN, color.roadFar], [TURN + 1, color.tunnel]),
        "line-width": growing([TURN, AT_TURN], ...ROAD),
      },
    },
    {
      id: "street-edge",
      type: "line",
      ...from("roads", TURN),
      filter: open,
      layout,
      paint: {
        "line-color": linear([TURN, ["case", major, color.roadFar, color.roadEdge]], [TURN + 2, color.roadEdge]),
        "line-width": growing(
          [TURN, AT_TURN],
          ...ROAD.map(([zoom, width]): Stop => [zoom, ["case", [">", width, 0], ["+", width, 1.4], 0]]),
        ),
      },
    },
    {
      id: "path",
      type: "line",
      ...from("roads", 15),
      filter: ["all", kindIs("path"), ["!", isTunnel]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": color.path, "line-width": growing([15, 0.6], [18, 4]) },
    },
    {
      id: "street",
      type: "line",
      ...from("roads", TURN),
      filter: open,
      layout,
      paint: { "line-color": color.road, "line-width": growing([TURN, 0], ...ROAD) },
    },
    {
      id: "rail",
      type: "line",
      ...from("roads", 10),
      filter: ["all", kindIs("rail"), ["!", isTunnel], ["any", detailIs("rail"), [">=", ["zoom"], 14]]],
      paint: { "line-color": color.rail, "line-width": growing([10, 0.5], [14, 1], [18, 2.5]) },
    },
  ];
}

function borders(color: Palette): LayerSpecification[] {
  const isDisputed: Expression = ["any", ["has", "disputed"], kindIs("unrecognized_country")];
  return [
    {
      id: "province",
      type: "line",
      ...from("boundaries", 5),
      filter: ["all", kindIs("region"), ["!", isDisputed]],
      paint: { "line-color": color.province, "line-width": linear([5, 0.4], [10, 0.8]), "line-opacity": linear([5, 0], [6, 1], [13, 1], [14, 0]) },
    },
    {
      id: "border",
      type: "line",
      ...from("boundaries"),
      filter: ["all", kindIs("country"), ["!", isDisputed]],
      layout: { "line-join": "round" },
      paint: { "line-color": color.border, "line-width": linear([1, 0.4], [6, 1], [12, 1.6]) },
    },
    {
      id: "border-disputed",
      type: "line",
      ...from("boundaries"),
      filter: isDisputed,
      paint: { "line-color": color.border, "line-width": linear([1, 0.4], [6, 0.8], [12, 1.2]), "line-dasharray": [3, 2] },
    },
  ];
}

function labels(color: Palette, language: Language): LayerSpecification[] {
  const name = readableName(language);
  const street = streetName(language);
  const place = placeName(language, color.textSoft);
  const soft = { "text-color": color.textSoft, "text-halo-color": color.halo, "text-halo-width": 1.2 };
  const water = { "text-color": color.textWater, "text-halo-color": color.water, "text-halo-width": 1 };
  const rank: Expression = ["coalesce", ["get", "population_rank"], 0];
  // Arabic letters are lower than Latin ones, so they need a point more to read as easily.
  const more = language === "ar" ? 1 : 0;
  const size = (...stops: [zoom: number, points: number][]): Expression => linear(...stops.map(([zoom, points]): Stop => [zoom, points + more]));
  const bySize = (large: number, big: number, middle: number, small: number): Expression => [
    "step", rank, small + more, 8, middle + more, 10, big + more, 12, large + more,
  ];
  return [
    {
      id: "house-number",
      type: "symbol",
      ...from("buildings", 17),
      filter: ["has", "addr_housenumber"],
      layout: { "text-field": ["get", "addr_housenumber"], "text-font": REGULAR, "text-size": 11, "text-padding": 4 },
      paint: { ...soft, "text-opacity": linear([17, 0], [17.5, 1]) },
    },
    {
      id: "street-name",
      type: "symbol",
      ...from("roads", 15),
      filter: kindIs("minor_road", "other", "path"),
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 420,
        "symbol-sort-key": ["get", "min_zoom"],
        "text-field": street,
        "text-font": REGULAR,
        "text-size": size([15, 11.5], [18, 13.5]),
        "text-padding": 12,
        "text-max-angle": 30,
      },
      paint: soft,
    },
    {
      id: "river-name",
      type: "symbol",
      ...from("water", 12),
      filter: isLine,
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 500,
        "text-field": name,
        "text-font": REGULAR,
        "text-size": 12 + more,
        "text-max-angle": 30,
      },
      paint: water,
    },
    {
      id: "main-street-name",
      type: "symbol",
      ...from("roads", 12),
      filter: ["all", kindIs("highway", "major_road"), ["!", isLink]],
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 480,
        "symbol-sort-key": ["get", "min_zoom"],
        "text-field": street,
        "text-font": REGULAR,
        "text-size": size([12, 11.5], [18, 14]),
        "text-padding": 16,
        "text-max-angle": 30,
      },
      paint: soft,
    },
    {
      id: "poi",
      type: "symbol",
      ...from("pois", 11),
      filter: [">=", ["zoom"], ["max", ["get", "min_zoom"], poi(([zoom]) => zoom, 24)]],
      layout: {
        "symbol-sort-key": ["get", "min_zoom"],
        "icon-image": poiIcon,
        "icon-size": linear([13, 0.8], [17, 1]),
        "icon-padding": 6,
        "text-field": name,
        "text-font": REGULAR,
        "text-size": 12 + more,
        "text-max-width": 8,
        "text-anchor": "top",
        "text-offset": [0, 0.7],
        "text-padding": 8,
      },
      paint: { ...soft, "icon-color": color.icon, "icon-halo-color": color.halo, "icon-halo-width": 1 },
    },
    {
      id: "quarter",
      type: "symbol",
      ...from("places", 11, 17),
      filter: ["all", kindIs("macrohood", "neighbourhood"), ["<=", ["get", "min_zoom"], ["zoom"]]],
      layout: {
        "symbol-sort-key": ["get", "sort_key"],
        "text-field": name,
        "text-font": REGULAR,
        "text-size": size([11, 12], [16, 14]),
        "text-max-width": 7,
        "text-padding": 14,
      },
      paint: soft,
    },
    {
      id: "island",
      type: "symbol",
      ...from("earth", 8),
      filter: kindIs("island", "islet", "archipelago"),
      layout: {
        "text-field": name,
        "text-font": REGULAR,
        "text-size": 12 + more,
        "text-max-width": 7,
        "text-padding": 10,
      },
      paint: soft,
    },
    {
      id: "water-name",
      type: "symbol",
      ...from("water"),
      filter: isPoint,
      layout: {
        "symbol-sort-key": ["get", "min_zoom"],
        "text-field": name,
        "text-font": REGULAR,
        "text-size": size([3, 11.5], [10, 13]),
        "text-max-width": 6,
        "text-padding": 12,
        "text-line-height": 1.3,
      },
      paint: water,
    },
    {
      id: "town",
      type: "symbol",
      ...from("places", 3),
      filter: ["all", kindIs("locality"), ["<=", ["get", "min_zoom"], ["+", ["zoom"], 1]]],
      layout: {
        "symbol-sort-key": ["get", "sort_key"],
        "text-field": place,
        "text-font": ["step", rank, ["literal", REGULAR], 9, ["literal", MEDIUM]],
        "text-size": linear(
          [3, bySize(12.5, 11.5, 11.5, 11.5)],
          [6, bySize(14.5, 12.5, 11.5, 11.5)],
          [9, bySize(18, 14, 12.5, 12)],
          [12, bySize(21, 16, 14, 13)],
          [16, bySize(22, 18, 16, 15)],
        ),
        "text-max-width": 8,
        "text-padding": linear([3, 10], [8, 12], [12, 14]),
        "text-line-height": 1.2,
      },
      paint: { "text-color": color.text, "text-halo-color": color.halo, "text-halo-width": 1.4 },
    },
    {
      id: "country",
      type: "symbol",
      ...from("places", 1, 8),
      filter: kindIs("country"),
      layout: {
        "symbol-sort-key": ["get", "sort_key"],
        "text-field": name,
        "text-font": MEDIUM,
        "text-size": linear([1, bySize(12, 11, 11, 11)], [4, bySize(15, 12.5, 11.5, 11.5)], [7, bySize(20, 16, 14, 13)]),
        "text-max-width": 7,
        "text-padding": 6,
      },
      paint: { "text-color": color.text, "text-halo-color": color.halo, "text-halo-width": 1.4 },
    },
  ];
}

/** Something from the table of places, chosen by the kind of the feature. */
function poi(pick: (entry: readonly [zoom: number, icon: string]) => number | string, other: number | string): Expression {
  return ["match", ["get", "kind"], ...Object.entries(POIS).flatMap(([kind, entry]) => [kind, pick(entry)]), other] as unknown as Expression;
}

const poiIcon = [
  "match", ["get", "kind_detail"], ...Object.entries(WORSHIP).flat(), poi(([, icon]) => icon, "dot"),
] as unknown as Expression;

const isPoint: Expression = ["==", ["geometry-type"], "Point"];
const isLine: Expression = ["==", ["geometry-type"], "LineString"];
const isArea: Expression = ["==", ["geometry-type"], "Polygon"];

function kindIs(...kinds: string[]): Expression {
  return kinds.length === 1 ? ["==", ["get", "kind"], kinds[0]!] : ["in", ["get", "kind"], ["literal", kinds]];
}

function from(layer: string, minzoom?: number, maxzoom?: number) {
  return { source: SOURCE, "source-layer": layer, ...(minzoom && { minzoom }), ...(maxzoom && { maxzoom }) };
}

function linear(...stops: Stop[]): Expression {
  return ["interpolate", ["linear"], ["zoom"], ...stops.flat()] as unknown as Expression;
}

/** For widths: doubles roughly with every zoom, as the ground does. */
function growing(...stops: Stop[]): Expression {
  return ["interpolate", ["exponential", 1.6], ["zoom"], ...stops.flat()] as unknown as Expression;
}
