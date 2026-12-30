import { fill, html } from '../html.js';
import { canopy, initial } from '../canopy.js';
import { APP_ID } from '../config.js';
import { pathOf } from '../languages.js';
import { layout, store } from './layout.js';

/** The same letters the server makes codes from; look-alikes such as 0 and O are left out. */
const CODE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;

export function readCode(raw) {
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}

/** Opens the app with this very link. Without the app, Chrome goes to the fallback instead of an error. */
export function appLink(config, code, lang) {
  const path = `/i/${code}`;
  const fallback = config.playUrl ?? `${config.publicUrl}${path}?lang=${lang}&app=missing`;
  return `intent://${config.host}${path}#Intent;scheme=${new URL(config.publicUrl).protocol.slice(0, -1)};package=${APP_ID};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

/**
 * `invite` is what the API said: { state: 'valid', familyName, inviterName, role, memberName }, { state: 'invalid' },
 * or { state: 'unknown' } when the API did not answer.
 */
export function invitation({ site, code, style, script, inviteCode, invite, android, missing }) {
  const t = site.content[code].invite;
  const { config } = site;
  const self = inviteCode ? `/i/${inviteCode}` : pathOf('home', code);
  const frame = (body, extra = {}) =>
    layout({ site, code, self, title: t.meta.title, description: t.meta.description, style, over: true, body, ...extra });

  if (invite.state === 'invalid') {
    return frame(html`${roof([])}
<section class="letter wrap">
<h1>${t.invalid.title}</h1>
<p class="lead">${t.invalid.text}</p>
<div class="go"><a class="button" href="${pathOf('home', code)}">${t.invalid.action}</a></div>
</section>`);
  }

  const known = invite.state === 'valid';
  const names = { inviter: invite.inviterName, member: invite.memberName };
  // The greeting stands on a line of its own, as in a letter.
  const lines = (known ? (invite.memberName ? t.titleNamed : t.title) : t.titleUnknown).split('\n');
  const seats = [{ at: 2, name: (known && invite.memberName) || t.you, tint: 6, lit: true }];
  if (known) seats.unshift({ at: 1, name: invite.inviterName, tint: 2 });

  return frame(
    html`${roof(seats, code)}
<section class="letter wrap">
<h1>${lines.map((line) => html`<span>${fill(line, names)}</span>\n`)}</h1>
<p class="lead">${known ? t.text : t.unknown}</p>
<div class="go">
${missing ? html`<p class="aside">${t.missing}</p>` : !android && html`<p class="aside">${t.elsewhere}</p>`}
${android && html`<a class="button" href="${appLink(config, inviteCode, code)}">${t.open}</a>`}
${config.playUrl && html`<a class="button${android && ' quiet'}" href="${config.playUrl}" rel="noopener">${site.content[code].site.get}</a>`}
</div>
<div class="ticket">
<h2>${t.codeLabel}</h2>
<p class="code" dir="ltr" translate="no"><span>${inviteCode.slice(0, 3)}</span><span>${inviteCode.slice(3)}</span></p>
<button class="copy" type="button" data-copy="${inviteCode}" data-done="${t.copied}" hidden>${t.copy}</button>
<p>${t.codeHelp} ${t.valid}</p>
</div>
${
  known &&
  html`<dl class="facts">
<div><dt>${t.family}</dt><dd><bdi>${invite.familyName}</bdi></dd></div>
${t.roles[invite.role] && html`<div><dt>${t.role}</dt><dd>${t.roles[invite.role]}</dd></div>`}
</dl>`
}
${!config.playUrl && store(site, code)}
</section>`,
    { script },
  );
}

/** A lower umbrella. The lit panel is the place kept for the person who opens the page. */
export function roof(seats, code) {
  return html`<div class="sky low" aria-hidden="true">
<div class="spread">
${canopy(seats.filter((seat) => seat.lit).map((seat) => seat.at))}
${seats.map((seat) => {
  // Like in the app, only the first name. A long one steps back on small screens, where it would touch the next panel.
  const [first] = seat.name.split(' ');
  const long = first.length > (seat.lit ? 9 : 7);
  return html`<span class="seat seat-${seat.at}${seat.lit && ' on'}"><span class="face t${seat.tint}">${initial(seat.name, code)}</span><bdi class="name${long && ' long'}">${first}</bdi></span>\n`;
})}</div>
</div>`;
}

export function notFound({ site, code, style, self }) {
  const t = site.content[code].site.notFound;
  return layout({
    site,
    code,
    self,
    title: `${t.title} | Fambrella`,
    description: t.text,
    style,
    over: true,
    body: html`${roof([])}
<section class="letter wrap">
<h1>${t.title}</h1>
<p class="lead">${t.text}</p>
<div class="go"><a class="button" href="${pathOf('home', code)}">${t.action}</a></div>
</section>`,
  });
}
