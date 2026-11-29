---
"@cosyte/transform": patch
---

The peer dependencies now require `@cosyte/hl7` `^0.2.0` and `@cosyte/fhir` `^0.2.0`, where they accepted `^0.1.8` and `^0.1.12`, and the library uses the names those releases introduced in place of the ones they deprecated.

`ReverseOptions.envelope` is now typed `Omit<BuildMessageInput, "type">` from `@cosyte/hl7`, the new name of `BuildMessageInit`; the two types have the same members. The reverse conversions build the MSH envelope with `withSegment`, and the Quantity mapping compares against `UCUM_URI`. The examples for `toV2Patient` and `toV2Observation` now read the resource the way `@cosyte/fhir` 0.2 returns it: `const resource = parseResource(text)`. What each conversion produces is unchanged.

What a caller must change: install `@cosyte/hl7` 0.2 and `@cosyte/fhir` 0.2 beside this package, and follow their own migration notes for your code that calls them directly (for example, `parseResource` now returns the resource itself, and a dot-path repetition such as `PID.5[1]` now counts from 1).
