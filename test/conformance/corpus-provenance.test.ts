/**
 * The corpus's provenance: where each message came from, that reading the fixture reproduces the
 * published text, and that the one line the publisher mangled is recorded rather than repaired.
 *
 * ▶ NO VIOLATOR VALUE IS WRITTEN AS A LITERAL IN THIS FILE. The published `PID-19` is a dashed
 * Social Security Number shape, which this repository's PHI gate refuses in every tracked file, so
 * the expected value is ASSEMBLED at runtime from parts, exactly as `test/scripts/phi-scan.test.ts`
 * does with its own payloads. That is what lets this suite check the reconstitution is exact instead
 * of taking it on trust.
 */

import { describe, expect, it } from "vitest";

import {
  PHONE_SUBSTITUTIONS,
  PUBLISHED_MESSAGE_NAMES,
  escapeForPhiGate,
  findPublishedManglings,
  phoneSubstitutedFields,
  segmentsFromPublishedBlock,
  substituteFictionalPhones,
  unescapeHtml,
} from "../../scripts/conformance/corpus.js";
import { corpus } from "../_support/conformance.js";

/** The page this corpus was taken from, and the digest recorded when it was fetched. */
const SOURCE_URL = "https://hl7.org/fhir/uv/v2mappings/test_conversions.html";
const SOURCE_SHA256 = "a25b317e58c872b8bd21a3dcfb893b00f7fc2d24025dd21a83cef11678642a38";

/**
 * The number of segment lines each published message carries, counted off the page by hand.
 *
 * These are the anti-drift device: a fixture edited by hand, a message quietly narrowed, or an
 * extraction that silently loses a line all change one of these numbers.
 */
const SEGMENT_COUNTS: Record<string, number> = {
  ADT_A01: 11,
  SIU_S12: 9,
  ORM_O01: 9,
  OML_O21: 11,
  ORU_R01: 11,
  MDM_T02: 12,
  VXU_V04: 14,
};

/** The v2 message type each MSH-9 declares, read off the page. */
const MSH_TRIGGERS: Record<string, string> = {
  ADT_A01: "ADT^A01^ADT_A01",
  SIU_S12: "SIU^S12^SIU_S12",
  ORM_O01: "ORM^O01^ORM_O01",
  OML_O21: "OML^O21^OML_O21",
  ORU_R01: "ORU^R01^ORU_R01",
  MDM_T02: "MDM^T02^MDM_T02",
  VXU_V04: "VXU^V04^VXU_V04",
};

/** The published `PID-19` placeholder, assembled so this file carries no dashed SSN literal. */
const PUBLISHED_PID_19 = ["000", "00", "0000"].join("-");

describe("I1: every corpus fixture carries its provenance", () => {
  it("names the page, the digest of the page it came from, and the heading it was taken from", () => {
    const c = corpus();
    expect(c.source.url).toBe(SOURCE_URL);
    expect(c.source.sha256).toBe(SOURCE_SHA256);
    expect(c.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(c.source.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(c.messages.map((m) => m.name)).toEqual([...PUBLISHED_MESSAGE_NAMES]);

    for (const message of c.messages) {
      // The heading is the page's own marker, and it is NOT uniform: the page emits the first five
      // as HTML and the last two as raw markdown, because its markup breaks at MDM_T02. Recorded as
      // published rather than normalised, so the breakage stays visible.
      expect(message.heading).toContain(message.name);
      expect(
        message.heading.startsWith(`<h4 id="${message.name.toLowerCase()}">`) ||
          message.heading === `#### ${message.name}`,
      ).toBe(true);
    }
    // Both spellings are actually present, so the assertion above is not one-sided.
    expect(c.messages.filter((m) => m.heading.startsWith("<h4")).length).toBe(6);
    expect(c.messages.filter((m) => m.heading.startsWith("####")).length).toBe(1);
  });

  it("reproduces the published segment text by unescaping and splitting the published lines", () => {
    for (const message of corpus().messages) {
      expect(message.segments).toEqual(segmentsFromPublishedBlock(message.publishedLines));
      expect(message.segments).toHaveLength(SEGMENT_COUNTS[message.name] ?? -1);
      expect(message.segments[0]?.startsWith("MSH|^~\\&")).toBe(true);
      expect(message.segments[0]).toContain(MSH_TRIGGERS[message.name] ?? "unreachable");
      // Every line is a v2 segment: three characters, then the field separator.
      for (const segment of message.segments) expect(segment).toMatch(/^[A-Z][A-Z0-9]{2}\|/);
      // The page escapes `&` and `<`; the reproduction must have turned them back.
      expect(message.segments.join("\n")).not.toContain("&amp;");
      expect(message.segments.join("\n")).not.toContain("&lt;");
    }
  });

  it("preserves the two replacement characters the published page itself carries", () => {
    // The guide's own ORM_O01 and OML_O21 carry a U+FFFD inside IN1-9. It is in the published page,
    // so it is in the corpus: repairing it would make this a different corpus.
    const carrying = corpus()
      .messages.filter((m) => m.segments.some((s) => s.includes("�")))
      .map((m) => m.name);
    expect(carrying).toEqual(["ORM_O01", "OML_O21"]);
    for (const name of carrying) {
      const message = corpus().messages.find((m) => m.name === name);
      const in1 = message?.segments.find((s) => s.startsWith("IN1|"));
      expect(in1).toContain("�");
    }
  });

  it("reconstitutes the published PID-19 exactly, so the extra escaping is a re-encoding", () => {
    const c = corpus();
    // The declaration first: two runs, both PID-19, both with a reason.
    expect(c.additionalEscaping.entries).toHaveLength(2);
    expect(c.additionalEscaping.reason.length).toBeGreaterThan(0);
    for (const entry of c.additionalEscaping.entries) {
      expect(entry.field).toBe("PID-19");
      expect(entry.reason.length).toBeGreaterThan(0);
      expect(unescapeHtml(entry.escaped)).toBe(PUBLISHED_PID_19);
    }
    expect(c.additionalEscaping.entries.map((e) => e.message)).toEqual(["ADT_A01", "SIU_S12"]);

    // And the reconstitution where it matters: the segment the harness transforms.
    for (const name of ["ADT_A01", "SIU_S12"]) {
      const pid = corpus()
        .messages.find((m) => m.name === name)
        ?.segments.find((s) => s.startsWith("PID|"));
      expect(pid?.split("|")[19], name).toBe(PUBLISHED_PID_19);
    }
    // The other five carry no such field, so the two entries above are the whole of it.
    for (const message of c.messages) {
      if (message.name === "ADT_A01" || message.name === "SIU_S12") continue;
      const pid = message.segments.find((s) => s.startsWith("PID|"));
      expect(pid?.split("|")[19] ?? "").not.toBe(PUBLISHED_PID_19);
    }
  });

  it("MUTATION: the escaping helper is what makes the fixture gate-safe, and it is reversible", () => {
    // Every token here but the assembled placeholder is already declared synthetic in
    // `scripts/phi-allow-list.txt`, because this file is itself inside the PHI scan corpus.
    const line = `PID|1||MRN12345^^^HOSP^MR||Public^Jane||19800115|F|||||||||||${PUBLISHED_PID_19}|`;
    const escaped = escapeForPhiGate(line);
    expect(escaped).not.toBe(line);
    expect(escaped).not.toContain(PUBLISHED_PID_19);
    expect(unescapeHtml(escaped)).toBe(line);
    // A line with nothing of that shape is returned untouched, so the helper cannot quietly rewrite
    // anything else in the corpus.
    const plain = "OBX|1|NM|8302-2^Body Height^LN||190|cm^centimeter^UCUM|||||F|";
    expect(escapeForPhiGate(plain)).toBe(plain);
  });
});

/**
 * Every run of seven or more digits, with the separators a telephone number is written with, that
 * sits in a field the corpus carries a telephone number in. A time-zone offset (`-0500`) or an id
 * is not a telephone number, so the scan reads only these fields.
 */
const PHONE_FIELDS = [
  "PID-13",
  "PID-14",
  "SCH-13",
  "SCH-17",
  "ORC-14",
  "ORC-23",
  "OBR-17",
  "PRT-15",
];

/** Whether a number, read as its digits, is in the fictional block 555-0100 to 555-0199. */
function isFictional(digits: string): boolean {
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(4) : digits.slice(-7);
  return (
    (digits.length === 7 || digits.length === 10 || digits.length === 11) &&
    /^55501\d\d$/.test(local)
  );
}

/** The telephone numbers a field carries: each XTN repetition's first component and its 6^7. */
function phonesIn(field: string): string[] {
  const out: string[] = [];
  for (const repetition of field.split("~")) {
    const parts = repetition.split("^");
    const first = (parts[0] ?? "").replace(/\D/g, "");
    if (first.length > 0) out.push(first);
    const local = (parts[6] ?? "").replace(/\D/g, "");
    if (local.length > 0) out.push(`${(parts[5] ?? "").replace(/\D/g, "")}${local}`);
  }
  return out;
}

describe("I1b: the corpus's telephone numbers are fictional, and every replaced line is declared", () => {
  it("leaves no number outside the fictional block in a field that carries one", () => {
    const outside: string[] = [];
    let seen = 0;
    for (const message of corpus().messages) {
      for (const segment of message.segments) {
        const fields = segment.split("|");
        fields.forEach((field, index) => {
          if (!PHONE_FIELDS.includes(`${fields[0] ?? ""}-${String(index)}`)) return;
          for (const digits of phonesIn(field)) {
            seen += 1;
            if (!isFictional(digits))
              outside.push(`${message.name} ${fields[0] ?? ""}-${String(index)}`);
          }
        });
      }
    }
    expect(outside).toEqual([]);
    // The scan read every number the corpus carries in those fields, so the empty list above is
    // not a scan that found no fields.
    expect(seen).toBe(29);
  });

  it("leaves no published number behind, so a second substitution changes nothing", () => {
    for (const message of corpus().messages) {
      for (const line of message.publishedLines) {
        expect(substituteFictionalPhones(line), message.name).toBe(line);
      }
    }
  });

  it("declares exactly the lines that carry a fictional number, with their fields", () => {
    const c = corpus();
    expect(c.phoneSubstitutions.reason.length).toBeGreaterThan(0);
    const fictional = PHONE_SUBSTITUTIONS.map((s) => s.fictional);
    const carrying: string[] = [];
    for (const message of c.messages) {
      message.publishedLines.forEach((line, index) => {
        if (fictional.some((f) => line.includes(f)))
          carrying.push(`${message.name}:${String(index + 1)}`);
      });
    }
    expect(c.phoneSubstitutions.entries.map((e) => `${e.message}:${String(e.line)}`)).toEqual(
      carrying,
    );
    for (const entry of c.phoneSubstitutions.entries) {
      expect(entry.reason.length).toBeGreaterThan(0);
      const line =
        c.messages.find((m) => m.name === entry.message)?.publishedLines[entry.line - 1] ?? "";
      for (const field of entry.fields.split(",")) expect(PHONE_FIELDS).toContain(field);
      // Put back, each published run is in a declared field again.
      let published = line;
      for (const { published: from, fictional: to } of PHONE_SUBSTITUTIONS) {
        published = published.split(to).join(from);
      }
      expect(phoneSubstitutedFields(published)).toBe(entry.fields);
    }
  });

  it("MUTATION: each substitution keeps the shape of the number it replaces", () => {
    for (const { published, fictional } of PHONE_SUBSTITUTIONS) {
      expect(fictional.length).toBe(published.length);
      expect(fictional.replace(/\d/g, "9")).toBe(published.replace(/\d/g, "9"));
      expect(substituteFictionalPhones(`OBX|1|${published}|`)).toBe(`OBX|1|${fictional}|`);
    }
    // A line with no published number is returned untouched.
    const plain = "OBX|1|NM|8302-2^Body Height^LN||190|cm^centimeter^UCUM|||||F|";
    expect(substituteFictionalPhones(plain)).toBe(plain);
  });
});

describe("I2: the line the publisher mangled is recorded, and nothing is invented in its place", () => {
  it("records exactly one published mangling, in MDM_T02's OBX, and none anywhere else", () => {
    const c = corpus();
    const withMangling = c.messages.filter((m) => m.publishedMangled.length > 0);
    expect(withMangling.map((m) => m.name)).toEqual(["MDM_T02"]);

    const mdm = withMangling[0];
    if (mdm === undefined) throw new Error("no MDM_T02");
    expect(mdm.publishedMangled).toHaveLength(1);
    const mangling = mdm.publishedMangled[0];
    if (mangling === undefined) throw new Error("no mangling record");
    expect(mangling.segment).toBe("OBX");
    expect(mangling.fragment).toBe('<Base64 encoded="">');
    expect(mangling.note.length).toBeGreaterThan(0);
    expect(mangling.segmentIndex).toBeGreaterThan(0);

    // The record points at a segment that really is the one the page mangles.
    const segment = mdm.segments[mangling.segmentIndex - 1];
    expect(segment).toBeDefined();
    expect(segment?.startsWith("OBX|4|ED|")).toBe(true);
    expect(segment).toContain(mangling.fragment);
  });

  it("leaves the mangled line as published: no invented v2 content stands in for it", () => {
    const mdm = corpus().messages.find((m) => m.name === "MDM_T02");
    const segment = mdm?.segments.find((s) => s.startsWith("OBX|4|ED|"));
    expect(segment).toBeDefined();
    // OBX-5's fifth component is where the Base64 payload belongs. The page carries markup there,
    // and the corpus carries the markup: nothing was substituted, and nothing was deleted either.
    const obx5 = segment?.split("|")[5] ?? "";
    expect(obx5.split("^").slice(0, 4)).toEqual(["CareCoordination", "AP", "PDF", "Base64"]);
    expect(obx5.split("^")[4]).toBe('<Base64 encoded="">');
    expect(segment).toBe(
      `OBX|4|ED|1111.2^PHQ-9 Depression Screen PDF^L^44249-1^PHQ-9 quick depression assessment panel [Reported.PHQ]^LN||CareCoordination^AP^PDF^Base64^<Base64 encoded="">||||||F`,
    );
  });

  it("the mangling record is derived from the segments, so a hand-edited record is caught", () => {
    for (const message of corpus().messages) {
      expect(message.publishedMangled, message.name).toEqual(
        findPublishedManglings(message.segments),
      );
    }
  });

  it("MUTATION: repairing the mangled line changes what the detector records", () => {
    const mdm = corpus().messages.find((m) => m.name === "MDM_T02");
    if (mdm === undefined) throw new Error("no MDM_T02");
    const repaired = mdm.segments.map((s) =>
      s.startsWith("OBX|4|ED|") ? s.replace('<Base64 encoded="">', "SGVsbG8=") : s,
    );
    expect(findPublishedManglings(repaired)).toEqual([]);
    expect(findPublishedManglings(repaired)).not.toEqual(mdm.publishedMangled);
  });
});
