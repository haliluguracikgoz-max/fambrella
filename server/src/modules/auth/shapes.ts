import { z } from 'zod';
import { EmailAddress } from '../../core/email.ts';
import { LANGS } from '../../core/i18n.ts';
import { Id, line, Time, Timezone, westernDigits } from '../../core/shapes.ts';
import { DEVICE_KINDS, PLATFORMS } from '../../db/schema/index.ts';
import { Profile } from '../me/profile.ts';

/** See "Sign-in" in `docs/api/core.md`. */
export const DeviceInfo = z.object({
  installId: Id,
  kind: z.enum(DEVICE_KINDS),
  platform: z.enum(PLATFORMS),
  model: line(100),
  osVersion: line(50),
  appVersion: line(50),
  lang: z.enum(LANGS),
  timezone: Timezone,
});
export type DeviceInfo = z.output<typeof DeviceInfo>;

/** A code that was copied brings spaces along. */
export const Code = z
  .string()
  .max(40)
  .overwrite((text) => westernDigits(text).replace(/\D/g, ''))
  .regex(/^\d{6}$/);

export const CodeRequest = z.object({ email: EmailAddress, lang: z.enum(LANGS) });
export type CodeRequest = z.output<typeof CodeRequest>;
/** A time: only people with an account get a code now, and somebody new from then on. */
export const CodeSent = z.object({ newcomersFrom: Time.nullable() });

export const SignIn = z.object({
  email: EmailAddress,
  code: Code,
  device: DeviceInfo,
  /** The version of the terms the person has read before asking for the code. */
  terms: line(40),
});
export type SignIn = z.output<typeof SignIn>;

/** From the website. `families`: those the person owns with others go along. */
export const Deletion = z.object({
  email: EmailAddress,
  code: Code,
  families: z.literal('delete').optional(),
});
export type Deletion = z.output<typeof Deletion>;

export const RefreshToken = z.object({ refreshToken: z.string().max(200) });

export const Tokens = z.object({ accessToken: z.string(), accessExpiresAt: Time, refreshToken: z.string() });
export type Tokens = z.output<typeof Tokens>;

export const AuthResult = Tokens.extend({
  deviceId: Id,
  deviceToken: z.string(),
  user: Profile,
  isNewUser: z.boolean(),
});
export type AuthResult = z.output<typeof AuthResult>;
