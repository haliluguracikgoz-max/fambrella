import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { openDatabase } from '../src/core/db.ts';
import { readEnv } from '../src/core/env.ts';
import { createJobs } from '../src/core/jobs.ts';
import { createLogger } from '../src/core/log.ts';
import { systemClock as clock } from '../src/core/time.ts';
import type { ReportOutcome, ReportReason } from '../src/db/schema/index.ts';
import {
  closeReport,
  decide,
  dueAt,
  openReports,
  readFile,
  readReport,
  type OpenedReport,
} from '../src/modules/reports/desk.ts';

/**
 * node scripts/reports.ts                     what is waiting, the most urgent first
 * node scripts/reports.ts show <id> [folder]  one report; with a folder the photo or recording is saved there
 * node scripts/reports.ts close <id>          nothing has to be done
 * node scripts/reports.ts suspend <id>        what suspending the account means; with --yes it happens
 * node scripts/reports.ts restore <id>        the account may do everything again
 *
 * Needs the DATABASE_URL of the server. What it prints is private: do not copy it into mails, chats or tickets.
 */
const env = readEnv(process.env);
const log = createLogger('error');
const database = openDatabase(env.DATABASE_URL, log, { maxConnections: 2 });
const desk = { db: database.db, clock, jobs: createJobs({ database, clock, log }) };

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

function describe(report: OpenedReport): string[] {
  const { content, together } = report;
  const { message } = content;
  const decided = report.outcome === 'suspended' ? 'account suspended' : 'closed without anything';
  const words = message?.deletedAt
    ? `(deleted by the author ${time(message.deletedAt)}, before it was reported)`
    : (message?.body ?? `(voice message, ${Math.round((message?.voiceMs ?? 0) / 1000)} seconds)`);
  return [
    line('Report', report.id),
    line('Reason', REASON[report.reason]),
    line('Came', time(report.createdAt)),
    report.closedAt
      ? line('Decided', `${time(report.closedAt)}, ${decided}`)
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

async function suspend(id: string, yes: boolean): Promise<void> {
  const report = await opened(id);
  const { by, about } = report.content;
  if (!report.userId) return say('The account no longer exists. Nothing is to be suspended.');
  if (!yes) {
    const smallest = Math.min(...report.together.map((family) => family.people));
    const guess =
      report.content.message?.where === 'direct'
        ? `knows who reported it: only ${by} could read that message`
        : `can guess who reported it${Number.isFinite(smallest) ? `, easily in a family of ${people(smallest)}` : ''}`;
    return say(
      `${about} can then no longer write, ask, ring or invite, in any family.`,
      'SOS, position, reminders and all alerts go on: a report must never take away somebody’s protection.',
      '',
      `${about} notices it at once and ${guess}.`,
      `Think of ${by} first. If they may be in danger, write to them before you do this.`,
      '',
      `To go on: node scripts/reports.ts suspend ${id} --yes`,
    );
  }
  await decide(desk, id, 'suspend');
  say((await isDone(id, 'suspended')) ? `${about} is suspended.` : LATER);
}

async function restore(id: string): Promise<void> {
  const { outcome, userId, content } = await opened(id);
  if (outcome !== 'suspended' || !userId) return say('No account was suspended because of this report.');
  await decide(desk, id, 'restore');
  say((await isDone(id, 'nothing')) ? `${content.about} can write, ask, ring and invite again.` : LATER);
}

const LATER = 'The server has not answered. It does so as soon as it runs again.';
/** The running server does the work. It usually takes a second. */
async function isDone(id: string, outcome: ReportOutcome): Promise<boolean> {
  for (let i = 0; i < 20; i += 1) {
    await sleep(500);
    if ((await readReport(desk, id))?.outcome === outcome) return true;
  }
  return false;
}

async function opened(id: string): Promise<OpenedReport> {
  const report = await readReport(desk, id);
  if (!report) throw new Error('There is no report with this id. Decided ones are deleted after 90 days.');
  return report;
}

const USE = 'Use: list | show <id> [folder] | close <id> | suspend <id> | restore <id>';
const [command = 'list', id = '', ...rest] = process.argv.slice(2);
try {
  if (command === 'list') await list();
  else if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error(USE);
  else if (command === 'show') await show(id, rest[0]);
  else if (command === 'close')
    say((await closeReport(desk, id)) ? 'Closed.' : 'There is no open report with this id.');
  else if (command === 'suspend') await suspend(id, rest.includes('--yes'));
  else if (command === 'restore') await restore(id);
  else throw new Error(USE);
} catch (error) {
  process.exitCode = 1;
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
} finally {
  await database.close();
}
