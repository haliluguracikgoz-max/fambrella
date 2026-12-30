import { eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import type { App } from '../../core/http.ts';
import type { Envelope } from '../../core/link/protocol.ts';
import { addDays, localDay, momentOf, plus, type Duration } from '../../core/time.ts';
import { positions, users } from '../../db/schema/index.ts';
import { createCasts, type Cast } from './cast.ts';
import { isWhole, repair, setUp } from './family.ts';
import { createTom, type Answer, type Tom } from './tom.ts';
import { nearest, otherThan, resting, walking, WALK_SEC, ZONE, type Stop } from './way.ts';
import { wordIn } from './word.ts';

/** So long a tester has time to lock the phone before Tom does what they asked for. */
const TIME_TO_LOCK = '15s';
const SOS_LASTS = '2m';
/** After the last sign of a tester Tom goes on for so long. Then he costs nothing any more. */
const LINGERS = '15m';
/** Somebody who wrote to Tom so recently is waiting for him, perhaps with the phone locked. */
const WAITS = '5m';
const NIGHT = '03:00';
const STEP_SEC = 15;
/** At the end of the way he stays, until everybody is sure that he has arrived. */
const STAYS_SEC = 180;

/** How soon he presses which button of what he gets. */
const PRESSES: Record<string, { button: string; after: Duration }> = {
  'checkin.ask': { button: 'ok', after: '8s' },
  'siren.start': { button: 'answer', after: '10s' },
  'sos.start': { button: 'coming', after: '10s' },
};

const job = (cast: Cast, what: string) => `review:${cast.familyId}:${what}`;

/** Tom's life, as long as somebody is there who can see it. */
export function play(app: App, ctx: Ctx): void {
  const casts = createCasts(ctx);
  const toms = new Map<string, Tom>();
  const turns = new Map<string, Promise<void>>();
  const awaited = new Map<string, Date>();
  /** Who was asked to go while he was still on his way, or had only just arrived. */
  const goesOn = new Set<string>();

  const hears = async (cast: Cast, envelope: Envelope): Promise<void> => {
    if (envelope.type === 'live.start') return report(cast, await whereIs(cast));
    const press = PRESSES[envelope.type];
    const action = envelope.notify?.actions.find(({ id }) => id === press?.button);
    if (!press || action?.kind !== 'server') return;
    await ctx.jobs.ensure({
      key: job(cast, `press:${envelope.id}`),
      kind: 'review.press',
      runAt: plus(ctx.clock.now(), press.after),
      payload: { address: cast.address, token: action.token },
    });
  };

  const tomOf = (cast: Cast): Tom => {
    const known = toms.get(cast.address);
    if (known) return known;
    const tom = createTom(ctx, app, cast, (envelope) => hears(cast, envelope));
    toms.set(cast.address, tom);
    return tom;
  };

  const whereIs = async (cast: Cast): Promise<Stop> => {
    const latest = await ctx.db.query.positions.findFirst({
      where: eq(positions.userId, await tomOf(cast).userId()),
      orderBy: (table, { desc }) => desc(table.at),
    });
    return latest ? nearest(latest) : 'home';
  };
  const report = async (cast: Cast, stop: Stop): Promise<void> => {
    await tomOf(cast).phone('/locations', {
      points: [resting(ctx.clock.now(), stop, 'live')],
      battery: null,
    });
  };

  /** What changes the whole family happens one after the other. */
  const inTurn = (cast: Cast, work: () => Promise<void>): Promise<void> => {
    const before = turns.get(cast.address) ?? Promise.resolve();
    const mine = before.catch(() => undefined).then(work);
    turns.set(cast.address, mine);
    return mine;
  };

  const rest = (cast: Cast) =>
    ctx.jobs.schedule({
      key: job(cast, 'rest'),
      kind: 'review.rest',
      runAt: plus(ctx.clock.now(), LINGERS),
      payload: { address: cast.address },
    });

  /** Somebody is there: Tom wakes up, and in the night after it everything is put back. */
  const arrive = async (cast: Cast): Promise<void> => {
    const tom = tomOf(cast);
    if (!tom.awake) {
      await tom.wake();
      await tom.beat();
    }
    await rest(cast);
    const now = ctx.clock.now();
    const [tonight, tomorrow] = [0, 1].map((days) =>
      momentOf(addDays(localDay(now, ZONE), days), NIGHT, ZONE),
    );
    if (!tonight || !tomorrow) return;
    const runAt = tonight > now ? tonight : tomorrow;
    await ctx.jobs.ensure({
      key: job(cast, 'renew'),
      kind: 'review.renew',
      runAt,
      payload: { address: cast.address },
    });
  };

  /** Another tester has the app open, or waits for what Tom does. The family is not taken away from under them. */
  const isSomebodyThere = (cast: Cast, kateUser: string): boolean =>
    ctx.ws.isOpen(kateUser) || (awaited.get(cast.address) ?? new Date(0)) > ctx.clock.now();
  const waits = (cast: Cast) => void awaited.set(cast.address, plus(ctx.clock.now(), WAITS));

  const renew = async (cast: Cast, kateUser: string): Promise<void> => {
    await ctx.jobs.cancel(`review:${cast.familyId}`);
    goesOn.delete(cast.address);
    await setUp(ctx, cast, kateUser, tomOf(cast));
  };

  ctx.bus.on('review.signedIn', async ({ userId }) => {
    const cast = await casts.meet(userId);
    if (!cast) return;
    await inTurn(cast, async () => {
      const tomUser = await tomOf(cast).userId();
      if (isSomebodyThere(cast, userId) && (await isWhole(ctx, cast, userId, tomUser)))
        await repair(ctx, cast);
      else await renew(cast, userId);
      await arrive(cast);
    });
  });
  ctx.bus.on('screen.opened', async ({ userId }) => {
    const cast = await casts.of(userId);
    if (cast) ctx.background.add(inTurn(cast, () => arrive(cast)));
  });
  // They have just bought. What Tom reported before they were not allowed to see, so he says it again.
  ctx.bus.on('person.off', async ({ userId, off }) => {
    const cast = off ? null : await casts.of(userId);
    if (!cast) return;
    const appears = async () => {
      await arrive(cast);
      await report(cast, await whereIs(cast));
    };
    ctx.background.add(inTurn(cast, appears));
  });
  ctx.bus.on('sos.started', async ({ userId }) => {
    const cast = await casts.of(userId);
    if (!cast) return;
    waits(cast);
    ctx.background.add(inTurn(cast, () => arrive(cast)));
  });
  ctx.bus.on('chat.sent', async ({ familyId, conversationId, messageId, fromId, text }) => {
    const cast = casts.in(familyId);
    if (!cast || fromId !== cast.kateId) return;
    waits(cast);
    await ctx.jobs.ensure({
      key: job(cast, `word:${messageId}`),
      kind: 'review.word',
      runAt: plus(ctx.clock.now(), TIME_TO_LOCK),
      payload: { address: cast.address, conversationId, messageId, text },
    });
    ctx.background.add(inTurn(cast, () => arrive(cast)));
  });

  const act = async (
    cast: Cast,
    tom: Tom,
    text: string | null,
    messageId: string,
  ): Promise<Answer | null> => {
    const id = cast.id(`answer to ${messageId}`);
    const now = ctx.clock.now();
    switch (wordIn(text)) {
      case 'siren':
        return tom.app('POST', '/sirens', { id, memberIds: [cast.kateId], message: 'Test' });
      case 'ask':
        return tom.app('POST', '/checkins', { id, memberIds: [cast.kateId] });
      case 'sos': {
        const point = resting(now, await whereIs(cast), 'live');
        const about = { id, kind: 'sos', at: now, point, note: null, smsSentTo: [] };
        const answer = await tom.phone('/sos', about);
        await ctx.jobs.schedule({
          key: job(cast, 'safe'),
          kind: 'review.safe',
          runAt: plus(now, SOS_LASTS),
          payload: { address: cast.address, sosId: id },
        });
        return answer;
      }
      case 'go':
        goesOn.add(cast.address);
        await ctx.jobs.ensure({
          key: job(cast, 'walk'),
          kind: 'review.walk',
          runAt: now,
          payload: { address: cast.address, to: otherThan(await whereIs(cast)), step: 1 },
        });
        return null;
      case null:
        return { status: 0, body: null, message: await inKatesWords(cast) };
    }
  };
  const inKatesWords = async (cast: Cast): Promise<string> => {
    const [kate] = await ctx.db
      .select({ lang: users.lang, timezone: users.timezone })
      .from(users)
      .where(eq(users.email, cast.address));
    return ctx.t(kate ?? 'en', 'review.words');
  };

  // These jobs call our own API like a phone does, so they do not belong into one transaction. All of them may be
  // repeated: what they make has an id of its own.
  const alone = { transaction: false };

  ctx.jobs.handle(
    'review.word',
    async ({ address, conversationId, messageId, text }) => {
      const cast = casts.at(address);
      if (!cast) return;
      const tom = tomOf(cast);
      await tom.app('POST', `/conversations/${conversationId}/read`, { messageId });
      // Whatever the server refuses, for example a sixth siren within an hour, Tom explains in its words.
      const answer = await act(cast, tom, text, messageId);
      if (!answer?.message) return;
      const id = cast.id(`words for ${messageId}`);
      await tom.app('POST', `/conversations/${conversationId}/messages`, {
        id,
        kind: 'text',
        body: answer.message,
      });
    },
    alone,
  );
  ctx.jobs.handle(
    'review.press',
    async ({ address, token }) => {
      const cast = casts.at(address);
      if (cast) await tomOf(cast).phone('/actions', { token, at: ctx.clock.now() });
    },
    alone,
  );
  ctx.jobs.handle(
    'review.safe',
    async ({ address, sosId }) => {
      const cast = casts.at(address);
      if (cast) await tomOf(cast).phone(`/sos/${sosId}/end`, { reason: 'safe' });
    },
    alone,
  );
  ctx.jobs.handle(
    'review.walk',
    async ({ address, to, step }) => {
      const cast = casts.at(address);
      if (!cast) return;
      if (step === 1) goesOn.delete(address);
      const seconds = step * STEP_SEC;
      const now = ctx.clock.now();
      const point = seconds < WALK_SEC ? walking(now, to, seconds) : resting(now, to);
      await tomOf(cast).phone('/locations', { points: [point], battery: null });
      const isOver = seconds >= WALK_SEC + STAYS_SEC;
      if (isOver && !goesOn.has(address)) return;
      await ctx.jobs.schedule({
        key: job(cast, 'walk'),
        kind: 'review.walk',
        runAt: plus(now, `${STEP_SEC}s`),
        payload: isOver ? { address, to: otherThan(to), step: 1 } : { address, to, step: step + 1 },
      });
    },
    alone,
  );
  ctx.jobs.handle(
    'review.rest',
    async ({ address }) => {
      const cast = casts.at(address);
      if (!cast) return;
      const tom = tomOf(cast);
      const kateUser = await userBehind(address);
      if (!kateUser || !ctx.ws.isOpen(kateUser)) return tom.sleep();
      if (tom.awake) await tom.beat();
      await rest(cast);
    },
    alone,
  );
  ctx.jobs.handle(
    'review.renew',
    async ({ address }) => {
      const cast = casts.at(address);
      const kateUser = cast && (await userBehind(address));
      if (!cast || !kateUser) return;
      await inTurn(cast, async () => {
        if (!isSomebodyThere(cast, kateUser)) return renew(cast, kateUser);
        const payload = { address };
        const runAt = plus(ctx.clock.now(), '1h');
        await ctx.jobs.schedule({ key: job(cast, 'renew'), kind: 'review.renew', runAt, payload });
      });
    },
    alone,
  );
  const userBehind = async (address: string): Promise<string | null> => {
    const [user] = await ctx.db.select({ id: users.id }).from(users).where(eq(users.email, address));
    return user?.id ?? null;
  };
}
