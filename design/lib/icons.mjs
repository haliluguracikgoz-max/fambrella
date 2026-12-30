// The icon fonts of the app, by the names of `FbIcons` (Phosphor 2.1, camelCase).
import fs from 'node:fs';
import path from 'node:path';
import { APP } from './paths.mjs';

const source = fs.readFileSync(path.join(APP, 'lib/core/ui/fb_icons.dart'), 'utf8');
const sets = { regular: new Map(), fill: new Map() };
// The formatter may break an entry over several lines, so the whole source is read at once.
const [regular, fill] = source.split('class FbIconsFill');
for (const [set, text] of [['regular', regular], ['fill', fill]])
  for (const m of text.matchAll(/static const (\w+) = IconData\(\s*0x([0-9a-f]+)([^)]*)\)/g)) sets[set].set(m[1], { code: m[2], mirror: m[3].includes('matchTextDirection') });

/** `icon('phone')`, `icon('phone', { fill: true, size: 20 })`. Colour comes from the text colour. */
export function icon(name, { fill = false, size = 24, cls = '', style = '' } = {}) {
  const found = sets[fill ? 'fill' : 'regular'].get(name);
  if (!found) throw new Error(`No icon called ${name}`);
  return `<i class="ph${fill ? ' ph-fill' : ''}${found.mirror ? ' ph-mirror' : ''}${cls && ` ${cls}`}" style="--i:${size}px;${style}">&#x${found.code};</i>`;
}
