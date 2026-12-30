// Slice f-daily, second part: the family's week of moods, and what happened (Akış).
import { css as daily } from './daily.mjs';

export const slice = 'daily';

export const css = `${daily}
/* One strip per person. The faces of the week start where the words start, at 76. */
.strip { display: flex; gap: 12px; padding: 8px 20px; align-items: center; }
/* The discs have 1.5 of air around them: their ink ends on the lines. */
.days { flex: 1; margin-inline: -1.5px; display: grid; grid-template-columns: repeat(7, 30px); justify-content: space-between; align-items: center; }
.days > * { display: grid; place-items: center; text-align: center; }
.none { width: 6px; height: 6px; border-radius: 50%; background: var(--track); }

/* Akış */
/* Time, words and what stands at the end share one line of 28, as in FbTimeRow. */
.entry .when { line-height: calc(28px*var(--s)); }
.entry .what > :first-child { display: flex; align-items: center; min-height: calc(28px*var(--s)); }
.entry > .end { flex: none; display: flex; align-items: center; gap: 6px; height: calc(28px*var(--s)); }
`;

/* ---------------------------------------------------------------- the week of moods */

const WEEK = [['24', 'Per', 'Thu'], ['25', 'Cum', 'Fri'], ['26', 'Cmt', 'Sat'], ['27', 'Paz', 'Sun'], ['28', 'Pzt', 'Mon'], ['29', 'Sal', 'Tue'], ['30', 'Çar', 'Wed']];

/** What everybody chose. 0: nothing that day. The note is the one of today. */
const MOODS = (t) => [
  ['mehmet', '', [4, 4, 4, 5, 3, 4, 4]],
  ['zeynep', t('Yazılı bitti', 'The exam is over'), [3, 2, 4, 4, 2, 2, 5]],
  ['can', t('Dolgu yapıldı', 'Got a filling'), [5, 4, 5, 5, 0, 4, 2]],
  ['nermin', t('Hepiniz buradaydınız', 'You were all here'), [3, 4, 3, 4, 4, 0, 5]],
  ['kemal', '', [3, 0, 3, 4, 0, 3, 4]],
  ['ayse', '', [4, 3, 4, 5, 3, 3, 4]],
];

const moodWeek = (k) => {
  const { t } = k, moods = MOODS(t);
  return k.page({
    time: '22:50',
    title: t('Bu hafta nasıldık?', 'How were we this week?'),
    body: `<div class="days caption soft" style="margin:0 18.5px 6px 74.5px;font-size:calc(13px*min(var(--s),1.15))">${WEEK.map(([, tr, en], i) => `<span style="${i === 6 ? 'color:var(--ink);font-weight:600' : ''}">${t(tr, en)}</span>`).join('')}</div>
      <ol>${moods.map(([who, , levels]) => `<li class="strip">${k.avatar(who)}<div class="days">${levels.map((l, i) => `<span>${l ? k.mood(l, { size: 30, lit: who === 'ayse' && i === 6 }) : '<span class="none"></span>'}</span>`).join('')}</div></li>`).join('')}</ol>
      <h2 class="heading" style="padding:28px 20px 4px">${t('Bugün', 'Today')}</h2>
      <ol>${moods.filter(([, note]) => note).map(([who, note]) => `<li class="entry" style="padding-block:8px"><span style="flex:none;width:44px;height:28px">${k.avatar(who, { size: 28 })}</span><div class="what"><span class="body">${note}</span></div></li>`).join('')}</ol>`,
  });
};

const moodEmpty = (k) => {
  const { t } = k;
  return k.page({
    time: '14:05',
    body: `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 32px 40px;text-align:center">${k.picture('mood', 148)}
      <h1 class="title" style="margin-top:20px;text-wrap:balance">${t('Keyfin nasıl?', 'How’s your mood?')}</h1>
      <p class="body soft" style="margin-top:6px">${t('Günde bir yüz, istersen bir cümle. Ailen görür, kötü günde yakınların haber alır.', 'One face a day, a sentence if you like. Your family sees it, and on a bad day your close contacts are told.')}</p></div>`,
    bottom: `<div style="display:flex;justify-content:space-between;padding-bottom:24px">${[1, 2, 3, 4, 5].map((l) => k.mood(l, { size: 52 })).join('')}</div>`,
  });
};

/* ---------------------------------------------------------------- Akış */

const entry = (k) => ({ when, what, sub, warns, people = [], mood }) => `<li class="entry"><span class="body soft num when">${when}</span><div class="what"><span class="body">${what}</span>${sub ? `<span class="caption num${warns ? '' : ' soft'}"${warns ? ' style="color:var(--warn)"' : ''}>${sub}</span>` : ''}</div><span class="end">${mood ? k.mood(mood, { size: 28 }) : ''}${people.length > 1 ? k.stack(people) : people.length ? k.avatar(people[0], { size: 28 }) : ''}</span></li>`;

const feed = (k) => {
  const { t } = k, all = ['ayse', 'mehmet', 'zeynep', 'can'];
  const days = [
    [t('Bugün neler oldu', 'What happened today'), [
      { when: '22:38', what: t('Ev', 'Home'), people: all },
      { when: '22:20', what: t('“Hepiniz buradaydınız”', '“You were all here”'), mood: 5, people: ['nermin'] },
      { when: '18:55', what: 'Kuzguncuk', sub: t('22:05 ayrıldınız', 'You left at 22:05'), people: all },
      { when: '17:45', what: t('Yılbaşı alışverişi', 'New Year shopping'), sub: t('Tamamlandı, 14 ürün', 'Done, 14 items'), people: ['mehmet'] },
      { when: '16:40', what: 'Spor salonu', sub: t('18:05 ayrıldı', 'Left at 18:05'), people: ['zeynep'] },
      { when: '14:22', what: t('İyiyim', 'I’m OK'), sub: t('“Mutfaktaydım, duymadım”', '“I was in the kitchen and did not hear it”'), people: ['nermin'] },
      { when: '08:24', what: t('Okul', 'School'), sub: t('15:10 ayrıldılar', 'Left at 15:10'), people: ['zeynep', 'can'] },
    ]],
    [t('Dün', 'Yesterday'), [
      { when: '21:30', what: t('Tansiyon ilacı', 'Blood pressure tablet'), sub: t('21:00 dozu alınmamış görünüyor', 'The 21:00 dose may have been missed'), warns: true, people: ['nermin'] },
      { when: '18:12', what: t('Ev', 'Home'), people: ['mehmet'] },
    ]],
  ];
  return k.page({
    time: '22:45', title: days[0][0],
    body: `<ol>${days[0][1].map(entry(k)).join('')}</ol><h2 class="heading" style="padding:24px 20px 6px">${days[1][0]}</h2><ol>${days[1][1].map(entry(k)).join('')}</ol>`,
  });
};

/** After a tap on a face: the name is the title, nobody has to be named again. Back shows everybody. */
const feedOne = (k) => {
  const { t } = k;
  return k.page({
    time: '22:45', title: k.name('zeynep'), end: k.avatar('zeynep', { size: 60 }),
    body: `<h2 class="heading" style="padding:4px 20px 6px">${t('Bugün', 'Today')}</h2><ol>${[
      { when: '22:40', what: t('Ev', 'Home') },
      { when: '18:57', what: 'Kuzguncuk', sub: t('22:04 ayrıldı', 'Left at 22:04') },
      { when: '16:40', what: 'Spor salonu', sub: t('18:05 ayrıldı', 'Left at 18:05') },
      { when: '08:24', what: t('Okul', 'School'), sub: t('15:09 ayrıldı', 'Left at 15:09') },
    ].map(entry(k)).join('')}</ol><h2 class="heading" style="padding:24px 20px 6px">${t('Dün', 'Yesterday')}</h2><ol>${[
      { when: '19:20', what: t('“Yazılıya hazırım”', '“Ready for the test”'), mood: 4 },
      { when: '17:58', what: t('Ev', 'Home') },
      { when: '16:35', what: 'Spor salonu', sub: t('17:40 ayrıldı', 'Left at 17:40') },
    ].map(entry(k)).join('')}</ol>`,
  });
};

const feedEmpty = (k) => {
  const { t } = k;
  return k.page({
    body: `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 32px 72px;text-align:center">${k.picture('places', 148)}
      <h1 class="title" style="margin-top:20px;text-wrap:balance">${t('Henüz bir şey olmadı', 'Nothing has happened yet')}</h1>
      <p class="body soft" style="margin-top:6px">${t('Biri eve varınca, bir liste bitince ya da biri “İyiyim” deyince burada görürsün.', 'When somebody comes home, finishes a list or says “I’m OK”, you see it here.')}</p></div>`,
    bottom: k.button(t('Evi haritaya ekle', 'Add your home to the map')),
  });
};

export default {
  'mood-week': { render: moodWeek },
  'mood-week-empty': { render: moodEmpty },
  feed: { render: feed },
  'feed-one': { looks: ['tr', 'dark', 'big'], render: feedOne },
  'feed-empty': { render: feedEmpty },
};
