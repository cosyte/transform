#!/usr/bin/env tsx
/**
 * `pnpm phi-scan`: the shared PHI-scan engine from `@cosyte/script-utils`, with this package's
 * HL7 v2 field detector below.
 *
 * The engine walks the whole repository (gitignored directories pruned) and unions it with the
 * bytes git carries, refuses any entry it cannot read, checks every file against
 * `scripts/phi-allow-list.txt`, and reports a place and a rule for each finding, never the matched
 * text. It also runs the cross-cutting floor: a dashed Social Security number shape, and an email
 * address outside an allow-listed domain.
 *
 *   pnpm phi-scan                         the whole tracked corpus, and untracked files beside it
 *   pnpm phi-scan --staged                the staged files (the pre-commit hook)
 *   pnpm phi-scan <path>...               the named files
 *   --allow-fixture <path>                withdraw one path, logged in phi-scan-overrides.md
 *
 * Exit codes: 0 clean, 1 hits, 2 the scan cannot account for something.
 *
 * ===========================================================================
 * WHAT THIS REPOSITORY ADDS TO THE ENGINE
 * ===========================================================================
 *
 * 1. THE HL7 v2 STRUCTURED PASS (`hl7` detector). `@cosyte/transform` ships no standalone `.hl7`
 *    fixture: every message in its corpus is a TypeScript string literal, or a JSON string, so
 *    segment literals are located ANYWHERE in a file's text and each is read from its segment id to
 *    the end of its line or the closing quote of its literal. The coverage statement is positive:
 *    exactly these fields are read, and anything not named is not checked.
 *
 *        PID-3   00106 .. Patient Identifier List ................. id
 *        PID-5   00108 .. Patient Name ............................ name
 *        PID-6   00109 .. Mother's Maiden Name .................... name
 *        PID-7   00110 .. Date/Time of Birth ...................... DOB
 *        PID-9   00112 .. Patient Alias ........................... name
 *        PID-11  00114 .. Patient Address ......................... address
 *        PID-13  00116 .. Phone Number - Home ..................... phone
 *        PID-14  00117 .. Phone Number - Business ................. phone
 *        PID-19  00122 .. SSN Number - Patient .................... id
 *        PID-20  00123 .. Driver's License Number - Patient ....... id
 *        NK1-2   00191 .. Name .................................... name
 *        NK1-4   00193 .. Address ................................. address
 *        NK1-5   00194 .. Phone Number ............................ phone
 *        NK1-6   00195 .. Business Phone Number ................... phone
 *        NK1-16  00110 .. Date/Time of Birth ...................... DOB
 *        NK1-26  00109 .. Mother's Maiden Name .................... name
 *        NK1-30  00748 .. Contact Person's Name ................... name
 *        NK1-31  00749 .. Contact Person's Telephone Number ....... phone
 *        NK1-32  00750 .. Contact Person's Address ................ address
 *        NK1-33  00751 .. Next of Kin/Associated Party's Ids ...... id
 *        NK1-37  00754 .. Contact Person Social Security Number ... id
 *        GT1-2   00406 .. Guarantor Number ........................ id
 *        GT1-3   00407 .. Guarantor Name .......................... name
 *        GT1-4   00408 .. Guarantor Spouse Name ................... name
 *        GT1-5   00409 .. Guarantor Address ....................... address
 *        GT1-6   00410 .. Guarantor Ph Num - Home ................. phone
 *        GT1-7   00411 .. Guarantor Ph Num - Business ............. phone
 *        GT1-8   00412 .. Guarantor Date/Time Of Birth ............ DOB
 *        GT1-12  00416 .. Guarantor SSN ........................... id
 *        GT1-19  00423 .. Guarantor Employee ID Number ............ id
 *        IN1-16  00441 .. Name Of Insured ......................... name
 *        IN1-18  00443 .. Insured's Date Of Birth ................. DOB
 *        IN1-19  00444 .. Insured's Address ....................... address
 *        IN1-36  00461 .. Policy Number ........................... id
 *        IN1-49  01230 .. Insured's ID Number ..................... id
 *
 *    No other segment is read, and no other field of these four. Within a field, only the
 *    components named in each check are read. Every row is the v2.5.1 attribute table's (PID
 *    Chapter 3 section 3.4.2, NK1 3.4.5, GT1 Chapter 6 section 6.5.5, IN1 6.5.6), with its item
 *    number so a reader can re-check it. The version matters: PID-9, PID-19 and PID-20 are
 *    withdrawn from v2.7 on. IN1 carries no insured telephone (IN1-7 is the payer's number), so IN1
 *    has no phone field here, on purpose; IN1-17 is a relationship code, not a telephone.
 *
 * 2. TWO RULES THIS REPOSITORY'S SCANNER HELD BEFORE IT MOVED TO THE ENGINE, KEPT (`floor`
 *    detector). The engine clears a dashed Social Security number shape that an `ID` line declares,
 *    and reads an `EMAIL <address>` line with no path as a clearance in every file. Here a dashed
 *    shape is always a finding, whatever the allow-list says, and an `EMAIL` line must name a path:
 *    one without refuses the run, because the looser reading excuses a mailbox in a file nobody had
 *    in mind when they wrote the line.
 *
 * 3. A NAMED SYMBOLIC LINK IS REFUSED (exit 2). The engine's named-path route reads through a link
 *    and reports what is on the other side, so a link to a clean file printed clean; this
 *    repository's scanner refused one, because naming a link does not let the scan vouch for what
 *    it points at. The check runs before the engine, over the paths named on the command line,
 *    read the way the engine reads them: every argument after `--` is a path, and each path is
 *    resolved against the repository root first, so a trailing `/`, a `.` or a `..` cannot step
 *    around it. For a path inside the repository every component below the root is checked, so a
 *    link anywhere in the path refuses; for a path outside it, the last component is.
 *
 * 4. THE ALLOW-LIST IS READ AS THIS REPOSITORY'S SCANNER READ IT, WHERE THE ENGINE IS LOOSER. An
 *    `EMAIL` line with no path refuses the run, naming its line number. An `ADDRESS` line is the
 *    tag, one space, and the street as written, so a tab or a doubled space declares nothing it
 *    does not spell. It is compared after upper-casing `a` to `z` only: the engine lower-cases it,
 *    and Unicode case mapping folds characters such as the Kelvin sign, a dotless `ı` or `ß` into
 *    other letters, so a declaration could clear a street it does not spell. And an
 *    `EMAIL <path> <address>` line clears the address the floor's pattern matched, not a longer run
 *    before it: the engine extends a match back over `.`, `%`, `+` and `-`, so a declared address
 *    that begins with one of those characters cleared that longer run there.
 *
 * A detector here is the plug-in form, so each finding is a declared place and a rule from the
 * engine's set, with no field that could carry the value it matched.
 */

import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
  isFictionalPhone,
  runPhiScan,
  type AllowList,
  type PhiDetector,
  type PhiFinding,
  type PhiRule,
  type PhiScanConfig,
} from "@cosyte/script-utils/phi-scan";

/** PHI-bearing fields per segment, by v2 field number (`PID-5` is index 5). */
const NAME_FIELDS: Readonly<Record<string, readonly number[]>> = {
  PID: [5, 6, 9],
  NK1: [2, 26, 30],
  GT1: [3, 4],
  IN1: [16],
};
const DOB_FIELDS: Readonly<Record<string, readonly number[]>> = {
  PID: [7],
  NK1: [16],
  GT1: [8],
  IN1: [18],
};
const ID_FIELDS: Readonly<Record<string, readonly number[]>> = {
  PID: [3, 19, 20],
  NK1: [33, 37],
  GT1: [2, 12, 19],
  IN1: [36, 49],
};
const ADDRESS_FIELDS: Readonly<Record<string, readonly number[]>> = {
  PID: [11],
  NK1: [4, 32],
  GT1: [5],
  IN1: [19],
};
const PHONE_FIELDS: Readonly<Record<string, readonly number[]>> = {
  PID: [13, 14],
  NK1: [5, 6, 31],
  GT1: [6, 7],
  // IN1 is absent on purpose: see the banner.
};

const TABLES = [NAME_FIELDS, DOB_FIELDS, ID_FIELDS, ADDRESS_FIELDS, PHONE_FIELDS] as const;

/**
 * The segment ids the pass locates, as the UNION of every table, so a segment added to one table
 * alone is still located.
 */
const PHI_SEGMENTS: readonly string[] = [...new Set(TABLES.flatMap((t) => Object.keys(t)))];

/**
 * A segment literal's `SEG|` opening. The leading boundary keeps `PID-3` in prose and `xPID|` in an
 * identifier from matching. The `\r` and `\n` alternative is a segment terminator written as an
 * escape inside a TypeScript literal: without it a whole message in one literal reads as clean.
 */
const SEGMENT_OPENING = new RegExp(
  `(?:^|\\\\[rn]|[^A-Za-z0-9])(${PHI_SEGMENTS.join("|")})\\|`,
  "g",
);

/** Digits only, so `555-0134`, `(555) 0134` and `5550134` compare equal. */
function digitsOf(value: string): string {
  return value.replace(/\D+/g, "");
}

/** A component whose value is a template placeholder, which a static scan declines to judge. */
function isInterpolated(component: string): boolean {
  return component.includes("${");
}

/** XPN and XCN family-name components carry `&`-separated subcomponents. */
function firstSubcomponent(component: string): string {
  const amp = component.indexOf("&");
  return amp < 0 ? component : component.slice(0, amp);
}

/**
 * A component plausible as a written person name: Unicode letters, so an accented or non-Latin name
 * is read rather than passed as clean, and no digits, so a coded value stays out.
 */
function looksLikeNameToken(component: string): boolean {
  return /^\p{L}[\p{L}\p{M}'\-. ]+$/u.test(component) && component.trim().length > 1;
}

/**
 * One field check: the rule of each finding in the field, one per offending token. `streets` is this
 * file's own reading of the `ADDRESS` lines, which only the address check uses.
 */
type FieldCheck = (field: string, allow: AllowList, streets: ReadonlySet<string>) => PhiRule[];

/** XPN-1 family, XPN-2 given, XPN-3 middle; nothing past component 3 is a name. */
const checkName: FieldCheck = (field, allow) => {
  const out: PhiRule[] = [];
  for (const rep of field.split("~")) {
    const comps = rep.split("^");
    for (const c of [comps[0], comps[1], comps[2]]) {
      if (c === undefined || c.length === 0 || isInterpolated(c)) continue;
      const token = firstSubcomponent(c);
      if (!looksLikeNameToken(token)) continue;
      if (allow.names.has(token.toUpperCase())) continue;
      out.push("name");
    }
  }
  return out;
};

/** A v2 TS date of birth: its leading eight digits, declared with `DOB`. */
const checkDob: FieldCheck = (field, allow) => {
  if (field.length === 0 || isInterpolated(field)) return [];
  const m = /^(\d{8})/.exec(field.trim());
  if (m?.[1] === undefined) return [];
  return allow.dobs.has(m[1]) ? [] : ["birth-date"];
};

/** CX-1 is the id value; an `SS` type code (CX-5) or nine digits reads as a Social Security number. */
const checkId: FieldCheck = (field, allow) => {
  const out: PhiRule[] = [];
  for (const rep of field.split("~")) {
    if (rep.length === 0 || isInterpolated(rep)) continue;
    const comps = rep.split("^");
    const value = (comps[0] ?? rep).trim();
    if (value.length === 0 || isInterpolated(value)) continue;
    if (allow.ids.has(value.toUpperCase())) continue;
    const typeCode = (comps[4] ?? "").trim().toUpperCase();
    out.push(typeCode === "SS" || /^\d{9}$/.test(value) ? "ssn" : "identifier");
  }
  return out;
};

/**
 * Upper-cases `a` to `z` and leaves every other character as it is. Unicode case mapping folds some
 * letters into others (a dotless `ı` and a long `ſ` upper-case to plain `I` and `S`, `ß` to `SS`),
 * so comparing after it would let a street clear one spelled with different letters.
 */
function asciiUpper(value: string): string {
  return value.replace(/[a-z]+/g, (run) => run.toUpperCase());
}

/** XAD-1 street, XAD-2 other designation, XAD-3 city, XAD-5 postal code. */
const checkAddress: FieldCheck = (field, _allow, streets) => {
  const out: PhiRule[] = [];
  for (const rep of field.split("~")) {
    const comps = rep.split("^");
    for (const c of [comps[0], comps[1], comps[2], comps[4]]) {
      if (c === undefined || c.trim().length === 0 || isInterpolated(c)) continue;
      const value = firstSubcomponent(c).trim();
      if (value.length === 0) continue;
      // Compared after an ASCII-only upper-case against this file's own reading of the `ADDRESS`
      // lines (see the banner); the engine's lower-cased set is not used.
      if (streets.has(asciiUpper(value))) continue;
      out.push("address");
    }
  }
  return out;
};

/**
 * Every component of four or more digits, compared on its digits with the `PHONE` lines, which the
 * engine admits only inside the fictional block 555-0100 to 555-0199. A number outside the block is
 * the `phone` rule; one inside it that no line declares is still a finding, under `phi-field`.
 */
const checkPhone: FieldCheck = (field, allow) => {
  const out: PhiRule[] = [];
  for (const rep of field.split("~")) {
    for (const c of rep.split("^")) {
      if (c.length === 0 || isInterpolated(c)) continue;
      const digits = digitsOf(c);
      if (digits.length < 4) continue;
      if (allow.phones.has(digits)) continue;
      out.push(isFictionalPhone(c) ? "phi-field" : "phone");
    }
  }
  return out;
};

const CHECKS: readonly (readonly [Readonly<Record<string, readonly number[]>>, FieldCheck])[] = [
  [NAME_FIELDS, checkName],
  [DOB_FIELDS, checkDob],
  [ID_FIELDS, checkId],
  [ADDRESS_FIELDS, checkAddress],
  [PHONE_FIELDS, checkPhone],
];

/** Every place the HL7 detector may name, declared before any file is read. */
const HL7_PLACES: readonly string[] = [
  ...new Set(
    CHECKS.flatMap(([table]) =>
      Object.entries(table).flatMap(([id, indexes]) => indexes.map((i) => `${id}-${String(i)}`)),
    ),
  ),
];

/** The one-based line of an offset in a text. */
function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/**
 * The HL7 v2 structured pass. A segment literal ends at the first CR, LF, double quote, backtick,
 * or escaped `\r` or `\n`: the terminators of a real message and the closing delimiters of the
 * literal forms this corpus uses. A single quote is not one, since it sits inside real family names.
 */
const hl7Detector = (streets: ReadonlySet<string>): PhiDetector => ({
  name: "hl7",
  places: HL7_PLACES,
  detect({ text, allow }) {
    const out: PhiFinding[] = [];
    for (const opening of text.matchAll(SEGMENT_OPENING)) {
      const id = opening[1];
      if (id === undefined) continue;
      const start = (opening.index ?? 0) + opening[0].length - id.length - 1;
      const rest = text.slice(start);
      const end = rest.search(/\\[rn]|[\r\n"`]/);
      const fields = (end < 0 ? rest : rest.slice(0, end)).split("|");
      const line = lineAt(text, start);
      for (const [table, check] of CHECKS) {
        for (const index of table[id] ?? []) {
          const field = fields[index];
          if (field === undefined || field.length === 0) continue;
          for (const rule of check(field, allow, streets)) {
            out.push({ place: `${id}-${String(index)}`, rule, line });
          }
        }
      }
    }
    return out;
  },
});

/** The dashed Social Security number shape the floor reads. */
const DASHED_SSN = /\b\d{3}-\d{2}-\d{4}\b/g;

/** The email pattern the engine's floor uses, so a match here is a match there. */
const EMAIL_SHAPE = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;

/** The engine's reading of an address: the match extended back over the run of characters before it. */
function withRunBefore(text: string, index: number, matched: string): string {
  let start = index;
  while (/[\w.%+-]/.test(text.charAt(start - 1))) start -= 1;
  return text.slice(start, index) + matched;
}

/**
 * The rules this repository held before the engine, kept: a dashed Social Security number shape is
 * a finding even when an `ID` line declares it (the engine clears that one, and reports every other
 * dashed shape itself), and an address a path-scoped `EMAIL` line clears only through the engine's
 * longer reading of the match is still a finding.
 */
const FLOOR_DETECTOR: PhiDetector = {
  name: "floor",
  places: ["(ssn)", "(email)"],
  detect({ path, text, allow }) {
    const out: PhiFinding[] = [];
    for (const m of text.matchAll(DASHED_SSN)) {
      const value = m[0];
      if (!allow.ids.has(value.toUpperCase()) && !allow.ids.has(value.replace(/\D/g, ""))) continue;
      out.push({ place: "(ssn)", rule: "ssn", line: lineAt(text, m.index) });
    }
    const fileEmails = allow.fileEmails.get(path);
    for (const m of text.matchAll(EMAIL_SHAPE)) {
      if (allow.emailDomains.has((m[1] ?? "").toLowerCase())) continue;
      const matched = m[0].toLowerCase();
      // Cleared as this repository always cleared it: the matched address, in its declared file.
      if (fileEmails?.has(matched) === true) continue;
      const longer = withRunBefore(text, m.index, m[0]).toLowerCase();
      // Reported here only when the engine clears it, so a finding is never raised twice.
      if (fileEmails?.has(longer) === true || allow.emails.has(longer)) {
        out.push({ place: "(email)", rule: "email", line: lineAt(text, m.index) });
      }
    }
    return out;
  },
};

/**
 * This file's reading of the allow-list where it differs from the engine's: the `ADDRESS` lines,
 * upper-cased, and the line numbers of `EMAIL` lines that name no path. A missing allow-list is
 * left to the engine, which refuses it.
 */
function readDeclarations(repoRoot: string): {
  addresses: Set<string>;
  pathlessEmailLines: number[];
} {
  const addresses = new Set<string>();
  const pathlessEmailLines: number[] = [];
  const listPath = join(repoRoot, "scripts", "phi-allow-list.txt");
  if (!existsSync(listPath)) return { addresses, pathlessEmailLines };
  readFileSync(listPath, "utf8")
    .split(/\r?\n/)
    .forEach((raw, index) => {
      const line = raw.trim();
      if (line.length === 0 || line.startsWith("#")) return;
      // An `ADDRESS` line is the tag, one space, and the street as written. Nothing between the
      // tag's space and the street is dropped: a tab, a no-break space or a second space there, or
      // a run of spaces inside the street collapsed to one, would clear a street the line does not
      // spell.
      if (line.startsWith("ADDRESS ")) {
        const street = line.slice("ADDRESS ".length);
        if (street.length > 0) addresses.add(asciiUpper(street));
      }
      const [tag, ...rest] = line.split(/\s+/);
      if (tag === "EMAIL" && rest.length < 2) pathlessEmailLines.push(index + 1);
    });
  return { addresses, pathlessEmailLines };
}

/**
 * The paths named on the command line, split as the engine splits them: `--staged` and
 * `--allow-fixture <path>` are flags, every argument after `--` is a path, any other argument
 * starting `--` is left for the engine to refuse as an unknown flag, and the rest are paths.
 */
function namedPaths(argv: readonly string[]): string[] {
  const paths: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--") {
      paths.push(...argv.slice(i + 1));
      break;
    }
    if (arg === "--staged") continue;
    if (arg === "--allow-fixture") {
      i++;
      continue;
    }
    if (arg.startsWith("--")) continue;
    paths.push(arg);
  }
  return paths;
}

/** Whether `abs` is a symbolic link; a path that does not exist is not one. */
function isLink(abs: string): boolean {
  try {
    return lstatSync(abs).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Whether a named path reaches its file through a symbolic link. It is resolved against the
 * repository root first, as the engine resolves it. Inside the repository every component below
 * the root is checked; outside it, the last component is.
 */
function passesThroughLink(repoRoot: string, arg: string): boolean {
  const abs = isAbsolute(arg) ? resolve(arg) : resolve(repoRoot, arg);
  const rel = relative(repoRoot, abs);
  // Outside the repository only when the first component is exactly `..`: an entry named `..x`
  // sits inside it, and every component of a path through it is checked.
  const outside = rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel);
  if (rel === "" || outside) return isLink(abs);
  let current = repoRoot;
  for (const part of rel.split(sep)) {
    current = join(current, part);
    if (isLink(current)) return true;
  }
  return false;
}

/**
 * One whole scan with this repository's axes: the engine prints its report and this returns the exit
 * code. It keeps nothing between calls, so the gate's own test can run many scans in one process.
 * The command passes no options; a test names the repository to scan and the arguments, which
 * otherwise come from the process.
 *
 * @param options - The repository root and arguments, when not the process's own.
 * @returns 0 clean, 1 hits found, 2 refusal or invocation error.
 * @example
 * scan({ repoRoot: "/tmp/scratch", argv: ["--staged"] });
 */
export function scan(options: Pick<PhiScanConfig, "repoRoot" | "argv"> = {}): number {
  // The engine's own defaults, named here because the two checks below need them too.
  const repoRoot = options.repoRoot ?? process.cwd();
  const argv = options.argv ?? process.argv.slice(2);
  const declared = readDeclarations(repoRoot);
  const links = namedPaths(argv).filter((arg) => passesThroughLink(repoRoot, arg));
  if (declared.pathlessEmailLines.length > 0) {
    process.stderr.write(
      `[phi-scan] refusing the scan: scripts/phi-allow-list.txt line(s) ` +
        `${declared.pathlessEmailLines.join(", ")}: an EMAIL entry needs a path and an address ` +
        `("EMAIL <path> <address>"). Without a path it would clear the address in every file.\n`,
    );
    return 2;
  }
  if (links.length > 0) {
    process.stderr.write(
      `[phi-scan] refusing the scan: ${String(links.length)} named path(s) cannot be scanned:\n` +
        links.map((p) => `  - ${p} (a symbolic link)\n`).join("") +
        "Naming such an entry does not let the scan vouch for what is on the other side of it. " +
        "Name the regular file you mean instead.\n",
    );
    return 2;
  }
  return runPhiScan({
    repoRoot,
    argv,
    exitCodes: { clean: 0, hits: 1, refuse: 2 },
    // The whole repository: every tracked file, and the untracked ones beside them, with gitignored
    // directories pruned.
    scanRoots: ["."],
    // Markdown is read too, on every route: this repository's scanner always read it, and the docs
    // pages are where a sample value would sit.
    isWalkReadable: () => true,
    isStagedReadable: () => true,
    detectors: [hl7Detector(declared.addresses), FLOOR_DETECTOR],
  });
}

/**
 * Whether this script is the command, rather than a module that a test or another script imports.
 * The answer is no only when `process.argv[1]` is a file other than this one, as it is in a test
 * runner's worker. A start that names no file, such as standard input or `node --import`, runs it:
 * a scan nobody asked for is seen, and one that did not run would exit 0, which reads as clean.
 */
function invokedAsCommand(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return true;
  try {
    if (!statSync(entry).isFile()) return true;
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return true;
  }
}

if (invokedAsCommand()) process.exitCode = scan();
