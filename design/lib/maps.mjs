// Views of the live map, taken once and kept: node design/shoot.mjs maps [view]
import fs from 'node:fs';
import path from 'node:path';
import { OUT, TILES } from './paths.mjs';

/** Where the family is. Real streets, fictional people. */
export const places = {
  home: [29.0252, 40.9806], school: [29.0268, 40.9832], primary: [29.0322, 40.9858], work: [28.9776, 41.0238],
  office: [29.0276, 40.9907], grandparents: [29.0306, 41.0369], grove: [29.0289, 41.0318], court: [29.0352, 40.9797],
};

export const views = {};

const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/maplibre/maplibre-gl.css">
<style>html,body,#map{margin:0;width:100%;height:100%;overflow:hidden}</style><div id="map"></div>
<script type="module">
  import * as gl from '/maplibre/maplibre-gl.mjs';
  window.show = (view, style) => new Promise((ok) => {
    const map = new gl.Map({ container: 'map', style, center: view.center, zoom: view.zoom, bearing: 0, attributionControl: false, fadeDuration: 0, interactive: false });
    if (view.padding) map.setPadding(view.padding);
    map.once('idle', () => {
      const spots = Object.fromEntries(Object.entries(view.spots ?? {}).map(([k, at]) => { const p = map.project(at); return [k, [Math.round(p.x), Math.round(p.y)]]; }));
      window.done = () => map.remove();
      ok(spots);
    });
  });
  window.ready = true;
</script>`;
export const mapPages = new Map([['/map', page]]);

export async function capture(chrome, base, names = Object.keys(views), again = false) {
  const dir = path.join(OUT, 'maps');
  for (const view of names) {
    const v = views[view];
    for (const theme of v.themes ?? ['light']) for (const lang of v.langs ?? ['tr']) {
      const file = path.join(dir, `${view}-${theme}-${lang}.png`);
      if (fs.existsSync(file) && !again) continue;
      await chrome.open(`${base}/map`, { width: v.width ?? 360, height: v.height ?? 800, scale: 2 });
      for (let i = 0; !(await chrome.run('window.ready === true')); i++) { if (i > 100) throw new Error('The map library did not load'); await new Promise((r) => setTimeout(r, 50)); }
      const spots = await chrome.run(`show(${JSON.stringify(v)}, ${JSON.stringify(`${TILES}/styles/${theme}.json?lang=${lang}`)})`);
      await chrome.shoot(file);
      fs.writeFileSync(path.join(dir, `${view}.json`), JSON.stringify(spots));
      console.log('map', path.basename(file));
    }
  }
}
