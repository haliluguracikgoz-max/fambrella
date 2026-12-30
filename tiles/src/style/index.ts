/** Puts a complete MapLibre style together for one theme and one language. */
import type { StyleSpecification } from "@maplibre/maplibre-gl-style-spec";
import type { Language } from "../languages.ts";
import { mapLayers, SOURCE } from "./layers.ts";
import { PALETTES, type Theme } from "./palette.ts";

/** Both licences ask for this line: ODbL for the data, and Protomaps for its tiles. */
export const ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> ' +
  '<a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a>';

export interface Addresses {
  publicUrl: string;
  /** Changes whenever tiles would come out differently, so that they can be cached for good. */
  tileVersion: string;
  assetVersion: string;
  maxZoom: number;
}

export function buildStyle(theme: Theme, language: Language, at: Addresses): StyleSpecification {
  return {
    version: 8,
    name: `Fambrella ${theme}`,
    center: [32.5, 39.2],
    zoom: 5,
    glyphs: `${at.publicUrl}/fonts/{fontstack}/{range}.pbf?v=${at.assetVersion}`,
    sprite: `${at.publicUrl}/sprites/${at.assetVersion}/icons`,
    sources: {
      [SOURCE]: {
        type: "vector",
        tiles: [`${at.publicUrl}/tiles/{z}/{x}/{y}.mvt?v=${at.tileVersion}`],
        minzoom: 0,
        maxzoom: at.maxZoom,
        attribution: ATTRIBUTION,
      },
    },
    layers: mapLayers(PALETTES[theme], language),
  };
}
