import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("side panel exposes capture controls and no remote assets", async () => {
  const [html, css, script] = await Promise.all([
    readFile("extension/sidepanel.html", "utf8"),
    readFile("extension/sidepanel.css", "utf8"),
    readFile("extension/sidepanel.js", "utf8"),
  ]);
  for (const id of [
    "open-parameter-tool", "capture-status", "start-capture", "refresh-capture",
    "pause-capture", "clear-capture", "request-search", "status-filter", "request-count",
    "request-list", "empty-state", "permission-state", "request-detail",
    "request-detail-content", "copy-request-url", "copy-request-curl",
    "edit-request-params", "notice",
  ]) assert.match(html, new RegExp(`id=["']${id}["']`));
  assert.match(html, /aria-live=["']polite["']/);
  assert.doesNotMatch(html, /https?:\/\//);
  assert.match(css, /@media\s*\(max-width:/);
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|WebSocket/);
});
