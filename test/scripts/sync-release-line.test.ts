/**
 * `scripts/sync-release-line.ts` keeps the release line that `README.md` and
 * `docs-content/intro.md` name equal to the line of `package.json`'s version, and this file holds
 * the repository's own two pages to it. The function cases run on page text built here.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  RELEASE_LINE_PAGES,
  releaseLine,
  syncReleaseLine,
} from "../../scripts/sync-release-line.js";

const root = join(import.meta.dirname, "..", "..");

const PAGE = [
  "# @cosyte/transform",
  "",
  "## Status",
  "",
  "**The 0.0 line**, published to npm.",
  "",
  "From `0.1.0` on, every release is a patch.",
  "",
  "## Install",
  "",
  "**The 9.9 line** outside the section is never touched.",
  "",
].join("\n");

describe("syncing the release line a page names", () => {
  it("rewrites the one marker in ## Status to the manifest version's release line", () => {
    const result = syncReleaseLine(PAGE, "0.2.0");
    expect("text" in result && result.text).toBe(
      PAGE.replace("**The 0.0 line**", "**The 0.2 line**"),
    );
  });

  it("leaves the line alone across a patch release, so a second run changes nothing", () => {
    expect(syncReleaseLine(PAGE, "0.0.19")).toEqual({ text: PAGE });
  });

  it("names a version's release line by its major and minor", () => {
    expect(releaseLine("0.2.5")).toBe("0.2");
    expect(releaseLine("1.0.0-rc.1")).toBe("1.0");
  });

  it("leaves everything outside the marker byte for byte", () => {
    const result = syncReleaseLine(PAGE, "0.2.0");
    const text = "text" in result ? result.text : "";
    expect(text).toContain("From `0.1.0` on, every release is a patch.");
    expect(text).toContain("**The 9.9 line** outside the section is never touched.");
  });

  it("refuses a page with no ## Status section", () => {
    expect(syncReleaseLine("# x\n\n## Install\n", "0.2.0")).toHaveProperty("error");
  });

  it("refuses a status section with no marker, or with two", () => {
    expect(
      syncReleaseLine(PAGE.replace("**The 0.0 line**", "The 0.0 line"), "0.2.0"),
    ).toHaveProperty("error");
    expect(
      syncReleaseLine(PAGE.replace("published to npm.", "published, **The 0.1 line**."), "0.2.0"),
    ).toHaveProperty("error");
  });

  it("refuses a version that is not a semantic version", () => {
    expect(syncReleaseLine(PAGE, "next")).toHaveProperty("error");
  });
});

describe("the repository's pages name the release line package.json declares", () => {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    version: string;
  };

  it.each(RELEASE_LINE_PAGES)("%s names the line of package.json's version", (relative) => {
    const page = readFileSync(join(root, relative), "utf8");
    expect(syncReleaseLine(page, manifest.version)).toEqual({ text: page });
  });
});
