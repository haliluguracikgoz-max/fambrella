// Many pictures side by side, to judge whether they come from one hand.
import fs from 'node:fs';
import path from 'node:path';
import { OUT } from './paths.mjs';

const sizeOf = (file) => { const b = Buffer.alloc(24), f = fs.openSync(file, 'r'); fs.readSync(f, b, 0, 24, 0); fs.closeSync(f); return [b.readUInt32BE(16) / 2, b.readUInt32BE(20) / 2]; };

export function sheetPage(files, columns, scale, dark) {
  const gap = 28, caption = 26, margin = 32;
  const items = files.map((f) => { const [w, h] = sizeOf(path.join(OUT, 'png', f)); return { f, w: w * scale, h: h * scale }; });
  const cols = Math.min(columns, items.length), colWidth = Math.max(...items.map((i) => i.w));
  const heights = Array(cols).fill(margin);
  const figures = items.map((i) => {
    const c = heights.indexOf(Math.min(...heights)), x = margin + c * (colWidth + gap), y = heights[c];
    heights[c] += caption + i.h + gap;
    return `<figure style="left:${x}px;top:${y}px;width:${i.w}px"><figcaption>${i.f.replace('.png', '')}</figcaption><img src="/out/png/${i.f}" width="${i.w}" height="${i.h}"></figure>`;
  });
  const width = margin * 2 + cols * colWidth + (cols - 1) * gap, height = Math.max(...heights);
  const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design/style.css"><style>
    html,body{width:${width}px;height:${height}px;background:${dark ? '#2A3245' : '#CDD3DF'}} figure{position:absolute}
    figcaption{height:${caption}px;font:600 13px/18px Figtree;color:${dark ? '#fff' : '#141E33'}} img{display:block;border-radius:${Math.round(12 * scale)}px}</style>${figures.join('')}`;
  return { page, width, height };
}
