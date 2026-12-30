import type { Member } from '../../core/access.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Notification, Words } from '../../core/notify.ts';
import { ms } from '../../core/time.ts';
import { turnWords } from '../places/words.ts';
import type { Running } from './trips.ts';

/** What the followers hear about a trip. All of it is one notification that changes. */
export type News = 'started' | 'changed' | 'arrived' | 'ended' | 'expired';

const LOUD: Record<News, Partial<Notification>> = {
  started: { priority: 'normal' },
  // Not in the list and without a sound: the notification that is there says something newer.
  changed: { priority: 'low', listed: false },
  arrived: { priority: 'normal', sound: 'arrive' },
  ended: { priority: 'low' },
  expired: { priority: 'normal' },
};
/** Longer than any trip. */
const TTL = '15h';

const tagOf = (trip: Running) => `trip:${trip.id}`;

export async function tellFollowers(ctx: Ctx, traveller: Member, trip: Running, news: News): Promise<void> {
  const isNew = news !== 'changed';
  await ctx.notify({
    ...LOUD[news],
    type: 'trip.news',
    familyId: trip.familyId,
    to: trip.followerIds,
    about: traveller.id,
    channel: 'arrivals',
    ...followersRead(ctx, traveller, trip, news),
    tag: tagOf(trip),
    link: `/trips/${trip.id}`,
    data: { tripId: trip.id, memberId: traveller.id },
    ttl: TTL,
    pref: 'arrivals',
    ...(isNew && { once: `trip:${trip.id}:${news}` }),
  });
}

function followersRead(
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  news: News,
): { title: Words; body: Words } {
  const { destName: place, destKind: kind, status, endedAt, heardAt } = trip;
  const name = traveller.displayName;
  const lastHeard: Text | null = heardAt && {
    key: 'trips.lastPosition',
    params: { time: { time: heardAt } },
  };
  if (news === 'arrived') {
    return turnWords(
      ctx,
      traveller,
      { name: place, kind },
      { kind: 'arrive', at: endedAt ?? ctx.clock.now() },
    );
  }
  if (news === 'ended') return { title: { key: 'trips.ended', params: { name } }, body: place };
  if (news === 'expired') {
    return {
      title: { key: 'trips.expired', params: { name } },
      body: lastHeard ? { key: 'trips.andThen', params: { first: place, second: lastHeard } } : place,
    };
  }
  const title: Words = { key: status === 'late' ? 'trips.late' : 'trips.started', params: { name } };
  if (trip.isSilent) {
    const silent: Text = lastHeard ?? { key: 'trips.noPosition' };
    return { title, body: { key: 'trips.silent', params: { last: silent } } };
  }
  return { title, body: whereTo(trip) };
}

/** "Okul, yaklaşık 14:35" */
function whereTo({ destName: place, etaAt, dueAt }: Running): Words {
  if (etaAt) return { key: 'trips.around', params: { place, time: { time: rounded(etaAt) } } };
  if (dueAt) return { key: 'trips.due', params: { place, time: { time: dueAt } } };
  return place;
}

/** Nobody knows it to the minute. */
const rounded = (at: Date) => new Date(Math.round(at.getTime() / ms('5m')) * ms('5m'));

/** The traveller sees all the time who follows, and can end it from there. */
export async function showTraveller(ctx: Ctx, traveller: Member, trip: Running): Promise<void> {
  await tellTheTraveller(ctx, traveller, trip, {
    title: { key: 'trips.own', params: { place: trip.destName } },
    body: { key: 'trips.followedBy', params: { names: await namesOf(ctx, traveller, trip) } },
    ongoing: true,
    listed: false,
    buttons: [{ id: 'end', label: { key: 'trips.end' }, action: 'trip.end', payload: { tripId: trip.id } }],
  });
}

export async function tellTraveller(
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  news: 'arrived' | 'expired' | 'nobody',
): Promise<void> {
  const names = await namesOf(ctx, traveller, trip);
  const read = {
    arrived: {
      title: { key: 'trips.ownArrived' },
      body: { key: 'trips.ownArrivedTold', params: { names } },
      listed: false,
    },
    expired: {
      title: { key: 'trips.ownExpired' },
      body: { key: 'trips.ownExpiredTold', params: { names } },
      priority: 'normal',
    },
    nobody: { title: { key: 'trips.ownNobody' }, body: { key: 'trips.ownNobodyLeft' } },
  } as const;
  await tellTheTraveller(ctx, traveller, trip, read[news]);
}

export const clearTraveller = (ctx: Ctx, traveller: Member, trip: Running): Promise<void> =>
  ctx.link.withdraw([traveller.id], tagOf(trip));

/** The traveller is no longer in the family, which is news enough. */
export const clearFollowers = (ctx: Ctx, trip: Running): Promise<void> =>
  ctx.link.withdraw(trip.followerIds, tagOf(trip));

const tellTheTraveller = (
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  what: Pick<Notification, 'title' | 'body'> &
    Partial<Pick<Notification, 'ongoing' | 'listed' | 'buttons' | 'priority'>>,
): Promise<void> =>
  ctx.notify({
    type: 'trip.own',
    familyId: trip.familyId,
    to: [traveller.id],
    priority: 'low',
    channel: 'arrivals',
    tag: tagOf(trip),
    link: `/trips/${trip.id}`,
    data: { tripId: trip.id },
    ttl: TTL,
    ...what,
  });

/** "Ayşe ve Mehmet" */
async function namesOf(ctx: Ctx, reader: Member, { familyId, followerIds }: Running): Promise<string> {
  const family = await ctx.access.family(familyId);
  const names = family
    .filter((member) => followerIds.includes(member.id))
    .map((member) => member.displayName);
  return new Intl.ListFormat(reader.lang).format(names);
}
