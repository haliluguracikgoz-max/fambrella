import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '../../core/ctx.ts';
import { AppError } from '../../core/errors.ts';
import { Day, TimeOfDay } from '../../core/shapes.ts';
import {
  CRASH_SENSITIVITIES,
  safetySettings,
  SIREN_ALLOW,
  type SafetySettingsRow,
} from '../../db/schema/index.ts';

const Minutes = z.number().int().min(1).max(240);

export const SafetySettings = z.object({
  inactivity: z.object({
    enabled: z.boolean(),
    /** Without a sign of the person, within one day and between `from` and `to`. */
    hours: z.number().int().min(1).max(24),
    from: TimeOfDay,
    to: TimeOfDay,
    /** The day on which it starts again by itself, for example after a stay in hospital. */
    pausedUntil: Day.nullable(),
  }),
  /** Minutes after the first question. */
  escalation: z.object({ louderMin: Minutes, closeMin: Minutes, familyMin: Minutes }),
  battery: z.object({ alertPct: z.number().int().min(5).max(50) }),
  unreachable: z.object({ tellClose: z.boolean() }),
  crash: z.object({ enabled: z.boolean(), sensitivity: z.enum(CRASH_SENSITIVITIES) }),
  siren: z.object({ allow: z.enum(SIREN_ALLOW) }),
});
export type SafetySettings = z.output<typeof SafetySettings>;

export const DEFAULTS: SafetySettings = {
  inactivity: { enabled: false, hours: 4, from: '09:00', to: '22:00', pausedUntil: null },
  escalation: { louderMin: 5, closeMin: 10, familyMin: 20 },
  battery: { alertPct: 15 },
  unreachable: { tellClose: false },
  crash: { enabled: false, sensitivity: 'normal' },
  siren: { allow: 'family' },
};

const fromRow = (row: SafetySettingsRow): SafetySettings => ({
  inactivity: {
    enabled: row.inactivityEnabled,
    hours: row.inactivityHours,
    from: row.inactivityFrom,
    to: row.inactivityTo,
    pausedUntil: row.inactivityPausedUntil,
  },
  escalation: { louderMin: row.louderMin, closeMin: row.closeMin, familyMin: row.familyMin },
  battery: { alertPct: row.batteryAlertPct },
  unreachable: { tellClose: row.unreachableTellClose },
  crash: { enabled: row.crashEnabled, sensitivity: row.crashSensitivity },
  siren: { allow: row.sirenAllow },
});

const toRow = ({ inactivity, escalation, battery, unreachable, crash, siren }: SafetySettings) => ({
  inactivityEnabled: inactivity.enabled,
  inactivityHours: inactivity.hours,
  inactivityFrom: inactivity.from,
  inactivityTo: inactivity.to,
  inactivityPausedUntil: inactivity.pausedUntil,
  ...escalation,
  batteryAlertPct: battery.alertPct,
  unreachableTellClose: unreachable.tellClose,
  crashEnabled: crash.enabled,
  crashSensitivity: crash.sensitivity,
  sirenAllow: siren.allow,
});

/** By member id, for everybody who is asked for. */
export async function settingsOfAll(ctx: Ctx, memberIds: string[]): Promise<Map<string, SafetySettings>> {
  const rows =
    memberIds.length === 0
      ? []
      : await ctx.db.select().from(safetySettings).where(inArray(safetySettings.memberId, memberIds));
  const stored = new Map(rows.map((row) => [row.memberId, fromRow(row)]));
  return new Map(memberIds.map((id) => [id, stored.get(id) ?? DEFAULTS]));
}

export async function settingsOf(ctx: Ctx, memberId: string): Promise<SafetySettings> {
  return (await settingsOfAll(ctx, [memberId])).get(memberId) ?? DEFAULTS;
}

/** Since when we look after a member. Null: we do not. */
export async function watchedSince(ctx: Ctx, memberId: string): Promise<Date | null> {
  const [row] = await ctx.db
    .select({ since: safetySettings.inactivitySince })
    .from(safetySettings)
    .where(eq(safetySettings.memberId, memberId));
  return row?.since ?? null;
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** What the single fields cannot check. The sentences are fit to show. */
export function check({ inactivity, escalation }: SafetySettings): void {
  if (minutesOf(inactivity.to) - minutesOf(inactivity.from) < inactivity.hours * 60) {
    throw new AppError('invalid_request', {
      text: { key: 'safety.hoursDoNotFit', params: { hours: inactivity.hours } },
      details: { field: 'inactivity' },
    });
  }
  if (!(escalation.louderMin < escalation.closeMin && escalation.closeMin < escalation.familyMin)) {
    throw new AppError('invalid_request', {
      text: { key: 'safety.stepsOutOfOrder' },
      details: { field: 'escalation' },
    });
  }
}

/** Returns what was there before. Must run in a transaction together with what follows from it. */
export async function store(
  ctx: Ctx,
  memberId: string,
  settings: SafetySettings,
  by: string,
): Promise<SafetySettings> {
  const now = ctx.clock.now();
  const here = eq(safetySettings.memberId, memberId);
  const [old] = await ctx.db.select().from(safetySettings).where(here).for('update');
  const before = old ? fromRow(old) : DEFAULTS;
  // Whoever switches it on at three is not asked at once because nothing was heard since ten.
  const goesOn =
    before.inactivity.enabled && before.inactivity.pausedUntil === settings.inactivity.pausedUntil;
  const inactivitySince = settings.inactivity.enabled ? (goesOn && old?.inactivitySince) || now : null;
  const values = { ...toRow(settings), inactivitySince, updatedAt: now, updatedBy: by };
  await ctx.db
    .insert(safetySettings)
    .values({ memberId, ...values })
    .onConflictDoUpdate({ target: safetySettings.memberId, set: values });
  return before;
}

export type SirenAllow = SafetySettings['siren']['allow'];

/** Who may sound a siren on the phones of these members. Whoever never changed it lets the whole family. */
export async function sirenAllow(ctx: Ctx, memberIds: string[]): Promise<Map<string, SirenAllow>> {
  const all = await settingsOfAll(ctx, memberIds);
  return new Map([...all].map(([id, settings]) => [id, settings.siren.allow]));
}
