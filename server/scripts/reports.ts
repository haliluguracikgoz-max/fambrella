import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { openDatabase } from '../src/core/db.ts';
import { readEnv } from '../src/core/env.ts';
import { createJobs } from '../src/core/jobs.ts';
import { createLogger } from '../src/core/log.ts';
import { systemClock as clock } from '../src/core/time.ts';
import type { ReportReason } from '../src/db/schema/index.ts';
import {
  addressOf,
  closeReport,
  decide,
  dueAt,
  familiesLeftBy,
  isStillThere,
  openReports,
  readFile,
  readReport,
  takeBack,
  type OpenedReport,
} from '../src/modules/reports/desk.ts';

/**
 * node scripts/reports.ts                     what is waiting, the most urgent first
 * node scripts/reports.ts show <id> [folder]  one report; with a folder the photo or recording is saved there
 * node scripts/reports.ts close <id>          nothing has to be done
 * node scripts/reports.ts remove <id>         what taking away the message or the photo means; with --yes it happens
 * node scripts/reports.ts suspend <id>        the same for suspending the account
 * node scripts/reports.ts restore <id>        a suspended account may do everything again
 * node scripts/reports.ts close-account <id>  what closing the account means; with --yes it happens, and for good
 *
 * Needs the DATABASE_URL of the server. What it prints is private: do not copy it into mails, chats or tickets.
 */
const env = readEnv(process.env);
const log = createLogger('error');
const database = openDatabase(env.DATABASE_URL, log, { maxConnections: 2 });
// It only plans jobs. The server that runs beside this script does them.
const neighbour = { isThere: () => true };
const desk = { db: database.db, clock, jobs: createJobs({ database, clock, log, neighbour }) };

const say = (...lines: string[]): void => {
  process.stdout.write(`${lines.join('\n')}\n`);
};
const time = (at: Date | string) => `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const people = (count: number) => (count === 1 ? '1 person' : `${count} people`);
const REASON: Record<ReportReason, string> = {
  harassment: 'Insult or harassment',
  sexual: 'Sexual content',
  child: 'HARM TO A CHILD',
  danger: 'DANGER',
  other: 'Something else',
};

async function list(): Promise<void> {
  const waiting = await openReports(desk);
  if (waiting.length === 0) say('Nothing is waiting.');
  for (const report of waiting) {
    const due = dueAt(report);
    const late = due < clock.now() ? ', LATE' : '';
    say(`${report.id}  ${REASON[report.reason]}, ${report.kind}, act before ${time(due)}${late}`);
  }
}

/** One label and its text in two columns; further lines stay below the text. */
const line = (label: string, text: string) =>
  `${label.padEnd(10)}${text.replaceAll('\n', `\n${' '.repeat(10)}`)}`;

/** The message, the recording or the photo. Null for a report about a person as such. */
const thing = ({ kind, content }: OpenedReport) =>
  kind === 'member' ? null : kind === 'photo' ? 'photo' : content.message?.voiceMs ? 'recording' : 'message';

function decision(report: OpenedReport): string {
  const done = [
    ...(report.removedAt ? [`${thing(report)} removed`] : []),
    ...(report.outcome === 'nothing' || !report.outcome ? [] : [`account ${report.outcome}`]),
  ];
  return done.join(', ') || 'closed without anything';
}

function describe(report: OpenedReport): string[] {
  const { content, together } = report;
  const { message } = content;
  const words = message?.deletedAt
    ? `(deleted by the author ${time(message.deletedAt)}, before it was reported)`
    : (message?.body ?? `(voice message, ${Math.round((message?.voiceMs ?? 0) / 1000)} seconds)`);
  return [
    line('Report', report.id),
    line('Reason', REASON[report.reason]),
    line('Came', time(report.createdAt)),
    report.closedAt
      ? line('Decided', `${time(report.closedAt)}, ${decision(report)}`)
      : line('Act', `before ${time(dueAt(report))}`),
    line('By', content.by),
    line('About', `${content.about}${report.userId ? '' : ' (the account no longer exists)'}`),
    line('Others', `${report.others} more about the same account`),
    ...together.map((family) => line('Family', `${family.name}, ${people(family.people)}`)),
    ...(message
      ? [
          line(
            'Where',
            message.where === 'family' ? 'in the family conversation' : 'in a private conversation',
          ),
          line('Written', time(message.at)),
          line('Message', words),
        ]
      : [line('What', report.kind === 'photo' ? 'the photo of this person' : 'the person')]),
    line('Note', report.note ?? '-'),
    ...(report.fileSize ? [line('File', `${report.fileType}, ${Math.ceil(report.fileSize / 1024)} KB`)] : []),
  ];
}

async function show(id: string, folder?: string): Promise<void> {
  const report = await opened(id);
  say(...describe(report));
  const file = folder ? await readFile(desk, id) : null;
  if (!folder || !file) return;
  const path = join(resolve(folder), `${id}.${file.type.split('/')[1]?.replace('mp4', 'm4a') ?? 'bin'}`);
  await writeFile(path, file.bytes);
  say(line('Saved', path));
}

/** Nobody is told who reported it, but they can work it out. That is what whoever decides has to think of. */
async function whoCouldBeInDanger({ content, together, reporterId }: OpenedReport): Promise<string[]> {
  const { by, about, message } = content;
  const smallest = Math.min(...together.map((family) => family.people));
  const guess =
    message?.where === 'direct'
      ? `knows who reported it: only ${by} could read that message`
      : `can guess who reported it${Number.isFinite(smallest) ? `, easily in a family of ${people(smallest)}` : ''}`;
  const address = await addressOf(desk, reporterId);
  return [
    `${about} notices it at once and ${guess}.`,
    `Think of ${by} first. If they may be in danger, write to them before you do this${address ? `: ${address}` : ''}.`,
  ];
}

const forTheAuthorities = (id: string) => [
  'The report keeps what was reported for 90 days after your last decision, and at most a year after it came.',
  `For the authorities: node scripts/reports.ts show ${id} <folder>. Delete that copy once they have it.`,
];
const goOn = (command: string, id: string) => [
  '',
  `To go on: node scripts/reports.ts ${command} ${id} --yes`,
];

async function remove(id: string, yes: boolean): Promise<void> {
  const report = await opened(id);
  const { about } = report.content;
  const what = thing(report);
  if (!what)
    return say(
      'This report is about a person. There is nothing to remove, only an account to suspend or to close.',
    );
  if (!(await isStillThere(desk, report))) {
    return say(`The ${what} is gone already. Nothing is to be removed.`);
  }
  if (!yes) {
    return say(
      what === 'photo'
        ? `The photo of ${about} goes from every screen. The family sees the first letter of the name instead.`
        : `The ${what} goes from every phone, for ${about} too. In its place stands that it was removed.`,
      'It cannot be brought back, and nobody is told who reported it.',
      '',
      ...(await whoCouldBeInDanger(report)),
      '',
      ...forTheAuthorities(id),
      ...goOn('remove', id),
    );
  }
  await decide(desk, id, 'remove');
  say((await isDone(id, ({ removedAt }) => removedAt !== null)) ? `The ${what} is gone.` : LATER);
}

async function suspend(id: string, yes: boolean): Promise<void> {
  const report = await opened(id);
  const { about } = report.content;
  if (!report.userId) return say('The account no longer exists. Nothing is to be suspended.');
  if (!yes) {
    return say(
      `${about} can then no longer write, ask, ring or invite, in any family.`,
      'SOS, position, reminders and all alerts go on: a report must never take away somebody’s protection.',
      '',
      ...(await whoCouldBeInDanger(report)),
      ...goOn('suspend', id),
    );
  }
  await decide(desk, id, 'suspend');
  say((await isDone(id, ({ outcome }) => outcome === 'suspended')) ? `${about} is suspended.` : LATER);
}

async function closeAccount(id: string, yes: boolean): Promise<void> {
  const report = await opened(id);
  const { about } = report.content;
  if (!report.userId) return say('The account no longer exists. Nothing is to be closed.');
  if (!yes) {
    const left = await familiesLeftBy(desk, report.userId);
    return say(
      `Everything about ${about} goes, as if they had deleted the account: they are signed out on every device,`,
      'and no SOS of theirs reaches anybody any more. If one is running, it goes on until it is over.',
      'It cannot be taken back. Suspending can, and leaves them SOS and position.',
      '',
      ...left.map(({ name, others, heir }) =>
        heir
          ? `The family ${name} goes to ${heir}, who is told so.`
          : `The family ${name} is DELETED, because nobody else in it can own one. Who is left (${people(others)}) reads that no SOS arrives there any more.`,
      ),
      `A family that goes on reads that ${about} has left, and neither why nor that it was us.`,
      '',
      ...(await whoCouldBeInDanger(report)),
      '',
      'Our terms promise to tell them why in writing and to leave time for downloading their data, except when',
      `somebody is in danger. Their address, which is gone afterwards: ${await addressOf(desk, report.userId)}`,
      'They can sign up again with it. A subscription goes on in Google Play until they cancel it there.',
      '',
      `Afterwards the report no longer says who it was. If the authorities need the name, write it down now.`,
      ...forTheAuthorities(id),
      ...goOn('close-account', id),
    );
  }
  await decide(desk, id, 'closeAccount');
  say(
    (await isDone(id, ({ outcome }) => outcome === 'closed')) ? `The account of ${about} is closed.` : LATER,
  );
}

async function restore(id: string): Promise<void> {
  const { content } = await opened(id);
  if (!(await takeBack(desk, id)))
    return say('No account is suspended because of this report, and none is going to be.');
  say(
    (await isDone(id, ({ outcome }) => outcome === 'nothing'))
      ? `${content.about} can write, ask, ring and invite again.`
      : LATER,
  );
}

const LATER = 'The server has not answered. It does so as soon as it runs again.';
/** The running server does the work. It usually takes a second. */
async function isDone(id: string, shows: (report: OpenedReport) => boolean): Promise<boolean> {
  for (let i = 0; i < 20; i += 1) {
    await sleep(500);
    const report = await readReport(desk, id);
    if (report && shows(report)) return true;
  }
  return false;
}

async function opened(id: string): Promise<OpenedReport> {
  const report = await readReport(desk, id);
  if (!report) throw new Error('There is no report with this id. Decided ones are deleted after 90 days.');
  return report;
}

const USE =
  'Use: list | show <id> [folder] | close <id> | remove <id> | suspend <id> | restore <id> | close-account <id>';
const [command = 'list', id = '', ...rest] = process.argv.slice(2);
try {
  if (command === 'list') await list();
  else if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error(USE);
  else if (command === 'show') await show(id, rest[0]);
  else if (command === 'close')
    say((await closeReport(desk, id)) ? 'Closed.' : 'There is no open report with this id.');
  else if (command === 'remove') await remove(id, rest.includes('--yes'));
  else if (command === 'suspend') await suspend(id, rest.includes('--yes'));
  else if (command === 'restore') await restore(id);
  else if (command === 'close-account') await closeAccount(id, rest.includes('--yes'));
  else throw new Error(USE);
} catch (error) {
  process.exitCode = 1;
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
} finally {
  await database.close();
}
