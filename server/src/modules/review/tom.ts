import { eq } from 'drizzle-orm';
import { decodeJwt } from 'jose';
import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import type { App } from '../../core/http.ts';
import { identifyDevice, issueAccessToken } from '../../core/identity.ts';
import { Envelope, type ReceiptState } from '../../core/link/protocol.ts';
import type { Peer } from '../../core/socket.ts';
import { users } from '../../db/schema/index.ts';
import { openSession, personBehind } from '../auth/accounts.ts';
import type { Cast } from './cast.ts';
import { ZONE } from './way.ts';

/** What a call came back with. `message` is the sentence the server gives when it refuses. */
export interface Answer {
  status: number;
  // oxlint-disable-next-line typescript/no-explicit-any -- the answers of our own API, checked against their schemas
  body: any;
  message: string | null;
}
type Method = 'GET' | 'POST' | 'PUT';

/**
 * The phone of the simulated member. It is signed in like any other and has nothing but its own two tokens and the
 * public API. So the same rules that keep people out of other families keep this one in his.
 */
export interface Tom {
  userId(): Promise<string>;
  readonly awake: boolean;
  /** Opens the link. From then on messages arrive. */
  wake(): Promise<void>;
  sleep(): void;
  /** As the app does it, below his family: `tom.app('POST', '/sirens', {…})`. */
  app(method: Method, path: string, body?: unknown): Promise<Answer>;
  /** As the native code does it: `tom.phone('/heartbeat', {…})`. */
  phone(path: string, body: unknown): Promise<Answer>;
  beat(): Promise<void>;
}

interface Session {
  userId: string;
  sessionId: string;
  deviceToken: string;
}

const BATTERY = { pct: 76, charging: false };
const GUARDS = [
  'notifications',
  'location',
  'backgroundLocation',
  'exactAlarm',
  'fullScreen',
  'silentOverride',
  'battery',
  'unused',
];
const PROTECTION = Object.fromEntries(GUARDS.map((guard) => [guard, 'ok']));

export function createTom(ctx: Ctx, app: App, cast: Cast, hears: (envelope: Envelope) => Promise<void>): Tom {
  let session: Promise<Session> | undefined;
  let peer: Peer | null = null;

  const signIn = async (): Promise<Session> => {
    await ctx.licence.grant(cast.tom.email);
    const { user } = await personBehind(ctx, cast.tom.email, { lang: 'en', timezone: ZONE });
    await ctx.db.update(users).set({ review: true, displayName: 'Tom' }).where(eq(users.id, user.id));
    const { accessToken, deviceToken } = await openSession(ctx, user, {
      installId: cast.tom.installId,
      kind: 'phone',
      platform: 'android',
      model: 'Pixel 9',
      osVersion: '16',
      appVersion: '1.0.0',
      lang: 'en',
      timezone: ZONE,
    });
    return { userId: user.id, sessionId: decodeJwt<{ sid: string }>(accessToken).sid, deviceToken };
  };
  /** Tokens are kept only here, so after a restart of the server he signs in once more, on the same phone. */
  const signedIn = (): Promise<Session> => {
    session ??= signIn().catch((error: unknown) => {
      session = undefined;
      throw error;
    });
    return session;
  };

  const call = async (
    method: Method,
    url: string,
    authorization: string,
    body?: unknown,
  ): Promise<Answer> => {
    const payload = body === undefined ? {} : { payload: body as object };
    const response = await app.inject({ method, url, headers: { authorization }, ...payload });
    const answer = response.body === '' ? null : JSON.parse(response.body);
    if (response.statusCode === 401) session = undefined;
    const isRefused = response.statusCode >= 400;
    return { status: response.statusCode, body: answer, message: isRefused ? answer.error.message : null };
  };

  const say = (frame: unknown) => peer?.message(JSON.stringify(frame));
  const confirm = (id: string, state: ReceiptState) =>
    say({ type: 'receipts', items: [{ id, state, at: ctx.clock.now().toISOString() }] });

  const listen = (text: string) => {
    const frame = JSON.parse(text);
    if (frame.type === 'ping') say({ type: 'pong' });
    if (frame.type !== 'envelope') return;
    const envelope = z.decode(Envelope, frame.envelope);
    confirm(envelope.id, 'delivered');
    if (envelope.notify) confirm(envelope.id, 'shown');
    if (envelope.priority === 'critical' && envelope.data.quiet !== true) confirm(envelope.id, 'ringing');
    ctx.background.add(hears(envelope));
  };

  const tom: Tom = {
    userId: async () => (await signedIn()).userId,

    get awake() {
      return peer !== null;
    },

    async wake() {
      if (peer) return;
      const authorization = `Device ${(await signedIn()).deviceToken}`;
      const device = await identifyDevice(ctx, authorization).catch((error: unknown) => {
        session = undefined;
        throw error;
      });
      if (peer) return;
      const mine = ctx.link.accept(device, authorization, {
        send: listen,
        close() {
          if (peer === mine) peer = null;
        },
      });
      peer = mine;
      const about = { battery: BATTERY, protection: PROTECTION, configVersion: null, timezone: ZONE };
      say({ type: 'hello', v: 1, network: 'wifi', keepaliveSec: 240, ...about });
    },

    sleep() {
      peer?.closed();
      peer = null;
    },

    async app(method, path, body) {
      const { sessionId: id, userId } = await signedIn();
      const { accessToken } = await issueAccessToken(ctx, { id, userId });
      return call(method, `/v1/families/${cast.familyId}${path}`, `Bearer ${accessToken}`, body);
    },

    phone: async (path, body) =>
      call('POST', `/v1/device${path}`, `Device ${(await signedIn()).deviceToken}`, body),

    async beat() {
      const at = ctx.clock.now();
      const about = { timezone: ZONE, battery: BATTERY, ringer: 'normal', protection: PROTECTION };
      await tom.phone('/heartbeat', { at, lastActivityAt: null, configVersion: null, ...about });
    },
  };
  return tom;
}
