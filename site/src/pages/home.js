import { fill, html, safe } from '../html.js';
import { canopy, initial } from '../canopy.js';
import { tick } from '../icons.js';
import { pathOf } from '../languages.js';
import { layout, store } from './layout.js';

/** Colours of the five people, chosen so that neighbours differ. */
const TINTS = [4, 0, 2, 6, 7];
/** Who is lit when the page opens: the one in the middle. */
const LIT = 2;

const face = (name, index, code) => html`<span class="face t${TINTS[index]}" aria-hidden="true">${initial(name, code)}</span>`;

export function home({ site, code, style }) {
  const t = site.content[code].home;
  const people = t.hero.people;

  const family = html`<div class="family" role="radiogroup" aria-label="${t.hero.pick}">
${people.map((_, i) => html`<input class="hide" type="radio" name="who" id="who-${i}" aria-describedby="says-${i}"${i === LIT && safe(' checked')}>\n`)}<div class="sky">
<div class="spread">
${canopy([0, 1, 2, 3, 4])}
${people.map((person, i) => html`<label class="seat seat-${i}" for="who-${i}">${face(person.name, i, code)}<span class="name">${person.name}</span></label>\n`)}</div>
</div>
${people.map((person, i) => html`<p class="says says-${i}" id="says-${i}">${fill(person.says, { name: person.name }, 'b')}</p>\n`)}</div>`;

  const body = html`${family}
<section class="promise wrap">
<h1>${t.hero.title}</h1>
<p class="lead">${t.hero.text}</p>
${store(site, code)}
</section>
${part('where', t.where, map(t, code))}
${part('mutual', t.mutual, pair(t, code), html`<p class="disclosure">${t.mutual.note}</p>
<a class="more" href="${pathOf('privacy', code)}">${t.mutual.link}</a>`)}
${part('sos', t.sos, alert(t, code), html`<p class="honest">${t.sos.note}</p>`)}
${part('care', t.care, ask(t))}
${part('daily', t.daily, list(t, code))}
<section class="close">
<div class="wrap">
${t.price && html`<div>
<h2>${t.price.title}</h2>
<p>${t.price.text}</p>
</div>`}
<div>
<h2>${t.end.title}</h2>
<p>${t.end.text}</p>
${store(site, code)}
</div>
</div>
</section>`;

  return layout({ site, code, page: 'home', title: t.meta.title, description: t.meta.description, style, over: true, body });
}

function part(id, t, picture, more = null) {
  return html`<section class="part" aria-labelledby="${id}">
<div class="wrap">
<div class="about">
<h2 id="${id}">${t.title}</h2>
<p class="lead">${t.text}</p>
</div>
<div class="picture">
${picture}
</div>
<div class="things">
<ul>
${t.items.map((item) => html`<li><h3>${item.title}</h3><p>${item.text}</p></li>\n`)}</ul>
${more}
</div>
</div>
</section>`;
}

/** Someone just arrived, somebody else is still on the way. */
function map(t, code) {
  const people = t.hero.people;
  const pin = (index, x, y, lit = false) => html`<g class="t${TINTS[index]}"><path class="ring${lit && ' sun'}" d="M${x} ${y + 42}l-10-14a30 30 0 1 1 20 0z"/><circle class="dot" cx="${x}" cy="${y}" r="24"/><text x="${x}" y="${y + 7}">${initial(people[index].name, code)}</text></g>`;
  return html`<div class="map" aria-hidden="true">
<svg viewBox="0 0 600 520" preserveAspectRatio="xMidYMid slice" focusable="false">
<path class="park" d="M424 34c56-20 116-18 176-6v128c-44 6-86 0-126-18-44-20-90-84-50-104z"/>
<path class="water" d="M0 352c56-6 92 22 118 62 22 36 58 52 92 72 14 10 22 22 26 34H0z"/>
<g class="roads">
<path stroke-width="7" d="M-10 236c70-6 150-4 214-6 86-3 176 20 266 32 50 6 90 18 140 14M96-10c-8 50 8 80 4 108-4 52 10 92 6 134-4 68 24 118 14 188M360-10c-8 50-4 100-20 145M440 162c4 34 12 70 30 100 20 38 60 88 90 168M300 360c-10 50 6 100 0 170"/>
<path stroke-width="15" d="M-10 110C70 88 150 90 222 104c78 15 138 36 218 58 80 22 130 28 170 26M240-10c-2 40-8 76-18 114-10 38-26 84-18 126 10 60 58 92 96 130 50 48 170 60 310 64"/>
</g>
<circle class="place" cx="444" cy="214" r="64"/>
<path class="way" d="M294 354c-37-36-81-67-90-124-8-42 8-88 18-126 78 15 138 36 218 58 2 12 3 22 4 32"/>
${pin(2, 300, 318)}
${pin(3, 444, 172, true)}
</svg>
<div class="note">${face(people[3].name, 3, code)}<b>${t.where.figure.title}</b><span class="when">${t.where.figure.time}</span></div>
</div>`;
}

/** A working switch: with it on, both see each other; with it off, neither does. */
function pair(t, code) {
  const f = t.mutual.figure;
  return html`<div class="pair">
<input class="hide" type="checkbox" role="switch" id="share" checked>
<div class="pair-view" aria-hidden="true">
<span class="person"><span class="face t5">${initial(f.you, code)}</span>${f.you}</span><span class="wire"></span><span class="person">${face(f.other, 2, code)}${f.other}</span>
</div>
<label for="share"><span>${f.switch}</span><span class="knob" aria-hidden="true"></span></label>
<p class="is-on">${f.on}</p>
<p class="is-off">${f.off}</p>
</div>`;
}

function alert(t, code) {
  const f = t.sos.figure;
  return html`<div class="alert" aria-hidden="true">
${face(t.hero.people[4].name, 4, code)}
<p class="title">${f.title}</p>
<p class="where">${f.place}</p>
<p class="acts"><span>${f.coming}</span><span>${f.call}</span></p>
</div>`;
}

function ask(t) {
  const f = t.care.figure;
  return html`<div class="ask" aria-hidden="true">
<p class="from">${f.from}</p>
<p class="question">${f.question}</p>
<p class="answer ok">${f.ok}</p>
<p class="answer help">${f.help}</p>
</div>`;
}

function list(t, code) {
  const f = t.daily.figure;
  const people = t.hero.people;
  return html`<div class="list" aria-hidden="true">
<p class="title">${f.title}</p>
${f.items.map((item) => {
  const who = people.findIndex((person) => person.name === item.who);
  return html`<p class="row${item.done && ' done'}"><span class="tick">${item.done && tick}</span><span>${item.text}</span>${who >= 0 && face(item.who, who, code)}</p>\n`;
})}</div>`;
}
