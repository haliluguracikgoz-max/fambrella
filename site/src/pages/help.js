import { html, safe } from '../html.js';
import { down } from '../icons.js';
import { toHtml } from '../markdown.js';
import { layout, links, mail } from './layout.js';

/** What stands before the first heading of a level, and then one part per heading. */
function split(blocks, type) {
  const before = [];
  const parts = [];
  for (const block of blocks) {
    if (block.type === type) parts.push({ id: block.id, title: block.text, blocks: [] });
    else (parts.at(-1)?.blocks ?? before).push(block);
  }
  return { before, parts };
}

/** Questions that open on a tap, from content/<language>/help.md: a section for every ##, a question for every ###. */
export function help({ site, code, style }) {
  const { meta, blocks } = site.content[code].help;
  const value = (key) => {
    if (key !== 'email') throw new Error(`${code}/help.md: {{${key}}} is unknown`);
    return String(mail(site.config));
  };
  const text = (list) => safe(toHtml(list, { link: links(code), value }));

  // The id stands on the answer, not on the question: a link to it opens what is closed around it.
  const question = ({ id, title, blocks: answer }) => html`<details>
<summary><h3>${title}</h3>${down}</summary>
<div class="answer" id="${id}">
${text(answer)}</div>
</details>
`;

  const { before, parts } = split(blocks, 'h2');
  const body = html`<article class="paper wrap">
<header>
<h1>${meta.title}</h1>
</header>
<div class="text">
${text(before)}${parts.map((part) => {
    const { before: intro, parts: questions } = split(part.blocks, 'h3');
    return html`<section id="${part.id}" aria-labelledby="${part.id}-title">
<h2 id="${part.id}-title">${part.title}</h2>
${text(intro)}${questions.map(question)}</section>
`;
  })}</div>
</article>`;

  return layout({ site, code, page: 'help', title: `${meta.title} | Fambrella`, description: meta.description, style, body });
}
