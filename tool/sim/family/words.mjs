// Words as people type them: in any case, with or without Turkish letters, by name or by what somebody is to the others.

/** `Ayşe`, `AYSE` and `ayse` are the same. */
export const fold = (text) => (
  text.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i').trim()
);

/** What the members of the family are called, the name first. */
const CALLED = {
  ayse: ['ayse', 'anne', 'annem', 'annecim', 'annecigim'],
  mehmet: ['mehmet', 'baba', 'babam', 'babacim', 'babacigim'],
  zeynep: ['zeynep', 'zeyno', 'abla'],
  can: ['can'],
  nermin: ['nermin', 'anneanne', 'anneannem', 'anneannecim'],
  kemal: ['kemal', 'dede', 'dedem', 'dedecim'],
};

/** Whom one word means, or undefined. */
export const whoIs = (word) => Object.keys(CALLED).find((key) => CALLED[key].includes(fold(word)));

/** Everybody a sentence speaks to by name. */
export const spokenTo = (text) => {
  const words = fold(text).split(/[^a-z0-9]+/);
  return Object.keys(CALLED).filter((key) => CALLED[key].some((name) => words.includes(name)));
};

/** Places by any word somebody might use. A place that depends on who goes there is a function of the person. */
const SPOTS = {
  ev: (who) => (who === 'nermin' || who === 'kemal' ? 'kuzguncuk' : 'home'),
  okul: (who) => (who === 'can' ? 'primary' : 'school'),
  is: (who) => (who === 'mehmet' ? 'work' : 'office'),
  carsi: (who) => (who === 'nermin' || who === 'kemal' ? 'bazaar' : 'market'),
};
const MEANT = {
  ev: ['ev', 'eve', 'home', 'moda'],
  okul: ['okul', 'okula', 'school', 'lise', 'ortaokul'],
  is: ['iş', 'işe', 'work', 'ofis', 'office'],
  carsi: ['çarşı', 'çarşıya', 'market', 'pazar'],
  kuzguncuk: ['kuzguncuk', 'anneanne', 'anneannem', 'dede', 'grandparents'],
  park: ['park', 'yoğurtçu'],
  court: ['salon', 'spor', 'court', 'gym', 'kalamış'],
  library: ['kütüphane', 'library'],
  shore: ['sahil', 'shore', 'sea'],
  bahariye: ['bahariye', 'sinema', 'cinema', 'kafe', 'cafe', 'dişçi', 'dentist'],
  kadikoy: ['kadıköy', 'iskele', 'vapur', 'ferry', 'pier'],
  karakoy: ['karaköy'],
  uskudar: ['üsküdar'],
  tea: ['çay', 'tea', 'paşalimanı'],
  grove: ['koru', 'grove'],
  doctor: ['doktor', 'doctor'],
};

/** Every place one can go to, by the word that stands for it in the help. */
export const PLACE_WORDS = Object.values(MEANT).map(([word]) => word);

/** The spot somebody means with a word, or undefined. */
export function spotOf(word, who) {
  const place = Object.keys(MEANT).find((one) => MEANT[one].some((name) => fold(name) === fold(word)));
  return SPOTS[place]?.(who) ?? place;
}
