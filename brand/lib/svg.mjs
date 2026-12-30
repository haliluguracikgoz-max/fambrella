// A small SVG reader and writer for our own sources: elements, attributes and comments only.
import fs from 'node:fs';
import path from 'node:path';
import { BRAND } from './deps.mjs';

export const tokens = JSON.parse(fs.readFileSync(path.join(BRAND, 'tokens.json'), 'utf8'));

export function parse(text) {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([\w:-]+)\s*>|<([\w:-]+)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1]) {
      if (stack.pop().name !== m[1]) throw new Error(`Unexpected </${m[1]}>`);
    } else if (m[2]) {
      const node = { name: m[2], attrs: {}, children: [] };
      for (const a of m[3].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) node.attrs[a[1]] = a[2];
      stack.at(-1).children.push(node);
      if (!m[4]) stack.push(node);
    } else if (m[5] && m[5].trim()) {
      throw new Error(`Text inside a drawing: ${m[5].trim().slice(0, 40)}`);
    }
  }
  if (stack.length !== 1) throw new Error(`<${stack.at(-1).name}> is not closed`);
  return root.children[0];
}

/** Reads a source and puts in place whatever its <use href="other.svg#id"/> elements point at. */
export function load(file) {
  const tree = parse(fs.readFileSync(path.join(BRAND, 'src', file), 'utf8'));
  const fill = (node) => {
    node.children = node.children.map((c) => {
      if (c.name !== 'use') return fill(c);
      const [from, id] = c.attrs.href.split('#');
      const { href, ...attrs } = c.attrs;
      const target = byId(load(path.posix.join(path.posix.dirname(file), from)), id);
      return { name: 'g', attrs, children: target.name === 'g' ? target.children : [target] };
    });
    return node;
  };
  return fill(tree);
}

export function* walk(node) {
  yield node;
  for (const child of node.children) yield* walk(child);
}

export const byId = (tree, id) => {
  for (const n of walk(tree)) if (n.attrs.id === id) return n;
  throw new Error(`No element with id "${id}"`);
};

// The interface colours plus the four that only the pictures use.
const palette = (theme) => ({ ...tokens.color[theme], ...tokens.picture[theme] });

/**
 * Sources name their colours as var(--token,#hex), where #hex is the light value. That keeps them
 * viewable in a browser. Here every such colour becomes the plain value for one theme.
 */
export function colour(value, theme, overrides = {}) {
  const m = /^var\(--(\w+),\s*(#[0-9A-Fa-f]{6})\)$/.exec(value);
  if (!m) {
    if (value === 'none') return value;
    throw new Error(`Colour "${value}" is not a token`);
  }
  const [, name, hex] = m;
  const light = palette('light')[name];
  if (!light) throw new Error(`Unknown colour token "${name}"`);
  if (light !== hex.toUpperCase()) throw new Error(`${name} is ${light} in tokens.json, not ${hex}`);
  return overrides[name] ?? palette(theme)[name];
}

/** A copy for one theme: plain colours, no ids, no comments. */
export function themed(node, theme, overrides) {
  const attrs = {};
  for (const [k, v] of Object.entries(node.attrs)) {
    if (k === 'id' || k.startsWith('data-')) continue;
    attrs[k] = k === 'fill' || k === 'stroke' ? colour(v, theme, overrides) : v;
  }
  return { name: node.name, attrs, children: node.children.map((c) => themed(c, theme, overrides)) };
}

export function write(node, indent = '') {
  const attrs = Object.entries(node.attrs).map(([k, v]) => ` ${k}="${v}"`).join('');
  if (!node.children.length) return `${indent}<${node.name}${attrs}/>\n`;
  return `${indent}<${node.name}${attrs}>\n${node.children.map((c) => write(c, indent + '  ')).join('')}${indent}</${node.name}>\n`;
}

/** The drawing without its <svg> wrapper, for placing it inside another one. */
export const inner = (node) => node.children.map((c) => write(c)).join('');

export const num = (v, digits = 2) => {
  const s = Number(v).toFixed(digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
};

/**
 * What flutter_svg draws the same way everywhere: plain shapes with plain colours. Filters, masks,
 * clips, style sheets, classes, gradients, images, text and references are all refused.
 */
const SHAPES = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline']);
const ATTRS = new Set(['xmlns', 'viewBox', 'width', 'height', 'd', 'x', 'y', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'points', 'transform', 'fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity']);
export function problems(node, inStroke = false) {
  const out = [];
  if (!SHAPES.has(node.name)) out.push(`<${node.name}>`);
  for (const [k, v] of Object.entries(node.attrs)) {
    if (!ATTRS.has(k)) out.push(`${node.name} ${k}="${v}"`);
    if ((k === 'fill' || k === 'stroke') && !/^(#[0-9A-F]{6}|none)$/.test(v)) out.push(`${k}="${v}"`);
    if (/NaN|undefined|Infinity/.test(v)) out.push(`${k} has a broken number`);
  }
  if (node.name === 'svg' && !/^0 0 [\d.]+ [\d.]+$/.test(node.attrs.viewBox ?? '')) out.push('viewBox must start at 0 0');
  if (['path', 'rect', 'circle', 'ellipse', 'polygon'].includes(node.name) && !inStroke && !node.attrs.fill && !node.attrs.stroke) out.push(`<${node.name}> without a colour would be drawn black`);
  for (const c of node.children) out.push(...problems(c, inStroke || Boolean(node.attrs.fill || node.attrs.stroke)));
  return out;
}
