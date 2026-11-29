/**
 * tsx's own entry file, read from the `bin` field of its `package.json`, for a test to start as
 * `spawnSync(process.execPath, [TSX_CLI, script, ...args])`. The `node_modules/.bin/tsx` entry is a
 * shell script on Linux and macOS and a `.cmd` shim on Windows, which Node starts only through a
 * shell; the running Node starts this file the same way on every system.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const manifestPath = createRequire(join(process.cwd(), "package.json")).resolve("tsx/package.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  bin?: string | Record<string, string>;
};
const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.["tsx"];
if (bin === undefined) throw new Error(`${manifestPath} declares no \`tsx\` bin`);

/** The absolute path of the file tsx's `bin` field names. */
export const TSX_CLI: string = join(dirname(manifestPath), bin);
