import { randomUUID } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import { createKit, type TestUser } from '../testing/kit.ts';
import { stories } from '../modules/sos/testing.ts';
import { plus } from './time.ts';
import { OPENINGS, type Opening } from './gate.ts';

/** Every route the server has, as Fastify is told of them. */
const { routes } = vi.hoisted(() => ({ routes: new Set<string>() }));
vi.mock('fastify', async (original) => {
  // oxlint-disable-next-line typescript/consistent-type-imports -- the only way to name what `original` gives
  const real = await original<typeof import('fastify')>();
  const fastify = (options: object) => {
    const app = real.default(options);
    app.addHook('onRoute', ({ method, url }) => {
      for (const one of [method].flat()) routes.add(`${one} ${url.replace(/\/$/, '')}`);
    });
    return app;
  };
  return { ...real, default: fastify };
});

/** Where nobody is signed in. A test must be told of every new one, so that none is open by mistake. */
const PUBLIC = [
  'GET /health',
  'POST /v1/auth/otp',
  'POST /v1/auth/verify',
  'POST /v1/auth/refresh',
  'POST /v1/auth/logout',
  'POST /v1/auth/delete',
  'GET /v1/invites/:code',
  'GET /v1/dev/mail',
  'GET /v1/dev/clock',
  'POST /v1/dev/clock',
  'POST /v1/dev/licence',
];
/** The links themselves. What goes over them is asked at the same gate, see below. */
const LINKS = ['GET /v1/device/ws', 'GET /v1/ws'];

const open = await createKit({ env: { APP_ENV: 'development' } });
const closed = await createKit({ env: { APP_ENV: 'development', LICENCE_ALARMS: 'closed' } });
type Kit = typeof open;
const signedInRoutes = () => [...routes].filter((route) => ![...PUBLIC, ...LINKS].includes(route));

/** Calls every route with ids that do not exist, and says which ones ask for a licence. */
async function refused(kit: Kit, who: TestUser): Promise<string[]> {
  const device = { authorization: `Device ${who.tokens.deviceToken}` };
  const found: string[] = [];
  for (const route of signedInRoutes()) {
    const [method = '', path = ''] = route.split(' ');
    const headers = path.startsWith('/v1/device/') ? device : await who.bearer();
    const url = path.replace(/:\w+/g, () => randomUUID());
    const answer = await kit.app.inject({ method: method as 'GET', url, headers });
    if (answer.statusCode === 402) {
      expect(answer.json().error, route).toMatchObject({ code: 'licence_required', details: {} });
      found.push(route);
    } else expect([401, 500], `${route} ${answer.body}`).not.toContain(answer.statusCode);
  }
  return found;
}
/** Everything but what is open for one of these reasons. */
const allBut = (...reasons: Opening[]) =>
  signedInRoutes().filter((route) => !reasons.includes(OPENINGS.get(route) as Opening));

const enter = (kit: Kit, name: string) => kit.user(name, { licence: 'trial' });

test('the list of what stays open names routes that exist, and nothing that needs no sign-in', () => {
  expect(routes.size).toBeGreaterThan(100);
  expect([...OPENINGS.keys()].filter((route) => !signedInRoutes().includes(route))).toEqual([]);
  expect([...PUBLIC, ...LINKS].filter((route) => !routes.has(route))).toEqual([]);
});

test('during the trial everything is open', async () => {
  const selin = await enter(open, 'Selin');
  await open.clock.jump('6d');
  expect(await refused(open, selin)).toEqual([]);
});

test('after it every route is on the list or asks for a licence', async () => {
  const selin = await enter(open, 'Selin');
  await open.clock.jump('7d');
  expect(await refused(open, selin)).toEqual(allBut('always', 'alarm'));
});

test('while a timer from before still runs, whatever ends it is open, and nothing new begins', async () => {
  const members = { ayse: { role: 'owner', licence: 'trial' }, can: 'child' } as const;
  const { ayse, can } = await open.family({ members });
  await open.clock.jump('6d');
  await open.clock.jump('23h');
  await ayse.post('/timers', { minutes: 120, alertIds: [can.id] });
  await open.clock.advance('1h');
  expect(await refused(open, ayse.user)).toEqual(allBut('always', 'alarm', 'running'));
});

test('with closed alarms an emergency asks for one too, but not in the middle of the own SOS', async () => {
  const { ayse } = await closed.family({
    members: { ayse: { role: 'owner', licence: 'trial' }, can: 'child' },
  });
  await closed.clock.jump('7d');
  expect(await refused(closed, ayse.user)).toEqual(allBut('always'));

  const oneHourLeft = plus(closed.clock.now(), '-167h');
  await closed.ctx.licence.set(ayse.email, { trialStartedAt: oneHourLeft });
  await stories(closed).help(ayse, { kind: 'silent' });
  await closed.clock.advance('1h');
  expect(await refused(closed, ayse.user)).toEqual(allBut('always', 'alarm'));
});

test('what a phone sends over its link meets the same gate', async () => {
  const { ayse } = await open.family({ members: { ayse: { role: 'owner', licence: 'trial' } } });
  await open.clock.jump('7d');
  expect((await ayse.phone.call('POST', '/device/ok')).status).toBe(402);
  expect((await ayse.phone.call('GET', '/device/config')).status).toBe(200);
});
