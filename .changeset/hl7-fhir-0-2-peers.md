---
"@cosyte/transform": minor
---

The peer dependencies now require `@cosyte/hl7` `^0.2.0` and `@cosyte/fhir` `^0.2.0`, where they accepted `^0.1.8` and `^0.1.12`, so this release starts the 0.3 line and installs only beside the 0.2 line of both.

The library uses the names those releases introduced in place of the ones they deprecated. The reverse conversions build the MSH envelope with `withSegment`, and the Quantity mapping compares against `UCUM_URI`. The examples for `toV2Patient` and `toV2Observation` now read the resource the way `@cosyte/fhir` 0.2 returns it: `const resource = parseResource(text)`. What each conversion produces is unchanged.

What a caller must change: move `@cosyte/hl7` and `@cosyte/fhir` to 0.2 in the same change that moves `@cosyte/transform` to 0.3, since a 0.1 peer no longer satisfies the range. Follow their own migration notes for your code that calls them directly (for example, `parseResource` now returns the resource itself, and a dot-path repetition such as `PID.5[1]` now counts from 1). `ReverseOptions.envelope` is now typed `Omit<BuildMessageInput, "type">`, from the `@cosyte/hl7` 0.2 name `BuildMessageInput` that replaces `BuildMessageInit`; the members are the same, so only code that names `BuildMessageInit` itself when building an envelope needs the new name.

| Before                                                                                     | After                                                                                        | How to find it in your code                                |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `@cosyte/hl7` 0.1 and `@cosyte/fhir` 0.1 installed beside `@cosyte/transform` 0.2          | `@cosyte/hl7` 0.2 and `@cosyte/fhir` 0.2 beside `@cosyte/transform` 0.3, moved in one change | `grep -nE '"@cosyte/(hl7\|fhir\|transform)"' package.json` |
| `const envelope: Omit<BuildMessageInit, "type"> = ...` passed as `ReverseOptions.envelope` | `Omit<BuildMessageInput, "type">`, the same members                                          | `grep -rn "BuildMessageInit" src`                          |
