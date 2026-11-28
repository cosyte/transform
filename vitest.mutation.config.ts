import { configDefaults } from "vitest/config";

import config from "./vitest.config.js";

/**
 * The Vitest run StrykerJS uses for mutation testing (`stryker.config.mjs`): the suite of
 * `vitest.config.ts`, without the tests that cannot judge a mutant.
 *
 * - `test/scripts/`: these test this repository's own tooling in `scripts/` (the PHI scan, the
 *   changelog generation, the release-line sync), not the library, so no mutant of `src/` is ever
 *   killed there.
 * - `test/docs-content.test.ts`: it builds the package and runs every docs sample against the
 *   built `dist/`. Code a build runs is not the instrumented source.
 *
 * The instrumented code runs several times slower than the plain build, so a test's budget here is
 * 60 s rather than 10 s. StrykerJS sets each mutant's own timeout from the time the test took in
 * its first run (`stryker.config.mjs`), so this budget does not slow the mutant runs.
 */
export default {
  ...config,
  test: {
    ...config.test,
    exclude: [
      ...configDefaults.exclude,
      ...(config.test?.exclude ?? []),
      "test/scripts/**",
      "test/docs-content.test.ts",
    ],
    testTimeout: 60_000,
  },
};
