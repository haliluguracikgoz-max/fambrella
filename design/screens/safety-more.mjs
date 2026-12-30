// Slice f-safety, second part: is this phone ready, the timer, a person's safety settings, what became of my question.
import { css as emergency, panel, shelter } from '../lib/emergency.mjs';

export const slice = 'safety';

export const css = `${emergency}
.entry { display: flex; gap: 12px; padding: 10px 20px; }
.entry .what { flex: 1; min-width: 0; }
.entry .what > * { display: block; }
/* Time, words and what stands at the end share one line of 28, as in FbTimeRow. */
.entry .when { line-height: calc(28px*var(--s)); }
.entry .what > :first-child { display: flex; align-items: center; min-height: calc(28px*var(--s)); }
.entry > .end { flex: none; display: flex; align-items: center; gap: 6px; height: calc(28px*var(--s)); }
.entry.done { color: var(--ink-soft); }
.entry .lit { display: inline-block; background: var(--sun); color: var(--on-sun); border-radius: 12px; margin: -4px -7px; padding: 4px 7px; line-height: calc(24px*var(--s)); }

/* Koruma durumu */
.wrong { display: flex; gap: 16px; padding: 12px 20px; align-items: flex-start; }
.wrong > .ph:first-child { color: var(--warn); margin-top: calc((24px*var(--s) - 24px)/2); }
.wrong.now > .ph:first-child { margin-top: calc((26px*var(--s) - 24px)/2); }
.wrong > .go { color: var(--ink-soft); margin: 4px -4px 0 -6px; }
.wrong .texts { flex: 1; min-width: 0; }
.wrong .texts > * { display: block; }
.fine { display: flex; gap: 16px; align-items: center; min-height: 48px; padding: 8px 20px; color: var(--ink-soft); }
.fine > .ph:first-child { width: 24px; }
.fine > .fold { margin-inline-end: -2px; }
.fine > .grow { flex: 1; min-width: 0; }

/* The timer */
.minutes { font: 600 200px Figtree, Plex; font-variant-numeric: tabular-nums; letter-spacing: -.05em; margin-inline-start: -.065em; }
.bar.onpanel { position: relative; z-index: 2; margin-top: 28px; color: var(--on-canopy); }
.quietsos { width: 48px; height: 48px; margin-inline-end: 16px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--on-canopy) 40%, transparent); display: grid; place-items: center; font: 700 14px/1 Figtree, Plex; letter-spacing: .2px; }
`;

/* ---------------------------------------------------------------- Koruma durumu */

const wrong = (k, title, sub, now) => `<div class="wrong${now ? ' now' : ''}" data-tap>${k.icon('warningCircle')}<span class="texts"><span class="${now ? 'heading' : 'body'}">${title}</span>${sub ? `<span class="body soft num">${sub}</span>` : ''}</span>${now ? '' : k.icon('caretRight', { size: 16, cls: 'go' })}</div>`;
const fine = (k, words, trail = '', faces = '') => `<div class="fine">${k.icon('check', { size: 20 })}<span class="fits"><span class="body grow">${words}</span>${faces}</span>${trail}</div>`;

const stop = (k) => `<div class="fine" style="margin-top:20px" data-tap>${k.icon('pauseCircle')}<span class="body grow">${k.t('Korumayı durdur', 'Stop the protection')}</span></div>`;

const protection = (k) => {
  const { t } = k;
  return k.page({
    time: '11:20',
    title: t('2 ayar eksik', '2 settings missing'),
    sub: t('Böyle kalırsa ailen sana her zaman ulaşamaz', 'Until then your family cannot always reach you'),
    body: `${wrong(k, t('Bağlantı sık sık kopuyor', 'The connection keeps dropping'), t('Pil kısıtlaması yüzünden, dün 3 kez', 'Because of battery restrictions, 3 times yesterday'), true)}${k.hair(60)}
      ${wrong(k, t('Siren çalmayabilir', 'The siren may stay silent'), t('“Rahatsız Etmeyin” açıkken', 'While “Do Not Disturb” is on'))}
      <div style="padding-top:24px">
        ${fine(k, t('Şu an ailene bağlı', 'Connected to your family now'), '', k.stack(['ayse', 'mehmet', 'zeynep', 'can', 'kemal']))}
        ${fine(k, t('Diğer 6 ayar tamam', 'The other 6 are fine'), k.icon('caretDown', { size: 16, cls: 'fold' }))}
        ${stop(k)}
      </div>`,
    bottom: k.button(t('Pil kısıtlamasını kaldır', 'Remove battery restrictions')),
  });
};

const protectionOk = (own, arc, top) => (k) => {
  const { t } = k;
  return k.page({
    time: '11:24',
    title: t('Telefonun hazır', 'Your phone is ready'),
    sub: t('Ailen sana her an ulaşabilir', 'Your family can reach you at any time'),
    body: `<div style="display:grid;place-items:center;padding-top:${top}px">${shelter(k, ['mehmet', 'ayse', 'kemal', 'zeynep', 'can'], `<span style="display:grid;place-items:center;width:216px;height:216px">${k.avatar('nermin', { size: own })}</span>`, arc)}</div>
      <div style="padding-top:16px">
        ${fine(k, t('Şu an bağlı', 'Connected now'), `<span class="caption num">${t('3 gündür', 'for 3 days')}</span>`)}
        ${fine(k, t('Bütün ayarlar tamam', 'All settings are fine'), k.icon('caretDown', { size: 16, cls: 'fold' }))}
        ${stop(k)}
      </div>`,
    bottom: k.button(t('Sireni dene', 'Try the siren'), { kind: 'outline' }),
  });
};

/** Before it stops: what no longer works, who is told, and what works all the same. Then the phone asks for its lock. */
const stopping = (k) => {
  const { t } = k;
  return k.over(protectionOk(112, { radius: 124, size: 44, step: 30 }, 44)(k), {
    title: t('Koruma dursun mu?', 'Stop the protection?'),
    body: `<div style="padding-top:16px">${k.points([
      ['mapPin', t('Ailen nerede olduğunu görmez', 'Your family does not see where you are')],
      ['bellSlash', t('Siren ve “Nasılsın?” sana ulaşmaz', 'Sirens and “How are you?” do not reach you')],
      ['usersThree', t('Yakınların bunu öğrenir, çünkü hareketsiz kalırsan da fark edilmez', 'Your close contacts are told, because nobody would notice if you stopped moving')],
      ['siren', t('SOS yine çalışır', 'SOS still works')],
    ])}</div>`,
    actions: `${k.button(t('Durdur', 'Stop'))}${k.button(t('Vazgeç', 'Cancel'), { kind: 'quiet' })}`,
  });
};

/** The same page while it is stopped: the family is still there, but pale. */
const stopped = (k) => {
  const { t } = k;
  return k.page({
    time: '11:26', title: t('Koruma kapalı', 'Protection is off'), sub: t('Ailen sana ulaşamaz, SOS yine çalışır', 'Your family cannot reach you, SOS still works'),
    body: `<div style="display:grid;place-items:center;padding-top:44px">${shelter(k, ['mehmet', 'ayse', 'kemal', 'zeynep', 'can'].map((who) => ({ who, state: 'waiting' })), `<span style="display:grid;place-items:center;width:216px;height:216px">${k.avatar('nermin', { size: 112, state: 'paused' })}</span>`, { radius: 124, size: 44, step: 30 })}</div>`,
    bottom: k.button(t('Korumayı aç', 'Switch the protection on'), { kind: 'tall' }),
  });
};

/* ---------------------------------------------------------------- the timer */

/** The number is the first word of the sentence below it. With large text it gives room to the sentence. */
const minutes = (k, value, size = k.scale > 1.15 ? 128 : 176) => `<p class="minutes" style="font-size:${size}px;line-height:${size}px">${value}</p>`;

const timer = (k) => {
  const { t } = k;
  return `${k.statusbar('22:06', { colour: 'var(--on-canopy)' })}<div class="bar onpanel">${k.iconButton('arrowLeft')}<h2 class="heading center" style="flex:1;font-weight:500;padding-inline-start:12px">${t('Eve yürüyorum', 'Walking home')}</h2><a class="quietsos" data-tap>SOS</a></div>
  ${panel(k, 'canopy', `<div style="padding-top:18px">${minutes(k, 24)}
    <h1 class="heading">${t('dakika içinde “İyiyim” demezsen Mehmet ve Nermin haber alır', 'minutes to say “I’m OK”, then Mehmet and Nermin are told')}</h1>
    <div style="display:flex;justify-content:center;gap:16px;margin-top:24px">${k.avatar('mehmet', { size: 56 })}${k.avatar('nermin', { size: 56 })}</div></div>`)}
  <div class="answers">${k.button(t('İyiyim', 'I’m OK'), { kind: 'tall' })}${k.button(t('15 dakika daha', '15 more minutes'), { kind: 'outline tall' })}</div>${k.gesture()}`;
};

const timerStart = (k) => {
  const { t } = k;
  const people = ['mehmet', 'nermin', 'zeynep', 'can', 'kemal'], told = ['mehmet', 'nermin'];
  return k.page({
    time: '22:00',
    title: t('<b>30 dakika</b> <span class="soft">içinde “İyiyim” demezsen</span> <b>Mehmet ve Nermin</b> <span class="soft">haber alır</span>', '<b>Mehmet and Nermin</b> <span class="soft">are told unless you say “I’m OK” within</span> <b>30 minutes</b>'),
    body: `<div style="padding:12px 20px 0">${k.segments([t('15 dk', '15 min'), t('30 dk', '30 min'), t('60 dk', '60 min'), t('Başka', 'Other')], 1)}</div>
      <div style="padding-top:28px">${k.people(people.map((who) => ({ who, state: told.includes(who) ? 'seen' : 'waiting' })), { size: 52 })}</div>
      <div style="padding:28px 20px 0"><div class="field"><span class="body grow">${t('Eve yürüyorum', 'Walking home')}</span></div>
        <p class="caption soft" style="padding:10px 0 0">${t('Haber alırlarsa bunu, yerini ve geldiğin yolu görürler. Onlara ulaşılamazsa ailen haber alır, ama yerini görmez.', 'If they are told they see this, where you are and the way you came. If they cannot be reached your family is told, but does not see where you are.')}</p></div>`,
    bottom: k.button(t('Başlat', 'Start')),
  });
};

/* ---------------------------------------------------------------- a person's settings */

const person = (k) => {
  const { t } = k;
  return k.page({
    title: t('Kemal için önce sen ve Nermin haber alırsınız', 'You and Nermin hear about Kemal first'),
    body: `<div style="display:flex;gap:12px;padding:0 20px 20px">${k.avatar('ayse')}${k.avatar('nermin')}<span style="width:44px;height:44px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--line);display:grid;place-items:center">${k.icon('plus', { size: 20 })}</span></div>
      ${k.row({ title: t('Gündüz 4 saat hareketsiz kalırsa', 'No movement for 4 hours by day'), sub: t('Önce ona sorulur. 10 dakika yanıt yoksa siz, 20 dakikada bütün aile haber alır.', 'Kemal is asked first. After 10 minutes without an answer you are told, after 20 the whole family.'), go: true })}${k.hair(20)}
      ${k.row({ title: t('Gece telefonuna ulaşılamazsa', 'Phone can’t be reached at night'), sub: t('Gündüz zaten 45 dakikada haber alırsınız', 'By day you are told after 45 minutes'), trail: k.toggle(false) })}${k.hair(20)}
      ${k.row({ title: t('Pili %15 kalınca', 'Battery at 15%'), sub: t('Telefonu kapanınca da haber alırsınız', 'You are also told when the phone switches off'), go: true })}
      <p class="caption soft" style="padding:20px 20px 0">${t('Bir şey değiştirirsen Kemal haber alır', 'Kemal is told when you change something')}</p>`,
  });
};

/** Somebody was chosen to be told, and Fambrella is off on that phone. The same row as "told": who, why, a call. */
const cannotHear = (k, who, name) => k.row({ lead: k.avatar(who, { size: 44, state: 'paused' }), title: k.t(`${name} haber alamaz`, `${name} won’t be told`), sub: k.t('Fambrella telefonunda kapalı', 'Fambrella is off on this phone'), trail: k.icon('phone') });

const timerStartAppOff = (k) => {
  const { t } = k;
  return k.page({
    time: '22:00',
    title: t('<b>30 dakika</b> <span class="soft">içinde “İyiyim” demezsen</span> <b>Nermin</b> <span class="soft">haber alır</span>', '<b>Nermin</b> <span class="soft">is told unless you say “I’m OK” within</span> <b>30 minutes</b>'),
    body: `<div style="padding:12px 20px 0">${k.segments([t('15 dk', '15 min'), t('30 dk', '30 min'), t('60 dk', '60 min'), t('Başka', 'Other')], 1)}</div>
      <div style="padding-top:28px">${k.people(['nermin', 'zeynep', 'can', 'kemal'].map((who) => ({ who, state: who === 'nermin' ? 'seen' : 'waiting' })), { size: 52 })}</div>
      <div style="padding-top:12px">${cannotHear(k, 'mehmet', 'Mehmet')}</div>
      <div style="padding:20px 20px 0"><div class="field"><span class="body grow">${t('Eve yürüyorum', 'Walking home')}</span></div>
        <p class="caption soft" style="padding:10px 0 0">${t('Haber alırlarsa bunu, yerini ve geldiğin yolu görürler. Onlara ulaşılamazsa ailen haber alır, ama yerini görmez.', 'If they are told they see this, where you are and the way you came. If they cannot be reached your family is told, but does not see where you are.')}</p></div>`,
    bottom: k.button(t('Başlat', 'Start')),
  });
};

/** Kemal's Fambrella is off: nothing on this page happens, so the title says that and not who comes first. */
const personAppOff = (k) => {
  const { t } = k;
  const rest = [t('Gündüz 4 saat hareketsiz kalırsa', 'No movement for 4 hours by day'), t('Gece telefonuna ulaşılamazsa', 'Phone can’t be reached at night'), t('Pili %15 kalınca', 'Battery at 15%')];
  return k.page({
    title: t('Kemal için haberler durdu', 'Alerts about Kemal have stopped'), end: k.avatar('kemal', { size: 60, state: 'paused' }),
    sub: t('Fambrella telefonunda kapalı. SOS’a basarsa yine haber alırsınız.', 'Fambrella is off on this phone. You are still told about an SOS.'),
    body: `<h2 class="heading" style="padding:8px 20px 8px">${t('Yeniden açılınca', 'Once it is on again')}</h2><div class="soft">${rest.map((words) => k.row({ title: words, go: true })).join(k.hair(20))}</div>`,
    bottom: k.button(t('Ara', 'Call'), { glyph: 'phone' }),
  });
};

/** The same page about myself, behind "Güvenlik" in the menu: every row is an "if", its line is the "then". */
const mine = (k) => {
  const { t } = k;
  const row = (title, sub) => k.row({ title, sub, go: true });
  return k.page({
    title: t('Senin için önce Mehmet ve Nermin haber alır', 'Mehmet and Nermin hear about you first'),
    body: `<div style="display:flex;gap:12px;padding:0 20px 20px">${k.avatar('mehmet')}${k.avatar('nermin')}<span style="width:44px;height:44px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--line);display:grid;place-items:center">${k.icon('plus', { size: 20 })}</span></div>
      ${[
        row(t('SOS’a basarsan', 'If you press SOS'), t('Bütün aile ve 2 acil durum kişin haber alır', 'Your whole family and 2 emergency contacts are told')),
        row(t('Kaza yaparsan', 'If you have a crash'), t('30 saniye yanıt vermezsen SOS başlar', 'Without an answer for 30 seconds an SOS starts')),
        row(t('Gündüz hareketsiz kalırsan', 'If you do not move by day'), t('Kapalı', 'Off')),
        row(t('Pilin %15 kalınca', 'When your battery is at 15%'), t('Telefonun kapanınca da haber alırlar', 'They are also told when your phone switches off')),
      ].join(k.hair(20))}<div style="height:24px"></div>${[
        row(t('Telefonunda siren', 'A siren on your phone'), t('Ailedeki herkes çalabilir', 'Everybody in the family can sound it')),
        row(t('Sessiz SOS', 'Silent SOS'), t('Kime gideceğini seç', 'Choose who gets it')),
        row(t('SOS’u dene', 'Try the SOS'), t('Kimseye haber gitmez', 'Nobody is told')),
        row(t('Güvenlik sayacı', 'Safety timer'), t('Süre dolunca yanıt vermezsen haber alırlar', 'They are told if you don’t answer when time is up')),
      ].join(k.hair(20))}`,
  });
};

/* ---------------------------------------------------------------- what became of my question */

const step = (k, { when, what, sub, state, trail = '' }) => {
  const lit = state === 'lit';
  return `<li class="entry${state === 'past' ? ' done' : ''}"><span class="${lit ? 'label' : 'body soft'} num when">${lit ? `<span class="lit">${when}</span>` : when}</span><div class="what"><span class="${lit ? 'heading' : 'body'}">${what}</span>${sub ? `<span class="caption num soft">${sub}</span>` : ''}</div>${trail ? `<span class="end">${trail}</span>` : ''}</li>`;
};

const asked = (k) => {
  const { t } = k;
  return k.page({
    time: '14:21',
    title: t('Nermin henüz yanıt vermedi', 'Nermin has not answered yet'),
    body: `<ol>
      ${step(k, { when: '14:15', state: 'past', what: t('Sordun, telefonuna ulaştı', 'You asked, the phone received it') })}
      ${step(k, { when: '14:20', state: 'lit', what: t('Daha yüksek sesle soruluyor', 'Asking again, louder') })}
      ${step(k, { when: '14:25', what: t('Kemal haber alacak', 'Kemal will be told'), trail: k.avatar('kemal', { size: 28 }) })}
      ${step(k, { when: '14:35', what: t('Bütün aile haber alacak', 'The whole family will be told'), trail: k.stack(['mehmet', 'zeynep', 'can']) })}
    </ol>`,
    bottom: `${k.button(t('Ara', 'Call'), { glyph: 'phone' })}${k.button(t('Soruyu geri al', 'Take the question back'), { kind: 'quiet', style: 'margin-top:4px;margin-bottom:-12px' })}`,
  });
};

/** Once somebody else knows, taking the question back is not enough: whoever has talked to her says so. */
const askedTold = (k) => {
  const { t } = k;
  return k.page({
    time: '14:27',
    title: t('Nermin henüz yanıt vermedi', 'Nermin has not answered yet'),
    body: `<ol>
      ${step(k, { when: '14:15', state: 'past', what: t('Sordun, telefonuna ulaştı', 'You asked, the phone received it') })}
      ${step(k, { when: '14:20', state: 'past', what: t('Daha yüksek sesle soruldu', 'Asked again, louder') })}
      ${step(k, { when: '14:25', state: 'lit', what: t('Kemal haber aldı', 'Kemal was told'), trail: k.avatar('kemal', { size: 28 }) })}
      ${step(k, { when: '14:35', what: t('Bütün aile haber alacak', 'The whole family will be told'), trail: k.stack(['mehmet', 'zeynep', 'can']) })}
    </ol>`,
    bottom: `<div style="display:flex;flex-direction:column;gap:12px">${k.button(t('Ara', 'Call'), { glyph: 'phone' })}${k.button(t('Konuştum, iyi', 'We talked, all is well'), { kind: 'outline' })}</div>`,
  });
};

const askedOk = (k) => {
  const { t } = k;
  return k.page({
    time: '14:24',
    title: t('Nermin iyi', 'Nermin is OK'),
    body: `<ol>
      ${step(k, { when: '14:15', state: 'past', what: t('Sordun', 'You asked') })}
      ${step(k, { when: '14:20', state: 'past', what: t('Daha yüksek sesle soruldu', 'Asked again, louder') })}
      ${step(k, { when: '14:22', what: t('“Mutfaktaydım, duymadım”', '“I was in the kitchen and did not hear it”'), trail: k.avatar('nermin', { size: 28 }) })}
    </ol>`,
  });
};

export default {
  protection: { render: protection },
  'protection-ok': { render: protectionOk(112, { radius: 124, size: 44, step: 30 }, 44) },
  stop: { render: stopping },
  stopped: { render: stopped },
  timer: { render: timer },
  'timer-start': { render: timerStart },
  'timer-start-app-off': { looks: ['tr', 'en', 'big'], render: timerStartAppOff },
  person: { render: person },
  'person-app-off': { looks: ['tr', 'dark', 'en', 'big'], render: personAppOff },
  mine: { looks: ['tr', 'dark', 'big'], render: mine },
  asked: { render: asked },
  'asked-told': { render: askedTold },
  'asked-ok': { render: askedOk },
};
