/**
 * Unit tests for scripts/phi-scan.ts: the PHI commit-gate.
 *
 * These exercise the SHARED MACHINERY, the cross-cutting SSN/email FLOOR, the
 * HL7 v2 STRUCTURED PASS, and the reconciliation that proves the walk opened
 * what git carries.
 *
 * MOST CASES CALL THE SCANNER'S OWN `scan` IN THIS PROCESS (`runIn`, `scan`),
 * with the repository and the arguments the command would take from its working
 * directory and argv. It is the function the command runs, so it prints the same
 * report and returns the same code; starting Node and compiling the script once
 * per case was most of this file's time. The scanner is still SPAWNED
 * (`spawnScanner`, array args, no shell) for what only a process shows: the three
 * exit codes, each outcome of `--staged`, a refused argument, a missing
 * allow-list, a missing engine, and the entry guard. "The command and `scan`
 * agree" holds the two together. Violator/clean files are written to a throwaway
 * temp dir so they never pollute the committed corpus.
 *
 * SECURITY: every subprocess call here uses spawnSync with array args. No exec,
 * no shell-form.
 *
 * ===========================================================================
 * ▶ EVERY VIOLATOR VALUE IN THIS FILE IS ASSEMBLED FROM PARTS AT RUNTIME, AND
 *   THAT IS LOAD-BEARING RATHER THAN STYLE.
 *
 *   This file is inside the scan's own corpus: `test/` is a walk root, so
 *   `pnpm phi-scan` reads these bytes on every run. A live dashed-SSN shape, or
 *   a live name inside a `PID|` literal here, would red the repository's own
 *   gate permanently, and both ways out of that are worse than assembling the
 *   value (the shape is named rather than written, for the same reason):
 *
 *     - allow-listing the literal blinds the floor GLOBALLY and ROUTE-BLIND,
 *       including the `--staged` pre-commit hook, for every corpus at once;
 *     - exempting this file by path leaves the largest violator-bearing file in
 *       the tree unscanned.
 *
 *   Assembling keeps the RUNTIME value byte-identical, so every assertion below
 *   is exactly as strong as it was when these were literals. What changes is
 *   only what this file's own bytes spell.
 *
 * ▶ THE RESIDUAL, STATED: nothing gates the convention itself. An editor who
 *   writes a live literal back into this file will red `pnpm phi-scan`, which
 *   is the correct direction and is the only enforcement there is.
 * ===========================================================================
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import {
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  copyFileSync,
  symlinkSync,
  realpathSync,
  chmodSync,
  readFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  SCANNER_PATH,
  scanInProcess,
  spawnScanner,
  type RunResult,
} from "../_support/phi-scanner.js";

const REPO_ROOT = process.cwd();

// ---------------------------------------------------------------------------
// The assembled violator values. See the banner at the top of this file.
// ---------------------------------------------------------------------------

/** A dashed SSN shape. Never written as one literal in this file. */
const SSN = ["123", "45", "6789"].join("-");
/** An email at a domain no allow-list entry covers. */
const REAL_EMAIL = ["jane.doe", "hospital.org"].join("@");
/** A second one, at a different uncovered domain, used inside the payload. */
const PAYLOAD_EMAIL = ["juanita.rivera", "example-hospital.org"].join("@");
/** Person-name tokens that are NOT in scripts/phi-allow-list.txt. */
const PAYLOAD_FAMILY = ["RIVE", "RA"].join("");
const PAYLOAD_GIVEN = ["JUAN", "ITA"].join("");
/** A date of birth in ISO shape, and the v2 TS shape of the same day. */
const PAYLOAD_DOB_ISO = ["1978", "03", "14"].join("-");
const PAYLOAD_DOB_V2 = ["1978", "03", "14"].join("");
/** An MRN-shaped id no allow-list entry covers. */
const PAYLOAD_MRN = ["MRN", "77321"].join("");

let dir: string;

/** Write a file to the temp dir and scan it by path (paths mode, no git needed). */
function scan(name: string, content: string): RunResult {
  const path = join(dir, name);
  writeFileSync(path, content);
  return scanInProcess(REPO_ROOT, [path]);
}

// ---------------------------------------------------------------------------
// What a finding prints
// ---------------------------------------------------------------------------
//
// A finding names the place and the rule, and never the text it matched. The
// scan runs in CI, and a finding that quoted its match would put a second copy
// of a patient value in the log. So the cases below pin a finding by its whole
// line, and a line that carries anything but the locator and the rule fails.

/**
 * The rule each finding reports, as the scanner prints it. The floor's two are the engine's own;
 * the HL7 field detector's are the engine's sentences for the rules it names, followed by the
 * detector's name.
 */
const SSN_RULE = "dashed SSN pattern";
const EMAIL_RULE = "email with non-test domain";
const NAME_RULE = "person name not declared synthetic in the allow-list, detector hl7";
const DOB_RULE = "date of birth not declared synthetic in the allow-list, detector hl7";
const ID_RULE = "identifier not declared synthetic in the allow-list, detector hl7";
const SSN_ID_RULE = "Social Security number not declared synthetic in the allow-list, detector hl7";
const ADDRESS_RULE = "address not declared synthetic in the allow-list, detector hl7";
const PHONE_RULE = "phone number outside the fictional block 555-0100 to 555-0199, detector hl7";

/** One finding as the report prints it, without its indent or line: the locator and the rule. */
const finding = (locator: string, rule: string): string => `segment=${locator} (${rule})`;

/** The two findings the floor raises on `SYNTHETIC_PHI`. */
const SSN_FINDING = finding("(ssn)", SSN_RULE);
const EMAIL_FINDING = finding("(email)", EMAIL_RULE);

/** Every finding of a run, in the order printed, without its indent. */
function findings(stderr: string): string[] {
  return stderr
    .split("\n")
    .filter((line) => line.startsWith("  segment="))
    .map((line) => line.trim().replace(/^(segment=\S+) line \d+ \(/, "$1 ("));
}

beforeAll(() => {
  // By its real path: the scanner refuses a path that passes through a symbolic link, and the temp
  // dir can be one (on macOS `/var` links to `/private/var`).
  dir = realpathSync(mkdtempSync(join(tmpdir(), "phi-scan-")));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("phi-scan starter: the cross-cutting floor catches SSN + email", () => {
  it("catches a dashed SSN (exit 1)", () => {
    const r = scan("ssn.txt", `patient ssn ${SSN} on file\n`);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(SSN_FINDING);
    expect(r.stderr).toMatch(/dashed SSN/);
  });

  it("catches an email at a non-test domain (exit 1)", () => {
    const r = scan("email.txt", `contact ${REAL_EMAIL} for records\n`);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(EMAIL_FINDING);
    expect(r.stderr).toMatch(/non-test domain/);
  });
});

describe("phi-scan starter: clean + allow-listed content passes", () => {
  it("a clean file with no PHI shapes exits 0", () => {
    const r = scan("clean.txt", "just some ordinary text, no identifiers here\n");
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/OK: no hits/);
  });

  it("honors the allow-list: an email at a reserved test domain passes (exit 0)", () => {
    const r = scan("allowed-email.txt", "reach the team at hello@example.com anytime\n");
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  });
});

describe("phi-scan starter: the override-log gate", () => {
  it("rejects --allow-fixture without a matching override entry (exit 2)", () => {
    const clean = join(dir, "override-me.txt");
    writeFileSync(clean, "nothing to see\n");
    const r = spawnScanner(REPO_ROOT, ["--allow-fixture", clean]);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/phi-scan-overrides\.md/);
  });
});

// ---------------------------------------------------------------------------
// A LOGGED bypass is RECORDED AND REFUSED, never honoured
// ---------------------------------------------------------------------------
//
// The state these cases pin: a run that ENUMERATES a target and then WITHDRAWS
// it has not scanned that file, so it has no clean verdict about it. Measured on
// this scanner before the change, the withdrawal left no trace in the exit code
// at all: the run returned 0 when nothing else hit, and the SAME argv over a
// corpus whose only violator was withdrawn reported "OK: no hits" and exited 0.
//
// The cases run against a THROWAWAY repository so the override log can name a
// path, which the committed `phi-scan-overrides.md` deliberately never does.

/** The log shape `loadOverrideLog` reads, written into a throwaway repo. */
function writeOverrideLog(root: string, paths: string[]): void {
  const entries = paths
    .map((p) => `\n### ${p}\n\n- **Date:** test\n- **Reason:** test fixture\n`)
    .join("");
  writeFileSync(
    join(root, "phi-scan-overrides.md"),
    `# phi-scan bypass log\n\n## Entries\n${entries}`,
  );
}

describe("phi-scan: a logged --allow-fixture is recorded and refused, never honoured", () => {
  it("reads and reports the target it did NOT withdraw, then exits 2 (not 0, not 1)", () => {
    // The graded shape exactly: two named targets, one of them withdrawn by a
    // LOGGED bypass. The violator's finding still has to reach the output, or
    // the refusal could be one that arrived before anything was read.
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    writeFileSync(join(root, "src", "decoy.ts"), "export const a = 1;\n");
    writeOverrideLog(root, ["src/decoy.ts"]);

    const r = runIn(root, ["src/violator.ts", "src/decoy.ts", "--allow-fixture", "src/decoy.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/violator.ts");
    expect(findings(r.stderr)).toContain(SSN_FINDING);
    expect(r.stderr).toContain("src/decoy.ts");
    expect(r.stderr).toContain("enumerated and never read");
    expect(r.stdout).not.toMatch(/OK/);
  });

  it("the same argv whose ONLY violator is withdrawn does not report clean (a 0 -> 2)", () => {
    // The false clean this closes, in one case: withdraw the one file carrying
    // the payload and the run used to print "OK: no hits" and exit 0 over it.
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    writeOverrideLog(root, ["src/violator.ts"]);

    const r = runIn(root, ["src/violator.ts", "--allow-fixture", "src/violator.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/violator.ts");
    expect(r.stdout).not.toMatch(/OK/);
    expectNoPhi(r.stderr);
  });

  it("refuses a logged bypass that withdrew nothing, and says which state it was", () => {
    // Whether a withdrawal BIT depends on the route and the corpus. A rule that
    // fired only when it bit would be one a caller could not rely on, so the
    // flag is what the refusal keys on, and the two states are named apart.
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    git(root, ["add", "src/violator.ts"]);
    writeOverrideLog(root, ["src/not-staged.ts"]);

    const r = runIn(root, ["--staged", "--allow-fixture", "src/not-staged.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("this run does not enumerate");
    expect(r.stderr).toContain("src/not-staged.ts");
    // The refusal comes before the scan and blocks the commit: no clean verdict is printed. The
    // same stage without the flag reports the violator.
    expect(r.stdout).not.toMatch(/OK/);
    const plain = runIn(root, ["--staged"]);
    expect(plain.code, `stderr: ${plain.stderr}`).toBe(1);
    expect(findings(plain.stderr)).toContain(SSN_FINDING);
  });

  it("the UNLOGGED refusal still fires first, before any target is read", () => {
    // Not made redundant by the refusal above: the log entry is the audit trail,
    // so an unlogged bypass must not get to read a corpus first. Observed rather
    // than read off the message: the run reports no finding at all.
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    writeFileSync(join(root, "src", "decoy.ts"), "export const a = 1;\n");
    writeOverrideLog(root, ["src/some-other-file.ts"]);

    const r = runIn(root, ["src/violator.ts", "src/decoy.ts", "--allow-fixture", "src/decoy.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toMatch(/phi-scan-overrides\.md/);
    expect(findings(r.stderr)).toEqual([]);
    // The refusal names the missing log entry. Following it leads to the logged case above,
    // which still exits 2: an entry in the override log is the audit trail, never a pass.
    expect(r.stderr).toContain("no matching entry in phi-scan-overrides.md");
  });

  it("CONTROL: with no --allow-fixture the clean route is still 0 and the hits route still 1", () => {
    // The pre-commit hook passes no bypass, so this is the case that must not
    // move. Both routes, in one repo, one run apart.
    const root = makeRepo();
    writeFileSync(join(root, "src", "decoy.ts"), "export const a = 1;\n");

    const clean = runIn(root, ["src/decoy.ts"]);
    expect(clean.code, `stderr: ${clean.stderr}`).toBe(0);
    expect(clean.stdout).toMatch(/OK: no hits/);

    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    const hits = runIn(root, ["src/violator.ts", "src/decoy.ts"]);
    expect(hits.code, `stderr: ${hits.stderr}`).toBe(1);
    expect(hits.stderr).toContain("src/violator.ts");
    expect(findings(hits.stderr)).toContain(SSN_FINDING);
  });

  it("CONTROL: the all-mode sweep and the --staged hook are untouched by this rule", () => {
    // The whole-corpus routes, with no bypass on either: clean stays clean.
    const root = makeRepo();
    const all = spawnScanner(root, []);
    expect(all.code, `stderr: ${all.stderr}`).toBe(0);
    expect(all.stdout).toMatch(/OK: no hits/);

    git(root, ["add", "src/ordinary.ts"]);
    const staged = spawnScanner(root, ["--staged"]);
    expect(staged.code, `stderr: ${staged.stderr}`).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Entries that are not regular files, on BOTH enumerating routes
// ---------------------------------------------------------------------------
//
// The walk enumerates `Dirent.isFile()`, an lstat answer, so a symbolic link is
// neither a file nor a directory; `--staged` reads content with
// `git show :<path>`, and git stores a link as its TARGET PATH under mode
// 120000. Measured on this package's own scanner before the fix, a link under
// `src/` pointing at the payload below printed "OK: no hits" and exited 0 on
// BOTH routes, and so did a tracked file replaced by such a link. These cases
// pin the refusal on each route, the negative controls that keep ordinary files
// scanned on each route, and the rule that a refusal never echoes what is on
// the other side of the link.
//
// Every case runs against a THROWAWAY GIT REPOSITORY, never against this one:
// the scanner roots everything at `process.cwd()`, so a synthetic tree is enough
// and no link or violator is ever written into the committed corpus. The
// throwaway trees live under `os.tmpdir()`, outside every scan root of this
// repo, so the suite seeds nothing a later sweep of this repo could enumerate.

/**
 * Synthetic, name-bearing payload. A payload with no name proves nothing about
 * a claim that names do not leak, so this one carries a person name, a DOB, an
 * SSN shape and an email. Every value is invented.
 */
const SYNTHETIC_PHI =
  [
    `Patient: ${PAYLOAD_FAMILY}^${PAYLOAD_GIVEN}^Q`,
    `DOB: ${PAYLOAD_DOB_ISO}`,
    `SSN: ${SSN}`,
    `Contact: ${PAYLOAD_EMAIL}`,
  ].join("\n") + "\n";

/** The link target's own name carries a synthetic name, so an echo of it is visible. */
const TARGET_NAME = `${PAYLOAD_FAMILY}-${PAYLOAD_GIVEN}-${PAYLOAD_DOB_ISO}.txt`;

/** Tokens that must never appear in a refusal message. */
const PHI_TOKENS = [
  PAYLOAD_FAMILY,
  PAYLOAD_GIVEN,
  PAYLOAD_DOB_ISO,
  SSN,
  PAYLOAD_EMAIL,
  TARGET_NAME,
];

function expectNoPhi(stderr: string): void {
  for (const t of PHI_TOKENS) expect(stderr).not.toContain(t);
  // A finding prints no token, so the tokens above cannot show that a refused
  // entry was read after all. A finding line can, and none may be here.
  expect(findings(stderr)).toEqual([]);
}

function git(cwd: string, args: string[]): void {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", shell: false });
  if ((r.status ?? -1) !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
}

function gitOut(cwd: string, args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", shell: false });
  return r.stdout ?? "";
}

/** Scan a throwaway repo in this process. A case that needs the command calls `spawnScanner`. */
function runIn(cwd: string, args: string[]): RunResult {
  return scanInProcess(cwd, args);
}

const repos: string[] = [];

/**
 * A throwaway git repo laid out the way the scanner expects: an allow-list under
 * `scripts/`, a `src/` walk root, and one ordinary source file so the walk has
 * something legitimate to find. `test/fixtures/` is created too: it is the
 * scanner's other root and does not exist in this repo, so a synthetic tree is
 * the only place its behaviour can be exercised at all.
 */
function makeRepo(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "phi-scan-repo-")));
  repos.push(root);
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "src"));
  mkdirSync(join(root, "test", "fixtures"), { recursive: true });
  copyFileSync(
    join(REPO_ROOT, "scripts", "phi-allow-list.txt"),
    join(root, "scripts", "phi-allow-list.txt"),
  );
  writeFileSync(join(root, "src", "ordinary.ts"), "export const answer = 42;\n");
  git(root, ["init", "-q", "."]);
  // Staged, so the index is not empty: the engine refuses an all-mode sweep over an empty index,
  // where every check against what git carries would pass vacuously.
  git(root, ["add", "scripts/phi-allow-list.txt", "src/ordinary.ts"]);
  return root;
}

afterAll(() => {
  for (const r of repos) rmSync(r, { recursive: true, force: true });
});

describe("phi-scan: the synthetic payload is genuinely detectable", () => {
  // Guards against proving nothing by fixture: every refusal case below rests on
  // this payload being something the floor would otherwise catch.
  it("as a plain regular file it is a hit on the floor (exit 1)", () => {
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    const r = spawnScanner(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(SSN_FINDING);
    expect(findings(r.stderr)).toContain(EMAIL_FINDING);
  });

  it("a repo with no link and no violator scans clean (exit 0)", () => {
    const root = makeRepo();
    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/OK: no hits/);
  });
});

describe("phi-scan: the command and `scan` agree", () => {
  /** A throwaway repo whose `src/` holds the payload, staged or not. */
  function dirtyRepo(staged: boolean): string {
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    if (staged) git(root, ["add", "src/violator.ts"]);
    return root;
  }

  it.each([
    ["a clean sweep", 0, []],
    ["a clean named path", 0, ["src/ordinary.ts"]],
    ["hits on the sweep", 1, []],
    ["hits in the pre-commit route", 1, ["--staged"]],
    ["hits in a named path", 1, ["src/violator.ts"]],
    ["a named path that does not exist", 2, ["src/absent.ts"]],
  ])("%s exits %i, byte for byte the same", (_, code, args) => {
    const root = code === 1 ? dirtyRepo(true) : makeRepo();
    const spawned = spawnScanner(root, args);
    expect(spawned.code, `stderr: ${spawned.stderr}`).toBe(code);
    expect(spawned).toEqual(scanInProcess(root, args));
  });

  it("exits 1 with no report when the engine is not installed", () => {
    // The engine is a static import, so the runtime ends the process before the scan starts. It
    // blocks the commit, though 1 also means hits.
    const root = makeRepo();
    // Empty, and there so that Bun looks no further: with no such directory it installs the package.
    mkdirSync(join(root, "node_modules"));
    writeFileSync(join(root, "package.json"), '{ "type": "module" }\n');
    const script = join(root, "scripts", "phi-scan.ts");
    copyFileSync(SCANNER_PATH, script);
    const r = spawnScanner(root, [], script);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("@cosyte/script-utils");
    expect(r.stderr).not.toContain("HIT:");
    expect(r.stdout).not.toContain("OK");
  });

  // The script decides whether it is the command by comparing paths. If it decided wrongly it would
  // scan nothing and exit 0, which is "clean", so each other way to name it runs over a violator.
  //
  // Skipped on Deno, where neither way reaches the comparison: Deno looks for the engine beside the
  // link and does not find it, and will not start a file named without its extension.
  it.skipIf("Deno" in globalThis)("still scans when it is started through a symbolic link", () => {
    const root = dirtyRepo(false);
    const link = join(mkdtempSync(join(dir, "link-")), "linked-phi-scan.ts");
    symlinkSync(SCANNER_PATH, link);
    const r = spawnScanner(root, [], link);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("HIT: src/violator.ts");
    expect(r).toEqual(scanInProcess(root, []));
  });

  it.skipIf("Deno" in globalThis)(
    "still scans when it is started by its path without the extension",
    () => {
      const root = dirtyRepo(false);
      const r = spawnScanner(root, [], SCANNER_PATH.replace(/\.ts$/, ""));
      expect(r.code, `stderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toContain("HIT: src/violator.ts");
      expect(r).toEqual(scanInProcess(root, []));
    },
  );

  it("carries nothing from one scan into the next, the allow-list's own lines included", () => {
    const street = ["42 Larkspur", "Lane"].join(" ");
    const root = makeRepo();
    const allow = join(root, "scripts", "phi-allow-list.txt");
    const before = readFileSync(allow, "utf8");
    const fields = ["PID", "1", ...Array.from({ length: 9 }, () => ""), street].join("|");
    writeFileSync(join(root, "src", "street.ts"), `const p = "${fields}";\n`);
    const first = scanInProcess(root, []);
    expect(first.code, `stderr: ${first.stderr}`).toBe(1);
    expect(findings(first.stderr)).toEqual([finding("PID-11", ADDRESS_RULE)]);
    writeFileSync(allow, `${before}\nADDRESS ${street}\n`);
    expect(scanInProcess(root, []).code).toBe(0);
    writeFileSync(allow, before);
    expect(scanInProcess(root, [])).toEqual(first);
  });
});

describe("phi-scan: the all-mode walk refuses a non-regular entry", () => {
  it("refuses a symlink under a walk root pointing at PHI (exit 2), and reports no PHI", () => {
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "leak.ts"));

    const r = spawnScanner(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/leak.ts");
    expect(r.stderr).toContain("a symbolic link");
    expectNoPhi(r.stderr);
    expect(r.stdout).not.toMatch(/OK/);
  });

  it("refuses a symlink under the other walk root too", () => {
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", "..", TARGET_NAME), join(root, "test", "fixtures", "leak.hl7"));

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("test/fixtures/leak.hl7");
    expect(r.stderr).toContain("a symbolic link");
    expectNoPhi(r.stderr);
  });

  it("refuses a symlinked DIRECTORY too, which isDirectory() also answers false for", () => {
    const root = makeRepo();
    mkdirSync(join(root, "elsewhere"));
    writeFileSync(join(root, "elsewhere", TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", "elsewhere"), join(root, "src", "linked-dir"));

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/linked-dir");
    expectNoPhi(r.stderr);
  });

  it("names EVERY offender, not just the first", () => {
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "one.ts"));
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "two.ts"));

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/one.ts");
    expect(r.stderr).toContain("src/two.ts");
    expect(r.stderr).toContain("2 entries");
    expectNoPhi(r.stderr);
  });

  it("a link at a .md path is refused, and a REGULAR .md is now READ rather than skipped", () => {
    // The walk used to skip a regular `*.md` before reading a byte of it, on the
    // argument that documentation may legitimately describe violator values.
    // That exemption is GONE, and this case pins both halves of its removal:
    // a link ending in `.md` is still refused (its NAME is no evidence about
    // what is on the other side), and a REGULAR `.md` full of the payload is now
    // a hit rather than a silent pass. Red before the change on the second half:
    // the same file exited 0.
    const linked = makeRepo();
    writeFileSync(join(linked, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(linked, "src", "notes.md"));

    const r = runIn(linked, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/notes.md");
    expectNoPhi(r.stderr);

    const regular = makeRepo();
    writeFileSync(join(regular, "src", "notes.md"), SYNTHETIC_PHI);
    const rr = runIn(regular, []);
    expect(rr.code, `stderr: ${rr.stderr}`).toBe(1);
    expect(rr.stderr).toContain("src/notes.md");
    expect(findings(rr.stderr)).toContain(SSN_FINDING);
  });

  it("has no extension scope of its own: a link at a non-.ts path is refused too", () => {
    // `src/**.ts` was the `--staged` route's boundary, never the walk's. The
    // walk takes every regular file under a root, whatever it is named.
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "leak.json"));

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/leak.json");
    expectNoPhi(r.stderr);
  });

  it("an ignored link is out of scope, by the same rule that already excludes an ignored file", () => {
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "leak.ts"));
    // The payload itself is ignored too, and that line is not decoration: the
    // walk now enumerates repo-ROOT regular files, so the payload sitting beside
    // the link is in scope on its own merits and would report a hit of its own.
    // Ignoring both is what leaves this case testing the link and nothing else.
    writeFileSync(join(root, ".gitignore"), `src/leak.ts\n/${TARGET_NAME}\n`);

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  });

  it("but an entry already in the index cannot be excused that way", () => {
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "leak.ts"));
    writeFileSync(join(root, ".gitignore"), "src/leak.ts\n");
    git(root, ["add", "-f", "src/leak.ts"]);

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/leak.ts");
  });
});

// NOTE: these cases cover the FINAL path component only. A named path whose
// ANCESTOR is a symlink, and a plain absolute or `../` argument, ARE still
// followed: pre-existing, disclosed in the docblock and CHANGELOG.md, and
// deliberately not closed. Do not retitle this block "follows nothing".
describe("phi-scan: the named-path route refuses a non-regular path it is handed", () => {
  // This route was NOT blind: it classified with `statSync`, which dereferences,
  // so it read the target's bytes and reported the hits it found there. It never
  // reported a false clean; it made "the scan follows nothing" untrue, and it
  // could read bytes from outside the repository entirely.
  it("refuses a named link instead of reading through it (exit 2), and reports no PHI", () => {
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "named.ts"));

    const r = runIn(root, ["src/named.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/named.ts");
    expect(r.stderr).toContain("a symbolic link");
    expectNoPhi(r.stderr);
  });

  it("refuses a named link whose target is OUTSIDE the repository", () => {
    // The hazard the other two routes exist to avoid. Naming a path is not
    // permission to leave the tree.
    const root = makeRepo();
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "phi-scan-outside-")));
    repos.push(outside);
    writeFileSync(join(outside, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join(outside, TARGET_NAME), join(root, "src", "escape.ts"));

    const r = runIn(root, ["src/escape.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("a symbolic link");
    expectNoPhi(r.stderr);
  });

  it("reports a DANGLING link as the link it is, not as a missing file", () => {
    // `existsSync` follows, so it reads false on a dangling link. lstat first.
    const root = makeRepo();
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "dangling.ts"));

    const r = runIn(root, ["src/dangling.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("a symbolic link");
    expect(r.stderr).not.toContain("File not found");
  });

  it("still scans an ordinary named file, and still reports a genuinely missing one", () => {
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    const hit = runIn(root, ["src/violator.ts"]);
    expect(hit.code, `stderr: ${hit.stderr}`).toBe(1);
    expect(findings(hit.stderr)).toContain(SSN_FINDING);

    const missing = runIn(root, ["src/nope.ts"]);
    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain("File not found");
  });
});

describe("phi-scan: the --staged route refuses a staged non-regular entry", () => {
  it("git really does store the link as its target path, not the target's bytes", () => {
    // The measurement the refusal rests on. If git ever changed this, the
    // refusal below would be arguing from a premise that no longer holds.
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "leak.ts"));
    git(root, ["add", "src/leak.ts"]);

    expect(gitOut(root, ["ls-files", "--stage", "src/leak.ts"])).toMatch(/^120000 /);
    const shown = gitOut(root, ["show", ":src/leak.ts"]);
    expect(shown.trim()).toBe(`../${TARGET_NAME}`);
    expect(shown).not.toContain(SSN);
  });

  it("refuses a staged symlink (exit 2), and reports no PHI", () => {
    const root = makeRepo();
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "leak.ts"));
    git(root, ["add", "src/leak.ts"]);

    const r = spawnScanner(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/leak.ts");
    expect(r.stderr).toContain("a symbolic link");
    expectNoPhi(r.stderr);
  });

  it("refuses a TYPECHANGE: a tracked regular file replaced by a link (exit 2)", () => {
    // The shape `--diff-filter=AM` used to delete before any mode could be read.
    // Replacing a TRACKED file with a link is neither an add nor a modify: git
    // raises `:100644 120000 <sha> <sha> T`, and without `T` in the filter the
    // record never existed, so the pre-commit hook passed the link green.
    const root = makeRepo();
    git(root, ["add", "src/ordinary.ts"]);
    git(root, ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "base"]);

    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    rmSync(join(root, "src", "ordinary.ts"));
    symlinkSync(join("..", TARGET_NAME), join(root, "src", "ordinary.ts"));
    git(root, ["add", "src/ordinary.ts"]);

    // The premise: git really does raise this as a typechange, not A or M.
    expect(gitOut(root, ["diff", "--cached", "--raw", "--diff-filter=AM"]).trim()).toBe("");
    expect(gitOut(root, ["diff", "--cached", "--raw"])).toContain(" 120000 ");

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/ordinary.ts");
    expect(r.stderr).toContain("a symbolic link");
    expectNoPhi(r.stderr);
  });

  it("scans the other direction of a typechange: a link replaced by a real file (exit 1)", () => {
    const root = makeRepo();
    symlinkSync("ordinary.ts", join(root, "src", "link.ts"));
    git(root, ["add", "src/link.ts"]);
    git(root, ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "base"]);

    rmSync(join(root, "src", "link.ts"));
    writeFileSync(join(root, "src", "link.ts"), SYNTHETIC_PHI);
    git(root, ["add", "src/link.ts"]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(SSN_FINDING);
  });

  it("refuses a staged gitlink under a scanned prefix (exit 2)", () => {
    const root = makeRepo();
    const nested = join(root, "test", "fixtures", "nested");
    mkdirSync(nested);
    git(nested, ["init", "-q", "."]);
    writeFileSync(join(nested, "payload.txt"), SYNTHETIC_PHI);
    git(nested, ["add", "payload.txt"]);
    git(nested, ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "n"]);
    git(root, ["add", "test/fixtures/nested"]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("test/fixtures/nested");
    expect(r.stderr).toContain("a gitlink");
    expectNoPhi(r.stderr);
  });

  it("still catches a staged ORDINARY file carrying the same payload (exit 1)", () => {
    // The regression control on the `--raw -z` reparse: reading the mode must not
    // cost the route the ordinary files it was already enumerating.
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    git(root, ["add", "src/violator.ts"]);

    const r = spawnScanner(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("src/violator.ts");
    expect(findings(r.stderr)).toContain(SSN_FINDING);
  });

  it("reads every record of a multi-file stage, not just the first", () => {
    // The two-field stride is the part of the reparse that could silently
    // shorten the list. A violator staged BEHIND several clean files pins it.
    const root = makeRepo();
    for (const n of ["a", "b", "c"]) {
      writeFileSync(join(root, "src", `${n}.ts`), `export const ${n} = 1;\n`);
    }
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    git(root, ["add", "src"]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("src/violator.ts");
  });

  it("passes a staged ordinary clean file (exit 0)", () => {
    const root = makeRepo();
    git(root, ["add", "src/ordinary.ts"]);
    const r = spawnScanner(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/OK: no hits/);
  });

  it("refuses an UNMERGED path instead of reporting clean over it (exit 2)", () => {
    // A conflicted path has no stage-0 entry, so `git show :<path>` answers
    // `fatal: path ... is in the index, but not at stage 0` and never content.
    // Its status is `U`, which is returned by neither `AM` nor `AMT`, so the
    // record did not exist and the route reported a clean scan over a path whose
    // conflicted side carries PHI. The status is the uniform part: the source
    // mode and the set of stages present both vary by conflict flavour, which is
    // why the scanner keys the refusal on the status rather than the mode.
    const root = makeRepo();
    writeFileSync(join(root, "src", "conflict.ts"), "export const a = 1;\n");
    git(root, ["add", "src/conflict.ts"]);
    git(root, ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "base"]);
    git(root, ["checkout", "-q", "-b", "other"]);
    writeFileSync(join(root, "src", "conflict.ts"), SYNTHETIC_PHI);
    git(root, ["add", "src/conflict.ts"]);
    git(root, ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "other"]);
    git(root, ["checkout", "-q", "-"]);
    writeFileSync(join(root, "src", "conflict.ts"), "export const a = 3;\n");
    git(root, ["add", "src/conflict.ts"]);
    git(root, ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "second"]);
    // Conflicts, deliberately: `git merge` exits non-zero here, so it is run
    // through the tolerant helper rather than the throwing one. The identity is
    // passed INLINE and that is not decoration: a merge refuses outright with
    // "Committer identity unknown" when it can neither read nor auto-detect one,
    // leaving the index untouched, and `gitOut` discards the status. A developer
    // box hides that (a global identity, or one auto-detected from the passwd
    // entry and hostname); a CI runner has neither. Measured: this case failed on
    // `ci / verify` for both Node 22 and 24 with `expected '' to contain ' U\t'`,
    // green on the same commit locally, because the merge never ran at all.
    gitOut(root, ["-c", "user.email=t@example.com", "-c", "user.name=t", "merge", "other"]);

    // Non-vacuity FIRST: prove the merge really did leave a conflict, since
    // every assertion below is about a state that a silently-failed merge would
    // not have produced. `gitOut` discards git's exit status, so the state is
    // what gets checked, never the command's success.
    expect(gitOut(root, ["ls-files", "-u"])).toContain("src/conflict.ts");
    // The premise: an unmerged record really is dropped by the old filter.
    expect(gitOut(root, ["diff", "--cached", "--raw", "--diff-filter=AMT"]).trim()).toBe("");
    expect(gitOut(root, ["diff", "--cached", "--raw"])).toContain(" U\t");

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/conflict.ts");
    expect(r.stderr).toContain("unmerged");
    expectNoPhi(r.stderr);
  });

  it("a staged link anywhere in the tree is refused: the route's scope is the whole repository", () => {
    // `lib/` was outside the old route's named roots, and a link staged there passed. The scope is
    // now the whole repository, so the same link is refused like one under `src/`.
    const root = makeRepo();
    mkdirSync(join(root, "lib"));
    writeFileSync(join(root, TARGET_NAME), SYNTHETIC_PHI);
    symlinkSync(join("..", TARGET_NAME), join(root, "lib", "docs-link.txt"));
    git(root, ["add", "lib/docs-link.txt"]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("lib/docs-link.txt");
    expectNoPhi(r.stderr);
  });
});

// ---------------------------------------------------------------------------
// The widened scope: the tracked corpus, reconciled against `git ls-files`
// ---------------------------------------------------------------------------
//
// Measured on this repository at `daf75c3`, both enumerating routes covered
// `test/fixtures/` + `src/**.ts`, which was 31 of 102 tracked files: 71 read by
// NEITHER route, 27 of them under `test/`, 8 of those carrying inline `PID|`
// literals. And `test/fixtures/` HAS NEVER EXISTED on any commit here, so the
// walk's `existsSync` guard returned on its first line for that root on every
// run this scanner has ever made, while the run reported clean.

describe("phi-scan: the walk covers the tracked corpus, in addition to what it covered", () => {
  it("SUPERSET CONTROL: everything the old scope opened is still opened", () => {
    // The widening must only ever ADD. `test` contains `test/fixtures`, and
    // `src` dropped its `.ts` restriction, so both previous scopes are strictly
    // inside the new one. A violator at each old location still reports.
    const root = makeRepo();
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI);
    writeFileSync(join(root, "test", "fixtures", "violator.hl7"), SYNTHETIC_PHI);

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("src/violator.ts");
    expect(r.stderr).toContain("test/fixtures/violator.hl7");
  });

  it("reads a tracked file under test/ that is NOT under test/fixtures/ (the class)", () => {
    // The population this whole change exists for: 27 tracked files here sat in
    // exactly this position and were read by neither route. Red before: this
    // file exited 0.
    const root = makeRepo();
    mkdirSync(join(root, "test", "messages"), { recursive: true });
    writeFileSync(join(root, "test", "messages", "case.test.ts"), SYNTHETIC_PHI);

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("test/messages/case.test.ts");
  });

  it("reads a repo-ROOT regular file, which has no directory to declare as a root", () => {
    const root = makeRepo();
    writeFileSync(join(root, "NOTES.txt"), SYNTHETIC_PHI);

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("NOTES.txt");
  });

  it("reads a tracked file in a directory no old root named, so no tracked path goes unread", () => {
    // The old walk named its roots and refused over a tracked file outside them. The walk is now
    // the whole repository, so the same file is read, and its violator reported.
    const root = makeRepo();
    mkdirSync(join(root, "lib"));
    writeFileSync(join(root, "lib", "stray.ts"), SYNTHETIC_PHI);
    git(root, ["add", "lib/stray.ts"]);

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("lib/stray.ts");
    expect(findings(r.stderr)).toContain(SSN_FINDING);
    expect(r.stdout).not.toMatch(/OK/);
  });

  it("an EMPTIED directory does not hide what git carries for it", () => {
    // The half a missing-root check does not cover. The directory is still
    // there and still walkable; its tracked contents are simply gone from disk,
    // so the walk opens nothing and every count looks healthy.
    // The sweep reads the bytes git carries for a tracked path the working tree no longer holds,
    // so a violator in it is still reported, against the index.
    const root = makeRepo();
    writeFileSync(join(root, "src", "kept.ts"), SYNTHETIC_PHI);
    git(root, ["add", "src/kept.ts"]);
    rmSync(join(root, "src", "kept.ts"));

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("src/kept.ts (git index)");
    expect(findings(r.stderr)).toContain(SSN_FINDING);
  });

  it("REFUSES a sweep over an EMPTY index, where every check against git would pass vacuously", () => {
    // With nothing tracked there is nothing to reconcile against, so a clean verdict would rest on
    // the walk alone. The sweep refuses instead of reporting clean.
    const root = makeRepo();
    git(root, ["rm", "-q", "--cached", "-r", "."]);
    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("the git index holds no entries");
    expect(r.stdout).not.toMatch(/OK/);
  });

  it("REFUSES a DANGLING walk root instead of reporting clean over it (exit 2)", () => {
    // `existsSync` FOLLOWS, so it answered false here and `walk` returned on its
    // first line with the corpus off the disk. Measured before this change:
    // "OK: no hits", exit 0.
    const root = makeRepo();
    rmSync(join(root, "test"), { recursive: true, force: true });
    symlinkSync(join(root, "nowhere-at-all"), join(root, "test"));

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("test");
    expect(r.stderr).toContain("a symbolic link");
  });

  it("REFUSES a walk root that is a symlink to a real directory (it used to be FOLLOWED)", () => {
    const root = makeRepo();
    mkdirSync(join(root, "elsewhere"));
    writeFileSync(join(root, "elsewhere", "payload.txt"), SYNTHETIC_PHI);
    rmSync(join(root, "test"), { recursive: true, force: true });
    symlinkSync(join(root, "elsewhere"), join(root, "test"));

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("a symbolic link");
    expectNoPhi(r.stderr);
  });

  it("reads a regular file where a directory used to be, like any other file", () => {
    // No directory is a declared root any more, so a file in its place is simply a file the walk
    // reads, and a violator in it is reported.
    const root = makeRepo();
    rmSync(join(root, "test"), { recursive: true, force: true });
    writeFileSync(join(root, "test"), SYNTHETIC_PHI);

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("test");
    expect(findings(r.stderr)).toContain(SSN_FINDING);
  });

  it("an ABSENT root is not an error on its own (a tree may legitimately lack one)", () => {
    const root = makeRepo();
    rmSync(join(root, "test"), { recursive: true, force: true });

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  });
});

describe("phi-scan: --staged widened by union, and it exempts nothing", () => {
  it("blocks a staged violator under test/ outside test/fixtures/ (a new 0 -> 1)", () => {
    const root = makeRepo();
    mkdirSync(join(root, "test", "messages"), { recursive: true });
    writeFileSync(join(root, "test", "messages", "case.test.ts"), SYNTHETIC_PHI);
    git(root, ["add", "test/messages/case.test.ts"]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("test/messages/case.test.ts");
  });

  it("blocks a staged violator at a non-.ts path under src/ (the suffix bound is gone)", () => {
    const root = makeRepo();
    writeFileSync(join(root, "src", "leak.json"), SYNTHETIC_PHI);
    git(root, ["add", "src/leak.json"]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("src/leak.json");
  });

  it("blocks a staged violator at the repository root", () => {
    const root = makeRepo();
    writeFileSync(join(root, "NOTES.txt"), SYNTHETIC_PHI);
    git(root, ["add", "NOTES.txt"]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("NOTES.txt");
  });

  it("no exemption covers a tracked archive in vendor/, so every route reads it", () => {
    // The rule a sibling paid an INTRODUCED major for: an exemption that
    // reaches the commit-blocking route SUBTRACTS a detection the base had.
    // `RECONCILE_EXEMPT` excuses no path at all, so a tracked archive directly
    // under `vendor/`, outside every walk root, is refused by the all route
    // rather than excused, and the other two routes are unchanged.
    const root = makeRepo();
    mkdirSync(join(root, "vendor"));
    writeFileSync(join(root, "vendor", "sibling.tgz"), SYNTHETIC_PHI);

    // The staged route's scope is the whole repository, so `vendor/` is read there too.
    git(root, ["add", "vendor/sibling.tgz"]);
    expect(runIn(root, ["--staged"]).code).toBe(1);

    // The named-path route reads it, and reports what it finds.
    const named = runIn(root, ["vendor/sibling.tgz"]);
    expect(named.code, `stderr: ${named.stderr}`).toBe(1);
    expect(findings(named.stderr)).toContain(SSN_FINDING);

    // And the sweep reads it and reports it, naming it: nothing excuses it.
    const all = runIn(root, []);
    expect(all.code, `stderr: ${all.stderr}`).toBe(1);
    expect(all.stderr).toContain("vendor/sibling.tgz");
    expect(findings(all.stderr)).toContain(SSN_FINDING);
  });
});

// ---------------------------------------------------------------------------
// A staged RENAME into a scan root
// ---------------------------------------------------------------------------
//
// `R` (rename) and `C` (copy) are returned by neither `AM` nor `AMT`, so an
// ordinary `git mv` into a scan root staged a two-path record the filter deleted
// outright and `--staged` exited 0 over it. Measured on this repo's scanner
// before the fix, on both shapes below. The gap is at PRE-COMMIT. The hook is
// `phi-scan --staged`; the all-mode sweep CI runs is the backstop, so the
// exposure was "PHI enters a local commit or a pushed branch", not "PHI merges".
//
// The remedy is `--no-renames`, which makes every staged change a single-path
// record: the destination arrives as an ordinary `A` and the source as a `D` the
// filter drops. It needs no two-path record shape and no stride work.

/** Stage a rename of `from` to `to` on top of a commit, in a fresh repo. */
function repoWithRenameInto(from: string, to: string, seed: (root: string) => void): string {
  const root = makeRepo();
  seed(root);
  git(root, ["add", "-A", "."]);
  git(root, ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "base"]);
  git(root, ["mv", from, to]);
  return root;
}

describe("phi-scan: the --staged route enumerates a staged rename", () => {
  it("git really does stage `git mv <link>` as a two-path R100 record at mode 120000", () => {
    // The measurement the fix rests on, and the premise of every case below: the
    // record the old filter deleted really did carry a mode-120000 destination.
    const root = repoWithRenameInto("notes/leak.txt", "src/leak.ts", (r) => {
      mkdirSync(join(r, "notes"));
      writeFileSync(join(r, TARGET_NAME), SYNTHETIC_PHI);
      symlinkSync(join("..", TARGET_NAME), join(r, "notes", "leak.txt"));
    });

    const raw = gitOut(root, ["diff", "--cached", "--raw"]);
    expect(raw).toMatch(/:120000 120000 [0-9a-f]+ [0-9a-f]+ R100\t/);
    expect(gitOut(root, ["diff", "--cached", "--raw", "--diff-filter=AMT"]).trim()).toBe("");
    expect(gitOut(root, ["ls-files", "--stage", "src/leak.ts"])).toMatch(/^120000 /);
    // And `--no-renames` turns exactly that into a single-path add.
    expect(
      gitOut(root, ["diff", "--cached", "--raw", "--no-renames", "--diff-filter=AMT"]),
    ).toMatch(/:000000 120000 [0-9a-f]+ [0-9a-f]+ A\tsrc\/leak\.ts/);
  });

  it("refuses a link renamed INTO a scan root (exit 2), and reports no PHI", () => {
    const root = repoWithRenameInto("notes/leak.txt", "src/leak.ts", (r) => {
      mkdirSync(join(r, "notes"));
      writeFileSync(join(r, TARGET_NAME), SYNTHETIC_PHI);
      symlinkSync(join("..", TARGET_NAME), join(r, "notes", "leak.txt"));
    });

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/leak.ts");
    expect(r.stderr).toContain("a symbolic link");
    expectNoPhi(r.stderr);
    expect(r.stdout).not.toMatch(/OK/);
  });

  it("SCANS an ordinary PHI-bearing file renamed into a scan root (exit 1)", () => {
    // The second shape, and the one that needs no link at all: a rename that
    // substitutes a real name into the corpus passed the same way, because the
    // record was dropped before its content was ever reached.
    const root = repoWithRenameInto("notes/payload.txt", "src/payload.ts", (r) => {
      mkdirSync(join(r, "notes"));
      writeFileSync(join(r, "notes", "payload.txt"), SYNTHETIC_PHI);
    });

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("src/payload.ts");
    expect(findings(r.stderr)).toContain(SSN_FINDING);
  });

  it("holds whatever the caller's rename/copy detection is configured to", () => {
    // `--no-renames` is passed on the command line, which beats `diff.renames`
    // in config, including `copies`, which turns `C` records on as well. Without
    // that, a repo-local setting would decide whether the gate saw the record.
    const root = repoWithRenameInto("notes/leak.txt", "src/leak.ts", (r) => {
      mkdirSync(join(r, "notes"));
      writeFileSync(join(r, TARGET_NAME), SYNTHETIC_PHI);
      symlinkSync(join("..", TARGET_NAME), join(r, "notes", "leak.txt"));
    });
    git(root, ["config", "diff.renames", "copies"]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("src/leak.ts");
    expectNoPhi(r.stderr);
  });

  it("refuses a link renamed into a directory no old root named, since the scope is the tree", () => {
    // The old route's named roots left `lib/` out, so a link renamed there passed. The scope is
    // now the whole repository, and the renamed link is refused like any other staged link.
    const root = repoWithRenameInto("notes/leak.txt", "lib/leak.ts", (r) => {
      mkdirSync(join(r, "notes"));
      mkdirSync(join(r, "lib"));
      writeFileSync(join(r, TARGET_NAME), SYNTHETIC_PHI);
      symlinkSync(join("..", TARGET_NAME), join(r, "notes", "leak.txt"));
    });

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("lib/leak.ts");
    expectNoPhi(r.stderr);
  });

  it("still enumerates everything it enumerated before (the superset control)", () => {
    // `--no-renames` must only ever ADD records. A stage mixing an add, a modify
    // and a rename pins that the first two are still read, and read completely:
    // the violator sits BEHIND the rename in path order.
    const root = makeRepo();
    writeFileSync(join(root, "src", "tracked.ts"), "export const t = 1;\n");
    mkdirSync(join(root, "notes"));
    writeFileSync(join(root, "notes", "moved.txt"), "nothing identifying here\n");
    git(root, ["add", "-A", "."]);
    git(root, ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "base"]);

    git(root, ["mv", "notes/moved.txt", "src/moved.ts"]); // R
    writeFileSync(join(root, "src", "tracked.ts"), "export const t = 2;\n"); // M
    writeFileSync(join(root, "src", "violator.ts"), SYNTHETIC_PHI); // A
    git(root, ["add", "-A", "."]);

    const r = runIn(root, ["--staged"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("src/violator.ts");
    expect(findings(r.stderr)).toContain(SSN_FINDING);
  });
});

// ---------------------------------------------------------------------------
// "Could not complete" is exit 2, never exit 1
// ---------------------------------------------------------------------------
//
// 1 is this scanner's code for HITS FOUND, and an uncaught throw exits 1 too, so
// a scan that never ran was indistinguishable from a scan that ran and fired,
// on the wrong side, since a caller keying on the code reads a broken gate as a
// working one.

describe("phi-scan: a scan that cannot run exits 2, not 1", () => {
  it("a missing allow-list exits 2 (it threw out of main and exited 1)", () => {
    // `loadAllowList()` runs outside every `try` in `main`.
    const root = makeRepo();
    rmSync(join(root, "scripts", "phi-allow-list.txt"));

    const r = spawnScanner(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("allow-list not found");
  });

  // chmod cannot take read permission away from root, so this case can only be
  // run as an unprivileged user. Skipped rather than weakened.
  const asRoot = typeof process.getuid === "function" && process.getuid() === 0;
  it.skipIf(asRoot)("an unreadable directory under a walk root exits 2 and names it", () => {
    const root = makeRepo();
    const locked = join(root, "src", "locked");
    mkdirSync(locked);
    chmodSync(locked, 0o000);
    try {
      const r = runIn(root, []);
      expect(r.code, `stderr: ${r.stderr}`).toBe(2);
      expect(r.stderr).toContain("src/locked");
      expect(r.stderr).toContain("EACCES");
    } finally {
      chmodSync(locked, 0o755);
    }
  });
});

// ---------------------------------------------------------------------------
// The HL7 v2 structured pass
// ---------------------------------------------------------------------------
//
// ▶ ENUMERATING MORE FILES BUYS THE SSN/EMAIL FLOOR AND NOTHING ELSE, AND IN
//   THIS REPOSITORY THE FLOOR FINDS NOTHING IN THE FIXTURES AT ALL. Measured
//   over the 8 tracked files carrying `PID|`: zero dashed SSNs, zero emails.
//   What they carry is names, DOBs, MRNs, one undashed SSN in an `SS`-typed
//   identifier, one street address and two phone numbers. Widening the walk
//   without this pass would have opened all 8 and reported every one clean.
//
// ▶ AND THE SHAPE THAT MAKES THIS PACKAGE DIFFERENT FROM ITS SIBLINGS: there
//   is no standalone `.hl7` fixture in this repository. Every message is a
//   `.ts` STRING LITERAL, so a recogniser that assumed the file IS the message
//   would find nothing. These cases pin that the pass finds segments inline.

describe("phi-scan: the HL7 v2 structured pass finds field-level PHI", () => {
  const pid = (fields: string): string => `PID|${fields}`;

  /** Place values at their 1-indexed v2 field positions, so a case cannot be off by one. */
  const seg = (name: string, fields: Readonly<Record<number, string>>): string => {
    const max = Math.max(0, ...Object.keys(fields).map(Number));
    const parts = [name];
    for (let i = 1; i <= max; i += 1) parts.push(fields[i] ?? "");
    return parts.join("|");
  };

  it("catches a person NAME in PID-5 that is not declared synthetic (exit 1)", () => {
    const r = scan(
      "name.ts",
      `const P = "${pid(`1||X^^^H^MR||${PAYLOAD_FAMILY}^${PAYLOAD_GIVEN}`)}";\n`,
    );
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("PID-5");
    expect(findings(r.stderr)).toContain(finding("PID-5", NAME_RULE));
  });

  it("catches a DATE OF BIRTH in PID-7, and normalizes a zoned TS to its 8 digits", () => {
    const r = scan("dob.ts", `const P = "${pid(`1||||A^B||${PAYLOAD_DOB_V2}143000-0500|F`)}";\n`);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("PID-7");
    expect(findings(r.stderr)).toContain(finding("PID-7", DOB_RULE));
  });

  it("catches an MRN in PID-3, reading CX-1 and not the assigning authority or type", () => {
    const r = scan("mrn.ts", `const P = "${pid(`1||${PAYLOAD_MRN}^^^HOSP^MR`)}";\n`);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("PID-3");
    // HOSP (CX-4) and MR (CX-5) are not identifiers and must not be reported:
    // the field carries one identifier, so it raises one finding and no more.
    expect(findings(r.stderr)).toEqual([finding("PID-3", ID_RULE)]);
  });

  it("names an SS-typed identifier as an SSN, which the dashed-SSN floor cannot see", () => {
    // The exact shape this repository's own ADT fixture carries. It has no
    // dashes, so the floor is structurally blind to it.
    const undashed = ["555", "44", "3210"].join("");
    const r = scan("ssn-cx.ts", `const P = "${pid(`1||${undashed}^^^SSA^SS`)}";\n`);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("Social Security number");
    // Non-vacuity: the floor really does miss it on its own.
    const floorOnly = scan("ssn-plain.txt", `${undashed}\n`);
    expect(floorOnly.code, `stderr: ${floorOnly.stderr}`).toBe(0);
  });

  it("catches an ADDRESS in PID-11 and a PHONE in PID-13", () => {
    const street = ["9", "Nowhere", "Terrace"].join(" ");
    const phone = ["617", "0000"].join("-");
    const segment = seg("PID", {
      1: "1",
      11: `${street}^^Springfield^ZZ^99999`,
      13: phone,
    });
    const r = scan("addr.ts", `const P = "${segment}";\n`);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("PID-11");
    expect(r.stderr).toContain("PID-13");
    expect(findings(r.stderr)).toContain(finding("PID-11", ADDRESS_RULE));
  });

  // A finding names the field and the rule, never the value, so a finding alone cannot show WHICH
  // component the pass read. Each case below puts one undeclared value in one component beside
  // declared ones, so a pass that read a neighboring component instead reports nothing where a
  // finding is due, or a finding where none is.
  describe("reads exactly the named components of PID-3, PID-5 and PID-11", () => {
    /** Replace one `^` component of a field, by its one-based number (`CX-1` is 1). */
    const withComponent = (field: string, n: number, value: string): string => {
      const comps = field.split("^");
      while (comps.length < n) comps.push("");
      comps[n - 1] = value;
      return comps.join("^");
    };

    // PID-3: CX-1 is the identifier. CX-2 to CX-6 are a check digit, its scheme, the assigning
    // authority, the type code and the facility.
    const declaredId = "MRN1^^^HOSP^MR";

    it("PID-3: an undeclared value in CX-1 is one finding", () => {
      const field = withComponent(declaredId, 1, PAYLOAD_MRN);
      const r = scan("cx-1.ts", `const P = "${pid(`1||${field}`)}";\n`);
      expect(r.code, `stderr: ${r.stderr}`).toBe(1);
      expect(findings(r.stderr)).toEqual([finding("PID-3", ID_RULE)]);
    });

    it("PID-3: an undeclared CX-1 is one finding when CX-4 holds a declared identifier", () => {
      // A declared value in another component never clears CX-1.
      const field = withComponent(withComponent(declaredId, 1, PAYLOAD_MRN), 4, "MRN1");
      const r = scan("cx-1-beside-declared.ts", `const P = "${pid(`1||${field}`)}";\n`);
      expect(r.code, `stderr: ${r.stderr}`).toBe(1);
      expect(findings(r.stderr)).toEqual([finding("PID-3", ID_RULE)]);
    });

    it.each([2, 3, 4, 5, 6])(
      "PID-3: an undeclared value in CX-%i beside a declared CX-1 is clean",
      (n) => {
        const field = withComponent(declaredId, n, PAYLOAD_MRN);
        const r = scan(`cx-${String(n)}.ts`, `const P = "${pid(`1||${field}`)}";\n`);
        expect(r.code, `stderr: ${r.stderr}`).toBe(0);
      },
    );

    // PID-5: XPN-1 family, XPN-2 given, XPN-3 middle. XPN-4 suffix, XPN-5 prefix and XPN-6 degree
    // are not read.
    const declaredName = "Doe^Jane^John";

    it.each([1, 2, 3])("PID-5: an undeclared name in XPN-%i is one finding", (n) => {
      const field = withComponent(declaredName, n, PAYLOAD_FAMILY);
      const r = scan(`xpn-${String(n)}.ts`, `const P = "${pid(`1||||${field}`)}";\n`);
      expect(r.code, `stderr: ${r.stderr}`).toBe(1);
      expect(findings(r.stderr)).toEqual([finding("PID-5", NAME_RULE)]);
    });

    it.each([4, 5, 6])(
      "PID-5: an undeclared name in XPN-%i beside declared names is clean",
      (n) => {
        const field = withComponent(declaredName, n, PAYLOAD_FAMILY);
        const r = scan(`xpn-${String(n)}.ts`, `const P = "${pid(`1||||${field}`)}";\n`);
        expect(r.code, `stderr: ${r.stderr}`).toBe(0);
      },
    );

    // PID-11: XAD-1 street, XAD-2 other designation, XAD-3 city and XAD-5 postal code are read.
    // XAD-4 state, XAD-6 country and XAD-7 address type are not.
    const declaredAddress = "123 Main St^Apt 4^Boston^MA^02101";
    const undeclared = ["Quill", "field"].join("");

    it.each([1, 2, 3, 5])("PID-11: an undeclared value in XAD-%i is one finding", (n) => {
      const field = withComponent(declaredAddress, n, undeclared);
      const r = scan(`xad-${String(n)}.ts`, `const P = "${seg("PID", { 1: "1", 11: field })}";\n`);
      expect(r.code, `stderr: ${r.stderr}`).toBe(1);
      expect(findings(r.stderr)).toEqual([finding("PID-11", ADDRESS_RULE)]);
    });

    it.each([4, 6, 7])(
      "PID-11: an undeclared value in XAD-%i beside declared ones is clean",
      (n) => {
        const field = withComponent(declaredAddress, n, undeclared);
        const r = scan(
          `xad-${String(n)}.ts`,
          `const P = "${seg("PID", { 1: "1", 11: field })}";\n`,
        );
        expect(r.code, `stderr: ${r.stderr}`).toBe(0);
      },
    );
  });

  it("reads NK1, GT1 and IN1 too, not PID alone", () => {
    const name = `${PAYLOAD_FAMILY}^${PAYLOAD_GIVEN}`;

    const nk1 = scan("nk1.ts", `const P = "${seg("NK1", { 1: "1", 2: name, 3: "SPO" })}";\n`);
    expect(nk1.code, `stderr: ${nk1.stderr}`).toBe(1);
    expect(nk1.stderr).toContain("NK1-2");

    const gt1 = scan("gt1.ts", `const P = "${seg("GT1", { 1: "1", 3: name })}";\n`);
    expect(gt1.code, `stderr: ${gt1.stderr}`).toBe(1);
    expect(gt1.stderr).toContain("GT1-3");

    const in1 = scan("in1.ts", `const P = "${seg("IN1", { 1: "1", 16: name })}";\n`);
    expect(in1.code, `stderr: ${in1.stderr}`).toBe(1);
    expect(in1.stderr).toContain("IN1-16");
  });

  it("finds a segment INSIDE a TypeScript literal and stops at the closing quote", () => {
    // The shape this whole repository's corpus has. The trailing code after the
    // closing quote must not be read as further fields.
    const content = `const lines = ["MSH|^~\\\\&|A|B|C|D|20260101||ADT^A01|M1|P|2.5.1", "${pid(
      `1||||${PAYLOAD_FAMILY}^${PAYLOAD_GIVEN}`,
    )}"]; // ${PAYLOAD_MRN} in a comment\n`;
    const r = scan("inline.ts", content);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("PID-5");
    // The comment after the literal is outside the segment: it is not a field.
    // Both name components report and nothing else does, which holds only if
    // the given name ends at the closing quote. Read past it, the given name
    // runs on into the code and is no longer a name the pass recognizes.
    expect(findings(r.stderr)).toEqual([finding("PID-5", NAME_RULE), finding("PID-5", NAME_RULE)]);
  });

  it("NEGATIVE CONTROL: an allow-listed fixture line is clean, so the pass is not a blind regex", () => {
    // Everything here is declared in scripts/phi-allow-list.txt. A pass that
    // reported this would be unusable, and a pass that reported nothing at all
    // would look identical to a broken one, which is why every case above sits
    // beside this one.
    const r = scan(
      "declared.ts",
      `const P = "PID|1||MRN1^^^HOSP^MR||Doe^Jane||19900101|F|||123 Main St^Apt 4^Boston^MA^02101|||555-0134";\n`,
    );
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  });

  it("NEGATIVE CONTROL: a coded value in a scanned field is not read as a name", () => {
    // `CBC^Complete Blood Count` and `Boston^MA` are the false-confidence shapes
    // the docblock warns about. Component positions and a name charset keep
    // name-type codes (`L`, `ZZ`) and prefixes (`Mrs.`) out.
    const r = scan("coded.ts", `const P = "PID|1||||A^B^^^Mrs.^^L||19900101|F";\n`);
    // Neither the prefix nor the name-type code is reported: nothing in PID-5 is.
    expect(r.stderr).not.toContain("segment=PID-5 ");
  });

  it("NEGATIVE CONTROL against the WRONG standard: an X12 NM1 segment is not an HL7 one", () => {
    // This package transforms HL7 v2. A pass that fired on a sibling standard's
    // wire format would be matching text rather than parsing a message, and the
    // measurement would not be about this repository at all.
    const r = scan(
      "x12.txt",
      `NM1*IL*1*${PAYLOAD_FAMILY}*${PAYLOAD_GIVEN}****MI*${PAYLOAD_MRN}~\n`,
    );
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  });

  it("declines to judge a value injected by TEMPLATE INTERPOLATION, rather than guessing", () => {
    // A static scan cannot see what a placeholder resolves to. Reporting the
    // placeholder text would be a fabricated hit; reporting nothing about it is
    // a stated blind spot rather than a silent one.
    const r = scan("interp.ts", "const P = `PID|1||${mrn}^^^HOSP^MR||${family}^${given}`;\n");
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  });

  it("runs IN ADDITION TO the floor on the same target, never instead of it", () => {
    const r = scan(
      "both.ts",
      `// contact ${REAL_EMAIL}\nconst P = "PID|1||||${PAYLOAD_FAMILY}^${PAYLOAD_GIVEN}";\n`,
    );
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("(email)");
    expect(r.stderr).toContain("PID-5");
  });
});

describe("phi-scan: the EMAIL allow-list entry, and exactly how far it reaches", () => {
  const MAILBOX = ["hello", "cosyte.com"].join("@");

  it("clears the declared mailbox IN THE DECLARED FILE, and that is the measured cost", () => {
    // ▶ THE ONE CELL THIS CHANGE SUBTRACTS, PINNED SO IT IS VISIBLE RATHER THAN
    //   DISCOVERED. Before this change `pnpm phi-scan package.json` exited 1 on
    //   the npm publisher contact in its `author` field. It exits 0 now. That is
    //   the price of the walk covering package.json at all instead of exempting
    //   the whole file, and it is the only 1 -> 0 in the change.
    const root = makeRepo();
    writeFileSync(join(root, "package.json"), `{ "author": "Cosyte <${MAILBOX}>" }\n`);
    expect(runIn(root, ["package.json"]).code).toBe(0);
  });

  it("does NOT clear the SAME mailbox in a DIFFERENT file (the path half is real)", () => {
    // Two literals, so this entry is as narrow as the mechanism goes. If this
    // ever passes, someone has dropped the path and made it global.
    const root = makeRepo();
    writeFileSync(join(root, "src", "contact.ts"), `// ${MAILBOX}\nexport const a = 1;\n`);
    const r = runIn(root, ["src/contact.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(EMAIL_FINDING);
  });

  it("does NOT clear a DIFFERENT mailbox at the same domain (it is not a domain entry)", () => {
    // If this ever passes, someone has replaced it with `EMAILDOMAIN cosyte.com`.
    const other = ["not-the-publisher", "cosyte.com"].join("@");
    const root = makeRepo();
    writeFileSync(join(root, "package.json"), `{ "author": "${other}" }\n`);
    const r = runIn(root, ["package.json"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(EMAIL_FINDING);
  });

  it("IS ROUTE-BLIND within that file, and that reach is pinned rather than assumed", () => {
    // An allow-list entry clears its literal on every route, the commit-blocking
    // one included. This case exists so that fact is measured and visible.
    const root = makeRepo();
    writeFileSync(join(root, "package.json"), `{ "author": "Cosyte <${MAILBOX}>" }\n`);
    git(root, ["add", "package.json"]);
    expect(runIn(root, ["--staged"]).code).toBe(0);
    expect(runIn(root, []).code).toBe(0);
  });

  it("REFUSES an EMAIL entry with no path rather than reading it as a global clearance", () => {
    const root = makeRepo();
    const listPath = join(root, "scripts", "phi-allow-list.txt");
    writeFileSync(listPath, `EMAIL ${MAILBOX}\n`);

    const r = runIn(root, []);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("EMAIL entry needs a path");
  });
});

// ---------------------------------------------------------------------------
// The three silent misses a refuter measured, and the residual it named
// ---------------------------------------------------------------------------
//
// Each of the first three reported a CLEAN result over content this gate claims
// to catch, so each is pinned RED-before / GREEN-after rather than described.

describe("phi-scan: the HL7 pass sees names it cannot spell, and messages in one literal", () => {
  const family = ["Kowal", "ski"].join("");
  const given = ["Barb", "ara"].join("");

  it("catches a NAME COMPONENT OUTSIDE ASCII, which an [A-Za-z] class reported clean", () => {
    // A gate blind to exactly the names least likely to be synthetic is worse
    // than no gate. Both a precomposed accent and a non-Latin script.
    const accented = ["Garc", "ía"].join("");
    const vietnamese = ["Nguy", "ễn"].join("");
    const r = scan("nonascii.ts", `const m = "PID|1||||${accented}^${vietnamese}";\n`);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    // Both names report: one finding each, and nothing else in the file.
    expect(findings(r.stderr)).toEqual([finding("PID-5", NAME_RULE), finding("PID-5", NAME_RULE)]);
    // Non-vacuity: a DIGIT string in the same component is still not a name.
    const coded = scan("coded-name.ts", `const m = "PID|1||||125677006^^^^^^ZZ";\n`);
    expect(coded.code, `stderr: ${coded.stderr}`).toBe(0);
  });

  it("catches a whole message in ONE literal with ESCAPED separators, and numbers its fields right", () => {
    // The other way a `.ts` file carries a v2 message here, and the shape
    // `parseHL7(raw)` consumes. Before the fix this exited 0: the character
    // before `PID|` is the letter `r` of the escape, which the boundary class
    // rejected. The escaped separator is a TERMINATOR too, or every field after
    // the first one lands at the wrong index.
    // Every value here is assembled, per the banner at the top of this file:
    // this is the one case whose payload IS a live segment literal, so writing
    // any of it out would red the repository's own gate on every run.
    const street = ["9", "Elm", "Rd"].join(" ");
    const city = ["Day", "ton"].join("");
    const zip = ["454", "02"].join("");
    const mrn = ["765", "4321"].join("");
    const dob = ["1963", "12", "07"].join("");
    const kin = ["Pet", "er"].join("");
    const phone = ["937", "5550187"].join("");
    const kinPhone = ["937", "5550188"].join("");
    const addr = `${street}^^${city}^OH^${zip}`;
    const msh = "MSH|^~\\&|A|B|C|D|20260101||ADT^A01|M1|P|2.5.1";
    const pid = `PID|1||${mrn}^^^HOSP^MR||${family}^${given}||${dob}|F|||${addr}||${phone}`;
    const nk1 = `NK1|1|${family}^${kin}|SPO|${addr}|${kinPhone}`;
    const r = scan("escaped.ts", `const msg = "${msh}\\r${pid}\\r${nk1}";\n`);

    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("PID-5");
    expect(r.stderr).toContain("PID-7");
    expect(r.stderr).toContain("PID-11");
    expect(r.stderr).toContain("PID-13");
    expect(r.stderr).toContain("NK1-2");
    expect(r.stderr).toContain("NK1-4");
    // The field numbering is the half that breaks silently: without bounding on
    // the escape, the next-of-kin's relationship code is reported as PID-11. A
    // finding names no value, so the message that shows it is one whose PID
    // stops at PID-8. Read on past the escape, its PID-11 would be that code,
    // and a finding would name PID-11.
    const shortPid = `PID|1||||${family}^${given}|||F`;
    const short = scan("escaped-short.ts", `const msg = "${shortPid}\\r${nk1}";\n`);
    expect(short.code, `stderr: ${short.stderr}`).toBe(1);
    expect(findings(short.stderr)).toContain(finding("NK1-4", ADDRESS_RULE));
    expect(short.stderr).not.toContain("segment=PID-11 ");
  });

  it("does NOT read IN1-17 as a telephone field: v2.5.1 defines it as a relationship code", () => {
    // A wrong field number is a fabricated diagnostic, and the remedy it steers
    // a developer toward is a global PHONE clearance of a SNOMED code. IN1
    // carries no insured telephone at all; IN1-7 is the payer's.
    const r = scan(
      "in1-17.ts",
      'const s = "IN1|1|PLAN|CO123|BlueCross|||||||||||||125677006^Relative^SCT";\n',
    );
    expect(r.stderr).not.toContain("IN1-17");
    expect(r.stderr).not.toContain("telephone");
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "REFUSES a directory the walk cannot enumerate, rather than reporting clean over it",
    () => {
      // Skipped on Windows, which has no POSIX permission bits, and as root, who reads any
      // directory. An unreadable directory is not an absent one: its files are unread.
      const root = makeRepo();
      mkdirSync(join(root, "locked"));
      writeFileSync(join(root, "locked", "leak.ts"), SYNTHETIC_PHI);
      chmodSync(join(root, "locked"), 0o000);
      try {
        const r = runIn(root, []);
        expect(r.code, `stderr: ${r.stderr}`).toBe(2);
        expect(r.stderr).toContain("locked");
        expectNoPhi(r.stderr);
      } finally {
        chmodSync(join(root, "locked"), 0o755);
      }
    },
  );

  it("reads UNTRACKED content in any directory, which the old named roots left unseen", () => {
    // The old walk named its roots, so an untracked file under any other top-level directory was
    // seen by neither enumerating route, a gap this case used to pin. The walk is now the whole
    // repository, gitignored directories aside, so the file is read and its violator reported.
    const root = makeRepo();
    mkdirSync(join(root, "notes"));
    writeFileSync(join(root, "notes", "leak.ts"), SYNTHETIC_PHI);
    expect(runIn(root, []).code).toBe(1);
    // And it is not invisible to the route that is handed it.
    expect(runIn(root, ["notes/leak.ts"]).code).toBe(1);
  });
});

describe("phi-scan: the coverage claim is POSITIVE, and this is what makes it checkable", () => {
  // Two refuter passes measured an exhaustive NEGATIVE list ("what this does not
  // catch") incomplete in the false-confidence direction, the second time after
  // it had been extended in answer to the first. A negative list of that shape
  // cannot be kept true. The banner now enumerates exactly which fields are
  // read; these cases assert the boundary of that enumeration from both sides,
  // so a field quietly added to the table without being added to the banner reds
  // here rather than shipping as a silently wider claim.
  const family = ["Kowal", "ski"].join("");
  const given = ["Barb", "ara"].join("");

  const seg = (name: string, fields: Readonly<Record<number, string>>): string => {
    const max = Math.max(0, ...Object.keys(fields).map(Number));
    const parts = [name];
    for (let i = 1; i <= max; i += 1) parts.push(fields[i] ?? "");
    return parts.join("|");
  };

  it("reads EVERY ONE of the 35 fields the banner names, and NONE that it does not", () => {
    // ▶ ALL 35, NOT A SAMPLE, AND THAT IS THE FINDING. An earlier draft named
    //   eight and its comment claimed a field added to the table without being
    //   added to the banner would red here. Measured: adding PID-4 and PID-18 to
    //   the table left the suite 75/75 GREEN. Worse is the NARROWING direction,
    //   where the code drops a field and the banner goes on claiming it: 15 of
    //   the (then) 28 fired in no test at all, so that shipped green too.
    //   Enumerating every named field is what makes the claim durable in both
    //   directions.
    //
    // ▶ EACH ROW CARRIES THE v2.5.1 ITEM NUMBER THE FIELD NUMBER WAS CORROBORATED
    //   BY, and that is the point of this list rather than a note on it. Every
    //   number here is checked against a published copy of HL7 v2.5.1 (the
    //   segment attribute tables of Chapter 3 for PID/NK1 and Chapter 6 for
    //   GT1/IN1), cross-checked against a second version-pinned publication, and
    //   cited in `scripts/phi-scan.ts`. An item number is the standard's own
    //   stable identifier for an element, so a future reader re-checking a row is
    //   checking the SAME element rather than a same-numbered one. Fifteen of
    //   these had never been checked against any published source: the whole GT1
    //   row, PID-6/9/19/20, NK1-30/33 and IN1-18/19. None of the fifteen was
    //   wrong. One CITATION was (GT1 is clause 6.5.5, not 6.5.4).
    const name = `${family}^${given}`;
    const covered: [string, string, string, Record<number, string>][] = [
      ["PID", "PID-3", "00106", { 3: "A77321^^^HOSP^MR" }],
      ["PID", "PID-5", "00108", { 5: name }],
      ["PID", "PID-6", "00109", { 6: name }],
      ["PID", "PID-7", "00110", { 7: "19631207" }],
      ["PID", "PID-9", "00112", { 9: name }],
      ["PID", "PID-11", "00114", { 11: "9 Elm Rd^^Dayton^OH^45402" }],
      ["PID", "PID-13", "00116", { 13: "9375550187" }],
      ["PID", "PID-14", "00117", { 14: "9375550186" }],
      ["PID", "PID-19", "00122", { 19: "555443210" }],
      ["PID", "PID-20", "00123", { 20: "DL77321" }],
      ["NK1", "NK1-2", "00191", { 2: name }],
      ["NK1", "NK1-4", "00193", { 4: "9 Elm Rd^^Dayton^OH^45402" }],
      ["NK1", "NK1-5", "00194", { 5: "9375550188" }],
      ["NK1", "NK1-6", "00195", { 6: "9375550189" }],
      ["NK1", "NK1-16", "00110", { 16: "19631207" }],
      // The seven below were DISCLOSED AS UNREAD by a refuter and asserted clean
      // by this very case. The same published tables that corroborated the rest
      // ground them, so they are read now: a UNION with the previous list, never
      // a replacement. Every row that reported before this change still reports.
      ["NK1", "NK1-26", "00109", { 26: name }],
      ["NK1", "NK1-30", "00748", { 30: name }],
      ["NK1", "NK1-31", "00749", { 31: "9375550188" }],
      ["NK1", "NK1-32", "00750", { 32: "9 Elm Rd^^Dayton^OH^45402" }],
      ["NK1", "NK1-33", "00751", { 33: "A77321" }],
      ["NK1", "NK1-37", "00754", { 37: "555443210" }],
      ["GT1", "GT1-2", "00406", { 2: "G77321" }],
      ["GT1", "GT1-3", "00407", { 3: name }],
      ["GT1", "GT1-4", "00408", { 4: name }],
      ["GT1", "GT1-5", "00409", { 5: "9 Elm Rd^^Dayton^OH^45402" }],
      ["GT1", "GT1-6", "00410", { 6: "9375550190" }],
      ["GT1", "GT1-7", "00411", { 7: "9375550191" }],
      ["GT1", "GT1-8", "00412", { 8: "19631207" }],
      ["GT1", "GT1-12", "00416", { 12: "555443210" }],
      ["GT1", "GT1-19", "00423", { 19: "EMP77321" }],
      ["IN1", "IN1-16", "00441", { 16: name }],
      ["IN1", "IN1-18", "00443", { 18: "19631207" }],
      ["IN1", "IN1-19", "00444", { 19: "9 Elm Rd^^Dayton^OH^45402" }],
      ["IN1", "IN1-36", "00461", { 36: "POL77321" }],
      ["IN1", "IN1-49", "01230", { 49: "MEM77321" }],
    ];
    expect(covered).toHaveLength(35);
    for (const [segment, label, item, fields] of covered) {
      const r = scan(`cov-${label}.ts`, `const m = "${seg(segment, fields)}";\n`);
      expect(
        r.code,
        `${label} (v2.5.1 item ${item}) is NAMED in the banner and must report. stderr: ${r.stderr}`,
      ).toBe(1);
      // The exact locator the report prints, with its trailing space: `PID-3`
      // alone is a prefix of `PID-33` and would let a renumbering pass.
      expect(r.stderr).toContain(`segment=${label} `);
    }

    // OUTSIDE the named set: each must be clean, and each zero is a GAP the
    // banner declares, not a clearance. They run in the SAME case as the 35
    // positives above, deliberately, so a wholesale detector failure cannot
    // produce them, and each carries the v2.5.1 element it actually is.
    //
    // ▶ IN1-17 IS FIRST BECAUSE IT IS THE MEASURED DEFECT THIS WHOLE DISCIPLINE
    //   EXISTS FOR. It shipped as a telephone field and is *Insured's
    //   Relationship To Patient* (item 00442), so a coded relationship was
    //   reported as a phone number and the remedy it steered a developer toward
    //   was a global PHONE clearance of that digit string. IN1 carries no insured
    //   telephone at all; IN1-7 (item 00432) is the payer's, an organisation's.
    //   The rest are OFF-BY-ONE controls: a value one field away from a field
    //   that IS read must stay clean, which is what a wrong number would break.
    //
    // ▶ THESE NINE ROWS ARE CORROBORATED THE SAME WAY THE 35 ABOVE ARE, AND THE
    //   FIRST DRAFT OF THIS LIST WAS NOT. A refuter measured `PV1-7` written here
    //   as item 00147; PV1-7 is item **00137** (Attending Doctor) and 00147 is
    //   PV1-17 (Admitting Doctor). Eight of the nine happened to be right, which
    //   is the point: they were ASSERTED FROM RECALL rather than extracted from
    //   the table the 35 were extracted from, so being right was luck and being
    //   wrong was invisible. No detection changed either way (PV1 is read by
    //   nothing, and the case asserts a clean result), which is exactly how a
    //   wrong citation survives: it costs nothing until someone re-checks a row
    //   against it and lands on a different element, confirmed. **Extract an item
    //   number from the standard or do not write one.**
    const uncovered: [string, string, string, Record<number, string>][] = [
      ["IN1", "IN1-17", "00442", { 17: "9375550190" }],
      ["IN1", "IN1-7", "00432", { 7: "9375550191" }],
      ["PID", "PID-4", "00107", { 4: "ALT77321" }],
      ["PID", "PID-10", "00113", { 10: name }],
      ["PID", "PID-18", "00121", { 18: "ACC77321" }],
      ["NK1", "NK1-3", "00192", { 3: name }],
      ["GT1", "GT1-11", "00415", { 11: name }],
      ["PV1", "PV1-7", "00137", { 7: `1234^${family}^${given}` }],
      ["PV1", "PV1-19", "00149", { 19: "V77321" }],
    ];
    for (const [segment, label, item, fields] of uncovered) {
      const r = scan(`unc-${label}.ts`, `const m = "${seg(segment, fields)}";\n`);
      expect(
        r.code,
        `${label} (v2.5.1 item ${item}) is declared OUT of scope. stderr: ${r.stderr}`,
      ).toBe(0);
      expect(r.stderr).not.toContain(`segment=${label} `);
    }
  }, 120_000);

  it("NK1-37 is an UNDASHED SSN, which the cross-cutting floor is structurally blind to", () => {
    // ▶ NON-VACUITY FOR THE SHARPEST CELL THE WIDENING ADDED, and the class rule
    //   this repository paid for: ENUMERATION ALONE BUYS THE FLOOR AND NOTHING
    //   ELSE. The floor matches a DASHED shape only, so this value passes it on
    //   its own; the field table is the only thing that catches it. Both
    //   polarities in one case, so neither half can drift away from the other.
    const undashed = ["555", "44", "3210"].join("");

    const floorOnly = scan("nk1-37-floor.txt", `${undashed}\n`);
    expect(floorOnly.code, `stderr: ${floorOnly.stderr}`).toBe(0);

    const structured = scan("nk1-37-field.ts", `const m = "${seg("NK1", { 37: undashed })}";\n`);
    expect(structured.code, `stderr: ${structured.stderr}`).toBe(1);
    expect(structured.stderr).toContain("segment=NK1-37 ");
    expect(structured.stderr).toContain("Social Security number");
  });

  it("a literal backslash before r or n truncates the segment, and can silence the field it cuts", () => {
    // The fourth recogniser limit, disclosed rather than guessed at: the escaped
    // separator is also the terminator, so a Windows path in an address field
    // ends the segment there. Pinned so the disclosure cannot outlive the
    // behaviour. The fields BEFORE the cut keep their positions, which is what
    // makes this a truncation rather than a renumbering.
    //
    // ▶ AND THE SECOND HALF, WHICH AN EARLIER DRAFT OF THE DISCLOSURE GOT WRONG
    //   IN THE FLATTERING DIRECTION: it claimed the field the cut lands in still
    //   reports. It reports only if the surviving prefix still clears a
    //   recogniser floor. The second probe below cuts inside a family name, and
    //   that field goes silent along with everything after it.
    const winPath = ["C:", "records", "scan.tif"].join("\\\\");
    const r = scan(
      "backslash.ts",
      `const p = "${seg("PID", { 5: `${family}^${given}`, 7: "19631207", 11: `${winPath}^^Springfield^ZZ^99999`, 13: "5551230000" })}";\n`,
    );
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    // Everything before the cut is still read, at its right field number.
    expect(r.stderr).toContain("PID-5");
    expect(r.stderr).toContain("PID-7");
    expect(r.stderr).toContain("PID-11");
    // And the truncation itself: PID-13 is past the cut.
    expect(r.stderr).not.toContain("PID-13");

    // A cut INSIDE a name: the prefix no longer clears the name-token floor, so
    // PID-5 itself goes silent and so does every field after it. Only PID-3,
    // which precedes the cut, survives.
    const cut = scan(
      "backslash-name.ts",
      `const p = "${seg("PID", { 3: "A77321^^^HOSP^MR", 5: "O\\rourke^Sean", 7: "19631207", 13: "5551230000" })}";\n`,
    );
    expect(cut.code, `stderr: ${cut.stderr}`).toBe(1);
    expect(cut.stderr).toContain("PID-3");
    expect(cut.stderr).not.toContain("PID-5");
    expect(cut.stderr).not.toContain("PID-7");
  });
});

// ---------------------------------------------------------------------------
// A finding names the place and the rule, never the matched text
// ---------------------------------------------------------------------------
//
// The scan runs in CI, and the log of a public repository's CI is readable from
// outside it. A finding that quoted its match would copy the one thing this
// gate exists to catch, a real patient value, into that log. So a finding
// prints where the value is and which rule fired, and nothing of the value.

describe("phi-scan: a finding names the place and the rule, never the matched text", () => {
  it("prints no matched token on stdout or stderr, whichever rule fired", () => {
    // One invented token per finding, none of them declared in the allow-list,
    // so every one is matched and every one could have been printed.
    const undashed = ["555", "44", "3210"].join("");
    const street = ["9", "Nowhere", "Terrace"].join(" ");
    const city = ["Spring", "field"].join("");
    const phone = ["617", "0000"].join("-");
    const ids = `${PAYLOAD_MRN}^^^HOSP^MR~${undashed}^^^SSA^SS`;
    const name = `${PAYLOAD_FAMILY}^${PAYLOAD_GIVEN}`;
    const addr = `${street}^^${city}^ZZ^99999`;
    const pid = `PID|1||${ids}||${name}||${PAYLOAD_DOB_V2}|F|||${addr}||${phone}`;
    const r = scan("no-token.ts", `// ${SSN} ${REAL_EMAIL}\nconst P = "${pid}";\n`);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);

    // The whole output, both streams. Compared without case, and the telephone
    // number on its digits as well, so a token echoed in the form the scanner
    // normalizes it to would count.
    const output = `${r.stdout}${r.stderr}`.toLowerCase();
    const tokens = [
      SSN,
      REAL_EMAIL,
      PAYLOAD_FAMILY,
      PAYLOAD_GIVEN,
      PAYLOAD_DOB_V2,
      PAYLOAD_MRN,
      undashed,
      street,
      city,
      phone,
      phone.replace(/\D+/g, ""),
    ];
    for (const token of tokens) expect(output).not.toContain(token.toLowerCase());

    // Non-vacuity: the file is named, all eight rules fired, ten findings for
    // the ten tokens, and each line is the locator and the rule with nothing
    // else on it. Sorted, because the order the passes run in is not part of
    // the claim.
    expect(r.stderr).toMatch(/^\[phi-scan\] HIT: .*no-token\.ts$/m);
    const expected = [
      SSN_FINDING,
      EMAIL_FINDING,
      finding("PID-5", NAME_RULE),
      finding("PID-5", NAME_RULE),
      finding("PID-7", DOB_RULE),
      finding("PID-3", ID_RULE),
      finding("PID-3", SSN_ID_RULE),
      finding("PID-11", ADDRESS_RULE),
      finding("PID-11", ADDRESS_RULE),
      finding("PID-13", PHONE_RULE),
    ];
    expect(findings(r.stderr).sort()).toEqual(expected.sort());
  });
});

// ---------------------------------------------------------------------------
// The rules this repository's scanner held before the shared engine, kept
// ---------------------------------------------------------------------------
//
// The engine clears a dashed Social Security number shape an `ID` line declares, and reads an
// `EMAIL <address>` line with no path as a clearance in every file. This repository's scanner did
// neither, and `scripts/phi-scan.ts` keeps both rules with its `floor` detector. It also refuses a
// named symbolic link before the engine, whose named-path route reads through one.

describe("phi-scan: the old scanner's rules are kept on the shared engine", () => {
  it("a dashed SSN shape an ID line declares is still a finding", () => {
    const root = makeRepo();
    const allow = join(root, "scripts", "phi-allow-list.txt");
    writeFileSync(allow, `${readFileSync(allow, "utf8")}\nID ${SSN}\n`);
    writeFileSync(join(root, "src", "declared.ts"), `export const s = "${SSN}";\n`);

    const r = runIn(root, ["src/declared.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(
      finding(
        "(ssn)",
        "Social Security number not declared synthetic in the allow-list, detector floor",
      ),
    );
    expect(r.stderr).not.toContain(SSN);
  });

  it("an EMAIL line with no path refuses the run, rather than clearing the address everywhere", () => {
    const root = makeRepo();
    const allow = join(root, "scripts", "phi-allow-list.txt");
    writeFileSync(allow, `${readFileSync(allow, "utf8")}\nEMAIL ${REAL_EMAIL}\n`);
    writeFileSync(join(root, "src", "mail.ts"), `export const m = "${REAL_EMAIL}";\n`);

    const r = spawnScanner(root, ["src/mail.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).not.toMatch(/OK/);
    expectNoPhi(r.stderr);
  });

  it("a fictional phone number no PHONE line declares is still a finding, under its own rule", () => {
    const r = scan(
      "undeclared-fictional-phone.ts",
      `const P = "PID|1||MRN1^^^HOSP^MR||Doe^Jane||19900101|F|||||${["555", "0177"].join("-")}";\n`,
    );
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(
      finding(
        "PID-13",
        "PHI-bearing field value not declared synthetic in the allow-list, detector hl7",
      ),
    );
  });

  it("a named path that is a symbolic link to a clean file is refused, not read through", () => {
    const root = makeRepo();
    symlinkSync("ordinary.ts", join(root, "src", "link.ts"));
    const r = spawnScanner(root, ["src/link.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("a symbolic link");
    expect(r.stdout).not.toMatch(/OK/);
  });
});

// ---------------------------------------------------------------------------
// A named path is read the way the engine reads it, so no spelling steps around the link check
// ---------------------------------------------------------------------------

describe("phi-scan: no spelling of a named path steps around the link refusal", () => {
  /** A repo whose `src/link.ts` is a link to a clean file inside it, and `src/out.txt` one outside. */
  function linkedRepo(): string {
    const root = makeRepo();
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "phi-scan-outside-")));
    repos.push(outside);
    writeFileSync(join(outside, "clean.txt"), "nothing to see\n");
    symlinkSync("ordinary.ts", join(root, "src", "link.ts"));
    symlinkSync(join(outside, "clean.txt"), join(root, "src", "out.txt"));
    return root;
  }

  it.each([
    ["a trailing slash", ["src/link.ts/"]],
    ["a trailing dot after a link to a file outside the repo", ["src/out.txt/."]],
    ["a .. that lands on a link", ["nope/../src/out.txt"]],
    ["a link through a linked directory", ["srclink/ordinary.ts"]],
  ])("refuses %s (exit 2)", (_label, args) => {
    const root = linkedRepo();
    symlinkSync("src", join(root, "srclink"));
    const r = runIn(root, args);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain("a symbolic link");
    expect(r.stdout).not.toMatch(/OK/);
  });

  it.each([
    ["a top-level directory named ..x that is a link", "..x"],
    ["a top-level directory named .. x that is a link", ".. x"],
  ])("refuses a path through %s, which sits inside the repository (exit 2)", (_label, name) => {
    // Only a first component of exactly `..` leaves the repository. A name that merely starts with
    // two dots is an ordinary entry inside it, so this file's own check reads every component of
    // the path and refuses before the engine runs, whatever the engine's version does with it.
    const root = linkedRepo();
    symlinkSync("src", join(root, name));
    const r = runIn(root, [`${name}/ordinary.ts`]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain(
      `named path(s) cannot be scanned:\n  - ${name}/ordinary.ts (a symbolic link)`,
    );
    expect(r.stdout).not.toMatch(/OK/);
  });

  it("refuses a path through a link below a top-level ..x directory, with this file's own check", () => {
    // `..x` is a plain directory and `mid` inside it is the link, so a check that read only the
    // first component of a path under `..x` would pass this path on to the engine.
    const root = linkedRepo();
    mkdirSync(join(root, "..x"));
    symlinkSync(join("..", "src"), join(root, "..x", "mid"));
    const r = runIn(root, ["..x/mid/ordinary.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain(
      "named path(s) cannot be scanned:\n  - ..x/mid/ordinary.ts (a symbolic link)",
    );
    expect(r.stdout).not.toMatch(/OK/);
  });

  it("refuses a link whose name starts with -- when it follows --", () => {
    const root = linkedRepo();
    symlinkSync(join("src", "ordinary.ts"), join(root, "--lk"));
    const r = spawnScanner(root, ["--", "--lk"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).not.toMatch(/OK/);
    // Under Bun the runtime drops the `--` before the script reads its arguments, so the engine
    // refuses `--lk` as an unknown flag instead: a refusal either way, never a read.
    expect(r.stderr).toContain("Bun" in globalThis ? "Unknown flag" : "a symbolic link");
  });

  it("CONTROL: the regular file a link points at is still read (exit 0)", () => {
    const root = linkedRepo();
    const r = runIn(root, ["src/ordinary.ts/../ordinary.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(0);
  });
});

describe("phi-scan: the allow-list is read as this repository read it", () => {
  /** Append lines to a throwaway repo's allow-list. */
  function declare(root: string, ...lines: string[]): void {
    const allow = join(root, "scripts", "phi-allow-list.txt");
    writeFileSync(allow, `${readFileSync(allow, "utf8")}\n${lines.join("\n")}\n`);
  }

  it("an EMAIL line with no path refuses the run and names that line, not a file", () => {
    const root = makeRepo();
    declare(root, `EMAIL ${REAL_EMAIL}`);
    const lineNo =
      readFileSync(join(root, "scripts", "phi-allow-list.txt"), "utf8")
        .split("\n")
        .findIndex((l) => l.startsWith("EMAIL ") && l.trim().split(/\s+/).length === 2) + 1;
    const r = runIn(root, ["src/ordinary.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toContain(`line(s) ${String(lineNo)}`);
    expect(r.stderr).toContain("EMAIL entry needs a path");
    expect(r.stderr).not.toContain("src/ordinary.ts");
    expect(r.stderr).not.toContain(REAL_EMAIL);
  });

  it("an ADDRESS line clears only the street it spells, not one Unicode lower-casing folds into it", () => {
    const root = makeRepo();
    // The Kelvin sign, which lower-cases to a plain `k`.
    declare(root, "ADDRESS K ST");
    const segment = [
      ["PI", "D"].join(""),
      "1",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      ["K", "St"].join(" "),
    ];
    writeFileSync(join(root, "src", "street.ts"), `export const s = "${segment.join("|")}";\n`);
    const r = runIn(root, ["src/street.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(finding("PID-11", ADDRESS_RULE));
  });

  describe("an ADDRESS line is the tag, one space, and the street exactly as written", () => {
    /** A PID whose PID-11 street is `street`, and nothing else in a field the pass reads. */
    function pidWithStreet(street: string): string {
      return [["PI", "D"].join(""), "1", "", "", "", "", "", "", "", "", "", street].join("|");
    }
    const street = ["9", "Quill", "Row"].join(" ");

    it.each([
      ["a tab after the tag", `ADDRESS\t${street}`],
      ["a tab inside the street", `ADDRESS ${street.replace(" ", "\t")}`],
      ["two spaces inside the street", `ADDRESS ${street.replace(" ", "  ")}`],
      ["two spaces after the tag", `ADDRESS  ${street}`],
      ["a space and a tab after the tag", `ADDRESS \t${street}`],
      ["a space and a no-break space after the tag", `ADDRESS \u00a0${street}`],
    ])("a line with %s does not clear the street spelled with single spaces", (_label, line) => {
      const root = makeRepo();
      declare(root, line);
      writeFileSync(
        join(root, "src", "street.ts"),
        `export const s = "${pidWithStreet(street)}";\n`,
      );
      const r = runIn(root, ["src/street.ts"]);
      expect(r.code, `stderr: ${r.stderr}`).toBe(1);
      expect(findings(r.stderr)).toEqual([finding("PID-11", ADDRESS_RULE)]);
    });

    it.each([
      ["a dotless i", `ADDRESS 9 Qu\u0131ll Row`, street],
      ["a sharp s", `ADDRESS 9 Stra\u00dfe`, ["9", "Strasse"].join(" ")],
      ["a long s", `ADDRESS 9 Ro\u017fe Row`, ["9", "Rose", "Row"].join(" ")],
    ])(
      "a line spelled with %s does not clear the street that upper-casing folds it into",
      (_label, line, written) => {
        const root = makeRepo();
        declare(root, line);
        writeFileSync(
          join(root, "src", "street.ts"),
          `export const s = "${pidWithStreet(written)}";\n`,
        );
        const r = runIn(root, ["src/street.ts"]);
        expect(r.code, `stderr: ${r.stderr}`).toBe(1);
        expect(findings(r.stderr)).toEqual([finding("PID-11", ADDRESS_RULE)]);
      },
    );

    it("a street written with a dotless i is not cleared by the ASCII street it upper-cases to", () => {
      const root = makeRepo();
      declare(root, `ADDRESS ${street}`);
      writeFileSync(
        join(root, "src", "street.ts"),
        `export const s = "${pidWithStreet("9 Qu\u0131ll Row")}";\n`,
      );
      const r = runIn(root, ["src/street.ts"]);
      expect(r.code, `stderr: ${r.stderr}`).toBe(1);
      expect(findings(r.stderr)).toEqual([finding("PID-11", ADDRESS_RULE)]);
    });

    it("CONTROL: an ASCII street declared in another letter case is cleared (exit 0)", () => {
      const root = makeRepo();
      declare(root, `ADDRESS ${street.toUpperCase()}`);
      writeFileSync(
        join(root, "src", "street.ts"),
        `export const s = "${pidWithStreet(street)}";\n`,
      );
      const r = runIn(root, ["src/street.ts"]);
      expect(r.code, `stderr: ${r.stderr}`).toBe(0);
    });

    it("CONTROL: the same street declared with single spaces is cleared (exit 0)", () => {
      const root = makeRepo();
      declare(root, `ADDRESS ${street}`);
      writeFileSync(
        join(root, "src", "street.ts"),
        `export const s = "${pidWithStreet(street)}";\n`,
      );
      const r = runIn(root, ["src/street.ts"]);
      expect(r.code, `stderr: ${r.stderr}`).toBe(0);
    });
  });

  it("a path-scoped EMAIL line clears the address the pattern matched, not a longer run before it", () => {
    const root = makeRepo();
    const declared = [".desk", "corp-sample.io"].join("@");
    declare(root, `EMAIL src/m.ts ${declared}`);
    writeFileSync(join(root, "src", "m.ts"), `export const m = "${declared}";\n`);
    const r = runIn(root, ["src/m.ts"]);
    expect(r.code, `stderr: ${r.stderr}`).toBe(1);
    expect(findings(r.stderr)).toContain(
      finding("(email)", "email address not declared synthetic in the allow-list, detector floor"),
    );
    expect(r.stderr).not.toContain(declared);
  });
});

describe("phi-scan: a start that names no script file still scans", { timeout: 60_000 }, () => {
  // The script asks `process.argv[1]` whether it is the command. In each start below that names no
  // file, so the answer has to be yes: a no exits 0 with nothing scanned, which reads as clean.
  const startRoots: string[] = [];

  afterAll(() => {
    for (const root of startRoots) rmSync(root, { recursive: true, force: true });
  });

  /** Start tsx with `args` in a repository that holds this scanner, its engine and one violator. */
  function startOverViolator(
    args: readonly string[],
    input = "",
  ): { code: number | null; stdout: string; stderr: string } {
    const root = mkdtempSync(join(realpathSync(tmpdir()), "phi-scan-start-"));
    startRoots.push(root);
    // A folder with the script's name, which `scripts/phi-scan` then names in place of the script.
    for (const folder of ["scripts/phi-scan", "src", "test/fixtures", "docs-content"]) {
      mkdirSync(join(root, folder), { recursive: true });
    }
    for (const name of ["package.json", "scripts/phi-scan.ts", "scripts/phi-allow-list.txt"]) {
      copyFileSync(join(process.cwd(), name), join(root, name));
    }
    symlinkSync(join(process.cwd(), "node_modules"), join(root, "node_modules"), "junction");
    const files = {
      ".gitignore": "node_modules\n",
      "README.md": "# Placeholder\n",
      "docs-content/page.md": "# Placeholder\n",
      "src/ordinary.ts": "export const answer = 42;\n",
      "test/fixtures/ordinary.txt": "placeholder\n",
      "test/importer.ts": 'import "../scripts/phi-scan.ts";\n',
      "test/violator.ts": `export const id = "${["123", "45", "6789"].join("-")}";\n`,
    };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
    const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    for (const step of [
      ["init", "-q"],
      ["add", "."],
      [...identity, "-c", "commit.gpgsign=false", "commit", "-qm", "base"],
    ]) {
      const done = spawnSync("git", step, { cwd: root, encoding: "utf8" });
      expect(done.status, done.stderr).toBe(0);
    }
    const tsx = join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    const run = spawnSync(process.execPath, [tsx, ...args], {
      cwd: root,
      encoding: "utf8",
      input,
      timeout: 30_000,
    });
    return { code: run.status, stdout: run.stdout, stderr: run.stderr };
  }

  function expectReport(run: { code: number | null; stdout: string; stderr: string }): void {
    expect(run.code, `${run.stdout}${run.stderr}`).toBe(1);
    expect(run.stderr).toContain("HIT: test/violator.ts");
  }

  // Skipped on Deno, which will not start a folder's name.
  it.skipIf("Deno" in globalThis)(
    "by its name without the extension, beside a folder of that name",
    () => {
      expectReport(startOverViolator(["scripts/phi-scan"]));
    },
  );

  // Skipped on Bun and Deno, where tsx given no argument never reads its standard input.
  it.skipIf("Deno" in globalThis || process.versions["bun"] !== undefined)(
    "from standard input, with no argument",
    () => {
      const source = readFileSync(join(process.cwd(), "scripts", "phi-scan.ts"), "utf8");
      expectReport(startOverViolator([], source));
    },
  );

  // Skipped on Deno, which does not load the module: it ignores `--import` beside `-e`, and it has no
  // `import()` in the inline script it runs for tsx.
  it.skipIf("Deno" in globalThis)("by --import, ahead of an inline script", () => {
    expectReport(startOverViolator(["--import", "./scripts/phi-scan.ts", "-e", "0"]));
  });

  it.skipIf("Deno" in globalThis)("by an import() in an inline script", () => {
    expectReport(startOverViolator(["-e", 'import("./scripts/phi-scan.ts")']));
  });

  it("but scans nothing when another script file imports it", () => {
    const run = startOverViolator(["test/importer.ts"]);
    expect(run.code, run.stderr).toBe(0);
    // Node may warn here about tsx itself, so only the scanner's own output is looked for.
    expect(run.stdout + run.stderr).not.toContain("[phi-scan]");
  });
});
