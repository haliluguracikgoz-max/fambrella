// The licence from end to end: the data layer of the app against the real server, one e-mail on several phones.
//
//   node tool/sim/licence.mjs        needs `npm ci` in server/ and Flutter in the PATH
//
// It starts the server with a database of its own and beside it a small RevenueCat, which answers in their v2 format and
// sends signed hooks. Then `app/test/real/licence_test.dart` signs in, buys and looks. No key of RevenueCat is needed,
// and nothing leaves this PC.
import { spawn } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startServer } from './lib/server.mjs';

/** `SIM_APP`: the app of another checkout. */
const APP = process.env.SIM_APP ?? fileURLToPath(new URL('../../app', import.meta.url));
const SECRET = randomBytes(16).toString('hex');
const AUTHORIZATION = `Bearer ${randomBytes(16).toString('hex')}`;
const YEAR = 365 * 86_400_000;

/** By the id of the licence, which is all RevenueCat knows of a person. */
const customers = new Map();
let isDown = false;
let server;

const bought = (id) => {
  if (!customers.has(id)) customers.set(id, { subscriptions: [], purchases: [] });
  return customers.get(id);
};
/** The clock of the server jumps in the test, and what is bought has to fit it. */
const clock = async () => Date.parse((await (await fetch(`${server.api}/v1/dev/clock`)).json()).now);

async function callHook(licenceId, type) {
  const event = { id: randomUUID(), type, app_user_id: licenceId, original_app_user_id: licenceId, aliases: [licenceId] };
  const body = JSON.stringify({ api_version: '1.0', event });
  const at = Math.floor((await clock()) / 1000);
  const signature = createHmac('sha256', SECRET).update(`${at}.${body}`).digest('hex');
  const { status } = await fetch(`${server.api}/v1/hooks/revenuecat`, {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      authorization: AUTHORIZATION,
      'x-revenuecat-webhook-signature': `t=${at},v1=${signature}`,
    },
  });
  if (status !== 200) throw new Error(`The hook was answered with ${status}`);
}

/** What the test can do to our RevenueCat: `POST /buy?id=…&product=…&hook=INITIAL_PURCHASE`. */
const actions = {
  '/buy': async ({ id, product }) => {
    const now = await clock();
    const common = { id: randomUUID(), store: 'play_store', environment: 'sandbox' };
    if (product === 'year')
      bought(id).purchases.push({ ...common, object: 'purchase', purchased_at: now, quantity: 1, status: 'owned' });
    else
      bought(id).subscriptions.push({
        ...common,
        object: 'subscription',
        status: 'active',
        gives_access: true,
        auto_renewal_status: 'will_renew',
        current_period_ends_at: now + YEAR,
        ends_at: now + YEAR,
      });
  },
  '/expire': async ({ id }) => {
    const over = (await clock()) - 1000;
    for (const one of bought(id).subscriptions)
      Object.assign(one, {
        status: 'expired',
        gives_access: false,
        auto_renewal_status: 'will_not_renew',
        current_period_ends_at: over,
        ends_at: over,
      });
  },
  '/down': async ({ is }) => {
    isDown = is === 'yes';
  },
};

const revenueCat = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const say = (status, body = {}) =>
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  try {
    const [, id, what] = /\/customers\/([^/]+)\/(subscriptions|purchases)$/.exec(pathname) ?? [];
    if (what) {
      if (isDown) return say(503);
      return customers.has(id) ? say(200, { object: 'list', items: bought(id)[what], next_page: null }) : say(404);
    }
    const query = Object.fromEntries(searchParams);
    if (!actions[pathname]) return say(404);
    await actions[pathname](query);
    if (query.hook) await callHook(query.id, query.hook);
    say(200);
  } catch (error) {
    say(500, { error: String(error) });
  }
}).listen(0, '127.0.0.1');
await once(revenueCat, 'listening');
const shop = `http://127.0.0.1:${revenueCat.address().port}`;

// The server asks `api.revenuecat.com`. In this one process that name leads to us.
const redirect = join(tmpdir(), `revenuecat-${randomUUID()}.mjs`);
writeFileSync(
  redirect,
  `const real = globalThis.fetch;
globalThis.fetch = (url, init) => real(String(url).replace('https://api.revenuecat.com', '${shop}'), init);
`,
);

let code = 1;
try {
  server = await startServer({
    purpose: 'licence',
    fresh: true,
    env: {
      NODE_OPTIONS: `--import ${pathToFileURL(redirect)}`,
      REVENUECAT_PROJECT_ID: 'proj1',
      REVENUECAT_KEY: 'only-for-this-test',
      REVENUECAT_HOOK_SECRET: SECRET,
      REVENUECAT_HOOK_AUTHORIZATION: AUTHORIZATION,
    },
  });
  const flutter = process.platform === 'win32' ? ['cmd', '/c', 'flutter'] : ['flutter'];
  const args = ['--suppress-analytics', 'test', '--timeout', '240s'];
  args.push(`--dart-define=REAL_API=${server.api}`, `--dart-define=REAL_SHOP=${shop}`, 'test/real/licence_test.dart');
  const [program, ...before] = flutter;
  const test = spawn(program, [...before, ...args], { cwd: APP, stdio: 'inherit' });
  [code] = await once(test, 'exit');
  if (code !== 0) console.log(server.log.slice(-25).join('\n'));
} finally {
  await server?.stop();
  revenueCat.closeAllConnections();
  revenueCat.close();
  rmSync(redirect, { force: true });
}
process.exit(code ?? 1);
