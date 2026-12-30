import { z } from 'zod';
import type { Member } from './access.ts';

/** The parts of "Bugün". Each belongs to the module that knows about it. */
export const TODAY_PARTS = ['doses', 'events', 'tasks', 'trips', 'timers', 'myMood'] as const;
export type TodayPart = (typeof TODAY_PARTS)[number];

/** The one place that gathers what matters today. */
export interface Today {
  /** `schema` is the module's own response schema, so that nothing else can slip out. */
  contribute<S extends z.ZodType>(
    part: TodayPart,
    schema: S,
    fn: (me: Member, day: string) => Promise<z.output<S>>,
  ): void;
  /** Every part that is known, encoded for the wire. */
  of(me: Member, day: string): Promise<Partial<Record<TodayPart, unknown>>>;
}

export function createToday(): Today {
  const sources = new Map<TodayPart, (me: Member, day: string) => Promise<unknown>>();
  return {
    contribute(part, schema, fn) {
      if (sources.has(part)) throw new Error(`Today already has ${part}`);
      sources.set(part, async (me, day) => z.encode(schema, await fn(me, day)));
    },
    async of(me, day) {
      const parts: Partial<Record<TodayPart, unknown>> = {};
      for (const [part, source] of sources) parts[part] = await source(me, day);
      return parts;
    },
  };
}
