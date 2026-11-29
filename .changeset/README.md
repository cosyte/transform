# Changesets

This folder is managed by [Changesets](https://github.com/changesets/changesets). Changesets drives
the **version bump**, the **publish**, and the **release section in `CHANGELOG.md`** for
`@cosyte/transform`: a release writes its own version heading there from the changesets it consumed.
So **the changeset summary is the changelog entry**. Write it there and do not hand-edit
`CHANGELOG.md`, whose sections above `## Released before this file was generated` are generated
output.

Add a changeset for a change to anything in the npm tarball: `src/`, `README.md`, or a
`package.json` field npm shows. A change to `docs-content/`, tests, CI, or scripts gets none, and an
empty changeset is never written:

```bash
pnpm changeset
```

Below 1.0 a changeset is a **patch**, whatever it carries (a fix, an addition, or a breaking
change), unless we approve a **minor**, whose changeset carries a migration table. A
change a caller must act on (renaming or removing an export, an option, a result shape, or an
issue code) adds a paragraph that opens `What a caller must change:` and says what to edit. A
change that asks nothing of a caller carries no such paragraph. Consumers pin an exact version, so
the version number does not signal a break: that paragraph does.
