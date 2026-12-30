// Finds the two npm packages. They may be installed next to this folder, in the folder named by
// FB_BRAND_DEPS, or in C:/src/fb-build/brand, so that no node_modules has to live in the checkout.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BRAND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const places = [BRAND, process.env.FB_BRAND_DEPS, 'C:/src/fb-build/brand'].filter(Boolean);

function find(pkg) {
  for (const place of places) {
    const dir = path.join(place, 'node_modules', pkg);
    if (!fs.existsSync(path.join(dir, 'package.json'))) continue;
    const { main } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    return pathToFileURL(path.join(dir, main)).href;
  }
  throw new Error(`${pkg} is not installed. See "Building" in brand/README.md.`);
}

export const { Resvg } = (await import(find('@resvg/resvg-js'))).default;
export const hb = await import(find('harfbuzzjs'));
