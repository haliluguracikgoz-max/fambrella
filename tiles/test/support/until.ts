import { setImmediate as nextTurn } from "node:timers/promises";

/** Waits for something that happens in the background. Works while `setTimeout` is mocked. */
export async function until(condition: () => boolean, what: string): Promise<void> {
  const start = performance.now();
  while (!condition()) {
    if (performance.now() - start > 5000) throw new Error(`Waited in vain until ${what}`);
    await nextTurn();
  }
}

/** Long enough for anything that is still busy in the background to show it. */
export async function aMoment(): Promise<void> {
  const start = performance.now();
  await until(() => performance.now() - start > 20, "a moment has passed");
}
