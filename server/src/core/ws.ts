import { z } from 'zod';
import type { Member } from './access.ts';
import { askedOn, noteTold } from './asking.ts';
import type { Ctx } from './ctx.ts';
import type { FeedEntry } from './feed.ts';
import { identifyUser } from './identity.ts';
import type { Sighting } from './positions.ts';
import type { Licence } from './licence.ts';
import type { Presence } from './presence.ts';
import { Id } from './shapes.ts';
import type { Peer, Socket } from './socket.ts';
import { plus, type Clock } from './time.ts';

/**
 * What open screens are told, by type. Most events only say what changed and the screen fetches it. A module adds its
 * own in its folder:
 *
 *   declare module '../../core/ws.ts' {
 *     interface ScreenEvents { 'trip.changed': { tripId: string } }
 *   }
 */
export interface ScreenEvents {
  'family.changed': Record<never, never>;
  'member.changed': { memberId: string };
  'presence.changed': { memberId: string; presence: Presence };
  'location.updated': Sighting;
  'share.changed': Record<never, never>;
  'feed.added': { entry: FeedEntry };
  'notification.added': { id: string };
  'licence.changed': Licence;
}
/** Something that concerns a person and not one of their families. */
export type PersonalEvent = {
  [T in keyof ScreenEvents]: { type: T; data: ScreenEvents[T] };
}[keyof ScreenEvents];
export type ScreenEvent = PersonalEvent & { familyId: string };

declare module './neighbour.ts' {
  interface NeighbourNews {
    'screens.members': { memberIds: string[]; event: ScreenEvent; at: string };
    'screens.person': { userId: string; event: PersonalEvent; at: string };
    /** Something happened that was too long to be told: they connect anew and look at everything. */
    'screens.again': { memberIds: string[] } | { userId: string };
    'screens.follow': { userIds: string[] };
    'screens.close': { sessionIds: string[] };
  }
}

export interface Screens {
  /**
   * After the surrounding transaction is stored. Members without an open screen are skipped. Whoever has left hears
   * nothing more, except about an SOS that is still open and theirs.
   */
  toMembers(memberIds: string[], event: ScreenEvent): void;
  /** On the wire it has `familyId: null`. */
  toPerson(userId: string, event: PersonalEvent): void;
  /** What the open screens of these people may hear has changed: another family, or an SOS is over. */
  follow(userIds: string[]): void;
  /** The people behind these sessions were signed out. */
  close(sessionIds: string[]): void;
  /** Whether this person has the app in front of them somewhere right now. */
  isOpen(userId: string): boolean;
}

export interface ScreenServer {
  accept(socket: Socket): Peer;
  tick(): void;
  nextAt(): Date | null;
  connected(): number;
  shutdown(): void;
}

/** What an open screen says. */
export const ScreenFrame = z.discriminatedUnion('type', [
  z.object({ type: z.literal('auth'), token: z.string().max(4096) }),
  z.object({ type: z.literal('watch'), familyId: Id, on: z.boolean() }),
  z.object({ type: z.literal('typing'), conversationId: Id }),
  z.object({ type: z.literal('ping') }),
]);
type ScreenFrame = z.output<typeof ScreenFrame>;

const CLOSE = { internal: 1011, restart: 1012, unauthorized: 4401 } as const;

/** What somebody who has left, or whose app is off, still hears about an SOS or a timer that is theirs. */
const ABOUT_DANGER = ['sos.changed', 'presence.changed', 'location.updated', 'timer.changed'];

/** The map is visible: the phones it shows report this often, until a minute after the last word from the screen. */
const WATCH = { intervalSec: 8, for: '60s' } as const;

interface Screen {
  socket: Socket;
  open: boolean;
  /** When to stop waiting for `auth`; null once it came. */
  authBy: number | null;
  userId: string;
  deviceId: string;
  sessionId: string;
  /** What it hears of: the members this person is, and the parts of their devices to which this one belongs. */
  memberIds: Set<string>;
  /** Those of them that are over, or for which their app is off. */
  onlyDanger: Set<string>;
  /** Families whose map is visible. */
  watching: Set<string>;
}

/** `steady` is never moved by hand, because whoever has to say `auth` counts real seconds. */
export function createScreens(ctx: Ctx, steady: Clock): Screens & ScreenServer {
  const screens = new Set<Screen>();
  const byMember = new Map<string, Set<Screen>>();
  const turns = new Map<string, Promise<void>>();

  const unfollow = (screen: Screen, memberId: string) => {
    screen.memberIds.delete(memberId);
    const others = byMember.get(memberId);
    others?.delete(screen);
    if (others?.size === 0) byMember.delete(memberId);
  };

  const followNow = async (userId: string): Promise<void> => {
    if (ofUser(userId).length === 0) return;
    const active = await ctx.access.memberships(userId);
    const left = [...(await ctx.emergencies.stillIn(userId)), ...(await ctx.accounts.stillIn(userId))];
    const idsOf = async (some: Member[]) => {
      const ids: string[] = [];
      for (const member of some) ids.push(...(await ctx.emergencies.eyes(member)));
      return new Set(ids);
    };
    for (const screen of ofUser(userId)) {
      const on = { userId, deviceId: screen.deviceId };
      const memberIds = await askedOn(on, () => idsOf([...active, ...left]));
      const onlyDanger = await askedOn(on, () =>
        idsOf([...active.filter((member) => member.offSince), ...left]),
      );
      if (!screen.open) continue;
      for (const memberId of screen.memberIds) unfollow(screen, memberId);
      Object.assign(screen, { memberIds, onlyDanger });
      for (const memberId of screen.memberIds)
        byMember.set(memberId, (byMember.get(memberId) ?? new Set()).add(screen));
    }
  };
  /** One after the other for each person, so that what was read last also counts last. */
  const follow = async (userId: string): Promise<void> => {
    const before = turns.get(userId) ?? Promise.resolve();
    const turn = before.catch(() => {}).then(() => followNow(userId));
    turns.set(userId, turn);
    try {
      await turn;
    } finally {
      if (turns.get(userId) === turn) turns.delete(userId);
    }
  };

  const listening = (memberIds: string[], type: string): Screen[] =>
    memberIds.flatMap((id) =>
      [...(byMember.get(id) ?? [])].filter(
        (screen) => !screen.onlyDanger.has(id) || ABOUT_DANGER.includes(type),
      ),
    );

  const send = (screen: Screen, frame: unknown) => {
    if (screen.open) screen.socket.send(JSON.stringify(frame));
  };
  const tell = (
    receivers: Set<Screen>,
    { type, familyId, at, data }: PersonalEvent & { familyId: string | null; at: Date | string },
  ) => {
    if (receivers.size === 0) return;
    const text = JSON.stringify({ id: crypto.randomUUID(), type, familyId, at, data });
    for (const { open, socket } of receivers) if (open) socket.send(text);
  };

  const watch = async (screen: Screen, familyId: string, on: boolean) => {
    const me = await ctx.access.membership(screen.userId, familyId);
    if (on) screen.watching.add(familyId);
    else screen.watching.delete(familyId);
    // The person may look at the same map elsewhere, or have connected again before the old connection was gone.
    if (!on && ofUser(screen.userId).some((other) => other.watching.has(familyId))) return;
    const others = (await ctx.access.family(familyId)).filter((member) => member.id !== me.id);
    const sights = await ctx.shares.sights(me, others);
    const reason = `watch:${me.id}`;
    const until = plus(ctx.clock.now(), WATCH.for);
    for (const { id, userId } of others) {
      if (on && sights.get(id)?.view === 'precise') {
        await ctx.live.request(userId, { reason, until, intervalSec: WATCH.intervalSec });
      } else await ctx.live.end(userId, reason);
    }
  };

  const ofUser = (userId: string) => [...screens].filter((screen) => screen.userId === userId);

  const gone = (screen: Screen) => {
    if (!screen.open) return;
    screen.open = false;
    screens.delete(screen);
    for (const memberId of screen.memberIds) unfollow(screen, memberId);
    for (const familyId of screen.watching) {
      // Not when the person left the family meanwhile: then the requests simply run out.
      ctx.background.add(watch(screen, familyId, false).catch(() => {}));
    }
  };
  const close = (screen: Screen, code: number, reason: string) => {
    if (!screen.open) return;
    gone(screen);
    screen.socket.close(code, reason);
  };

  const handle = async (screen: Screen, frame: ScreenFrame): Promise<void> => {
    if (frame.type === 'auth') {
      const user = await identifyUser(ctx, `Bearer ${frame.token}`).catch(() => null);
      if (!user) return close(screen, CLOSE.unauthorized, 'unauthorized');
      const { id: userId, deviceId, sessionId } = user;
      Object.assign(screen, { authBy: null, userId, deviceId, sessionId });
      await follow(userId);
      send(screen, { type: 'ready' });
      return ctx.bus.emit('screen.opened', { userId, deviceId });
    }
    if (screen.authBy !== null) return close(screen, CLOSE.unauthorized, 'auth expected');
    const { userId, deviceId } = screen;
    return askedOn({ userId, deviceId }, () => heard(screen, frame));
  };

  const heard = async (screen: Screen, frame: Exclude<ScreenFrame, { type: 'auth' }>): Promise<void> => {
    switch (frame.type) {
      case 'watch':
        // A family the person is not in is ignored, like everything we do not want to talk about.
        return watch(screen, frame.familyId, frame.on).catch(() => {});
      case 'typing':
        if (await ctx.licence.isOff(screen.userId)) return;
        return ctx.bus.emit('screen.typing', { userId: screen.userId, conversationId: frame.conversationId });
      case 'ping':
        return send(screen, { type: 'pong' });
    }
  };

  const followAll = async (userIds: string[]) => {
    for (const userId of new Set(userIds)) await follow(userId);
  };
  const followEverywhere = async (userIds: string[]) => {
    await followAll(userIds);
    await ctx.neighbour.tell('screens.follow', { userIds });
  };
  const closeAll = (some: Iterable<Screen>, code: number, reason: string) => {
    for (const screen of some) close(screen, code, reason);
  };
  const closeSessions = (sessionIds: string[]) =>
    closeAll(
      [...screens].filter((screen) => sessionIds.includes(screen.sessionId)),
      CLOSE.unauthorized,
      'signed out',
    );

  ctx.bus.on('member.joined', ({ userId }) => followEverywhere([userId]));
  ctx.bus.on('member.left', ({ userId }) => followEverywhere([userId]));

  ctx.neighbour.on('screens.members', ({ memberIds, event, at }) =>
    tell(new Set(listening(memberIds, event.type)), { ...event, at }),
  );
  ctx.neighbour.on('screens.person', ({ userId, event, at }) =>
    tell(new Set(ofUser(userId)), { ...event, familyId: null, at }),
  );
  ctx.neighbour.on('screens.again', (whose) => {
    const some = 'userId' in whose ? ofUser(whose.userId) : listening(whose.memberIds, 'sos.changed');
    closeAll(new Set(some), CLOSE.restart, 'look again');
  });
  ctx.neighbour.on('screens.follow', ({ userIds }) => followAll(userIds));
  ctx.neighbour.on('screens.close', ({ sessionIds }) => closeSessions(sessionIds));

  return {
    toMembers(memberIds, event) {
      noteTold(memberIds);
      const at = ctx.clock.now();
      // Also whoever listens now and no longer afterwards: that an SOS is over is the last thing they hear.
      const before = listening(memberIds, event.type);
      void ctx.afterCommit(async () => {
        tell(new Set([...before, ...listening(memberIds, event.type)]), { ...event, at });
        const news = { memberIds, event, at: at.toISOString() };
        if (!(await ctx.neighbour.tell('screens.members', news)))
          await ctx.neighbour.tell('screens.again', { memberIds });
      });
    },

    toPerson(userId, event) {
      const at = ctx.clock.now();
      void ctx.afterCommit(async () => {
        tell(new Set(ofUser(userId)), { ...event, familyId: null, at });
        const news = { userId, event, at: at.toISOString() };
        if (!(await ctx.neighbour.tell('screens.person', news)))
          await ctx.neighbour.tell('screens.again', { userId });
      });
    },

    follow(userIds) {
      ctx.background.add(ctx.afterCommit(() => followEverywhere(userIds)));
    },

    close(sessionIds) {
      void ctx.afterCommit(async () => {
        closeSessions(sessionIds);
        await ctx.neighbour.tell('screens.close', { sessionIds });
      });
    },

    isOpen: (userId) => ofUser(userId).length > 0,

    accept(socket) {
      const screen: Screen = {
        socket,
        open: true,
        authBy: plus(steady.now(), '10s').getTime(),
        userId: '',
        deviceId: '',
        sessionId: '',
        memberIds: new Set(),
        onlyDanger: new Set(),
        watching: new Set(),
      };
      screens.add(screen);
      let last: Promise<void> = Promise.resolve();
      const work = async (frame: ScreenFrame) => {
        try {
          await handle(screen, frame);
        } catch (error) {
          ctx.log.error({ err: error, frame: frame.type }, 'a frame could not be handled');
          close(screen, CLOSE.internal, 'internal');
        }
      };
      return {
        message(text) {
          if (!screen.open) return;
          const frame = readFrame(text);
          // Unknown frames are left alone: the app may be newer than we are.
          if (!frame) return;
          last = last.then(() => work(frame));
          ctx.background.add(last);
        },
        closed: () => gone(screen),
      };
    },

    tick() {
      const now = steady.now().getTime();
      for (const screen of screens) {
        if (screen.authBy !== null && screen.authBy <= now)
          close(screen, CLOSE.unauthorized, 'auth expected');
      }
    },
    nextAt() {
      const waiting = [...screens].map((screen) => screen.authBy).filter((at) => at !== null);
      return waiting.length > 0 ? new Date(Math.min(...waiting)) : null;
    },
    connected: () => screens.size,
    shutdown() {
      closeAll([...screens], CLOSE.restart, 'restart');
    },
  };
}

function readFrame(text: string): ScreenFrame | null {
  try {
    return ScreenFrame.parse(JSON.parse(text));
  } catch {
    return null;
  }
}
