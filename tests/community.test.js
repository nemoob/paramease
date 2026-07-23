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
    "https://github.com/nemoob/paramease/releases/latest/download/paramease-v0.5.0.zip",
    "npx skills add nemoob/paramease --skill install-paramease -g",
  ]) {
    assert.match(readme, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(readme, /Copy the current decoded value/);
  assert.match(readme, /Restore unfinished parameter edits/);
  assert.match(readme, /Temporarily disable parameters/);
  assert.match(readme, /Restore the original URL/);
  assert.match(readme, /Convert Unix timestamps locally/);
  for (const text of [
    "Request capture",
    "Fetch/XHR",
    "side panel",
    "Optional HTTP/HTTPS host access",
    "session",
    "sanitized cURL",
    "response bodies",
    "paramease-v0.5.0.zip",
  ]) {
    assert.match(readme, new RegExp(text, "i"));
  }
  assert.match(readme, /bash\/zsh/);
  assert.match(readme, /Windows `cmd\.exe`/);
});

test("v0.5.0 docs explain request capture and the JSON viewer", async () => {
  const [readme, usage, checklist, storeListing] = await Promise.all([
    readFile("README.md", "utf8"),
    readFile("docs/usage.zh-CN.md", "utf8"),
    readFile("docs/release-checklist.md", "utf8"),
    readFile("docs/chrome-web-store-listing.zh-CN.md", "utf8"),
  ]);

  assert.match(readme, /Enter a URL keyword before starting capture/);
  assert.match(readme, /Requests that do not match are not saved/);
  assert.match(readme, /Each result row lets you copy its URL directly/);

  for (const document of [usage, storeListing]) {
    assert.match(document, /同一标签页[^。；\n]*同一页面[^。；\n]*恢复/);
    assert.match(document, /未应用[^。；\n]*chrome\.storage\.session/);
    assert.match(document, /先填写 URL 关键词/);
    assert.match(document, /未命中[^。；\n]*不保存/);
    assert.match(document, /结果行[^。；\n]*直接复制 URL/);
  }

  assert.match(checklist, /Enter a URL keyword before capture/);
  assert.match(checklist, /unmatched requests are not saved/);
  assert.match(checklist, /copy a URL directly from every result row/);
  for (const document of [readme, usage, storeListing]) {
    assert.match(document, /JSON/);
  }
  assert.match(readme, /full-page JSON/i);
  assert.match(checklist, /JSON viewer/i);
});

test("release packaging includes the complete extension directory", async () => {
  const workflow = await readFile(".github/workflows/release.yml", "utf8");
  assert.match(workflow, /cd extension\s+zip -r [^\n]+ \.\s/m);
  for (const file of [
    "extension/background.js",
    "extension/json-viewer-core.js",
    "extension/json-viewer-registration.js",
    "extension/json-viewer.js",
    "extension/request-capture.js",
    "extension/sidepanel.html",
    "extension/sidepanel.css",
    "extension/sidepanel.js",
  ]) {
    await access(file);
  }
});
