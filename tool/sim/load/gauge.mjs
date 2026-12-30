// What a server, its database and the phones feel while many people use them.

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { PORT as DATABASE_PORT } from '../../pg.mjs';

const pg = createRequire(new URL('../../../server/package.json', import.meta.url))('pg');
const TICKS = 100; // per second, on every Linux we use

/** Milliseconds by kind of call. */
export class Times {
  #all = new Map();

  add(kind, ms) {
    if (!this.#all.has(kind)) this.#all.set(kind, []);
    this.#all.get(kind).push(ms);
  }

  /** Measures how long this takes, also when it fails. */
  async of(kind, work) {
    const began = performance.now();
    try {
      return await work();
    } finally {
      this.add(kind, performance.now() - began);
    }
  }

  /** `[{ kind, count, half, most, worst }]`: half of them were faster than `half`, 95 of 100 faster than `most`. */
  read() {
    return [...this.#all].map(([kind, values]) => {
      const sorted = values.toSorted((a, b) => a - b);
      const at = (part) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))];
      return { kind, count: sorted.length, half: at(0.5), most: at(0.95), worst: sorted.at(-1) };
    }).sort((a, b) => b.count - a.count);
  }

  clear() {
    this.#all.clear();
  }
}

/** Memory in MB and the seconds of processor time a process has used. */
export async function processOf(pid) {
  if (process.platform === 'linux') {
    const [stat, status] = await Promise.all(['stat', 'status'].map((file) => readFile(`/proc/${pid}/${file}`, 'utf8')));
    const [user, system] = stat.slice(stat.lastIndexOf(')') + 2).split(' ').slice(11, 13).map(Number);
    return { memory: Number(/VmRSS:\s+(\d+)/.exec(status)[1]) / 1024, processor: (user + system) / TICKS };
  }
  const script = `$p = Get-Process -Id ${pid}; "$($p.WorkingSet64) $($p.TotalProcessorTime.TotalSeconds)"`;
  const { stdout } = await promisify(execFile)('powershell', ['-NoProfile', '-Command', script], { windowsHide: true });
  const [bytes, seconds] = stdout.trim().replaceAll(',', '.').split(' ').map(Number);
  return { memory: bytes / 1024 / 1024, processor: seconds };
}

/** What PostgreSQL counts about one database. */
export class Database {
  #client;

  constructor(name) {
    this.name = name;
    this.#client = new pg.Client({ connectionString: `postgres://fambrella@127.0.0.1:${DATABASE_PORT}/${name}` });
  }

  async open() {
    await this.#client.connect();
    return this;
  }

  /** `busy`: seconds in which a query ran, added up over all connections. */
  async read() {
    await this.#client.query('select pg_stat_clear_snapshot()');
    const { rows: [all] } = await this.#client.query(
      `select active_time / 1000 as busy, xact_commit::float8 as transactions, tup_returned::float8 as read, deadlocks::int, pg_database_size(datname)::float8 / 1048576 as size
       from pg_stat_database where datname = $1`, [this.name]);
    const { rows: tables } = await this.#client.query(
      `select relname as name, seq_scan::float8 as scans, seq_tup_read::float8 as scanned, n_live_tup::float8 as rows, (n_tup_ins + n_tup_upd + n_tup_del)::float8 as written
       from pg_stat_user_tables`);
    return { ...all, tables: Object.fromEntries(tables.map(({ name, ...counts }) => [name, counts])) };
  }

  /** How many connections are open, work, and wait for each other right now. */
  async connections() {
    const { rows: [now] } = await this.#client.query(
      `select count(*)::int as open, count(*) filter (where state = 'active')::int as working, count(*) filter (where wait_event_type = 'Lock')::int as waiting
       from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()`, [this.name]);
    return now;
  }

  close() {
    return this.#client.end();
  }
}
