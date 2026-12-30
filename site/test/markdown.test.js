import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse, shape, toHtml } from '../src/markdown.js';

const wrap = (body) => `---\ntitle: T\n---\n\n${body}\n`;
const render = (body) => toHtml(parse(wrap(body)).blocks, { link: (href) => href.replace(/^page:privacy/, '/gizlilik'), value: (key) => `<b>${key}</b>` });

test('sections, lists, remarks and tables', () => {
  const out = render('Start.\n\n## One {#one}\n\n- **a**\n- b\n\n1. c\n\n> Careful.\n\n| x | y |\n|---|---|\n| 1 | 2 |\n\n## Two {#two}\n\nEnd.');
  assert.match(out, /^<p>Start\.<\/p>\n<section id="one" aria-labelledby="one-title">\n<h2 id="one-title">One<\/h2>/);
  assert.match(out, /<li><strong>a<\/strong><\/li>\n<li>b<\/li>/);
  assert.match(out, /<ol>\n<li>c<\/li>\n<\/ol>/);
  assert.match(out, /<p class="remark">Careful\.<\/p>/);
  assert.match(out, /data-label="y"><div>2<\/div>/);
  assert.equal(out.match(/<section/g).length, out.match(/<\/section>/g).length);
});

test('text is escaped, links and names are filled in', () => {
  assert.equal(render('a < b & "c" {{email}}'), '<p>a &lt; b &amp; &quot;c&quot; <b>email</b></p>\n');
  assert.equal(render('[x](page:privacy#kvkk)'), '<p><a href="/gizlilik#kvkk">x</a></p>\n');
  assert.equal(render('[x](https://example.com/?a=1&b=2)'), '<p><a href="https://example.com/?a=1&amp;b=2" rel="noopener">x</a></p>\n');
});

test('e-mail and 6/1-c do not break at their hyphen, addresses and ranges stay as they are', () => {
  assert.equal(render('Eine E-Mail.'), '<p>Eine <span class="keep">E-Mail</span>.</p>\n');
  assert.equal(render('Madde 6/1-c.'), '<p>Madde <span class="keep">6/1-c</span>.</p>\n');
  assert.equal(render('Article 6(1)(a).'), '<p>Article <span class="keep">6(1)(a)</span>.</p>\n');
  assert.equal(render('Aux États-Unis.'), '<p>Aux <span class="keep">États-Unis</span>.</p>\n');
  assert.equal(render('Ages 13-17.'), '<p>Ages <span class="keep">13-17</span>.</p>\n');
  assert.equal(render('Ages 13–17.'), '<p>Ages <span class="keep">13–17</span>.</p>\n');
  assert.equal(render('Your sign-in code.'), '<p>Your <span class="keep">sign-in</span> code.</p>\n');
  assert.doesNotMatch(render('x@a-b.example, 2026-12-30, long-term, Datenschutz-Aufsicht, Google-Play-Konto, 6/1-long, one (or two)'), /keep/);
});

test('mistakes stop the start', () => {
  assert.throws(() => parse('no front matter'), /front matter/);
  assert.throws(() => parse(wrap('## No id')), /needs an id/);
  assert.throws(() => parse(wrap('# Big')), /not a heading/);
  assert.throws(() => parse(wrap('- a\nb')), /does not belong/);
  assert.throws(() => parse(wrap('| a | b |\n|---|---|\n| 1 |')), /1 cells instead of 2/);
});

test('the shape of a text is what translations must share', () => {
  const { blocks } = parse(wrap('## A {#a}\n\n- 1\n- 2\n\n### B\n\n| a |\n|---|\n| 1 |'));
  assert.deepEqual(shape(blocks), ['h2#a', 'ul(2)', 'h3', 'table(1x1)']);
});
