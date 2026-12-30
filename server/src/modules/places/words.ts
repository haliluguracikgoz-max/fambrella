import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import { LANGS, type Text } from '../../core/i18n.ts';
import type { Words } from '../../core/notify.ts';
import { plus } from '../../core/time.ts';
import type { PlaceKind } from '../../db/schema/index.ts';

const SENTENCES = {
  home: { arrive: 'places.arrivedHome', leave: 'places.leftHome', standard: 'places.home' },
  school: { arrive: 'places.arrivedSchool', leave: 'places.leftSchool', standard: 'places.school' },
  work: { arrive: 'places.arrivedWork', leave: 'places.leftWork', standard: 'places.work' },
} as const;

/** "Zeynep okula vardı". A name the family gave never meets a suffix: "Zeynep vardı", and below "Spor salonu". */
export function turnWords(
  ctx: Ctx,
  { displayName: name }: Pick<Member, 'displayName'>,
  place: { name: string; kind: PlaceKind },
  { kind, at }: { kind: 'arrive' | 'leave'; at: Date },
): { title: Words; body: Words } {
  const time: Text['params'] = {
    time: at < plus(ctx.clock.now(), '-12h') ? { dateTime: at } : { time: at },
  };
  const sentence = place.kind === 'other' ? null : SENTENCES[place.kind];
  if (sentence && LANGS.some((lang) => ctx.t(lang, sentence.standard) === place.name)) {
    return { title: { key: sentence[kind], params: { name } }, body: { key: 'places.at', params: time } };
  }
  return {
    title: { key: kind === 'arrive' ? 'places.arrived' : 'places.left', params: { name } },
    body: { key: 'places.placeAt', params: { place: place.name, ...time } },
  };
}
