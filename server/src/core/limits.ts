import { isIPv6 } from 'node:net';
import { AppError } from './errors.ts';
import { ms, type Clock, type Duration } from './time.ts';

export interface Limits {
  /**
   * Counts one attempt and throws `rate_limited` when there were too many. The allowance fills up again evenly, so
   * `{ max: 10, per: '10m' }` allows ten at once and then one a minute. Kept in memory: we are one process. Returns
   * how many are left at this moment.
   */
  take(name: string, key: string, rule: Rule): number;
  /** Throws as `take` would, and counts nothing: for attempts of which only those that go wrong count. */
  check(name: string, key: string, rule: Rule): void;
  /** How many milliseconds until `take` lets one more through, 0 when it does now. Counts nothing. */
  wait(name: string, key: string, rule: Rule): number;
  /** Whether `take` would let one more through. Counts nothing. */
  allows(name: string, key: string, rule: Rule): boolean;
}
interface Rule {
  max: number;
  per: Duration;
}

export function createLimits(clock: Clock): Limits {
  const buckets = new Map<string, { left: number; at: number; full: number }>();
  let sweepAt = 0;

  const sweep = (now: number) => {
    if (now < sweepAt) return;
    sweepAt = now + 60_000;
    for (const [id, bucket] of buckets) if (bucket.full <= now) buckets.delete(id);
  };

  const leftOf = (id: string, now: number, { max, per }: Rule): number => {
    const bucket = buckets.get(id);
    return bucket ? Math.min(max, bucket.left + (now - bucket.at) / (ms(per) / max)) : max;
  };
  const waitOf = (id: string, now: number, rule: Rule): number =>
    Math.max(0, 1 - leftOf(id, now, rule)) * (ms(rule.per) / rule.max);
  const available = (id: string, now: number, rule: Rule): number => {
    const wait = waitOf(id, now, rule);
    if (wait === 0) return leftOf(id, now, rule);
    throw new AppError('rate_limited', { details: { retryAfterSec: Math.ceil(wait / 1000) } });
  };

  return {
    take(name, key, rule) {
      const now = clock.now().getTime();
      sweep(now);
      const id = `${name}:${key}`;
      const left = available(id, now, rule) - 1;
      buckets.set(id, { left, at: now, full: now + (rule.max - left) * (ms(rule.per) / rule.max) });
      return Math.floor(left);
    },
    check(name, key, rule) {
      available(`${name}:${key}`, clock.now().getTime(), rule);
    },
    wait: (name, key, rule) => waitOf(`${name}:${key}`, clock.now().getTime(), rule),
    allows: (name, key, rule) => leftOf(`${name}:${key}`, clock.now().getTime(), rule) >= 1,
  };
}

/** The street around one: 256 IPv4 addresses, or the 65,536 networks of one IPv6 customer. Of what `networkOf` returns. */
export const neighboursOf = (network: string): string =>
  network
    .split(/([.:])/)
    .slice(0, 5)
    .join('');

/** One household or phone: a whole IPv4 address, or the /64 network of an IPv6 address. */
export function networkOf(ip: string): string {
  if (!isIPv6(ip)) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1]) return mapped[1];
  const [head = '', tail = ''] = ip.split('::');
  const left = head.split(':').filter(Boolean);
  const right = tail.split(':').filter(Boolean);
  const zeros = Array.from({ length: Math.max(0, 8 - left.length - right.length) }, () => '0');
  return [...left, ...zeros, ...right].slice(0, 4).join(':');
}
