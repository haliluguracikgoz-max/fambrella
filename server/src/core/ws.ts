import { z } from 'zod';
import type { Ctx } from './ctx.ts';
import type { FeedEntry } from './feed.ts';
import { identifyUser } from './identity.ts';
import type { Sighting } from './positions.ts';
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
  'plan.changed': Record<never, never>;
}
export type ScreenEvent = {
  [T in keyof ScreenEvents]: { type: T; familyId: string; data: ScreenEvents[T] };
}[keyof ScreenEvents];

export interface Screens {
  /** After the surrounding transaction is stored. Members without an open screen are skipped. */
  toMembers(memberIds: string[], event: ScreenEvent): void;
  /** The people behind these sessions were signed out. */
  close(sessionIds: string[]): void;
}

export interface ScreenServer {
  accept(socket: Socket): Peer;
  tick(): void;
  nextAt(): Date | null;
  connected(): number;
  shutdown(): void;
}

const ScreenFrame = z.discriminatedUnion('type', [
  z.object({ type: z.literal('auth'), token: z.string().max(4096) }),
  z.object({ type: z.literal('watch'), familyId: Id, on: z.boolean() }),
  z.object({ type: z.literal('typing'), conversationId: Id }),
  z.object({ type: z.literal('ping') }),
]);
type ScreenFrame = z.output<typeof ScreenFrame>;

const CLOSE = { internal: 1011, restart: 1012, unauthorized: 4401 } as const;

/** The map is visible: the phones it shows report this often, until a minute after the last word from the screen. */
const WATCH = { intervalSec: 8, for: '60s' } as const;

interface Screen {
  socket: Socket;
  open: boolean;
  /** When to stop waiting for `auth`; null once it came. */
  authBy: number | null;
  userId: string;
  sessionId: string;
  memberIds: Set<string>;
  /** Families whose map is visible. */
  watching: Set<string>;
}

/** `steady` is never moved by hand, because whoever has to say `auth` counts real seconds. */
export function createScreens(ctx: Ctx, steady: Clock): Screens & ScreenServer {
  const screens = new Set<Screen>();
  const byMember = new Map<string, Set<Screen>>();

  const follow = (screen: Screen, memberId: string) => {
    screen.memberIds.add(memberId);
    byMember.set(memberId, (byMember.get(memberId) ?? new Set()).add(screen));
  };
  const unfollow = (screen: Screen, memberId: string) => {
    screen.memberIds.delete(memberId);
    const others = byMember.get(memberId);
    others?.delete(screen);
    if (others?.size === 0) byMember.delete(memberId);
  };

  const send = (screen: Screen, frame: unknown) => {
    if (screen.open) screen.socket.send(JSON.stringify(frame));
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
      const memberships = await ctx.access.memberships(user.id);
      if (!screen.open) return;
      Object.assign(screen, { authBy: null, userId: user.id, sessionId: user.sessionId });
      for (const member of memberships) follow(screen, member.id);
      return send(screen, { type: 'ready' });
    }
    if (screen.authBy !== null) return close(screen, CLOSE.unauthorized, 'auth expected');
    switch (frame.type) {
      case 'watch':
        // A family the person is not in is ignored, like everything we do not want to talk about.
        return watch(screen, frame.familyId, frame.on).catch(() => {});
      case 'typing':
        return ctx.bus.emit('screen.typing', { userId: screen.userId, conversationId: frame.conversationId });
      case 'ping':
        return send(screen, { type: 'pong' });
    }
  };

  ctx.bus.on('member.joined', ({ userId, memberId }) => {
    for (const screen of ofUser(userId)) follow(screen, memberId);
  });
  ctx.bus.on('member.left', ({ userId, memberId }) => {
    for (const screen of ofUser(userId)) unfollow(screen, memberId);
  });

  return {
    toMembers(memberIds, event) {
      const at = ctx.clock.now();
      void ctx.afterCommit(() => {
        const receivers = new Set(memberIds.flatMap((id) => [...(byMember.get(id) ?? [])]));
        if (receivers.size === 0) return;
        const { type, familyId, data } = event;
        const text = JSON.stringify({ id: crypto.randomUUID(), type, familyId, at, data });
        for (const screen of receivers) screen.socket.send(text);
      });
    },

    close(sessionIds) {
      void ctx.afterCommit(() => {
        for (const screen of screens) {
          if (sessionIds.includes(screen.sessionId)) close(screen, CLOSE.unauthorized, 'signed out');
        }
      });
    },

    accept(socket) {
      const screen: Screen = {
        socket,
        open: true,
        authBy: plus(steady.now(), '10s').getTime(),
        userId: '',
        sessionId: '',
        memberIds: new Set(),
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
      for (const screen of screens) close(screen, CLOSE.restart, 'restart');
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
