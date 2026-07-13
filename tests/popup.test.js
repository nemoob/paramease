import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("popup exposes every required control and no remote assets", async () => {
  const html = await readFile("extension/popup.html", "utf8");
  for (const id of [
    "reload-button",
    "theme-button",
    "theme-panel",
    "url-input",
    "search-input",
    "match-count",
    "params-list",
    "empty-state",
    "new-key",
    "new-value",
    "add-button",
    "summary",
    "undo-banner",
    "undo-button",
    "status",
    "copy-button",
    "apply-button",
  ]) {
    assert.match(html, new RegExp(`id=["']${id}["']`));
  }
  assert.match(html, /<script type="module" src="popup\.js"><\/script>/);
  assert.doesNotMatch(html, /https?:\/\//);
  assert.doesNotMatch(html, /<script[^>]*>\s*[^<]/);
});

test("popup CSS defines all three themes and reduced motion", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /data-theme="precision"/);
  assert.match(css, /data-theme="aurora"/);
  assert.match(css, /data-theme="command"/);
  assert.match(css, /prefers-reduced-motion/);
});
