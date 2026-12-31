import { and, eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { withoutLinks } from '../../core/mail/layout.ts';
import { plus } from '../../core/time.ts';
import { devices, users } from '../../db/schema/index.ts';
import type { DeviceInfo } from './shapes.ts';

/** Who signed in, on what and when. A job, because a mail may have to wait until we may send some again. */
interface NewSignIn {
  userId: string;
  deviceId: string;
  kind: DeviceInfo['kind'];
  model: string;
  isMain: boolean;
  at: string;
}

declare module '../../core/jobs.ts' {
  interface JobPayload {
    'auth.signInMail': NewSignIn;
  }
}

/** Nobody signs in unnoticed: every device that was signed in already is told, and one tap ends it. */
export async function tellOtherDevices(
  ctx: Ctx,
  userId: string,
  {
    deviceId,
    kind,
    model,
    isMain,
  }: Pick<DeviceInfo, 'kind' | 'model'> & { deviceId: string; isMain: boolean },
): Promise<void> {
  const now = ctx.clock.now();
  await ctx.tellPerson(userId, {
    type: 'device.added',
    priority: 'high',
    channel: 'safety',
    title: { key: 'auth.newDeviceTitle' },
    body: {
      key: 'auth.newDevice',
      params: { model, kind, time: { dateTime: now }, main: isMain ? 'yes' : 'no' },
    },
    tag: `device:${deviceId}`,
    link: '/devices',
    // Also for a phone that was switched off, perhaps for this very reason.
    ttl: '30d',
    buttons: [
      {
        id: 'signOut',
        label: { key: 'auth.signItOut' },
        action: 'device.signOut',
        payload: { deviceId, signedInAt: now.toISOString() },
      },
    ],
    data: { deviceId },
    exceptDevice: deviceId,
  });
}

/**
 * And by e-mail. The message above reaches nobody when they were signed out everywhere, or when whoever signed in ends
 * their other sign-ins right away.
 */
export const mailSignIn = (ctx: Ctx, signIn: Omit<NewSignIn, 'at'>): Promise<void> => {
  const at = ctx.clock.now().toISOString();
  return ctx.jobs.schedule({
    key: `signIn:${signIn.deviceId}:${at}`,
    kind: 'auth.signInMail',
    runAt: ctx.clock.now(),
    payload: { ...signIn, at },
  });
};

/** What we may send in a day is used up now and then. Three days later it is no news any more. */
const [AGAIN, GIVE_UP] = ['3h', '3d'] as const;

export function handleSignInMail(ctx: Ctx): void {
  const send = async ({ userId, deviceId, kind, model, isMain, at }: NewSignIn) => {
    const [reader] = await ctx.db.select().from(users).where(eq(users.id, userId));
    if (!reader || reader.deletedAt) return;
    const what = {
      key: 'auth.newDevice',
      params: {
        // Their phone tells us its name, and it can tell us anything.
        model: withoutLinks(model),
        kind,
        time: { dateTime: new Date(at) },
        main: isMain ? 'yes' : 'no',
      },
    } as const;
    await ctx.mailer.send({
      kind: 'signIn',
      to: reader.email,
      reader,
      key: `signIn:${deviceId}:${at}`,
      subject: { key: 'auth.signInMailTitle' },
      preview: what,
      title: { key: 'auth.signInMailTitle' },
      paragraphs: [what, { key: 'auth.signInMailHow' }],
      notes: [{ key: 'auth.signInMailNote' }],
    });
  };
  ctx.jobs.handle(
    'auth.signInMail',
    async (signIn) => {
      try {
        await send(signIn);
      } catch (error) {
        const next = plus(ctx.clock.now(), AGAIN);
        if (!(error instanceof AppError) || next > plus(new Date(signIn.at), GIVE_UP)) throw error;
        await ctx.jobs.schedule({
          key: `signIn:${signIn.deviceId}:${signIn.at}`,
          kind: 'auth.signInMail',
          runAt: next,
          payload: signIn,
        });
      }
    },
    { transaction: false },
  );
}

export function handleSignOut(ctx: Ctx): void {
  ctx.actions.handleForPerson('device.signOut', async ({ userId, payload, at }) => {
    const { deviceId, signedInAt } = payload;
    const [device] = await ctx.db
      .select()
      .from(devices)
      .where(and(eq(devices.id, deviceId), eq(devices.userId, userId)));
    // A press that comes late must not end a sign-in the person has made since then. Only in that case does the time
    // of the press matter, because the clock of a phone can be wrong.
    const isLater = device && device.signedInAt > new Date(signedInAt);
    if (!device || (isLater && device.signedInAt > at)) {
      throw new AppError('gone', { text: { key: 'common.buttonExpired' } });
    }
    await ctx.accounts.endDevices([deviceId]);
    return { message: { key: 'auth.signedItOut' } };
  });
}
