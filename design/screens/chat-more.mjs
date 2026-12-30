// Slice f-chat, everything around the family talk: the list, a private talk, the voice, a message in the hand, report and block.
import family, { css as chatCss, turn as said, mine, talkBar, composer, wave } from './chat.mjs';

export const slice = 'chat';
export const css = `${chatCss}
.talkrow { display: flex; align-items: center; gap: 12px; padding: 8px 20px; min-height: 68px; }
.talkrow .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.talkrow .last { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.talkrow .end { align-self: flex-start; padding-top: 7px; display: grid; justify-items: end; gap: 8px; }
.unread { width: 11px; height: 11px; border-radius: 50%; background: var(--rain); }
.house { width: 44px; height: 44px; border-radius: 50%; background: var(--canopy); color: var(--sun); display: grid; place-items: center; }
.quote { margin: 0 20px; padding: 12px 16px; border-radius: 16px; background: var(--ground); }
`;

const list = (k) => {
  const { t } = k;
  const row = (lead, title, last, when, unread) => `<div class="talkrow" data-tap>${lead}<span class="texts"><span class="${unread ? 'label' : 'body'}">${title}</span>${last ? `<span class="caption last" style="color:${unread ? 'var(--ink)' : 'var(--ink-soft)'}">${last}</span>` : ''}</span><span class="end">${when ? `<span class="caption soft num">${when}</span>` : ''}${unread ? '<span class="unread"></span>' : ''}</span></div>`;
  const one = (who, last, when, unread) => row(k.avatar(who, { size: 44 }), k.name(who), last, when, unread);
  return k.root({
    title: t('Mesajlar', 'Messages'), tab: 'messages',
    body: [
      row(`<span class="house">${k.icon('umbrella', { fill: true })}</span>`, 'Bizimkiler', t('Kemal: Sesli mesaj, 0:18', 'Kemal: Voice message, 0:18'), '13:58', true),
      one('zeynep', t('Antrenman 17:30 gibi biter', 'Practice ends around 17:30'), '13:41', true),
      one('mehmet', t('Sen: Kestaneyi unutma', 'You: Don’t forget the chestnuts'), '12:20'),
      one('can', t('Şarj aletim okulda kalmış', 'I left my charger at school'), t('Dün', 'Yesterday')),
      one('nermin', t('Sen: Akşam ararım', 'You: I’ll call tonight'), t('Pzt', 'Mon')),
      one('kemal'),
    ].join(k.hair(76)),
  });
};

const zeynep = (k, foot, { quiet = false } = {}) => {
  const { t } = k;
  return `${k.statusbar('14:05')}<div class="page">${talkBar(k, k.avatar('zeynep', { size: 36 }), 'Zeynep', t('Okul, 5 saattir', 'School, for 5 hr'), k.iconButton('phone'))}
    <div class="talk"${quiet ? ' style="opacity:.32"' : ''}>
      <p class="caption soft center">${t('Bugün', 'Today')}</p>
      ${said(k, null, '08:26', t('Geldim', 'I’m here'))}
      ${mine(t('08:31 · Okundu', '08:31 · Read'), t('Günaydın kuzum, iyi dersler', 'Good morning sweetheart, have a good day'))}
      ${said(k, null, '13:41', t('Bugün antrenman var', 'There’s practice today'), t('17:30 gibi biter', 'Ends around 17:30'))}
      ${mine(`<span style="color:var(--ink)">${k.icon('clock', { size: 14, style: 'vertical-align:-2px' })} ${t('İnternet gelince gider', 'Sends when you’re online')}</span>`, t('Seni kapıdan alırım', 'I’ll pick you up at the door'))}
    </div>${foot}</div>${k.gesture()}`;
};

const direct = (k) => zeynep(k, composer(k, { typed: k.t('Aç mısın', 'Are you hungry') }));

const record = (k) => {
  const { t } = k;
  return zeynep(k, `<div style="position:relative;height:104px;padding:12px 20px 0"><div style="display:flex;align-items:center;gap:16px;height:32px"><span class="heading num">0:07</span>${wave([6, 10, 14, 8, 18, 24, 16, 10, 20, 26, 22, 14, 9, 16, 21, 27, 18, 12, 8, 15, 23, 19, 11, 17, 25, 20, 13])}</div>
      <p class="caption soft" style="display:flex;align-items:center;gap:4px;margin:4px 0 0 -3px">${k.icon('caretLeft', { size: 16 })}${t('Vazgeçmek için kaydır', 'Slide to cancel')}</p>
      <span style="position:absolute;inset-inline-end:28px;bottom:124px;width:44px;height:44px;border-radius:50%;background:var(--card);box-shadow:0 6px 24px var(--shadow);display:grid;place-items:center">${k.icon('lockSimple', { size: 20 })}</span>
      <span style="position:absolute;inset-inline-end:8px;bottom:28px;width:84px;height:84px;border-radius:50%;background:var(--sun);color:var(--on-sun);display:grid;place-items:center">${k.icon('microphone', { fill: true, size: 32 })}</span></div>`, { quiet: true });
};

const inHand = (k) => {
  const { t } = k;
  return k.over(family.family.render(k), {
    body: `<div class="quote" style="margin-top:4px"><p class="caption soft num">Mehmet, 13:12</p><p class="body">${t('Tatlı benden', 'Dessert is on me')}</p></div>
      <div style="padding-top:12px">${k.row({ glyph: 'copy', title: t('Kopyala', 'Copy') })}${k.hair(60)}${k.row({ glyph: 'flag', title: t('Bildir', 'Report') })}</div>`,
  });
};

const REASONS = (t) => [t('Hakaret veya taciz', 'Insult or harassment'), t('Cinsel içerik', 'Sexual content'), t('Bir çocuğa zarar', 'Harm to a child'), t('Biri tehlikede', 'Somebody is in danger'), t('Başka bir şey', 'Something else')];
const report = (k) => {
  const { t } = k;
  return k.over(family.family.render(k), {
    title: t('Bu mesajda ne var?', 'What is wrong with this message?'), sub: t('Yalnızca bize gelir. Kimin gönderdiğini söylemeyiz.', 'It goes only to us. We never say who sent it.'),
    body: `<div style="padding-top:12px">${REASONS(t).map((r) => k.choice(r)).join('')}</div>`, actions: k.button(t('Bildir', 'Report'), { kind: 'off' }),
  });
};
const danger = (k) => {
  const { t } = k;
  return k.over(family.family.render(k), {
    title: t('Bunu hemen kimse okumaz', 'Nobody reads this right away'), sub: t('Biri şu an tehlikedeyse önce yardım çağır.', 'If somebody is in danger right now, call for help first.'),
    actions: `${k.button(t('112’yi ara', 'Call 112'), { kind: 'emergency', glyph: 'phone' })}${k.button(t('Yine de bildir', 'Report anyway'), { kind: 'outline' })}`,
  });
};
const block = (k) => {
  const { t } = k;
  const behind = `${k.statusbar('14:05')}<div class="page">${talkBar(k, k.avatar('kemal', { size: 36 }), 'Kemal', t('Evde, 2 saattir', 'At home for 2 hr'), k.iconButton('phone'))}</div>`;
  return k.over(behind, {
    title: t('Kemal sana yazamasın mı?', 'Stop Kemal from writing to you?'), sub: t('Özelden ikiniz de yazamazsınız. SOS, siren ve konum olduğu gibi kalır.', 'Neither of you can write here in private. SOS, siren and location stay as they are.'),
    actions: `${k.button(t('Engelle', 'Block'))}${k.button(t('Vazgeç', 'Cancel'), { kind: 'quiet' })}`,
  });
};

// Somebody of 13 to 17 opens the family talk for the first time.
const first = (k) => {
  const { t } = k;
  return `${k.statusbar('19:31')}<div class="page">${talkBar(k, '', 'Bizimkiler', '', k.stack(['ayse', 'mehmet', 'zeynep', 'nermin', 'kemal'], { size: 28 }))}
    <div class="talk" style="justify-content:center;align-items:center;text-align:center;gap:0">${k.picture('chat', 148)}<h2 class="title" style="padding-top:20px">${t('Hepimiz buradayız', 'We are all here')}</h2>
      <p class="body soft" style="padding-top:8px;text-wrap:balance">${t('Aile dışından kimseye adresini ya da fotoğrafını gönderme. Rahatsız eden mesaja basılı tut, bize bildir.', 'Never send your address or photos to anyone outside the family. Hold a message that upsets you to report it to us.')}</p></div>
    ${composer(k, { quick: true })}</div>${k.gesture()}`;
};

export default {
  list: { looks: ['tr', 'dark'], render: list },
  direct: { looks: ['tr', 'dark'], render: direct },
  record: { render: record },
  message: { render: inHand },
  report: { render: report },
  'report-danger': { render: danger },
  block: { render: block },
  first: { render: first },
};
