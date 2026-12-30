// Slice f-family: what lies behind the rows of a person's page. How she appears, who is told first, and whom to call.
import family, { css as familyCss } from './family.mjs';

export const slice = 'family';
export const css = `${familyCss}
.colours { display: flex; justify-content: space-between; padding: 0 20px; }
.colours > span { width: 32px; height: 32px; border-radius: 50%; }
.colours > .on { box-shadow: 0 0 0 3px var(--card), 0 0 0 5px var(--ink); }
.check.nth { font: 600 13px/1 Figtree, Plex; font-variant-numeric: tabular-nums; }
.check.nth.off, [data-theme=dark] .check.nth.off { background: var(--plus); border-color: var(--plus); color: var(--ink); }
`;

const COLOURS = ['#E1C487', '#F4B894', '#FAB1B2', '#EBB3DD', '#CBBDF9', '#ACC7FF', '#89D4F1', '#96D9B4'];
const field = (words, { focus, hint } = {}) => `<div class="field${focus ? ' focus' : ''}"><span class="body grow${hint ? ' soft' : ''}">${words}${focus ? '<span class="caret"></span>' : ''}</span></div>`;

/** Behind the head of the page. The face at the end shows the colour before it is saved. */
const appear = (k) => {
  const { t } = k;
  return k.over(family.person.render(k), {
    title: t('Nermin nasıl görünsün?', 'How should Nermin appear?'),
    end: k.avatar('nermin', { size: 60 }),
    body: `<div style="display:flex;flex-direction:column;gap:12px;padding:20px 20px 24px">${field(k.name('nermin'), { focus: true })}${field(t('Büyükanne', 'Grandma'))}</div>
      <div class="colours">${COLOURS.map((c, i) => `<span class="${i === 1 ? 'on' : ''}" style="background:${c}"></span>`).join('')}</div>`,
    actions: k.button(t('Kaydet', 'Save')),
  });
};

const isOffHere = (k) => k.t('Fambrella telefonunda kapalı', 'Fambrella is off on their phone', 'Fambrella متوقف على الهاتف');
const thenEverybody = (k) => k.t('Bu yüzden ailedeki diğer herkes haber alır', 'So everybody else in the family is told');

/** The row on the page itself: the faces are only those who hear of it, the line says who does not. */
const contactOff = (k, { all = false } = {}) => {
  const { t } = k;
  const line = (words, warn) => `<span style="display:block${warn ? ';color:var(--warn)' : ''}">${words}</span>`;
  const row = k.row({
    glyph: 'usersThree', title: t('Yakınları', 'Close contacts'), faces: all ? undefined : k.stack(['ayse'], { size: 32 }),
    sub: all ? line(t('Mehmet ve Kemal: Fambrella telefonlarında kapalı', 'Mehmet and Kemal: Fambrella is off on their phones'), true) + line(thenEverybody(k)) : line(`Mehmet: ${isOffHere(k)}`, true),
  });
  return family.person.render(k, { contacts: row });
};

/** Who is told first. The order is the order of the taps, so nobody has to drag anything. */
const first = (k, { chosen = ['ayse', 'mehmet'], off = [] } = {}) => {
  const { t } = k;
  // Whoever has the app off keeps the number, but not the green: nobody may believe that they are told.
  const one = (who) => {
    const at = chosen.indexOf(who), isOff = off.includes(who);
    return k.row({ lead: k.avatar(who, isOff ? { state: 'paused' } : {}), title: who === 'ayse' ? t('Ayşe (sen)', 'Ayşe (you)') : k.name(who), sub: isOff ? isOffHere(k) : undefined, trail: at < 0 ? k.check(false) : `<span class="check on nth${isOff ? ' off' : ''}">${at + 1}</span>` });
  };
  const nobody = chosen.length > 0 && chosen.every((who) => off.includes(who));
  return k.over(family.person.render(k), {
    title: t('Nermin için önce kim haber alsın?', 'Who hears about Nermin first?'),
    body: `<div style="padding-top:12px">${['ayse', 'mehmet', 'zeynep', 'can', 'kemal'].map(one).join(k.hair(76))}</div>
      <p class="caption soft" style="padding:12px 20px 0">${nobody ? thenEverybody(k) : t('Kimse seçili değilse önce ailenin bir yetişkini haber alır', 'With nobody chosen, an adult of the family is told first')}</p>`,
    actions: k.button(t('Kaydet', 'Save')),
  });
};

const contacts = (k) => {
  const { t } = k;
  const one = (name, relation, phone) => k.row({ lead: k.avatar(name), title: name, sub: `${relation} · <span class="ltr">${phone}</span>` });
  return k.page({
    title: t('Acil durum kişileri', 'Emergency contacts'), sub: t('SOS’a yanıt yoksa SMS alırlar', 'They get a text message if an SOS stays without an answer'), end: k.avatar('nermin', { size: 60 }),
    body: `${one('Hatice', t('Komşu', 'Neighbour'), '+90 555 000 00 08')}${k.hair(76)}${one('Selin', t('Yeğen', 'Niece'), '+90 555 000 00 07')}`,
    bottom: k.button(t('Kişi ekle', 'Add somebody')),
  });
};

const contact = (k) => {
  const { t } = k;
  return k.over(contacts(k), {
    title: t('Kimi ekleyelim?', 'Who should we add?'),
    body: `<div style="display:flex;flex-direction:column;gap:12px;padding:20px 20px 0">${field('Orhan')}${field('0555 000 00 09', { focus: true })}${field(t('Yakınlığı, istersen', 'How you know each other, if you like'), { hint: true })}
      <p class="caption soft">${t('Orhan bunu bizden duymaz, ona sen söyle', 'Orhan does not hear this from us, please say it yourself')}</p></div>`,
    actions: k.button(t('Ekle', 'Add')),
  });
};

export default {
  'person-appear': { looks: ['tr', 'dark', 'big'], render: appear },
  'person-first': { looks: ['tr', 'dark', 'big'], render: (k) => first(k) },
  'person-first-off': { looks: ['tr', 'dark'], render: (k) => first(k, { chosen: ['mehmet', 'kemal'], off: ['mehmet', 'kemal'] }) },
  'person-contact-off': { looks: ['tr', 'dark', 'en'], render: (k) => contactOff(k) },
  'person-contacts-off': { looks: ['tr', 'big'], render: (k) => contactOff(k, { all: true }) },
  contacts: { looks: ['tr', 'dark', 'big'], render: contacts },
  contact: { looks: ['tr', 'big'], render: contact },
};
