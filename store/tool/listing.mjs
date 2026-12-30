// The texts of the Google Play listing: checks them and puts them together.
//
//   node store/tool/listing.mjs check [<language> ...]
//   node store/tool/listing.mjs build [--with=health,watch] [--sms=off] [--out=<folder>]
//
// `full-description.txt` is the text of the first version: with the subscription, without health
// features (FB_HEALTH=false) and without the watch app, which is submitted after the phone app.
//   --with=health   puts in health.txt, for a build with FB_HEALTH=true
//   --with=watch    puts in watch.txt, together with the submission of the watch app
//   --sms=off       exchanges the line about SMS, for a build with FB_SEND_SMS=false
//
// `location-disclosure.txt` is the sentence the app, the website and the store must say word for
// word, `pictures.json` holds the headline and the alternative text of the eight screenshots and
// the words that are seen in them. `products.json` holds name, benefits and description of what is
// sold, see console/subscription.md. `whats-new.txt` is what a release brings; `build` puts all languages into one file, in the
// form the console takes.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STORE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MASTER = 'en-US';
const LANGUAGES = ['tr-TR', 'en-US', 'fr-FR', 'de-DE', 'es-ES', 'pt-BR', 'ar'];
const EXTRA = ['health', 'watch'];
const LONG = ['full-description', ...EXTRA, 'whats-new'];
const FILES = ['title', 'short-description', 'sms-off', 'location-disclosure', ...LONG];
const PICTURES = ['map', 'sos', 'coming', 'sharing', 'question', 'place', 'chat', 'simple'];

// title, short and full description: https://support.google.com/googleplay/android-developer/answer/9859152
// alternative text of a picture: https://support.google.com/googleplay/android-developer/answer/9866151
// name and benefits of a subscription, at most four: https://support.google.com/googleplay/android-developer/answer/140504
// title and description of what is bought once: https://support.google.com/googleplay/android-developer/answer/1153481
// what is new: https://support.google.com/googleplay/android-developer/answer/9859348
// The headline is our own limit: two lines in the upper fifth of a picture.
const LIMIT = { title: 30, short: 80, full: 4000, product: 55, benefit: 40, sold: 200, news: 500, headline: 42, alt: 140 };

// Words that must not stand in a text.
//   promo   title, short description, headlines: Google wants no advertising words and no call to install
//   never   everywhere: no boasting, no promise to rescue, nothing that sounds like watching in secret
//   health  everywhere but health.txt: the first version declares that it has no health features
const WORDS = {
  'tr-TR': {
    promo: /ücretsiz|bedava|yeni(?!len)|indirim|kampanya|hemen indir|yükle/i,
    never: /(^|\s)en iyi|bir numara|ödül|garanti|casus|takip|gizlice|gözetle|dinle|(^|\s)izle|hayat kurtar/i,
    health: /ilaç|ilac|sağlı|doktor|ruh hali|hasta|tıbbi|alerji|(^|[^a-zçğıöşü])(doz|kan)([^a-zçğıöşü]|$)/im,
  },
  'en-US': {
    promo: /\b(free|new|top|sale|discount|download|install)\b/i,
    never: /\b(best|award\w*|guarantee\w*|spy\w*|stalk\w*|track\w*|monitor\w*|surveil\w*|secret\w*|rescue\w*|saves? (a )?li(fe|ves))\b|#1/i,
    health: /medic|health|doctor|\bmood|patient|\bdos(e|es)\b|\bblood|\bpills?\b|allerg/i,
  },
  'fr-FR': {
    promo: /gratuit|nouveau|\bnouvelle|promo|solde|télécharge|installe/i,
    never: /meilleur|garanti|espion|surveill|traqu|pister|filature|sauve(r|z)? (la|des|une) vie/i,
    health: /médic|médec|santé|humeur|patient|\bsang|allerg/i,
  },
  'de-DE': {
    promo: /kostenlos|gratis|\bneu(e[mnrs]?)?\b|rabatt|angebot|herunterlad|installier/i,
    never: /\bbeste[mnrs]?\b|nummer eins|testsieger|garantie|spion|überwach|heimlich|bespitzel|track|verfolg|beobacht|ortung|rettet leben|leben rette/i,
    health: /medika|medizin|gesundheit|\barzt|ärzt|\bstimmung|patient|\bblut|\bdosis|einnahme|tablette|notfallpass|allergi|krank/i,
  },
  'es-ES': {
    promo: /gratis|gratuit|\bnuev[oa]|oferta|descuento|descarga|instala/i,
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
const products = (language) => JSON.parse(readFileSync(join(STORE, 'listing', language, 'products.json'), 'utf8'));

/** What the app itself says in this language: `authTrial` stands in auth_tr.arb. */
function app(language, file, key) {
  const path = join(STORE, '..', 'app', 'l10n', `${file}_${language.slice(0, 2)}.arb`);
  return JSON.parse(readFileSync(path, 'utf8'))[key];
}

/** The full description with the chosen sections, which stand before the one about the price. */
function compose(language, { extra = [], sms = true } = {}) {
  const blocks = text(language, 'full-description').split('\n\n');
  const at = blocks.findIndex((block) => block.startsWith(`${app(language, 'auth', 'authTrial')}\n`));
  const chosen = EXTRA.filter((name) => extra.includes(name)).map((name) => text(language, name));
  blocks.splice(at, 0, ...chosen);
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
    const missing = [...FILES.map((name) => `${name}.txt`), 'pictures.json', 'products.json'].filter((file) => !existsSync(join(STORE, 'listing', language, file)));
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
    }

    for (const [name, value] of [['title', title], ['short-description', short]]) {
      if (value.match(words.promo)) say(name, `uses the advertising word “${value.match(words.promo)[0].trim()}”`);
    }
    limit('title', title, LIMIT.title);
    limit('short-description', short, LIMIT.short);
    limit('whats-new', text(language, 'whats-new'), LIMIT.news);

    // The page that sells and the purchase window of Google have to call the same thing the same name.
    const { yearly, year } = products(language);
    if (yearly.name !== app(language, 'licence', 'licenceYearly')) say('products.json', `the app calls the subscription “${app(language, 'licence', 'licenceYearly')}”`);
    if (!year.title.startsWith(app(language, 'licence', 'licenceOnce'))) say('products.json', `the app calls the single year “${app(language, 'licence', 'licenceOnce')}”`);
    if (yearly.benefits.length > 4) say('products.json', `has ${yearly.benefits.length} benefits, at most 4`);
    limit('products.json', yearly.name, LIMIT.product);
    limit('products.json', year.title, LIMIT.product);
    limit('products.json', year.description, LIMIT.sold);
    yearly.benefits.forEach((benefit) => limit('products.json', benefit, LIMIT.benefit));
    for (const value of [yearly.name, ...yearly.benefits, year.title, year.description]) {
      typography(language, value).forEach((what) => say(`products.json, “${value}”`, what));
      const word = value.match(words.promo) ?? value.match(words.never) ?? value.match(words.health);
      if (word) say('products.json', `uses “${word[0].trim()}”`);
    }
    if (!title.startsWith('Fambrella')) say('title', 'does not start with the name');

    const lines = full.split('\n');
    // Nobody may learn only after the installation that the app has to be paid for.
    const offer = app(language, 'auth', 'authTrial');
    if (lines.filter((line) => line === offer).length !== 1) say('full-description', `needs a section with the heading “${offer}”, as the app says it`);
    if (!/\b7\b/.test(lines[0])) say('full-description', 'does not say in the first paragraph that the app is free for 7 days only');
    if (lines.filter((line) => line.includes('SMS')).length !== 1) say('full-description', 'must have exactly one line with “SMS”');
    if (!lines.includes(text(language, 'location-disclosure'))) say('full-description', 'lacks the sentence of location-disclosure.txt, word for word');
    for (const needed of ['support@fambrella.online', 'www.fambrella.online']) {
      if (!full.includes(needed)) say('full-description', `lacks ${needed}`);
    }
    if (shape(language) !== shape(MASTER)) say('full-description', `has ${shape(language)} lines per section, ${MASTER} has ${shape(MASTER)}`);
    const longest = (extra) => Math.max(...[true, false].map((sms) => compose(language, { extra, sms }).length));
    for (const extra of [[], ['watch']]) {
      if (longest(extra) > LIMIT.full) say('full-description', `${longest(extra)} characters ${extra.length ? 'with the watch' : ''}, at most ${LIMIT.full}`);
    }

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
    const { people, place, chat } = shown.sample;
    if (people.length !== 6 || chat.length !== 5 || !place) say('pictures.json', 'sample needs six people, a place and five messages');
    [place, ...people, ...chat].forEach((value) => {
      typography(language, value).forEach((what) => say(`sample “${value}”`, what));
      if (value.match(words.health)) say(`sample “${value}”`, 'speaks of health');
    });
    rows.push({ language, title: title.length, short: short.length, 'first version': full.length, 'with watch': longest(['watch']), 'with health': longest(['health']) });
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
  const sms = options.sms !== 'off';
  const out = resolve(options.out ?? join(STORE, 'out'));
  for (const language of LANGUAGES) {
    const folder = join(out, language);
    const full = compose(language, { extra, sms });
    if (full.length > LIMIT.full) throw new Error(`${language}: ${full.length} characters, at most ${LIMIT.full}`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'title.txt'), text(language, 'title'));
    writeFileSync(join(folder, 'short-description.txt'), text(language, 'short-description'));
    writeFileSync(join(folder, 'full-description.txt'), full);
    const { yearly, year } = products(language);
    const sold = ['fambrella_yearly, name', yearly.name, '', 'fambrella_yearly, benefits', ...yearly.benefits];
    sold.push('', 'fambrella_year, name', year.title, '', 'fambrella_year, description', year.description);
    writeFileSync(join(folder, 'products.txt'), sold.join('\n'));
  }
  const news = LANGUAGES.map((language) => `<${language}>\n${text(language, 'whats-new')}\n</${language}>`);
  writeFileSync(join(out, 'whats-new.txt'), news.join('\n'));
  console.log(`${LANGUAGES.length} languages in ${out}: health ${extra.includes('health') ? 'yes' : 'no'}, watch ${extra.includes('watch') ? 'yes' : 'no'}, SMS ${sms ? 'sent by the app' : 'sent by hand'}.`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'check') check(rest.length ? rest : LANGUAGES);
else if (command === 'build') build(Object.fromEntries(rest.map((argument) => argument.replace(/^--/, '').split('='))));
else {
  console.error('node store/tool/listing.mjs check [<language> ...] | build [--with=health,watch] [--sms=off] [--out=<folder>]');
  process.exit(2);
}
