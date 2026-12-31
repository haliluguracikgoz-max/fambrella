import { z } from 'zod';
import { EmailAddress, isReviewAddress } from './email.ts';
import { plus } from './time.ts';

/** Google's testers cannot read our mails: this address gets none, and its code never changes. */
export interface ReviewAccount {
  email: string;
  code: string;
  /** They have to buy: their trial is over from the first moment. Otherwise the licence has no end. */
  ended: boolean;
}

function readReviewAccounts(text: string, issues: z.RefinementCtx<string>): ReviewAccount[] {
  const accounts = new Map<string, ReviewAccount>();
  const entries = text.split(',').filter((entry) => entry.trim() !== '');
  for (const entry of entries) {
    const [address, code = '', word, ...more] = entry.trim().split(':');
    const email = EmailAddress.safeParse(address).data ?? '';
    const isKnown = word === undefined || word === 'ended';
    if (isReviewAddress(email) && /^\d{6}$/.test(code) && isKnown && more.length === 0) {
      accounts.set(email, { email, code, ended: word === 'ended' });
    }
  }
  if (accounts.size < entries.length) {
    issues.addIssue('only name@review.fambrella.online:six digits, perhaps with :ended, separated by commas');
  }
  return [...accounts.values()];
}

const optional = z
  .string()
  .optional()
  .transform((text) => text?.trim() || undefined);

/** Off unless somebody writes `true`. Another word is a mistake that nobody would notice. */
const off = optional.pipe(z.enum(['true', 'false']).default('false')).transform((word) => word === 'true');

const Schema = z.object({
  APP_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().default(8787),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),

  DATABASE_URL: z.string().default('postgres://fambrella@127.0.0.1:54329/fambrella'),
  /** Everything that must be signed or hidden is derived from this. Changing it signs nobody out but ends open links. */
  SECRET: z.string().min(32).default('development only, never used in production'),

  /** Finds the licence of an e-mail address again. It never changes, see "Secrets" in `docs/ARCHITECTURE.md`. */
  LICENCE_SECRET: z.string().min(32).default('development only, never used in production'),
  /** What somebody whose licence has ended still gets of an emergency: `open` everything, `closed` nothing. */
  LICENCE_ALARMS: z.enum(['open', 'closed']).default('open'),
  /** Until this day everybody has everything, for a test that is longer than the free days. See `core/licence.ts`. */
  LICENCE_OPEN_UNTIL: optional
    .pipe(z.iso.date().optional())
    .transform((day) => (day ? new Date(`${day}T00:00:00.000Z`) : undefined)),
  /** What somebody buys with a test card counts for everybody, and not only for the testers of the shops. */
  LICENCE_TEST_PURCHASES: off,

  /** The shop. Without the first two nobody can buy, and nothing is renewed. The key may only read, see `docs/api/core.md`. */
  REVENUECAT_PROJECT_ID: optional,
  REVENUECAT_KEY: optional,
  /** What its calls carry: a header we have chosen, and a signature with the secret they have given us. */
  REVENUECAT_HOOK_AUTHORIZATION: optional,
  REVENUECAT_HOOK_SECRET: optional,

  /** This server as clients reach it. */
  API_URL: z.url().default('http://localhost:8787'),
  /** The website; invitations point to it. */
  WEB_URL: z.url().default('https://www.fambrella.online'),
  /** The header in which the proxy in front of us names the client; `x-real-ip` on Railway. Empty: nobody is in front. */
  CLIENT_IP_HEADER: optional.transform((name) => name?.toLowerCase()),

  REVIEW_ACCOUNTS: z.string().default('').transform(readReviewAccounts),

  RESEND_API_KEY: optional,
  MAIL_FROM: z.string().default('Fambrella <login@fambrella.online>'),
  MAIL_REPLY_TO: optional,
  MAIL_DAILY_LIMIT: z.coerce.number().int().positive().default(100),
  MAIL_MONTHLY_LIMIT: z.coerce.number().int().positive().default(3000),

  S3_ENDPOINT: optional,
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: optional,
  S3_ACCESS_KEY_ID: optional,
  S3_SECRET_ACCESS_KEY: optional,
  /** Used while no bucket is set. Not allowed in production, where the disk is lost with every deployment. */
  MEDIA_DIR: z.string().default('.media'),
});

const PRODUCTION_NEEDS = [
  'DATABASE_URL',
  'SECRET',
  'LICENCE_SECRET',
  'API_URL',
  // Without it all callers look like one, and after ten of them nobody new could sign in.
  'CLIENT_IP_HEADER',
  'RESEND_API_KEY',
  'S3_ENDPOINT',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

export type Env = z.infer<typeof Schema>;

/** One without the other would look as if it worked. */
const PAIRS = [
  ['REVENUECAT_PROJECT_ID', 'REVENUECAT_KEY'],
  ['REVENUECAT_HOOK_AUTHORIZATION', 'REVENUECAT_HOOK_SECRET'],
] as const;

/** Further away it would be forgotten, and nobody would ever pay. */
const OPEN_AT_MOST = '60d';

/** Reads the environment. Production refuses to start with a missing or default value. */
export function readEnv(source: Record<string, string | undefined>, now = new Date()): Env {
  // Our image is only for production. Without its name it would start with secrets that everybody can read here.
  const APP_ENV = source.APP_ENV ?? (source.NODE_ENV === 'production' ? 'production' : undefined);
  const env = Schema.parse({ ...source, APP_ENV });
  for (const [one, other] of PAIRS) {
    if (!env[one] !== !env[other]) throw new Error(`Only together: ${one}, ${other}`);
  }
  if (env.LICENCE_OPEN_UNTIL && env.LICENCE_OPEN_UNTIL > plus(now, OPEN_AT_MOST)) {
    throw new Error('LICENCE_OPEN_UNTIL is more than 60 days away');
  }
  if (env.APP_ENV === 'production') {
    const missing = PRODUCTION_NEEDS.filter((name) => !source[name]?.trim());
    if (missing.length > 0) throw new Error(`Missing in production: ${missing.join(', ')}`);
  }
  return env;
}
