// Where things are. The brand and the app are taken from this checkout once they are merged,
// before that from the worktrees next to it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DESIGN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = process.env.FB_DESIGN_OUT ?? 'C:/src/fb-build/design';

const first = (...places) => places.find((p) => fs.existsSync(p)) ?? places[0];
export const BRAND = first(path.join(DESIGN, '../brand'), 'C:/src/fb/brand/brand');
export const APP = first(path.join(DESIGN, '../app'), 'C:/src/fb/app/app');
export const MAPLIBRE = first(
  path.join(DESIGN, '../tiles/node_modules/maplibre-gl/dist'),
  'C:/src/fb-build/tiles/explore/node_modules/maplibre-gl/dist',
  'C:/src/fb/tiles/tiles/node_modules/maplibre-gl/dist',
);
export const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const TILES = 'https://tiles.fambrella.online';
