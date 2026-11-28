/**
 * Every property in this suite runs through the shared runner, `assertProperty` from
 * `@cosyte/test-utils`, never through `fc.assert` directly. The runner takes its depth and seed from
 * the environment (`COSYTE_PROPERTY_RUNS`, `COSYTE_PROPERTY_SEED`), which is how the nightly run in
 * `.github/workflows/nightly-properties.yml` takes each property to 10,000 cases, and it prints the
 * seed and path that replay a failure. A property that calls `fc.assert` itself runs at its
 * committed count every night and prints no replay line.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");

/** The tracked TypeScript files under `test/`, from git, so an untracked scratch file is not read. */
const testFiles = execFileSync("git", ["ls-files", "-z", "--", "test/*.ts", "test/**/*.ts"], {
  cwd: root,
  encoding: "utf8",
})
  .split("\0")
  .filter((path) => path.length > 0);

/** The call this file forbids, assembled so this file does not hold it. */
const DIRECT_CALL = ["fc", "assert("].join(".");

describe("the property runner", () => {
  it("is the only way a test runs a property", () => {
    const direct = testFiles.filter((path) =>
      readFileSync(join(root, path), "utf8").includes(DIRECT_CALL),
    );
    expect(direct).toEqual([]);
  });

  it("reads the files it holds to the rule", () => {
    expect(testFiles).toContain("test/messages/property.test.ts");
    expect(testFiles.length).toBeGreaterThan(40);
  });
});
