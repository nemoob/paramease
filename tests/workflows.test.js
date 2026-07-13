import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("CI uses Node 24, read-only contents and the repository check", async () => {
  const workflow = await readFile(".github/workflows/ci.yml", "utf8");
  assert.match(workflow, /contents: read/);
  assert.match(workflow, /node-version: 24/);
  assert.match(workflow, /npm run check/);
  assert.doesNotMatch(workflow, /npm (ci|install)/);
  assert.doesNotMatch(workflow, /pull_request_target/);
});

test("Pages uploads only the site directory with minimum deploy permissions", async () => {
  const workflow = await readFile(".github/workflows/pages.yml", "utf8");
  assert.match(workflow, /path: site/);
  assert.match(workflow, /pages: write/);
  assert.match(workflow, /id-token: write/);
  assert.match(workflow, /environment:\s*\n\s*name: github-pages/);
});

test("release runs checks and zips only extension contents", async () => {
  const workflow = await readFile(".github/workflows/release.yml", "utf8");
  assert.match(workflow, /npm run check/);
  assert.match(workflow, /cd extension/);
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /contents: write/);
});
