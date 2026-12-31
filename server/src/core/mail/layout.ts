import { isRightToLeft, type Reader, type Text, type Translate } from '../i18n.ts';

/** One quiet page: a title, a few sentences, at most one code or button. */
export interface MailContent {
  subject: Text;
  /** What the inbox shows after the subject. */
  preview: Text;
  title: Text;
  paragraphs: Text[];
  /** Shown large, to be typed or copied. */
  code?: string;
  button?: { label: Text; url: string };
  /** Smaller, below a line. */
  notes?: Text[];
}

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

/** Names are typed by people we do not know, and the mail comes from us: none of them may become a link. */
export const withoutLinks = (name: string): string => name.replace(/[./:@\\]+(?=\S)/g, ' ');

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

const LATIN = "Figtree, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const ARABIC = "'IBM Plex Sans Arabic', -apple-system, 'Segoe UI', Tahoma, Arial, sans-serif";

/** Colours of `docs/DESIGN.md`. Mail programs that know dark mode get the dark ones. */
const STYLE = `
  body { margin: 0; background: #F6F7FA; }
  .ground { background: #F6F7FA; }
  .card { background: #FFFFFF; border: 1px solid #E3E7EF; border-radius: 20px; }
  .ink { color: #141E33; }
  .soft { color: #5B6680; }
  .line { border-top: 1px solid #E3E7EF; }
  .button { background: #141E33; color: #FFFFFF; }
  .panel { background: #141E33; }
  @media (prefers-color-scheme: dark) {
    body, .ground { background: #0B1220 !important; }
    .card { background: #141D30 !important; border-color: #243049 !important; }
    .ink { color: #F2F4F9 !important; }
    .soft { color: #A3ADC4 !important; }
    .line { border-color: #243049 !important; }
    .button { background: #F2F4F9 !important; color: #141E33 !important; }
    .panel { background: #F2F4F9 !important; }
  }`;

/** The umbrella from above: five panels, one of them lit. */
const PANELS = ['panel', 'panel', 'sun', 'panel', 'panel']
  .map((name) => {
    const fill = name === 'sun' ? ' style="background:#FFC42E"' : ' class="panel"';
    return `<td${fill} width="20" height="4"></td>`;
  })
  .join('<td width="2"></td>');

export function renderMail(t: Translate, reader: Reader, content: MailContent): RenderedMail {
  const write = ({ key, params }: Text) => t(reader, key, params);
  const rtl = isRightToLeft(reader.lang);
  const font = rtl ? ARABIC : LATIN;
  const raise = rtl ? 4 : 0;
  const subject = write(content.subject);
  const title = write(content.title);
  const paragraphs = content.paragraphs.map(write);
  const notes = (content.notes ?? []).map(write);
  const { code, button } = content;
  const label = button && write(button.label);

  const rows = [
    `<tr><td class="ink" style="font-size:26px;line-height:${32 + raise}px;font-weight:600;padding-top:28px">${escape(title)}</td></tr>`,
    ...paragraphs.map(
      (text) =>
        `<tr><td class="ink" style="font-size:16px;line-height:${24 + raise}px;padding-top:12px">${escape(text)}</td></tr>`,
    ),
    code &&
      `<tr><td class="ink" dir="ltr" align="${rtl ? 'right' : 'left'}" style="font-size:40px;line-height:48px;font-weight:600;letter-spacing:8px;font-variant-numeric:tabular-nums;padding-top:24px">${escape(code)}</td></tr>`,
    button &&
      `<tr><td style="padding-top:28px"><a class="button" href="${escape(button.url)}" style="display:inline-block;border-radius:16px;padding:14px 28px;font-size:16px;line-height:24px;font-weight:600;text-decoration:none">${escape(label ?? '')}</a></td></tr>`,
    notes.length > 0 &&
      `<tr><td style="padding-top:28px"><div class="line" style="font-size:0;line-height:0">&nbsp;</div></td></tr>`,
    ...notes.map(
      (text) =>
        `<tr><td class="soft" style="font-size:14px;line-height:${20 + raise}px;padding-top:12px;word-break:break-word">${escape(text)}</td></tr>`,
    ),
  ];

  const html = `<!doctype html>
<html lang="${reader.lang}" dir="${rtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(subject)}</title>
<style>${STYLE}
</style>
</head>
<body class="ground" style="font-family:${font}">
<div style="display:none;max-height:0;overflow:hidden">${escape(write(content.preview))}</div>
<table role="presentation" class="ground" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-family:${font}">
<tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;text-align:${rtl ? 'right' : 'left'}">
<tr><td class="card" style="padding:32px 28px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td><table role="presentation" dir="ltr" align="${rtl ? 'right' : 'left'}" cellpadding="0" cellspacing="0" border="0"><tr>${PANELS}</tr></table></td></tr>
<tr><td class="ink" style="font-size:16px;line-height:24px;font-weight:600;padding-top:10px">Fambrella</td></tr>
${rows.filter(Boolean).join('\n')}
</table>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    title,
    ...paragraphs,
    code,
    button && `${label}\n${button.url}`,
    notes.length > 0 && '--',
    ...notes,
    'Fambrella',
  ]
    .filter(Boolean)
    .join('\n\n');
  return { subject, html, text };
}
