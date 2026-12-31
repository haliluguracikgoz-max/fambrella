import { and, eq, gt, gte, inArray, isNull, lte, notInArray, type SQL } from 'drizzle-orm';
import {
  alarms,
  devices,
  envelopes,
  invites,
  jobs as jobTable,
  media,
  members,
  messages,
  notifications,
  otpCodes,
  users,
  type Role,
} from '../../db/schema/index.ts';
import type { Member } from '../access.ts';
import type { Server } from '../context.ts';
import type { Ctx } from '../ctx.ts';
import type { JobKind } from '../jobs.ts';
import type { FileStore } from '../media/files.ts';
import { plus } from '../time.ts';
import type { Age } from './age.ts';
import { readMarkers, type Marker, type MarkerKind } from './markers.ts';

/**
 * What has to happen before anybody may use a database that was put back. It knows everything as it was: people who have
 * left are in the family again, somebody who had stopped sharing is seen, an SOS of last week still runs. What was
 * taken back since then is taken back again as far as the markers tell, and what nobody can know is asked again.
 */

/**
 * What becomes of the jobs of that time. `ends`: whatever it would have ended one day ends now. `goes`: it would alarm
 * or remind somebody of what is over. `stays`: it looks at how things are when it runs. A new kind does not compile
 * before somebody has thought about it.
 */
const JOBS: Record<Exclude<JobKind, `test.${string}`>, 'ends' | 'goes' | 'stays'> = {
  'sos.expire': 'ends',
  'trip.expire': 'ends',
  'checkin.expire': 'ends',
  'siren.over': 'ends',
  'timer.over': 'ends',

  'alarm.circle': 'goes',
  'alarm.spared': 'goes',
  'checkin.arrived': 'goes',
  'checkin.step': 'goes',
  'device.silent': 'goes',
  'emergency.silent': 'goes',
  'grant.expire': 'goes',
  'lists.tell': 'goes',
  'mood.low': 'goes',
  'place.settle': 'goes',
  'review.press': 'goes',
  'review.rest': 'goes',
  'review.safe': 'goes',
  'review.walk': 'goes',
  'review.word': 'goes',
  'share.expire': 'goes',
  'siren.again': 'goes',
  'siren.settle': 'goes',
  'sos.again': 'goes',
  'sos.mail': 'goes',
  'sos.report': 'goes',
  'trip.late': 'goes',
  'trip.settle': 'goes',
  'trip.silent': 'goes',

  'accounts.finish': 'stays',
  'auth.signInMail': 'stays',
  'licence.ask': 'stays',
  'licence.turn': 'stays',
  'marker.set': 'stays',
  'meds.clock': 'stays',
  'meds.held': 'stays',
  'meds.stock': 'stays',
  'meds.taken': 'stays',
  'reports.closeAccount': 'stays',
  'reports.mail': 'stays',
  'reports.remove': 'stays',
  'reports.restore': 'stays',
  'reports.suspend': 'stays',
  'review.forget': 'stays',
  'review.renew': 'stays',
  'safety.look': 'stays',
  'silent.contacts': 'stays',
  'system.cleanup': 'stays',
  // One whose time is not up yet still protects somebody. The others are ended, see `endWhatRuns`.
  'timer.alert': 'stays',
  'timer.due': 'stays',
};
const kindsThat = (what: 'ends' | 'goes') =>
  (Object.keys(JOBS) as (keyof typeof JOBS)[]).filter((kind) => JOBS[kind] === what);

/** What the database is missing. */
export interface Gap {
  from: Date;
  until: Date;
  markers: Marker[];
}

/** Null when this database is not an old one. Then nothing here may touch it. */
export async function findGap({ age, files }: { age: Age; files: FileStore }): Promise<Gap | null> {
  const { here, there } = await age.read();
  if (!here || !there || here.step >= there.step) return null;
  return { from: here.at, until: there.at, markers: await readMarkers(files, plus(here.at, '-1m')) };
}

/** Safe to repeat, and when it stops in the middle the database still counts as an old one. */
export async function bringBack(server: Server, files: FileStore, gap: Gap): Promise<void> {
  const { ctx, age } = server;
  await endWhatRuns(server);
  await takeBackAgain(ctx, gap.markers);
  await closeEverything(ctx);
  await adoptFiles(ctx, files);
  await ctx.licence.checkAll();
  await ctx.background.idle();
  await sayNothingOfIt(ctx, gap.from);
  await ctx.db.update(users).set({ restoredAt: ctx.clock.now() });
  await age.lead();
}

/** Nobody can say whether an SOS of that time is over. A phone that is signed out in the middle of one sends SMS. */
async function endWhatRuns({ ctx, jobs }: Server): Promise<void> {
  const isTimeUp = and(
    inArray(jobTable.kind, ['timer.due', 'timer.alert'] satisfies JobKind[]),
    lte(jobTable.runAt, ctx.clock.now()),
  );
  await ctx.db
    .update(jobTable)
    .set({ kind: 'timer.over' satisfies JobKind })
    .where(isTimeUp);
  if (!(await jobs.runNow(kindsThat('ends')))) throw new Error('Something of that time could not be ended');
}

/** What people have done since then to protect themselves, in an order in which nothing stands in the way. */
async function takeBackAgain(ctx: Ctx, markers: Marker[]): Promise<void> {
  const idsOf = (kind: MarkerKind) => new Set(markers.filter((one) => one.kind === kind).map(({ id }) => id));

  const roles = new Map<string, Role>();
  for (const marker of markers) if (marker.kind === 'role') roles.set(marker.id, marker.detail);
  await setRoles(ctx, roles);

  const left = idsOf('left');
  for (const familyId of await familiesOf(ctx, inArray(members.id, [...left]))) {
    const family = await ctx.access.family(familyId);
    const those = family.filter((member) => left.has(member.id));
    if (those.length === family.length) await ctx.accounts.deleteFamily(familyId);
    else for (const member of those) await ctx.accounts.leave(member, { removed: false });
  }
  await removeAgain(ctx, [...idsOf('removed')]);
  for (const userId of idsOf('deleted')) await ctx.accounts.delete(userId);
  await findOwners(ctx);

  const leftOut = new Map<string, string[]>();
  for (const { kind, id, detail } of markers)
    if (kind === 'leftOut') leftOut.set(id, [...(leftOut.get(id) ?? []), detail]);
  for (const [userId, ids] of leftOut) await ctx.emergencies.leaveOut(userId, ids);
  const suspended = new Map<string, 'on' | 'off'>();
  for (const marker of markers) if (marker.kind === 'suspended') suspended.set(marker.id, marker.detail);
  for (const [userId, how] of suspended) {
    await (how === 'on' ? ctx.accounts.suspend(userId) : ctx.accounts.restore(userId));
  }
  for (const userId of idsOf('noHealth')) {
    await ctx.consents.set(userId, 'health', { version: '', given: false });
  }
}

/** Messages, recordings and photos that we have taken away after a report. */
async function removeAgain(ctx: Ctx, ids: string[]): Promise<void> {
  const now = ctx.clock.now();
  const files = [...ids];
  const isIt = inArray(messages.id, ids);
  for (const { mediaId } of await ctx.db.select({ mediaId: messages.mediaId }).from(messages).where(isIt)) {
    if (mediaId) files.push(mediaId);
  }
  const nothing = { body: null, mediaId: null, voiceMs: null, voiceWave: null };
  await ctx.db
    .update(messages)
    .set({ ...nothing, deletedAt: now, removed: true })
    .where(isIt);
  await ctx.db.update(users).set({ photoId: null }).where(inArray(users.photoId, ids));
  await ctx.db.update(media).set({ expiresAt: now }).where(inArray(media.id, files));
}

/** The families in which one of these members is active. */
async function familiesOf(ctx: Ctx, those: SQL): Promise<string[]> {
  const rows = await ctx.db
    .selectDistinct({ id: members.familyId })
    .from(members)
    .where(and(those, eq(members.status, 'active')));
  return rows.map(({ id }) => id);
}

async function setRoles(ctx: Ctx, roles: Map<string, Role>): Promise<void> {
  const isActive = eq(members.status, 'active');
  // The owner last, because there is never more than one.
  for (const [id, role] of [...roles].sort(([, a], [, b]) => Number(a === 'owner') - Number(b === 'owner'))) {
    await ctx.db.transaction(async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.id, id), isActive));
      if (!member) return;
      const before = and(eq(members.familyId, member.familyId), eq(members.role, 'owner'), isActive);
      if (role === 'owner') await tx.update(members).set({ role: 'admin' }).where(before);
      await tx.update(members).set({ role }).where(eq(members.id, id));
    });
  }
}

/** An admin before all others, and of two the one who has been there longer. */
const HEIRS: Role[] = ['admin', 'adult', 'elder', 'caregiver', 'child'];
/** Somebody has handed a family over to a person whom this database does not know, and has gone. */
async function findOwners(ctx: Ctx): Promise<void> {
  const withOwner = await familiesOf(ctx, eq(members.role, 'owner'));
  for (const familyId of await familiesOf(ctx, notInArray(members.familyId, withOwner))) {
    const family = await ctx.access.family(familyId);
    const rank = ({ role, joinedAt }: Member) => HEIRS.indexOf(role) * 1e15 + joinedAt.getTime();
    const [heir] = family.toSorted((a, b) => rank(a) - rank(b));
    if (heir) await ctx.db.update(members).set({ role: 'owner' }).where(eq(members.id, heir.id));
  }
}

/** Nobody sees anybody, no invitation is open, and everybody has to sign in again. */
async function closeEverything(ctx: Ctx): Promise<void> {
  const now = ctx.clock.now();
  await ctx.shares.closeAll();
  const isOpen = and(isNull(invites.usedAt), gt(invites.expiresAt, now));
  await ctx.db.update(invites).set({ expiresAt: now }).where(isOpen);
  await ctx.db.delete(otpCodes);
  const signedIn = await ctx.db.select({ id: devices.id }).from(devices).where(isNull(devices.revokedAt));
  await ctx.accounts.endDevices(signedIn.map(({ id }) => id));
}

const IS_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Photos and recordings that came later belong to nobody here. With a row the clean-up finds and removes them. */
async function adoptFiles(ctx: Ctx, files: FileStore): Promise<void> {
  const rows = await ctx.db.select({ id: media.id }).from(media);
  const known = new Set(rows.map(({ id }) => id));
  const at = ctx.clock.now();
  const nobodys = { kind: 'lost', mime: 'application/octet-stream', size: 0, createdAt: at, expiresAt: at };
  for (const id of await files.list()) {
    // Whatever else somebody has put there is not ours.
    if (IS_ID.test(id) && !known.has(id)) await ctx.db.insert(media).values({ id, ...nobodys });
  }
}

/** Nobody is alarmed, reminded or informed by what the script does, or by what still waited at that time. */
async function sayNothingOfIt(ctx: Ctx, from: Date): Promise<void> {
  await ctx.db.delete(jobTable).where(inArray(jobTable.kind, kindsThat('goes')));
  await ctx.db.delete(envelopes);
  await ctx.db.delete(alarms);
  await ctx.db.delete(notifications).where(gte(notifications.createdAt, from));
}
