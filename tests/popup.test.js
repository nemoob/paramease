import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("popup exposes every required control and no remote assets", async () => {
  const html = await readFile("extension/popup.html", "utf8");
  for (const id of [
    "open-capture-button",
    "share-button",
    "timestamp-button",
    "timestamp-panel",
    "theme-button",
    "theme-panel",
    "interface-draft-banner",
    "exit-interface-draft",
    "url-input",
    "search-input",
    "match-count",
    "params-list",
    "empty-state",
    "import-toggle",
    "import-panel",
    "import-input",
    "import-merge-button",
    "import-replace-button",
    "import-error",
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
  assert.match(html, /id="open-capture-button"[^>]*aria-label="打开接口抓取侧边栏"/);
  assert.match(html, /id="open-capture-button"[^>]*disabled/);
  assert.doesNotMatch(html, /id=["']reload-button["']/);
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

test("popup shows status messages as a compact floating notice", async () => {
  const [html, css] = await Promise.all([
    readFile("extension/popup.html", "utf8"),
    readFile("extension/popup.css", "utf8"),
  ]);
  assert.match(html, /id="status"[^>]*role="status"/);
  assert.match(css, /\.status \{[^}]*position: fixed;[^}]*top:/s);
});

test("popup keeps the outer shell fixed and scrolls only the parameter list", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /html, body \{[^}]*width: 480px;[^}]*height: 600px;[^}]*overflow: hidden;/s);
  assert.match(css, /\.content \{[^}]*display: flex;[^}]*flex-direction: column;[^}]*min-height: 0;[^}]*overflow: hidden;/s);
  assert.match(css, /\.params-list \{[^}]*flex: 1;[^}]*min-height: 0;[^}]*overflow-y: auto;/s);
  assert.doesNotMatch(css, /\.params-list \{[^}]*max-height:/s);
  assert.match(css, /\.field-error:empty, \.status:empty \{ display: none; \}/);
});

test("popup uses the approved readable typography scale", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /body \{[^}]*font-size: 14px;/s);
  assert.match(css, /\.brand h1 \{[^}]*font-size: 16px;/s);
  assert.match(css, /\.table-head \{[^}]*font-size: 11px;/s);
  assert.match(css, /\.actionbar > span \{[^}]*font-size: 12px;/s);
});

test("parameter values reserve an inline copy action", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /\.value-wrap \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/s);
  assert.match(css, /\.value-wrap \.encoded \{[^}]*grid-column: 1 \/ -1;/s);
  assert.match(css, /\.copy-value-button \{[^}]*min-width: 42px;/s);
});

test("parameter working states use the approved explicit treatment", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /\.table-head, \.param-row \{[^}]*grid-template-columns: 36px \.75fr 1\.35fr 48px;/s);
  assert.match(css, /\.row-switch \{[^}]*border-radius: 999px;/s);
  assert.match(css, /\.param-row\.is-disabled input \{[^}]*text-decoration: line-through;/s);
  assert.match(css, /\.state-chip \{[^}]*font-size: 10px;/s);
  assert.match(css, /\.param-row\.is-modified/);
  assert.match(css, /\.row-meta \{[^}]*grid-column: 1 \/ -1;/s);
});

test("timestamp tools fit the fixed popup and recognized rows", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /\.timestamp-panel \{[^}]*display: grid;/s);
  assert.doesNotMatch(css, /\.timestamp-panel \{[^}]*(?:overflow|max-height):/s);
  assert.match(css, /\.timestamp-panel\[hidden\] \{ display: none; \}/);
  assert.match(css, /\.timestamp-grid \{[^}]*grid-template-columns:/s);
  assert.match(css, /\.timestamp-preview \{[^}]*grid-column: 1 \/ -1;/s);
  assert.match(css, /\.fill-current-time \{[^}]*min-height: 28px;/s);
});

test("small state and timestamp text uses the stronger accessible color", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /--detail-text: #626773;/);
  assert.match(css, /\.param-row\.is-disabled input \{[^}]*color: var\(--detail-text\);/s);
  assert.match(css, /\.timestamp-panel-head span, \.current-time \{[^}]*color: var\(--detail-text\);/s);
  assert.match(css, /\.timestamp-preview \{[^}]*color: var\(--detail-text\);/s);
  assert.match(css, /\.param-row\.is-disabled \.state-chip \{[^}]*color: var\(--detail-text\);/s);
});
