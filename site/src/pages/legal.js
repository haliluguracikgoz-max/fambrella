import { escape, html, safe } from '../html.js';
import { down } from '../icons.js';
import { DEFAULT, language, pathOf } from '../languages.js';
import { toHtml } from '../markdown.js';
import { addressForm } from './deletion.js';
import { layout, mail } from './layout.js';

/** From this many sections on, a page gets a list of contents. */
const LONG = 8;

/** Privacy, terms or account deletion, from content/<language>/<name>.md. */
export function legal({ site, code, name, style }) {
  const { config } = site;
  const texts = site.content[code].site;
  const { meta, blocks } = site.content[code][name];

  const link = (href) => {
    const inside = /^page:(\w+)(#[a-z0-9-]+)?$/.exec(href);
    return inside ? `${pathOf(inside[1], code)}${inside[2] ?? ''}` : href;
  };
  // The controller is a person, so name and address come from the environment. Until they are set, the gap is easy to see.
  const open = (text) => `<mark class="open">${escape(text)}</mark>`;
  const values = {
    controller: config.controller.name ? escape(config.controller.name) : open(meta.controllerMissing ?? ''),
    address: config.controller.address ? escape(config.controller.address) : open(meta.addressMissing ?? ''),
    email: String(mail(config)),
    form: name === 'delete' && String(addressForm(site, code)),
  };
  const value = (key) => {
    if (!values[key]) throw new Error(`${code}/${name}.md: {{${key}}} is unknown`);
    return values[key];
  };

  const date = new Intl.DateTimeFormat(language(code).dates, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${meta.updated}T00:00:00Z`));
  const [before, after] = texts.updated.split('{date}');
  const sections = blocks.filter((block) => block.type === 'h2');
  const contents = html`<ol>
${sections.map((section) => html`<li><a href="#${section.id}">${section.text}</a></li>\n`)}</ol>`;
  const long = sections.length >= LONG;

  const body = html`<article class="paper wrap${long && ' long'}">
<header>
<h1>${meta.title}</h1>
<p class="date">${before}<time datetime="${meta.updated}">${date}</time>${after}</p>
${code !== DEFAULT && meta.binding && html`<p>${meta.binding}</p>`}
</header>
${long && html`<nav class="contents folded" aria-label="${texts.contents}">
<details>
<summary>${texts.contents}${down}</summary>
${contents}
</details>
</nav>`}
<div class="columns">
${long && html`<nav class="contents beside" aria-label="${texts.contents}">
<p>${texts.contents}</p>
${contents}
</nav>`}
<div class="text">
${safe(toHtml(blocks, { link, value }))}</div>
</div>
</article>`;

  return layout({ site, code, page: name, title: `${meta.title} | Fambrella`, description: meta.description, style, body });
}
