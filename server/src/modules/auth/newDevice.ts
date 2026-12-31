import { and, eq } from 'drizzle-orm';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { plus } from '../../core/time.ts';
import { devices, users } from '../../db/schema/index.ts';
import type { DeviceInfo } from './shapes.ts';

/** A job, because a mail may have to wait until we may send some again. */
interface NewSignIn {
  userId: string;
  deviceId: string;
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
 * their other sign-ins right away. Which device it was stands only in the app: somebody else may read these mails, saw
 * the one with the code, and must not learn here that there is another phone, or where the position comes from.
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
  const send = async ({ userId, deviceId, at }: NewSignIn) => {
    const [reader] = await ctx.db.select().from(users).where(eq(users.id, userId));
    if (!reader || reader.deletedAt) return;
    const when = { key: 'auth.signInMailWhen', params: { time: { dateTime: new Date(at) } } } as const;
    await ctx.mailer.send({
      kind: 'signIn',
      to: reader.email,
      reader,
      key: `signIn:${deviceId}:${at}`,
      subject: { key: 'auth.signInMailTitle' },
      preview: when,
      title: { key: 'auth.signInMailTitle' },
      paragraphs: [when, { key: 'auth.signInMailHow' }],
      notes: [{ key: 'auth.signInMailNote' }],
    });
  };
  ctx.jobs.handle(
    'auth.signInMail',
    async (signIn) => {
      try {
        await send(signIn);
      } catch (error) {
        // The mailer has already logged why.
        if (!(error instanceof AppError)) throw error;
        const next = plus(ctx.clock.now(), AGAIN);
        if (next > plus(new Date(signIn.at), GIVE_UP)) return;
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
