/** Copies parts of the planet file to the volume with the official `pmtiles` tool. */
import { spawn } from "node:child_process";
import { open, rename, rm, stat } from "node:fs/promises";

export interface Extract {
  /** File name on the volume. It says what is inside, so an existing file never has to be checked twice. */
  name: string;
  args: string[];
}

/** An error that trying again will not cure. */
export class Refused extends Error {}

/** Runs the tool with these arguments and returns what it printed. */
export type Run = (args: string[]) => Promise<string>;

export class Extractor {
  readonly #run: Run;

  constructor(run: Run) {
    this.#run = run;
  }

  /** How many bytes the extract will take, found out without copying it. */
  async measure(planet: string, extract: Extract): Promise<number> {
    const report = await this.#run(["extract", planet, "measured.pmtiles", ...extract.args, "--dry-run"]);
    const size = /archive size of ([\d.]+) ?([kMGT]?)B/.exec(report);
    if (!size) throw new Error(`Could not read the size of ${extract.name} from: ${report.slice(-400)}`);
    return Number(size[1]) * 1000 ** "_kMGT".indexOf(size[2] || "_");
  }

  /**
   * Writes the extract next to `target` first and gives it its name only when it is whole and on
   * disk. A crash or a lost connection therefore never leaves half a file under the real name.
   */
  async copy(planet: string, extract: Extract, target: string): Promise<void> {
    const part = `${target}.part`;
    try {
      await rm(part, { force: true });
      await this.#run(["extract", planet, part, ...extract.args]);
      await this.#run(["verify", part]);
      const file = await open(part, "r+");
      await file.sync().finally(() => file.close());
      await rename(part, target);
    } catch (error) {
      await rm(part, { force: true });
      throw error;
    }
  }
}

export function pmtilesTool(path: string, signal: AbortSignal): Run {
  return (args) =>
    new Promise((resolve, reject) => {
      const env = { GOMEMLIMIT: "200MiB", ...process.env };
      const child = spawn(path, args, { signal, env, stdio: ["ignore", "pipe", "pipe"] });
      let output = "";
      const collect = (chunk: Buffer) => (output = (output + chunk.toString()).slice(-8000));
      child.stdout.on("data", collect);
      child.stderr.on("data", collect);
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve(output);
        else reject(new Error(`pmtiles ${args[0]} ended with ${code}: ${output.trim().split("\n").slice(-3).join(" ")}`));
      });
    });
}

export async function exists(path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false);
}
