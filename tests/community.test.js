import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";

const required = [
  "README.md",
  "LICENSE",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "CODE_OF_CONDUCT.md",
  ".github/ISSUE_TEMPLATE/bug.yml",
  ".github/ISSUE_TEMPLATE/feature.yml",
  ".github/pull_request_template.md",
];

test("community health files exist", async () => {
  await Promise.all(required.map((file) => access(file)));
});

test("README explains permissions, privacy, installation and testing", async () => {
  const readme = await readFile("README.md", "utf8");
  for (const text of ["activeTab", "storage", "Privacy", "Installation", "npm run check", "MIT"]) {
    assert.match(readme, new RegExp(text, "i"));
  }
  for (const text of [
    "https://paramease.nemoob.cn",
    "https://github.com/nemoob/paramease",
    "https://github.com/nemoob/paramease/releases/latest/download/paramease-v0.4.0.zip",
    "npx skills add nemoob/paramease --skill install-paramease -g",
  ]) {
    assert.match(readme, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(readme, /Copy the current decoded value/);
  assert.match(readme, /Temporarily disable parameters/);
  assert.match(readme, /Restore the original URL/);
  assert.match(readme, /Convert Unix timestamps locally/);
  for (const text of [
    "Request capture",
    "Fetch/XHR",
    "side panel",
    "optional host access",
    "session",
    "sanitized cURL",
    "response bodies",
    "paramease-v0.4.0.zip",
  ]) {
    assert.match(readme, new RegExp(text, "i"));
  }
  assert.match(readme, /bash\/zsh/);
  assert.match(readme, /Windows `cmd\.exe`/);
});

test("release packaging includes the complete extension directory", async () => {
  const workflow = await readFile(".github/workflows/release.yml", "utf8");
  assert.match(workflow, /cd extension\s+zip -r [^\n]+ \.\s/m);
  for (const file of [
    "extension/background.js",
    "extension/request-capture.js",
    "extension/sidepanel.html",
    "extension/sidepanel.css",
    "extension/sidepanel.js",
  ]) {
    await access(file);
  }
});
