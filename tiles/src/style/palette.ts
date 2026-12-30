/** Map colours, derived from the tokens in docs/DESIGN.md. Everything but water is a cool grey. */
export interface Palette {
  land: string;
  /** Built-up areas while single streets are still too small to see. */
  built: string;
  green: string;
  campus: string;
  sand: string;
  water: string;
  building: string;
  road: string;
  roadEdge: string;
  /** Main roads on the overview zooms, where they are thin lines without an edge. */
  roadFar: string;
  tunnel: string;
  path: string;
  rail: string;
  ferry: string;
  border: string;
  province: string;
  /** Names of towns and countries: `inkSoft`. */
  text: string;
  /** Names of streets, quarters and points of interest. */
  textSoft: string;
  textWater: string;
  halo: string;
  icon: string;
}

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const PALETTES: Record<Theme, Palette> = {
  light: {
    land: "#F1F3F7",
    built: "#E9ECF2",
    green: "#E3EBE7",
    campus: "#EBEEF4",
    sand: "#F2F0EA",
    water: "#D3DFEE",
    building: "#E6E9F0",
    road: "#FFFFFF",
    roadEdge: "#DFE4ED",
    roadFar: "#CDD5E2",
    tunnel: "#E6EAF1",
    path: "#FFFFFF",
    rail: "#CFD6E2",
    ferry: "#B4C5DD",
    border: "#A3AEC3",
    province: "#CBD3E0",
    text: "#5B6680",
    textSoft: "#5B6680",
    textWater: "#456093",
    halo: "#F6F7FA",
    icon: "#8390A9",
  },
  dark: {
    land: "#121B2D",
    built: "#172238",
    green: "#14262B",
    campus: "#172137",
    sand: "#1C2333",
    water: "#0A1120",
    building: "#1A2539",
    road: "#27344F",
    roadEdge: "#121B2D",
    roadFar: "#2F3D5C",
    tunnel: "#1B263C",
    path: "#222E46",
    rail: "#2B3854",
    ferry: "#24344F",
    border: "#566381",
    province: "#2E3B57",
    text: "#A3ADC4",
    textSoft: "#939EB8",
    textWater: "#6682B0",
    halo: "#0F1727",
    icon: "#74819D",
  },
};
