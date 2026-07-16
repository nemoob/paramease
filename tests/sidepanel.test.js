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

test("side panel keeps content and notice in stable grid areas", async () => {
  const css = await readFile("extension/sidepanel.css", "utf8");
  assert.match(css, /\.panel \{[^}]*grid-template-areas:\s*"header"\s*"nav"\s*"toolbar"\s*"permission"\s*"content"\s*"notice";/s);
  for (const [selector, area] of [
    [".panel-header", "header"],
    [".workspace-nav", "nav"],
    [".capture-toolbar", "toolbar"],
    [".permission-state", "permission"],
    [".capture-content", "content"],
    [".notice", "notice"],
  ]) {
    const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(css, new RegExp(`${escapedSelector} \\{[^}]*grid-area:\\s*${area};`, "s"));
  }
});

test("side panel CSS avoids remote assets, fixed viewports, and nested scrolling", async () => {
  const css = await readFile("extension/sidepanel.css", "utf8");
  assert.doesNotMatch(css, /@import\b/i);
  assert.doesNotMatch(css, /url\(\s*["']?https?:\/\//i);
  assert.doesNotMatch(css, /\b100d?vh\b/i);
  for (const selector of [".request-list", ".request-detail"]) {
    const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rule = css.match(new RegExp(`${escapedSelector} \\{([^}]*)\\}`));
    assert.ok(rule, `missing CSS rule: ${selector}`);
    assert.doesNotMatch(rule[1], /overflow(?:-[xy])?\s*:\s*(?:auto|scroll)\b/i);
  }
});
