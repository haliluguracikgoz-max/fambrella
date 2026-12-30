// Some parts of the texts depend on what the released build of the app contains. Google Play compares the app with this
// site, so both have to say the same: names and variables are those of the app (docs/NATIVE.md, "Build switches") and,
// for `alarms`, of the API: whether somebody without a licence can still send an SOS and hears those of the family.
//
//   {{#health}}…{{/health}}   stays only if the app has the health features
//   {{^health}}…{{/health}}   stays only if it does not
//
// Marks on lines of their own may stand around whole paragraphs, list items and table rows. In JSON, "only": "health"
// keeps or drops a whole entry.

export const SWITCHES = { health: 'FB_HEALTH', billing: 'FB_BILLING', alarms: 'LICENCE_ALARMS', sms: 'FB_SEND_SMS' };

export const ALL_ON = Object.fromEntries(Object.keys(SWITCHES).map((name) => [name, true]));

const INNERMOST = /\{\{([#^])(\w+)\}\}((?:(?!\{\{[#^/])[\s\S])*)\{\{\/\2\}\}/g;

function state(name, on) {
  if (!(name in SWITCHES)) throw new Error(`"${name}" is no switch`);
  return on[name];
}

/** What is left of a text. `on` says for every switch whether it is on. */
export function pick(text, on) {
  // A line that holds only a mark leaves no empty line behind.
  let left = text.replace(/^(\{\{[#^/]\w+\}\})\n/gm, '$1');
  for (let before; before !== left; ) {
    before = left;
    left = left.replace(INNERMOST, (_, kind, name, inner) => (state(name, on) === (kind === '#') ? inner : ''));
  }
  const lost = /\{\{[#^/][^}]*\}\}/.exec(left);
  if (lost) throw new Error(`${lost[0]} has no partner`);
  return left;
}

/** The same for everything in a JSON file. */
export function sift(value, on) {
  if (typeof value === 'string') return pick(value, on);
  if (value === null || typeof value !== 'object') return value;
  const stays = (entry) => !entry?.only || state(entry.only, on);
  if (Array.isArray(value)) return value.filter(stays).map((entry) => sift(entry, on));
  return Object.fromEntries(Object.entries(value).filter(([key, entry]) => key !== 'only' && stays(entry)).map(([key, entry]) => [key, sift(entry, on)]));
}
