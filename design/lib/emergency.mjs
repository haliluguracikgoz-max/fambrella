// The two pieces that all emergencies are made of.
const f1 = (v) => v.toFixed(1);

/** People on an arc above a round thing of 216. What happened to each one is told by the face itself:
 *  waiting (pale), reached (full colour), seen (tick), coming (larger, on the rim), sms (pale, with the message sign). */
export const shelter = (k, those, inside, { radius = 150, size = 40, step: wide = 30 } = {}) => {
  const [shown, rest] = k.atMost(k.whole(those), 9), people = rest ? [...shown, { rest }] : shown;
  const step = Math.min(wide, 132 / Math.max(1, people.length - 1));
  return `<div class="shelter">${inside}${people.map((p, i) => {
  const { who, state } = typeof p === 'string' ? { who: p } : p;
  const near = state === 'coming';
  const a = (k.rtl ? -1 : 1) * (i - (people.length - 1) / 2) * step * Math.PI / 180, r = near ? 134 : radius;
  return `<span class="above${near ? ' near' : ''}" style="margin:${f1(-r * Math.cos(a))}px 0 0 ${f1(r * Math.sin(a))}px">${p.rest ? k.plus(p.rest, size) : k.avatar(who, { size: near ? 56 : size, state })}</span>`;
}).join('')}</div>`;
};

/** One panel of the umbrella as wide as the phone: whoever calls, asks or needs help stands in it.
 *  `own`: the small way to one's own SOS, on cards that have no "I need help". It only opens the page to hold. */
export const panel = (k, colour, inside, { crest = 440, depth = 44, own = false } = {}) => {
  const half = 180, tip = crest + depth, r = (half * half + depth * depth) / (2 * depth);
  return `<div class="bigpanel" style="height:${tip}px;color:var(--on-${colour})"><svg width="360" height="${tip}" viewBox="0 0 360 ${tip}"><path d="M0 0H360V${tip}A${f1(r)} ${f1(r)} 0 0 0 0 ${tip}Z" fill="var(--${colour})"/></svg><div class="in" style="height:${crest}px">${inside}</div>${own ? '<a class="ownsos" data-tap>SOS</a>' : ''}</div>`;
};

export const css = `
.stage { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 28px 20px 0; text-align: center; }
.shelter { position: relative; flex: none; width: 216px; height: 216px; }
.disc216 { width: 216px; height: 216px; border-radius: 50%; display: grid; place-items: center; align-content: center; gap: 2px; }
.disc216.red { background: var(--sos); color: var(--on-sos); } .disc216.dark { background: var(--action); color: var(--on-action); }
.disc216.empty { background: var(--card); color: var(--sos-text); box-shadow: inset 0 0 0 2px var(--line); }
.disc216.live { background: var(--sos-soft); color: var(--sos-text); box-shadow: inset 0 0 0 4px var(--sos); }
.shelter > .above { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); }
.shelter > .near { padding: 4px; border-radius: 50%; background: var(--ground); }
.sosword { font: 700 64px/1 Figtree, Plex; letter-spacing: -.5px; }
.hero { font: 600 64px/68px Figtree, Plex; font-variant-numeric: tabular-nums; letter-spacing: -1.5px; }
.bigpanel { position: absolute; z-index: 1; inset: 0 0 auto; }
.bigpanel > svg { position: absolute; left: 0; top: 0; display: block; }
.bigpanel > .in { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 28px 0; text-align: center; text-wrap: balance; }
.bigpanel .avatar { box-shadow: 0 0 0 4px currentColor; border-radius: 50%; }
.ownsos { position: absolute; z-index: 2; top: 44px; inset-inline-end: 12px; width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; font: 600 15px/20px Figtree, Plex; color: inherit; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, currentColor 40%, transparent); }
.answers { margin-top: auto; padding: 0 20px 36px; display: flex; flex-direction: column; gap: 12px; }
.btn.tall { min-height: 72px; border-radius: 20px; font-size: calc(19px*var(--s)); line-height: calc(26px*var(--s)); }
`;
