import { isIPv6 } from 'node:net';
import { AppError } from './errors.ts';
import { ms, type Clock, type Duration } from './time.ts';

export interface Limits {
  /**
   * Counts one attempt and throws `rate_limited` when there were too many. The allowance fills up again evenly, so
   * `{ max: 10, per: '10m' }` allows ten at once and then one a minute. Kept in memory: we are one process.
   */
  take(name: string, key: string, rule: { max: number; per: Duration }): void;
}

export function createLimits(clock: Clock): Limits {
  const buckets = new Map<string, { left: number; at: number; full: number }>();
  let sweepAt = 0;

  const sweep = (now: number) => {
    if (now < sweepAt) return;
    sweepAt = now + 60_000;
    for (const [id, bucket] of buckets) if (bucket.full <= now) buckets.delete(id);
  };

  return {
    take(name, key, rule) {
      const now = clock.now().getTime();
      sweep(now);
      const perToken = ms(rule.per) / rule.max;
      const id = `${name}:${key}`;
      const bucket = buckets.get(id);
      const left = bucket ? Math.min(rule.max, bucket.left + (now - bucket.at) / perToken) : rule.max;
      if (left < 1) {
        throw new AppError('rate_limited', {
          details: { retryAfterSec: Math.ceil(((1 - left) * perToken) / 1000) },
        });
      }
      buckets.set(id, { left: left - 1, at: now, full: now + (rule.max - left + 1) * perToken });
    },
  };
}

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
