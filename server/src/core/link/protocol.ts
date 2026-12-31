import { z } from 'zod';
import { GUARD_STATES } from '../../db/schema/devices.ts';
import { PRIORITIES } from '../../db/schema/link.ts';
import { Battery, Id, Time, Timezone } from '../shapes.ts';

/** The frames and envelopes of `docs/api/device.md`, "The link". */

export const CHANNELS = [
  'sos',
  'siren',
  'checkin',
  'safety',
  'arrivals',
  'meds',
  'chat',
  'calendar',
  'lists',
  'mood',
  'family',
  'service',
  'health',
] as const;
export type Channel = (typeof CHANNELS)[number];

export const SOUNDS = ['none', 'soft', 'default', 'urgent', 'arrive'] as const;
export type Sound = (typeof SOUNDS)[number];

export const Action = z.discriminatedUnion('kind', [
  z.object({
    id: z.string(),
    label: z.string(),
    kind: z.literal('server'),
    token: z.string(),
    input: z.literal('text').optional(),
  }),
  z.object({ id: z.string(), label: z.string(), kind: z.literal('link'), link: z.string() }),
  z.object({ id: z.string(), label: z.string(), kind: z.literal('dial'), phone: z.string() }),
  z.object({ id: z.string(), label: z.string(), kind: z.literal('snooze'), minutes: z.number().int() }),
]);
export type Action = z.output<typeof Action>;

export const Face = z.object({
  name: z.string(),
  colorIndex: z.number().int(),
  photoUrl: z.string().nullable(),
});

export const Envelope = z.object({
  v: z.literal(1),
  id: Id,
  type: z.string(),
  familyId: Id.nullable(),
  /** The member it is about. */
  memberId: Id.nullable(),
  at: Time,
  expiresAt: Time,
  priority: z.enum(PRIORITIES),
  notify: z
    .object({
      channel: z.enum(CHANNELS),
      title: z.string(),
      body: z.string(),
      note: z.string().optional(),
      tag: z.string(),
      link: z.string().nullable(),
      sound: z.enum(SOUNDS),
      face: Face.nullable(),
      ongoing: z.boolean().optional(),
      actions: z.array(Action).max(3),
    })
    .nullable(),
  data: z.record(z.string(), z.unknown()),
});
export type Envelope = z.output<typeof Envelope>;

export const RECEIPT_STATES = ['delivered', 'shown', 'ringing', 'answered', 'failed'] as const;
export type ReceiptState = (typeof RECEIPT_STATES)[number];

export const Receipts = z.object({
  items: z.array(z.object({ id: Id, state: z.enum(RECEIPT_STATES), at: Time })).max(200),
});
export type Receipt = z.output<typeof Receipts>['items'][number];

const KEEPALIVE_SEC = { least: 60, most: 480 };
const KeepaliveSec = z
  .number()
  .transform((sec) => Math.round(Math.min(KEEPALIVE_SEC.most, Math.max(KEEPALIVE_SEC.least, sec))));
const Network = z.enum(['wifi', 'cellular', 'other']);
/** What each guard says. Guards we do not know are kept, because the app may be newer than we are. */
export const Protection = z.record(z.string().max(40), z.enum(GUARD_STATES));

/** Counts up from 1 and is stored with four bytes. */
export const ConfigVersion = z
  .number()
  .int()
  .max(2 ** 31 - 1);

export const PhoneFrame = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    v: z.literal(1),
    network: Network,
    keepaliveSec: KeepaliveSec,
    configVersion: ConfigVersion.nullable(),
    timezone: Timezone,
    battery: Battery.nullable(),
    protection: Protection,
  }),
  Receipts.extend({ type: z.literal('receipts') }),
  z.object({
    type: z.literal('call'),
    id: z.string().min(1).max(64),
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
    /** As written in `docs/api/device.md`: `/device/heartbeat`. */
    path: z.string().regex(/^\/device\/(?!ws\b)[\w/-]+$/),
    body: z.record(z.string(), z.unknown()).nullish(),
  }),
  z.object({ type: z.literal('network'), network: Network, keepaliveSec: KeepaliveSec }),
  z.object({ type: z.literal('pong') }),
]);
export type PhoneFrame = z.output<typeof PhoneFrame>;

/**
 * What came in: a frame; a call we have to refuse, because without an answer the phone would send it for ever; null
 * for something we do not know, for example from an app newer than we are; or no sensible message at all.
 */
export function readFrame(text: string): PhoneFrame | { type: 'refused'; id: string } | null | 'broken' {
  let raw: { type?: unknown; id?: unknown } | null;
  try {
    raw = JSON.parse(text) as typeof raw;
  } catch {
    return 'broken';
  }
  if (typeof raw?.type !== 'string') return 'broken';
  const { success, data } = PhoneFrame.safeParse(raw);
  if (success) return data;
  if (raw.type === 'hello') return 'broken';
  return raw.type === 'call' && typeof raw.id === 'string' ? { type: 'refused', id: raw.id } : null;
}

export type ServerFrame =
  | {
      type: 'welcome';
      serverTime: Date;
      keepaliveSec: number;
      configVersion: number;
      live: { until: Date; intervalSec: number } | null;
    }
  | { type: 'envelope'; envelope: unknown }
  | { type: 'result'; id: string; status: number; body: unknown }
  | { type: 'ping' }
  | { type: 'bye'; reason: 'replaced' | 'revoked' | 'restart' };

export const CLOSE = {
  internal: 1011,
  /** Going down for a new version. */
  restart: 1012,
  /** A frame we do not understand, or no `hello` in time. */
  protocol: 4400,
  revoked: 4401,
  /** No answer to a ping or an envelope. */
  silent: 4408,
  replaced: 4409,
} as const;
