---
"@cosyte/transform": patch
---

The type declarations now document the base of each part of `TransformIssue.v2Location`: a field or component number is 1-based, a bracketed occurrence index is 0-based except on `TRANSFORM_SEGMENT_NOT_EMITTED` and `TRANSFORM_SEGMENT_NO_IG_MAP`, which count from 1. No code, type, or behavior changes.
