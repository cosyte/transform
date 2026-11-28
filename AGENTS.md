# AGENTS.md

`@cosyte/transform` turns an HL7 v2 message parsed by `@cosyte/hl7` into FHIR R4 resources built
with `@cosyte/fhir`, mapped from the HL7 Version 2 to FHIR Implementation Guide, with a narrow FHIR
to v2 path back. We publish it to npm under MIT from this repository.

## Build and test

Use the pnpm that `packageManager` in `package.json` pins, and Node.js 22.22.2 or later (the shared
tooling in `@cosyte/process` needs it; the published package itself runs on any Node.js 22).

`build`, `test`, `lint`, `typecheck`, and `format` run through `cosyte-process`, which owns the
tsup, vitest, eslint, and prettier versions. Their globs live in `cosyte-process.config.json`,
never in a script body.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

## The gate

Run these from the repository root before you push, in the order CI runs them: the `ci / verify`
job first, then the jobs beside it. CI runs `verify` on Node.js 22, 24, and 26, on Linux, Windows,
and macOS, and the suite again under Bun and Deno (`bun --bun run test`, `deno task test`, local
only if you have them). Read which checks
are required with `gh api repos/cosyte/transform/rules/branches/main`.

```sh
# ci / verify
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm format:check
pnpm phi-scan
pnpm test
pnpm test:coverage
pnpm build
pnpm attw
# ci / coverage-ratchet and ci / mutation
pnpm quality:check --base origin/main
pnpm mutate changed --base origin/main
pnpm quality:mutation --base origin/main
# ci / scaling-gate
pnpm test:perf
# examples
pnpm build
pnpm typecheck:examples
pnpm lint:examples
pnpm examples
pnpm phi-scan:examples
# standards
pnpm check:readme
pnpm check:claude-card
pnpm check:catalog
pnpm check:process
pnpm check:docs-content
pnpm check:docs-reference
# no-emdash and no-internal-refs
pnpm check:no-emdash
pnpm check:no-internal-refs
```

## Rules

- A floor in `quality-floor.json` only rises. Raise it with `pnpm quality:raise` after a full
  mutation run (`pnpm mutate:full`), in a pull request of its own.
- A property runs through `assertProperty` from `@cosyte/test-utils`, never `fc.assert`:
  `test/property-runner.test.ts` fails on a direct call.

- Explanation of how something works belongs in `docs-content/`, not in this file.
- After a change to an export or its TSDoc, run `pnpm docs:reference` and commit the pages in
  `docs-content/api/` with it: `pnpm check:docs-reference` fails on a stale page.
- After an intended change to the export surface, run `pnpm build` and then
  `pnpm api-surface --write`, and commit `release/public-api.json` with it: a test fails when a
  fresh build differs from the record.
- Synthetic data only: real patient data never enters this repository, in a fixture, a test, an
  example, an issue, or a log. Declare each synthetic identifier a fixture uses in
  `scripts/phi-allow-list.txt`, in the same commit as the fixture.
- Never write a version or a changelog entry by hand: a changeset writes both, and every
  changeset is a patch.

## Contributing

See [CONTRIBUTING.md](https://github.com/cosyte/.github/blob/main/CONTRIBUTING.md).
