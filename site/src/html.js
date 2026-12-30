// A tagged template that escapes every value unless it is already safe HTML.

class Safe {
  constructor(text) {
    this.text = text;
  }
  toString() {
    return this.text;
  }
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escape(value) {
  return String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

export function safe(text) {
  return new Safe(text);
}

function render(value) {
  if (value === null || value === undefined || value === false || value === true) return '';
  if (value instanceof Safe) return value.text;
  if (Array.isArray(value)) return value.map(render).join('');
  return escape(value);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Safe(out);
}

/** Fills `{name}` in a sentence. Values stay in their own direction, so an Arabic name in a German sentence cannot reorder it. */
export function fill(sentence, values, tag = 'bdi') {
  const parts = sentence.split(/\{(\w+)\}/);
  return safe(parts.map((part, i) => (i % 2 ? `<${tag}>${escape(values[part] ?? '')}</${tag}>` : escape(part))).join(''));
}
