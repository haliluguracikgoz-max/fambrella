// The texts of the Google Play listing: checks them and puts them together.
//
//   node store/tool/listing.mjs check [<language> ...]
//   node store/tool/listing.mjs build [--with=health,watch] [--plus=off] [--sms=off] [--out=<folder>]
//
// `full-description.txt` is the text of the first version: with the paid plan, without health
// features (FB_HEALTH=false) and without the watch app, which is submitted after the phone app.
//   --with=health   puts in health.txt, for a build with FB_HEALTH=true
//   --with=watch    puts in watch.txt, together with the submission of the watch app
//   --plus=off      takes the section about the plan out, for a build with FB_PLUS=false
//   --sms=off       exchanges the line about SMS, for a build with FB_SEND_SMS=false
//
// `location-disclosure.txt` is the sentence the app, the website and the store must say word for
// word, `pictures.json` holds the headline and the alternative text of the eight screenshots and
// the words that are seen in them. `plus-benefits.txt` belongs to the subscription, one benefit in
// a line. `whats-new.txt` is what a release brings; `build` puts all languages into one file, in the
// form the console takes.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STORE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MASTER = 'en-US';
const LANGUAGES = ['tr-TR', 'en-US', 'fr-FR', 'de-DE', 'es-ES', 'pt-BR', 'ar'];
const EXTRA = ['health', 'watch'];
const LONG = ['full-description', ...EXTRA, 'plus-benefits', 'whats-new'];
const FILES = ['title', 'short-description', 'sms-off', 'location-disclosure', ...LONG];
const PLUS = 'Fambrella Plus';
const PICTURES = ['map', 'sos', 'coming', 'sharing', 'question', 'timer', 'chat', 'simple'];

// title, short and full description: https://support.google.com/googleplay/android-developer/answer/9859152
// alternative text of a picture: https://support.google.com/googleplay/android-developer/answer/9866151
// a benefit of a subscription, at most four: https://support.google.com/googleplay/android-developer/answer/140504
// what is new: https://support.google.com/googleplay/android-developer/answer/9859348
// The headline is our own limit: two lines in the upper fifth of a picture.
const LIMIT = { title: 30, short: 80, full: 4000, benefit: 40, news: 500, headline: 42, alt: 140 };

// Words that must not stand in a text.
//   promo   title, short description, headlines: Google wants no advertising words and no call to install
//   never   everywhere: no boasting, no promise to rescue, nothing that sounds like watching in secret
//   health  everywhere but health.txt: the first version declares that it has no health features
const WORDS = {
  'tr-TR': {
    promo: /ücretsiz|bedava|yeni|indirim|kampanya|hemen indir|yükle/i,
    never: /(^|\s)en iyi|bir numara|ödül|garanti|casus|takip|gizlice|gözetle|dinle|(^|\s)izle|hayat kurtar/i,
    health: /ilaç|ilac|sağlı|doktor|ruh hali|hasta|tıbbi|alerji|(^|[^a-zçğıöşü])(doz|kan)([^a-zçğıöşü]|$)/im,
  },
  'en-US': {
    promo: /\b(free|new|top|sale|discount|download|install)\b/i,
    never: /\b(best|award\w*|guarantee\w*|spy\w*|stalk\w*|track\w*|monitor\w*|surveil\w*|secret\w*|rescue\w*|saves? (a )?li(fe|ves))\b|#1/i,
    health: /medic|health|doctor|\bmood|patient|\bdos(e|es)\b|\bblood|\bpills?\b|allerg/i,
  },
  'fr-FR': {
    promo: /gratuit|nouveau|nouvelle|promo|solde|télécharge|installe/i,
    never: /meilleur|garanti|espion|surveill|traqu|pister|filature|sauve(r|z)? (la|des|une) vie/i,
    health: /médic|médec|santé|humeur|patient|\bsang|allerg/i,
  },
  'de-DE': {
    promo: /kostenlos|gratis|\bneu(e[mnrs]?)?\b|rabatt|angebot|herunterlad|installier/i,
    never: /\bbeste[mnrs]?\b|nummer eins|testsieger|garantie|spion|überwach|heimlich|bespitzel|track|verfolg|beobacht|ortung|rettet leben|leben rette/i,
    health: /medika|medizin|gesundheit|\barzt|ärzt|\bstimmung|patient|\bblut|\bdosis|einnahme|tablette|notfallpass|allergi|krank/i,
  },
  'es-ES': {
    promo: /gratis|gratuit|nuev[oa]|oferta|descuento|descarga|instala/i,
    never: /(el|la|los|las) mejor|garantiza|espía|espiar|vigil|rastre|a escondidas|salvar? vidas/i,
    health: /medic|médic|salud|ánimo|paciente|sangre|\bdosis|alergi/i,
  },
  'pt-BR': {
    promo: /grátis|gratuit|\bnov[oa]|promoção|desconto|\bbaixe|instale/i,
    never: /\b(o|a|os|as) melhor|garantia|espião|espion|vigi|rastre|às escondidas|salvar? vidas/i,
    health: /remédio|medic|médic|saúde|humor|paciente|sangue|\bdose|alergi/i,
  },
  ar: {
    promo: /مجان|جديد|خصم|عرض خاص|حمّل|حمل الآن|ثبّت/,
    never: /الأفضل|أفضل تطبيق|جائزة|نضمن|تجسس|تجسّس|مراقبة|يراقب|تتبع|تتبّع|سرًا|سرّا|ينقذ/,
    health: /دواء|أدوية|الصحة|الصحية|طبيب|طبية|المزاج|مريض|فصيلة|جرعة|حساسية/,
  },
};

const read = (language, name) => readFileSync(join(STORE, 'listing', language, `${name}.txt`), 'utf8');
const text = (language, name) => read(language, name).replace(/\n$/, '');
const pictures = (language) => JSON.parse(readFileSync(join(STORE, 'listing', language, 'pictures.json'), 'utf8'));
const isPlus = (block) => block.startsWith(`${PLUS}\n`);

/** The full description with the chosen sections, which stand before the one about the plan. */
function compose(language, { extra = [], plus = true, sms = true } = {}) {
  const blocks = text(language, 'full-description').split('\n\n');
  const at = blocks.findIndex(isPlus);
  const chosen = EXTRA.filter((name) => extra.includes(name)).map((name) => text(language, name));
  blocks.splice(at, plus ? 0 : 1, ...chosen);
  const lines = blocks.join('\n\n').split('\n');
  if (!sms) lines[lines.findIndex((line) => line.includes('SMS'))] = text(language, 'sms-off');
  return lines.join('\n');
}

/** What is wrong with the characters of a text, in any language. */
function typography(language, value) {
  const found = [];
  if (/["']|\.\.\./.test(value)) found.push('has straight quotation marks or three single dots');
  if (/ {2}|\t/.test(value)) found.push('has two spaces in a row or a tab');
  if (/^ | $/m.test(value)) found.push('has a line that starts or ends with a space');
  if (/\p{Extended_Pictographic}/u.test(value)) found.push('has an emoji');
  if (language === 'fr-FR' && /[^\u00A0\u202F][?!:;»]|«[^\u00A0\u202F]/.test(value)) {
    found.push('needs a no-break space before ? ! : ; and inside « »');
  }
  return found;
}

function check(languages) {
  const problems = [];
  const shape = (language) => text(language, 'full-description').split('\n\n').map((b) => b.split('\n').length).join('+');
  const rows = [];
  const plan = readFileSync(join(STORE, 'screenshots', 'plan.md'), 'utf8');

  for (const language of languages) {
    const say = (where, what) => problems.push(`${language}, ${where}: ${what}`);
    const missing = [...FILES.map((name) => `${name}.txt`), 'pictures.json'].filter((file) => !existsSync(join(STORE, 'listing', language, file)));
    if (missing.length) {
      say('files', `missing ${missing.join(', ')}`);
      continue;
    }
    const words = WORDS[language];
    const limit = (where, value, most) => value.length > most && say(where, `${value.length} characters, at most ${most}`);
    const title = text(language, 'title');
    const short = text(language, 'short-description');
    const full = text(language, 'full-description');

    for (const name of FILES) {
      const raw = read(language, name);
      const value = text(language, name);
      if (raw.includes('\r')) say(name, 'has Windows line ends');
      if (!raw.endsWith('\n') || raw.endsWith('\n\n')) say(name, 'must end with exactly one line end');
      typography(language, value).forEach((what) => say(name, what));
      if (!LONG.includes(name) && value.includes('\n')) say(name, 'has more than one line');
      if (value.match(words.never)) say(name, `uses “${value.match(words.never)[0].trim()}”`);
      if (name !== 'health' && value.match(words.health)) say(name, `speaks of health: “${value.match(words.health)[0].trim()}”`);
      if ((name === 'watch') !== value.includes('Wear OS')) say(name, 'Wear OS is named in watch.txt and nowhere else');
      if (name !== 'full-description' && value.includes(PLUS)) say(name, `names ${PLUS}, which has its own section`);
    }

    for (const [name, value] of [['title', title], ['short-description', short], ['plus-benefits', text(language, 'plus-benefits')]]) {
      if (value.match(words.promo)) say(name, `uses the advertising word “${value.match(words.promo)[0].trim()}”`);
    }
    limit('title', title, LIMIT.title);
    limit('short-description', short, LIMIT.short);
    limit('whats-new', text(language, 'whats-new'), LIMIT.news);
    const benefits = text(language, 'plus-benefits').split('\n');
    if (benefits.length > 4) say('plus-benefits', `has ${benefits.length} lines, at most 4`);
    benefits.forEach((benefit) => limit('plus-benefits', benefit, LIMIT.benefit));
    if (!title.startsWith('Fambrella')) say('title', 'does not start with the name');

    const lines = full.split('\n');
    const plusBlocks = full.split('\n\n').filter((block) => block.includes(PLUS));
    if (plusBlocks.length !== 1 || !isPlus(plusBlocks[0])) say('full-description', `must name ${PLUS} in one section only, with it as the heading`);
    if (lines.filter((line) => line.includes('SMS')).length !== 1) say('full-description', 'must have exactly one line with “SMS”');
    if (!lines.includes(text(language, 'location-disclosure'))) say('full-description', 'lacks the sentence of location-disclosure.txt, word for word');
    for (const needed of ['support@fambrella.online', 'www.fambrella.online']) {
      if (!full.includes(needed)) say('full-description', `lacks ${needed}`);
    }
    if (shape(language) !== shape(MASTER)) say('full-description', `has ${shape(language)} lines per section, ${MASTER} has ${shape(MASTER)}`);
    const longest = Math.max(...[true, false].map((sms) => compose(language, { extra: EXTRA, sms }).length));
    if (longest > LIMIT.full) say('full-description', `${longest} characters with all sections, at most ${LIMIT.full}`);

    const shown = pictures(language);
    for (const kind of ['headline', 'alt']) {
      const keys = Object.keys(shown[kind]).join();
      if (keys !== PICTURES.join()) say('pictures.json', `${kind} has ${keys} instead of ${PICTURES}`);
      for (const [picture, value] of Object.entries(shown[kind])) {
        const where = `${kind} of picture “${picture}”`;
        if (kind === 'headline' && !plan.includes(`| ${value.replace('\n', '<br>')} |`)) say(where, 'is not the one in screenshots/plan.md');
        limit(where, value, LIMIT[kind]);
        if (value.split('\n').length > (kind === 'headline' ? 2 : 1)) say(where, 'has too many line breaks');
        typography(language, value).forEach((what) => say(where, what));
        const word = value.match(words.never) ?? value.match(words.promo) ?? value.match(words.health);
        if (word) say(where, `uses “${word[0].trim()}”`);
      }
    }
    const { people, place, timer, chat } = shown.sample;
    if (people.length !== 6 || chat.length !== 5 || !place || !timer) say('pictures.json', 'sample needs six people, a place, a timer and five messages');
    [place, timer, ...people, ...chat].forEach((value) => {
      typography(language, value).forEach((what) => say(`sample “${value}”`, what));
      if (value.match(words.health)) say(`sample “${value}”`, 'speaks of health');
    });
    rows.push({ language, title: title.length, short: short.length, 'first version': full.length, 'with all sections': longest });
  }

  console.table(rows);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(`${languages.join(', ')}: everything is there and within the limits.`);
}

function build(options) {
  const extra = (options.with ?? '').split(',').filter(Boolean);
  const unknown = extra.filter((name) => !EXTRA.includes(name));
  if (unknown.length) throw new Error(`Unknown section ${unknown.join(', ')}. There are: ${EXTRA.join(', ')}`);
  const plus = options.plus !== 'off';
  const sms = options.sms !== 'off';
  const out = resolve(options.out ?? join(STORE, 'out'));
  for (const language of LANGUAGES) {
    const folder = join(out, language);
    const full = compose(language, { extra, plus, sms });
    if (full.length > LIMIT.full) throw new Error(`${language}: ${full.length} characters, at most ${LIMIT.full}`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'title.txt'), text(language, 'title'));
    writeFileSync(join(folder, 'short-description.txt'), text(language, 'short-description'));
    writeFileSync(join(folder, 'full-description.txt'), full);
    if (plus) writeFileSync(join(folder, 'plus-benefits.txt'), text(language, 'plus-benefits'));
  }
  const news = LANGUAGES.map((language) => `<${language}>\n${text(language, 'whats-new')}\n</${language}>`);
  writeFileSync(join(out, 'whats-new.txt'), news.join('\n'));
  console.log(`${LANGUAGES.length} languages in ${out}: health ${extra.includes('health') ? 'yes' : 'no'}, watch ${extra.includes('watch') ? 'yes' : 'no'}, plan ${plus ? 'yes' : 'no'}, SMS ${sms ? 'sent by the app' : 'sent by hand'}.`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'check') check(rest.length ? rest : LANGUAGES);
else if (command === 'build') build(Object.fromEntries(rest.map((argument) => argument.replace(/^--/, '').split('='))));
else {
  console.error('node store/tool/listing.mjs check [<language> ...] | build [--with=health,watch] [--plus=off] [--sms=off] [--out=<folder>]');
  process.exit(2);
}
