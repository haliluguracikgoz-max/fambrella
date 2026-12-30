// Slice f-safety: questions, timer, protection.
import { css as emergency, panel } from '../lib/emergency.mjs';

export const css = emergency;

const question = (k) => `${k.statusbar('14:20', { colour: 'var(--on-sun)' })}${panel(k, 'sun', `${k.avatar('ayse', { size: 112 })}<h1 class="display" style="margin-top:28px">${k.t('İyi misin?', 'Are you OK?')}</h1><p class="heading num" style="margin-top:8px;font-weight:500">${k.t('Ayşe 5 dakikadır yanıt bekliyor', 'Ayşe has been waiting for 5 minutes')}</p>`)}
  <div class="answers">${k.button(k.t('İyiyim', 'I’m OK'), { kind: 'tall' })}${k.button(k.t('Yardım lazım', 'I need help'), { kind: 'emergency tall' })}</div>${k.gesture()}`;

const timerDue = (k) => `${k.statusbar('22:30', { colour: 'var(--on-sun)' })}${panel(k, 'sun', `<p class="heading" style="font-weight:500">${k.t('Süre doldu', 'Time is up')}</p><p class="hero" style="font-size:96px;line-height:104px;letter-spacing:-3px">1:42</p>
<h1 class="heading" style="margin-top:4px">${k.t('sonra Mehmet ve Nermin haber alacak', 'until Mehmet and Nermin are told')}</h1>
  <div style="display:flex;gap:16px;margin-top:24px">${k.avatar('mehmet', { size: 56 })}${k.avatar('nermin', { size: 56 })}</div>`)}
  <div class="answers">${k.button(k.t('İyiyim', 'I’m OK'), { kind: 'tall' })}${k.button(k.t('15 dakika daha', '15 more minutes'), { kind: 'outline tall' })}</div>${k.gesture()}`;

export default { question: { render: question }, 'timer-due': { render: timerDue } };
