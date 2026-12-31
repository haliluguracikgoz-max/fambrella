import type { Member } from '../../core/access.ts';
import type { Departure } from '../../core/accounts.ts';
import type { Ctx } from '../../core/ctx.ts';
import type { Text } from '../../core/i18n.ts';
import type { Notification, Words } from '../../core/notify.ts';
import { ms } from '../../core/time.ts';
import { ourKind, turnWords } from '../places/words.ts';
import { destinationName } from './seen.ts';
import { idsOf, knowing, onlyKnownOn, secretly, type Running } from './trips.ts';

/** What whoever follows hears about a trip. All of it is one notification that changes. */
export type News = 'started' | 'changed' | 'silent' | 'overdue' | 'answered' | 'arrived' | 'ended' | 'closed';

/** Not in the list and without a sound: the notification that is there says something newer. */
const QUIET = { priority: 'low', listed: false } as const;
/** The clock or the person says it and not the phone, so it reaches those as well who are left out of a silent SOS. */
const EVEN_FROZEN = { evenFrozen: true } as const;
const HOW: Record<News, Partial<Notification>> = {
  started: { priority: 'normal' },
  changed: QUIET,
  silent: { ...QUIET, ...EVEN_FROZEN },
  overdue: { ...QUIET, ...EVEN_FROZEN },
  answered: { ...QUIET, ...EVEN_FROZEN },
  arrived: { priority: 'normal', sound: 'arrive' },
  ended: { priority: 'low' },
  closed: { priority: 'normal', ...EVEN_FROZEN },
};
/** Longer than any trip. */
const TTL = '15h';
/** More names than this are a number. */
const FEW = 3;

const tagOf = (trip: Running) => `trip:${trip.id}`;

export async function tellFollowers(ctx: Ctx, traveller: Member, trip: Running, news: News): Promise<void> {
  const how = HOW[news];
  await ctx.notify({
    ...how,
    type: 'trip.news',
    familyId: trip.familyId,
    to: await knowing(ctx, trip),
    about: traveller.id,
    channel: 'arrivals',
    ...(await followersRead(ctx, traveller, trip, news)),
    tag: tagOf(trip),
    link: `/trips/${trip.id}`,
    data: { tripId: trip.id, memberId: traveller.id },
    ttl: TTL,
    pref: 'arrivals',
    ...(how.listed !== false && { once: `trip:${trip.id}:${news}` }),
  });
}

interface Read {
  title: Words;
  body: Words;
}

/** The same words as on the page of the trip. A name never meets a suffix: "Zeynep 18:25 gibi evde", "Ayşe yolda". */
async function followersRead(ctx: Ctx, traveller: Member, trip: Running, news: News): Promise<Read> {
  const { destKind: kind, destName, endedAt, etaAt, heardAt, awaitedAt, answeredAt, remainingM } = trip;
  const name = traveller.displayName;
  const place = await destinationName(ctx, trip);
  const ours = ourKind(ctx, { name: destName, kind });
  switch (news) {
    case 'arrived': {
      const at = endedAt ?? ctx.clock.now();
      return turnWords(ctx, traveller, { name: destName, kind, words: place }, { kind: 'arrive', at });
    }
    case 'ended': {
      const body: Words =
        remainingM === null
          ? place
          : { key: 'trips.stillToGo', params: { place, way: distance(remainingM) } };
      return { title: { key: 'trips.ended', params: { name } }, body };
    }
    case 'closed':
      return {
        title: name,
        body: { key: 'trips.closed', params: { time: { time: endedAt ?? ctx.clock.now() } } },
      };
    case 'started': {
      const title: Text = { key: 'trips.started', params: { name } };
      if (!etaAt) return { title, body: dueWords(trip, place) };
      const time = { time: etaAt };
      return {
        title,
        body: ours
          ? { key: AROUND[ours], params: { time } }
          : { key: 'trips.around', params: { place, time } },
      };
    }
    case 'silent':
    case 'overdue':
    case 'answered':
    case 'changed':
  }

  const silent: Text = heardAt
    ? { key: 'trips.silentSince', params: { time: { time: heardAt } } }
    : { key: 'trips.silent' };
  if (trip.status === 'late') {
    if (answeredAt && !trip.isSilent) {
      return {
        title: { key: 'trips.fine', params: { name } },
        body: { key: 'trips.answered', params: { time: { time: answeredAt } } },
      };
    }
    const expected: Text = {
      key: 'trips.wasExpected',
      params: { time: { time: awaitedAt ?? ctx.clock.now() } },
    };
    const asked: Text = { key: 'trips.asked' };
    return {
      title: { key: 'trips.late', params: { name } },
      body: trip.isSilent ? silent : trip.checkinId ? asked : expected,
    };
  }
  if (trip.isSilent) return { title: name, body: silent };
  const onTheWay: Text = { key: 'trips.onTheWay', params: { name } };
  if (!etaAt) return { title: onTheWay, body: dueWords(trip, place) };
  const time = { time: etaAt };
  const minutes = awaitedAt ? (etaAt.getTime() - awaitedAt.getTime()) / ms('1m') : 0;
  const later: Text | null =
    minutes >= 10 ? { key: 'trips.later', params: { minutes: Math.round(minutes) } } : null;
  if (ours) {
    return { title: { key: NAMED[ours], params: { name, time } }, body: later ?? { key: 'trips.underway' } };
  }
  const around: Text = { key: 'trips.around', params: { place, time } };
  return {
    title: onTheWay,
    body: later ? { key: 'trips.both', params: { first: around, second: later } } : around,
  };
}

const AROUND = { home: 'trips.aroundHome', school: 'trips.aroundSchool', work: 'trips.aroundWork' } as const;
const NAMED = { home: 'trips.homeAround', school: 'trips.schoolAround', work: 'trips.workAround' } as const;
const UNTIL = { home: 'trips.untilHome', school: 'trips.untilSchool', work: 'trips.untilWork' } as const;

const dueWords = ({ dueAt }: Running, place: Words): Words =>
  dueAt ? { key: 'trips.due', params: { place, time: { time: dueAt } } } : place;

const distance = (metres: number): Text =>
  metres < 1000
    ? { key: 'trips.metres', params: { n: metres } }
    : { key: 'trips.kilometres', params: { n: metres / 1000 } };

/** The traveller sees all the time who sees them, and can end it from there. */
export async function showTraveller(
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  exceptDevices: string[] = [],
): Promise<void> {
  const ours = ourKind(ctx, { name: trip.destName, kind: trip.destKind });
  await tellTheTraveller(ctx, traveller, trip, {
    exceptDevices,
    title: { key: 'trips.seenBy', params: await names(ctx, traveller, trip) },
    body: ours
      ? { key: UNTIL[ours] }
      : { key: 'trips.untilThere', params: { place: await destinationName(ctx, trip) } },
    ongoing: true,
    listed: false,
    buttons: [{ id: 'end', label: { key: 'trips.end' }, action: 'trip.end', payload: { tripId: trip.id } }],
  });
}

export async function tellTraveller(
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  news: 'arrived' | 'closed' | 'nobody',
  exceptDevices: string[] = [],
): Promise<void> {
  const params = await names(ctx, traveller, trip);
  const read = {
    arrived: { title: { key: 'trips.youArrived' }, body: { key: 'trips.theyKnow', params }, listed: false },
    closed: {
      title: { key: 'trips.youClosed' },
      body: { key: 'trips.theyKnowNoArrival', params },
      priority: 'normal',
    },
    nobody: { title: { key: 'trips.over' }, body: { key: 'trips.nobodyLeft' } },
  } as const;
  await tellTheTraveller(ctx, traveller, trip, { ...read[news], exceptDevices });
}

export const clearTraveller = async (ctx: Ctx, traveller: Member, trip: Running): Promise<void> =>
  ctx.link.withdraw([traveller.id], tagOf(trip), {
    onlyDevice: (await secretly(ctx, traveller)) ?? undefined,
  });

/** Whoever follows does so no longer, or there is nobody to be followed. */
export const clearFollowers = (ctx: Ctx, trip: Running): Promise<void> =>
  ctx.link.withdraw(idsOf(trip), tagOf(trip));

/** The traveller is no longer in the family. */
export async function tellGone(
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  { account }: Departure,
): Promise<void> {
  await ctx.notify({
    type: 'trip.news',
    familyId: trip.familyId,
    to: await knowing(ctx, trip),
    // What was said about somebody goes with their account, and this would never arrive.
    ...(account ? { listed: false } : { about: traveller.id }),
    evenFrozen: true,
    channel: 'arrivals',
    title: { key: 'trips.gone', params: { name: traveller.displayName } },
    body: { key: 'trips.goneBody' },
    tag: tagOf(trip),
    link: '/home',
    data: { tripId: trip.id, memberId: traveller.id },
    ttl: TTL,
    pref: 'arrivals',
  });
}

/** A trip that nobody else may know of yet is only on the phone it was started on. */
const tellTheTraveller = async (
  ctx: Ctx,
  traveller: Member,
  trip: Running,
  what: Pick<Notification, 'title' | 'body'> &
    Partial<Pick<Notification, 'ongoing' | 'listed' | 'buttons' | 'priority' | 'exceptDevices'>>,
): Promise<void> =>
  ctx.notify({
    type: 'trip.own',
    familyId: trip.familyId,
    to: [traveller.id],
    evenLeft: traveller.hasLeft,
    priority: 'low',
    channel: 'arrivals',
    tag: tagOf(trip),
    link: traveller.hasLeft ? '/home' : `/trips/${trip.id}`,
    data: { tripId: trip.id },
    ttl: TTL,
    onlyDevice: (await onlyKnownOn(ctx, traveller, trip)) ?? undefined,
    ...what,
  });

/** "Ayşe ve Mehmet", "4 kişi" */
async function names(ctx: Ctx, reader: Member, trip: Running): Promise<{ count: number; names: Words }> {
  const ids = idsOf(trip);
  const people = (await ctx.access.family(trip.familyId)).filter((member) => ids.includes(member.id));
  const count = people.length;
  if (count > FEW) return { count, names: { key: 'trips.people', params: { count } } };
  return {
    count,
    names: new Intl.ListFormat(reader.lang).format(people.map((member) => member.displayName)),
  };
}
