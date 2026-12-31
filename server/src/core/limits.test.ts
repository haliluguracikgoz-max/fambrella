import { expect, test } from 'vitest';
import { z } from 'zod';
import { createKit } from '../testing/kit.ts';
import type { FbModule } from './ctx.ts';
import { callerOf, publicRoutes } from './http.ts';
import { neighboursOf, networkOf } from './limits.ts';

const who: FbModule = {
  name: 'who',
  register: (app, ctx) =>
    publicRoutes(app, (routes) => {
      routes.get('/who', { schema: { response: { 200: z.object({ caller: z.string() }) } } }, (req) => {
        const caller = callerOf(ctx, req);
        ctx.limits.take('who', caller, { max: 2, per: '10m' });
        return { caller };
      });
    }),
};
const alone = await createKit({ modules: [who] });
const behindProxy = await createKit({ modules: [who], env: { CLIENT_IP_HEADER: 'x-real-ip' } });

const ask = async ({ app }: typeof alone, ip?: string, remoteAddress = '10.0.0.7') => {
  const headers = ip === undefined ? {} : { 'x-real-ip': ip };
  const response = await app.inject({ url: '/v1/who', headers, remoteAddress });
  return response.statusCode === 200 ? response.json<{ caller: string }>().caller : response.statusCode;
};

test('a household counts as one: an IPv4 address, or the network of an IPv6 address', () => {
  expect(networkOf('203.0.113.9')).toBe('203.0.113.9');
  expect(networkOf('::ffff:203.0.113.9')).toBe('203.0.113.9');
  expect(networkOf('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
  expect(networkOf('2001:db8:1:2::9')).toBe('2001:db8:1:2');
  expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0');
  expect(networkOf('::1')).toBe('0:0:0:0');
});

test('neighbours share the beginning of their address', () => {
  expect(neighboursOf(networkOf('203.0.113.9'))).toBe('203.0.113');
  expect(neighboursOf(networkOf('2001:db8:1:2:3:4:5:6'))).toBe('2001:db8:1');
});

test('whoever calls is named by the proxy in front of us, and by nobody else', async () => {
  expect(await ask(behindProxy, '203.0.113.9')).toBe('203.0.113.9');
  expect(await ask(behindProxy, ' 2001:db8:1:2:3:4:5:6 ')).toBe('2001:db8:1:2');
  // The website over the private network, for a visitor it knows nothing about.
  expect(await ask(behindProxy)).toBe('10.0.0.7');
  // Without a proxy everybody could say who they are.
  expect(await ask(alone, '203.0.113.9')).toBe('10.0.0.7');
});

test('a limit counts each of them, lets one more through as time passes, and says how long to wait', async () => {
  const { app, clock } = behindProxy;
  const ip = '198.51.100.4';
  expect([await ask(behindProxy, ip), await ask(behindProxy, ip), await ask(behindProxy, ip)]).toEqual([
    ip,
    ip,
    429,
  ]);
  expect(await ask(behindProxy, '198.51.100.5')).toBe('198.51.100.5');
  const refused = await app.inject({ url: '/v1/who', headers: { 'x-real-ip': ip } });
  expect(refused.json()).toMatchObject({ error: { code: 'rate_limited', details: { retryAfterSec: 300 } } });
  await clock.advance('5m');
  expect([await ask(behindProxy, ip), await ask(behindProxy, ip)]).toEqual([ip, 429]);
});
