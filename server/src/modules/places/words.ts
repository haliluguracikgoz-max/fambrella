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

/** Home, school or work under the name we gave it. Only then a place can stand in the middle of a sentence. */
export function ourKind(
  ctx: Ctx,
  { name, kind }: { name: string | null; kind: PlaceKind },
): Exclude<PlaceKind, 'other'> | null {
  if (kind === 'other') return null;
  return LANGS.some((lang) => ctx.t(lang, SENTENCES[kind].standard) === name) ? kind : null;
}

/**
 * "Zeynep okula vardı". A name the family gave never meets a suffix: "Zeynep vardı", and below "Spor salonu". `words`
 * say where it is when there is no name.
 */
export function turnWords(
  ctx: Ctx,
  { displayName: name }: Pick<Member, 'displayName'>,
  place: { name: string | null; kind: PlaceKind; words?: Words },
  { kind, at }: { kind: 'arrive' | 'leave'; at: Date },
): { title: Words; body: Words } {
  const time: Text['params'] = {
    time: at < plus(ctx.clock.now(), '-12h') ? { dateTime: at } : { time: at },
  };
  const ours = ourKind(ctx, place);
  if (ours) {
    return {
      title: { key: SENTENCES[ours][kind], params: { name } },
      body: { key: 'places.at', params: time },
    };
  }
  const where = place.words ?? place.name;
  return {
    title: { key: kind === 'arrive' ? 'places.arrived' : 'places.left', params: { name } },
    body: where
      ? { key: 'places.placeAt', params: { place: where, ...time } }
      : { key: 'places.at', params: time },
  };
}
