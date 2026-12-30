import { z } from 'zod';
import { EmailAddress, isReviewAddress } from './email.ts';

/** Google's testers cannot read our mails: this address gets none, and its code never changes. */
export interface ReviewAccount {
  email: string;
  code: string;
  /** The family of this account has the paid plan. */
  plus: boolean;
}

function readReviewAccounts(text: string, issues: z.RefinementCtx<string>): ReviewAccount[] {
  const accounts = new Map<string, ReviewAccount>();
  const entries = text.split(',').filter((entry) => entry.trim() !== '');
  for (const entry of entries) {
    const [address, code = '', plan, ...more] = entry.trim().split(':');
    const email = EmailAddress.safeParse(address).data ?? '';
    const isPlan = plan === undefined || plan === 'plus';
    if (isReviewAddress(email) && /^\d{6}$/.test(code) && isPlan && more.length === 0) {
      accounts.set(email, { email, code, plus: plan === 'plus' });
    }
  }
  if (accounts.size < entries.length) {
    issues.addIssue('only name@review.fambrella.online:six digits, perhaps with :plus, separated by commas');
  }
  return [...accounts.values()];
}

const optional = z
  .string()
  .optional()
  .transform((text) => text?.trim() || undefined);

const Schema = z.object({
  APP_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().default(8787),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),

  DATABASE_URL: z.string().default('postgres://fambrella@127.0.0.1:54329/fambrella'),
  /** Everything that must be signed or hidden is derived from this. Changing it signs nobody out but ends open links. */
  SECRET: z.string().min(32).default('development only, never used in production'),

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
  'API_URL',
  'RESEND_API_KEY',
  'S3_ENDPOINT',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

export type Env = z.infer<typeof Schema>;

/** Reads the environment. Production refuses to start with a missing or default value. */
export function readEnv(source: Record<string, string | undefined>): Env {
  const env = Schema.parse(source);
  if (env.APP_ENV === 'production') {
    const missing = PRODUCTION_NEEDS.filter((name) => !source[name]?.trim());
    if (missing.length > 0) throw new Error(`Missing in production: ${missing.join(', ')}`);
  }
  return env;
}
