import type { SafetySettings } from '../safety/settings.ts';

type Escalation = SafetySettings['escalation'];

/** Minutes after the first question at which each of the four steps is taken. */
const minutes = ({ louderMin, closeMin, familyMin }: Escalation) => [0, louderMin, closeMin, familyMin];

/**
 * When the step after this one is due. The way from one step to the next counts from when this one was really taken:
 * after an outage of ours nobody may be alarmed before the person has had the time to answer.
 */
export function nextStep(step: number, takenAt: Date, escalation: Escalation): Date | null {
  const [here, next] = [minutes(escalation)[step - 1], minutes(escalation)[step]];
  if (here === undefined || next === undefined) return null;
  return new Date(takenAt.getTime() + (next - here) * 60_000);
}

/** All four, for the screen: the real times of what has happened, then what will happen without an answer. */
export function allSteps(taken: Date[], nextStepAt: Date | null, escalation: Escalation): Date[] {
  const all = [...taken];
  while (all.length < 4) {
    const planned = nextStep(all.length, all.at(-1) as Date, escalation) as Date;
    all.push(all.length === taken.length && nextStepAt ? nextStepAt : planned);
  }
  return all;
}
