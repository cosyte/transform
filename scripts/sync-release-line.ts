/**
 * Sync the release line that `README.md` and `docs-content/intro.md` name in their `## Status`
 * sections with `package.json`'s `version`.
 *
 * Both pages name the release line ("the 0.2 line"), never an exact version, so a patch release
 * leaves them alone and only a new minor or major line moves them. Changesets rewrites
 * `package.json` only, so the `version` script runs this after `changeset version` and
 * `cosyte-process sync-version`: the bump and the pages' line land in the same commit, and
 * `test/scripts/sync-release-line.test.ts`, which holds both pages to `package.json`, passes on the
 * release commit.
 *
 * It rewrites exactly one thing per page: the `**The X.Y line**` marker in its `## Status` section.
 * It is idempotent, and it refuses (exit 1) when a page, its section, or its marker is missing, or
 * the marker appears more than once, so a reworded status cannot silently stop being synced.
 *
 *     tsx scripts/sync-release-line.ts
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The pages whose `## Status` section names the release line, relative to the repository root. */
export const RELEASE_LINE_PAGES: readonly string[] = ["README.md", "docs-content/intro.md"];

/** The status marker: a bold "The X.Y line", naming the release line of a semantic version. */
const MARKER = /\*\*The (\d+\.\d+) line\*\*/g;

/**
 * The release line of a semantic version: its major and minor, so `0.2.5` is the `0.2` line.
 *
 * @param version - A semantic version.
 * @returns `major.minor`.
 */
export function releaseLine(version: string): string {
  const [major = "", minor = ""] = version.split(".");
  return `${major}.${minor}`;
}

/**
 * The page with its `## Status` marker naming the release line of `version`, or why it could not
 * be synced.
 *
 * @param page - The whole page text.
 * @param version - `package.json` `version`.
 * @returns `{ text }` with the synced page, or `{ error }` naming why it could not be synced.
 */
export function syncReleaseLine(
  page: string,
  version: string,
): { readonly text: string } | { readonly error: string } {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    return { error: "package.json version is not a semantic version" };
  }
  const start = page.indexOf("\n## Status\n");
  if (start === -1) return { error: "no `## Status` section" };
  const next = page.indexOf("\n## ", start + 1);
  const end = next === -1 ? page.length : next;
  const section = page.slice(start, end);
  const markers = [...section.matchAll(MARKER)];
  if (markers.length !== 1) {
    return {
      error: `\`## Status\` carries ${String(markers.length)} \`**The X.Y line**\` markers; expected exactly one`,
    };
  }
  const line = releaseLine(version);
  // A replacer function, so the line is inserted literally and never read as a pattern.
  const synced = section.replace(MARKER, () => `**The ${line} line**`);
  return { text: page.slice(0, start) + synced + page.slice(end) };
}

function main(): void {
  const manifest: unknown = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
  const version =
    typeof manifest === "object" && manifest !== null && "version" in manifest
      ? manifest.version
      : undefined;
  const versionText = typeof version === "string" ? version : "";
  let failed = false;
  for (const relative of RELEASE_LINE_PAGES) {
    const path = join(REPO_ROOT, relative);
    const page = readFileSync(path, "utf8");
    const result = syncReleaseLine(page, versionText);
    if ("error" in result) {
      console.error(`sync-release-line: ${relative}: ${result.error}`);
      failed = true;
      continue;
    }
    if (result.text === page) {
      console.log(
        `sync-release-line: ${relative} already names the ${releaseLine(versionText)} line`,
      );
      continue;
    }
    writeFileSync(path, result.text);
    console.log(`sync-release-line: ${relative} -> the ${releaseLine(versionText)} line`);
  }
  if (failed) process.exit(1);
}

// Run only as a command, never on import: the test imports the functions above.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
