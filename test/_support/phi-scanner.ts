/**
 * The two ways a test runs `scripts/phi-scan.ts`: as the command, in a process of its own, and by
 * the `scan` function the command calls, in this process. They print the same report and return the
 * same code, which `test/scripts/phi-scan.test.ts` holds them to; the second skips starting Node and
 * compiling the script.
 */

import { spawnSync } from "node:child_process";
import { join } from "node:path";

import { vi } from "vitest";

import { scan } from "../../scripts/phi-scan.js";
import { TSX_CLI } from "./tsx-cli.js";

/** The scanner's script. */
export const SCANNER_PATH = join(process.cwd(), "scripts", "phi-scan.ts");

/** What one scan returned and printed. */
export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Run the scanner's command in `cwd` (array args, no shell), by `script` when another path is given. */
export function spawnScanner(
  cwd: string,
  args: readonly string[],
  script = SCANNER_PATH,
): RunResult {
  const r = spawnSync(process.execPath, [TSX_CLI, script, ...args], {
    cwd,
    encoding: "utf8",
    shell: false,
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/** Run the same scan over `repoRoot` in this process, and take what it prints to each stream. */
export function scanInProcess(repoRoot: string, argv: readonly string[]): RunResult {
  const printed = { stdout: "", stderr: "" };
  const spies = (["stdout", "stderr"] as const).map((name) =>
    vi.spyOn(process[name], "write").mockImplementation((chunk) => {
      printed[name] += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
      return true;
    }),
  );
  try {
    return { code: scan({ repoRoot, argv: [...argv] }), ...printed };
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}
