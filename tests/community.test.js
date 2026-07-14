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
    "https://github.com/nemoob/paramease/releases/latest/download/paramease-v0.3.0.zip",
    "npx skills add nemoob/paramease --skill install-paramease -g",
  ]) {
    assert.match(readme, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(readme, /Copy the current decoded value/);
  assert.match(readme, /Temporarily disable parameters/);
  assert.match(readme, /Restore the original URL/);
  assert.match(readme, /Convert Unix timestamps locally/);
});
