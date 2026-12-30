import { fill, html } from '../html.js';
import { pathOf } from '../languages.js';
import { layout, mail } from './layout.js';

/** What went wrong, under the field, with what to do about it. */
function problem({ config }, t, { error, left }) {
  if (!error) return null;
  const [before, after] = t.errors[error].split('{support}');
  return html`<p class="wrong" id="wrong" role="alert">${before}${after !== undefined && html`${mail(config)}${after}`}${left && html` ${fill(t.errors.left, { left })}`}</p>`;
}

/** The first step: the address. It stands on the page about deleting an account, and alone when something was wrong. */
export function addressForm(site, code, state = {}) {
  const t = site.content[code].form;
  return html`<form class="form" method="post" action="${pathOf('delete', code)}">
<label for="address">${t.email}</label>
<input id="address" name="email" type="email" value="${state.email ?? ''}" maxlength="254" autocomplete="email" autocapitalize="none" spellcheck="false" dir="ltr" required${state.error && html` autofocus aria-invalid="true" aria-describedby="wrong"`}>
${problem(site, t, state)}
<button class="button" type="submit">${t.send}</button>
</form>`;
}

/** The answer to a step, see `accountDeleter`. Works without a script. */
export function deletion({ site, code, style, state }) {
  const t = site.content[code].form;
  const action = pathOf('delete', code);
  const hidden = (name, value) => html`<input type="hidden" name="${name}" value="${value}">\n`;
  const email = hidden('email', state.email);
  const back = html`<a href="${action}">${t.back}</a>`;

  const { title, text, body } = {
    address: () => ({
      title: site.content[code].delete.meta.title,
      body: html`${addressForm(site, code, state)}
<div class="more">${back}</div>`,
    }),

    code: () => ({
      title: t.code.title,
      text: fill(t.code.text, { email: state.email }),
      body: html`<form class="form" method="post" action="${action}">
${email}<label for="code">${t.code.label}</label>
<input class="digits" id="code" name="code" inputmode="numeric" maxlength="12" autocomplete="one-time-code" dir="ltr" required autofocus aria-describedby="help${state.error && ' wrong'}"${state.error && html` aria-invalid="true"`}>
${problem(site, t, state)}
<p>${t.code.warning}</p>
<button class="button quiet gone" type="submit">${t.code.delete}</button>
</form>
<form class="more" method="post" action="${action}">
${email}<button type="submit">${t.code.again}</button>
${back}
</form>`,
    }),

    families: () => ({
      title: t.families.title,
      text: t.families.text,
      body: html`<ul class="families">
${state.families.map((name) => html`<li><bdi>${name}</bdi></li>\n`)}</ul>
<form class="form" method="post" action="${action}">
${email}${hidden('code', state.digits)}${hidden('families', 'delete')}<button class="button quiet gone" type="submit">${t.families.delete}</button>
</form>
<div class="more">${back}</div>`,
    }),

    done: () => ({
      title: t.done.title,
      text: fill(t.done.text, { email: state.email }),
      body: html`<div class="form"><a class="button" href="${pathOf('home', code)}">${t.done.home}</a></div>`,
    }),
  }[state.step]();

  return layout({
    site,
    code,
    page: 'delete',
    title: `${title} | Fambrella`,
    description: site.content[code].delete.meta.description,
    style,
    body: html`<article class="paper step wrap">
<header>
<h1>${title}</h1>
${text && html`<p id="help">${text}</p>`}
</header>
${body}
</article>`,
  });
}
