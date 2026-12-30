// The small part of Markdown that the legal texts use. Anything else is an error, so a typing mistake cannot reach a reader.
//
//   ---            front matter: key: value
//   ## Title {#id}  starts a section; the id is the same in every language
//   ### Title {#id} the id may be missing
//   - item / 1. item
//   > important remark
//   | a | b |      table with a header row
//   **bold**  [text](page:privacy#rights)  [text](mailto:…)  [text](https://…)  {{name}}
//   {{name}} alone      a place for something that is not text, such as a form

import { escape } from './html.js';

export function parse(source) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
  if (!match) throw new Error('front matter is missing');
  const meta = {};
  for (const line of match[1].split('\n').filter(Boolean)) {
    const at = line.indexOf(':');
    if (at < 1) throw new Error(`front matter line "${line}"`);
    meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return { meta, blocks: blocks(match[2]) };
}

function blocks(body) {
  const out = [];
  for (const chunk of body.split(/\n{2,}/)) {
    const lines = chunk.split('\n').map((line) => line.trimEnd()).filter((line) => line !== '');
    if (lines.length === 0) continue;
    const first = lines[0];
    let heading;
    if ((heading = /^(#{2,3}) (.+?)(?: \{#([a-z0-9-]+)\})?$/.exec(first))) {
      if (lines.length > 1) throw new Error(`leave an empty line after "${first}"`);
      const level = heading[1].length;
      if (level === 2 && !heading[3]) throw new Error(`"${first}" needs an id`);
      out.push({ type: `h${level}`, text: heading[2], id: heading[3] });
    } else if (first.startsWith('#')) {
      throw new Error(`"${first}" is not a heading this file may use`);
    } else if (first.startsWith('- ')) {
      out.push({ type: 'ul', items: items(lines, /^- /) });
    } else if (/^\d+\. /.test(first)) {
      out.push({ type: 'ol', items: items(lines, /^\d+\. /) });
    } else if (first.startsWith('> ')) {
      out.push({ type: 'note', text: lines.map((line) => line.replace(/^> ?/, '')).join(' ') });
    } else if (first.startsWith('|')) {
      out.push(table(lines));
    } else if (lines.length === 1 && /^\{\{\w+\}\}$/.test(first)) {
      out.push({ type: 'slot', name: first.slice(2, -2) });
    } else {
      out.push({ type: 'p', text: lines.join(' ') });
    }
  }
  return out;
}

function items(lines, marker) {
  const out = [];
  for (const line of lines) {
    if (marker.test(line)) out.push(line.replace(marker, ''));
    else if (/^\s+\S/.test(line)) out[out.length - 1] += ` ${line.trim()}`;
    else throw new Error(`"${line}" does not belong to the list above it`);
  }
  return out;
}

function table(lines) {
  const rows = lines.map((line) => line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim()));
  const [head, rule, ...body] = rows;
  if (!rule?.every((cell) => /^:?-+:?$/.test(cell))) throw new Error(`the table "${lines[0]}" needs a rule under its header`);
  for (const row of body) {
    if (row.length !== head.length) throw new Error(`a row of the table has ${row.length} cells instead of ${head.length}: ${row[0]}`);
  }
  return { type: 'table', head, body };
}

/** `link` turns an address from the text into a real one, `value` returns the HTML for a {{name}}. */
export function toHtml(list, { link, value }) {
  const inline = (text) =>
    escape(text)
      .replace(/\{\{(\w+)\}\}/g, (_, name) => value(name))
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      // "e-posta", "sign-in", "États-Unis", "13–17", "6/1-c" and "6(1)(a)" must not break in the middle.
      .replace(/(?<![\p{L}\d/@.-])(?:\p{L}-\p{L}+|\p{L}{2,6}-\p{L}{1,3}(?![\p{L}-])|\p{Lu}\p{L}{1,5}-\p{Lu}\p{L}{1,5}(?![\p{L}-])|\d+[-–]\d+(?![\d-])|\d+\/\d+-\p{L}(?!\p{L})|\d+(?:\([\p{L}\d]{1,2}\))+)/gu, '<span class="keep">$&</span>')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
        const to = link(href.replaceAll('&amp;', '&'));
        const outside = /^https?:/.test(to);
        return `<a href="${escape(to)}"${outside ? ' rel="noopener"' : ''}>${label}</a>`;
      });

  let out = '';
  let open = false;
  for (const block of list) {
    switch (block.type) {
      case 'h2':
        if (open) out += '</section>\n';
        out += `<section id="${block.id}" aria-labelledby="${block.id}-title">\n<h2 id="${block.id}-title">${inline(block.text)}</h2>\n`;
        open = true;
        break;
      case 'h3':
        out += `<h3${block.id ? ` id="${block.id}"` : ''}>${inline(block.text)}</h3>\n`;
        break;
      case 'ul':
      case 'ol':
        out += `<${block.type}>\n${block.items.map((item) => `<li>${inline(item)}</li>`).join('\n')}\n</${block.type}>\n`;
        break;
      case 'slot':
        out += `${value(block.name)}\n`;
        break;
      case 'note':
        out += `<p class="remark">${inline(block.text)}</p>\n`;
        break;
      case 'table': {
        const plain = block.head.map((cell) => cell.replaceAll('**', ''));
        out += `<table>\n<thead><tr>${block.head.map((cell) => `<th scope="col">${inline(cell)}</th>`).join('')}</tr></thead>\n<tbody>\n`;
        for (const row of block.body) {
          const cells = row.map((cell, i) => (i === 0 ? `<th scope="row">${inline(cell)}</th>` : `<td data-label="${escape(plain[i])}"><div>${inline(cell)}</div></td>`));
          out += `<tr>${cells.join('')}</tr>\n`;
        }
        out += '</tbody>\n</table>\n';
        break;
      }
      default:
        out += `<p>${inline(block.text)}</p>\n`;
    }
  }
  return out + (open ? '</section>\n' : '');
}

/** What must be the same in every translation: the order and size of all blocks. */
export function shape(list) {
  return list.map((block) => {
    if (block.id) return `${block.type}#${block.id}`;
    if (block.items) return `${block.type}(${block.items.length})`;
    if (block.type === 'table') return `table(${block.head.length}x${block.body.length})`;
    return block.type;
  });
}
