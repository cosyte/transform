import { readFileSync } from "node:fs";

import { DEFAULT_NUM_RUNS, resolvePropertyRun } from "@cosyte/test-utils";
import { cosyteVitest } from "@cosyte/vitest-config";
import { configDefaults } from "vitest/config";

/** The coverage metrics `quality-floor.json` holds, each a percentage. */
interface CoverageFloor {
  readonly lines: number;
  readonly branches: number;
  readonly functions: number;
  readonly statements: number;
}

/**
 * The coverage floor, read from `quality-floor.json`, the one place it is written. `cosyte-ratchet`
 * holds the same file in CI, where a floor only rises: a pull request that lowers or removes one
 * fails. A line that truly cannot be reached carries an inline `v8 ignore` comment naming its
 * reason rather than lowering a number.
 */
const FLOOR: CoverageFloor = (
  JSON.parse(readFileSync(new URL("quality-floor.json", import.meta.url), "utf8")) as {
    packages: { ".": { coverage: CoverageFloor } };
  }
).packages["."].coverage;

/**
 * Vitest config for @cosyte/transform from the shared @cosyte/vitest-config standard, which owns the
 * coverage provider, reporters, and include and exclude sets. What follows is only what this
 * repository adds.
 *
 * Coverage is held to the floor across every file in `src/` (a barrel, a file of nothing but
 * re-exports, excepted by the shared standard, while an `index.ts` that holds code is measured),
 * and `coverageDirs` holds each listed `src/` directory to the same floor on its own, so a
 * well-covered directory cannot carry a poorly covered one. This is a transformation library (a
 * consumer of `@cosyte/hl7` and `@cosyte/fhir`), not a byte parser, so the gated directories are
 * the datatype converters, the diagnostic channel, the terminology resolver, the message
 * assemblers and the FHIR to v2 path. Add a directory here when one lands.
 */
/**
 * How many times deeper than a pull request this run takes every property: 1 by default, 100 when
 * the nightly job sets `COSYTE_PROPERTY_RUNS` to 10,000. A value that is not a whole number of
 * cases throws here, before any test runs.
 */
const propertyDepth = Math.max(1, resolvePropertyRun({}).numRuns / DEFAULT_NUM_RUNS);

/**
 * Test files left out on Windows, each with its reason. The PHI scan and the docs samples are
 * development and release tools run on Linux in CI, in the pre-commit hook, and before a publish;
 * the library's own tests run on every system.
 *
 * - `test/scripts/phi-scan.test.ts` and `test/scripts/phi-scan-corpus.test.ts`: they start the
 *   scanner through `node_modules/.bin/tsx`, a shell script Windows starts only through a shell,
 *   and build symbolic links, FIFOs and permission bits Windows does not have.
 * - `test/docs-content.test.ts`: it runs a bare `pnpm build`, a `.cmd` launcher Windows cannot
 *   start without a shell, and its sample runner imports the build by an absolute path Node's ESM
 *   loader refuses on Windows. The samples also run against the packed tarball before a publish.
 */
const WINDOWS_EXCLUDES: readonly string[] = [
  "test/scripts/phi-scan.test.ts",
  "test/scripts/phi-scan-corpus.test.ts",
  "test/docs-content.test.ts",
];

/**
 * Test files left out under Deno, each with its reason. The suite runs there with no `node` on
 * PATH, so a test that starts a TypeScript script as a process has Deno run it, and Deno does not
 * resolve a `.js` import to its `.ts` source as tsx does.
 *
 * - `test/conformance/unobtainable-inputs.test.ts`: it starts `scripts/conformance/run.ts`.
 * - `test/docs-content.test.ts`: it runs `pnpm build`, whose build tool needs Node.
 */
const DENO_EXCLUDES: readonly string[] = [
  "test/conformance/unobtainable-inputs.test.ts",
  "test/docs-content.test.ts",
];

const runtimeExcludes = [
  ...(process.platform === "win32" ? WINDOWS_EXCLUDES : []),
  ...("Deno" in globalThis ? DENO_EXCLUDES : []),
];

const COVERAGE_DIRS = ["datatypes", "diagnostics", "terminology", "messages", "reverse"];

export default cosyteVitest({
  coverageDirs: COVERAGE_DIRS,
  coverageThresholds: {
    ...FLOOR,
    ...Object.fromEntries(COVERAGE_DIRS.map((dir) => [`src/${dir}/**`, { ...FLOOR }])),
  },
  test: {
    // ▶ THIS GLOB IS WHAT SELECTS THE SUITES. A required `verify` job pins that `pnpm test` and
    // `pnpm test:coverage` run, not what they run: the shared @cosyte/vitest-config sets no
    // `test.include` of its own, so this line decides, and a `test` entry in
    // cosyte-process.config.json could add a path or an `--exclude`. Narrow either and the property
    // and fuzz suites that carry this package's real correctness claims
    // (`test/messages/property.test.ts`: never-throw, only registered value-free issue codes, no
    // dangling `urn:uuid:` reference, only structurally valid focal resources; and
    // `test/datatypes/boundary.property.test.ts`) stop running with the job still green. Coverage
    // is a thin and incidental backstop here: it cannot see the loss of a property that a trivial
    // test reaching the same lines replaces. Change this line only deliberately.
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
    ...(runtimeExcludes.length > 0
      ? { exclude: [...configDefaults.exclude, ...runtimeExcludes] }
      : {}),
    // Twice vitest's 5 s default for a test: the property and fuzz suites and the cases that build
    // the package or spawn tsx run whole message corpora per case and need the room on a busy CI
    // runner. The hook timeout is left at vitest's own default, which is already 10 s. A deeper
    // property run scales the budget with its depth, so the nightly run is not cut off by a budget
    // set for a pull request's cases; on a pull request the depth is 1.
    testTimeout: 10_000 * propertyDepth,
  },
});
