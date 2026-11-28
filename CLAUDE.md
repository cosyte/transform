# @cosyte/transform

The HL7 v2 to FHIR R4 transformation library: it maps a message parsed by `@cosyte/hl7` to FHIR R4
resources checked with `@cosyte/fhir`, from the HL7 Version 2 to FHIR Implementation Guide (the IG),
with a narrow FHIR to v2 path back. It never parses bytes; we publish it to npm (MIT) with both
siblings as peers and no third-party runtime dependencies.

@AGENTS.md

## Gate

The gate is under `## The gate` in AGENTS.md, in the order CI runs it. Put pnpm 10.34.5 first on
PATH: an older pnpm ignores the install hardening, and a test runs bare `pnpm`.

## Hazard

This code sits in live patient-data flows: a mapping defect does not crash, it corrupts patient data
or sends it to the wrong patient or system in flight, and the receiver cannot tell. So every mapping
cites the IG row it implements, and anything left ambiguous becomes a typed, value-free diagnostic,
never a guessed value; an absent, flagged element is usually a cited decision, not a gap to fill.

## Rules

- Adding a segment must not change what a message without it produces: an ungated PV1-20 did (#46).
- FHIR to v2: a v2-required field with no source stays absent and raises
  `TRANSFORM_V2_REQUIRED_FIELD_ABSENT`, never a default; the first cut raised nothing (#38).
- Never write a version or publish state by hand; derive it with `npm view`: `VERSION` shipped as
  `"0.0.0"` until #22, and the README called a published package unpublished until #17.
- Never move a published version backwards: npm refuses a version once used, even after an
  unpublish, consumers pin ranges a lower one falls outside, and no release step checks the order.
- Never hand-edit `CHANGELOG.md`; the release writes it from `.changeset/`. A hand-kept
  `[Unreleased]` heading shipped published code labelled unreleased until #28.
- `pnpm attw` runs `cosyte-attw`, never the bare `attw` CLI, which exits 0 on a tarball with no
  types (#19).
- `scripts/phi-scan.ts` refuses, never passes, over a file it did not read: a missing root, a
  symlink and an honored `--allow-fixture` each printed clean (#35, #21, #44).
- Public text (`README.md`, `docs-content/`, JSDoc, diagnostic strings) carries no internal
  reference: no tracker or decision id, no plan name, no private path (#11;
  `pnpm check:no-internal-refs`).
- Take `@cosyte/hl7` and `@cosyte/fhir` from the registry, never a tarball under `vendor/`: the
  vendored parser sat nine releases behind (#39).
- Count dashes with `pnpm check:no-emdash` or Python over raw bytes, never `grep`, which printed 0
  and cut the first census short (#33).
- Fork PR CI is unproven: none has run here, and a first-time contributor's workflows wait for a
  maintainer's approval. Tell no contributor a fork PR is fine until someone has watched one pass.
