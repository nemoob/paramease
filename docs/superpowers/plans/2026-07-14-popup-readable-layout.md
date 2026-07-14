# ParamEase Readable Popup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the redundant reload action and make the fixed Chrome popup substantially easier to read.

**Architecture:** Keep the existing popup DOM, state model, and single scrolling parameter list. Make one behavior-only deletion in HTML/JavaScript, then adjust the existing CSS scale without adding files, dependencies, permissions, or new runtime abstractions.

**Tech Stack:** Manifest V3, native HTML/CSS/JavaScript, Node.js `node:test`.

## Global Constraints

- Popup size is exactly `480 × 600px`.
- The parameter list remains the only vertical scrolling region.
- Remove `reload-button`; retain share and theme actions.
- Increase typography by about 10% and controls/padding by about 8–10%.
- Add no permissions, background scripts, content scripts, dependencies, or network requests.
- Preserve the existing untracked article file without staging it.

---

### Task 1: Remove the reload action

**Files:**
- Modify: `tests/popup.test.js`
- Modify: `tests/popup-behavior.test.js`
- Modify: `extension/popup.html`
- Modify: `extension/popup.js`

**Interfaces:**
- Consumes: existing `loadCurrentTab()` initialization path.
- Produces: a two-button header containing only `share-button` and `theme-button`.

- [x] **Step 1: Write failing structure and behavior tests**

Remove `reload-button` from `ELEMENT_TAGS` and the required control list. Add this assertion to the popup structure test:

```js
assert.doesNotMatch(html, /id=["']reload-button["']/);
```

Replace the reload-driven failure test with initialization on an unsupported tab:

```js
test("initial load failure clears and locks the editor", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 8, url: "chrome://settings/" }],
  });
  t.after(environment.restore);

  const { elements, updates } = environment;
  assert.equal(elements["url-input"].value, "");
  assert.equal(elements["params-list"].children.length, 0);
  assert.equal(elements["new-key"].disabled, true);
  assert.equal(elements["import-toggle"].disabled, true);
  await elements["apply-button"].dispatch("click");
  assert.deepEqual(updates, []);
});
```

- [x] **Step 2: Run tests and verify RED**

Run: `node --test tests/popup.test.js tests/popup-behavior.test.js`

Expected: FAIL because `extension/popup.html` still contains `reload-button`.

- [x] **Step 3: Remove the control and dead JavaScript**

Delete the `reload-button` element from `extension/popup.html`. In `extension/popup.js`, delete `reloadButton` from `elements`, remove its click listener, and simplify:

```js
async function loadCurrentTab() {
  setStatus("");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || typeof tab.id !== "number" || !tab.url) throw new Error("无法读取当前标签页");
  const url = new URL(tab.url);
  if (!SUPPORTED_PROTOCOLS.has(url.protocol)) throw new Error("当前页面不支持 URL 参数编辑");
  state.tabId = tab.id;
  state.originalUrl = tab.url;
  state.rows = parseUrl(tab.url);
  nextRowId = state.rows.length;
  state.dirty = false;
  state.deleted = null;
  elements.importInput.value = "";
  elements.importError.textContent = "";
  elements.importInput.setAttribute("aria-invalid", "false");
  closeImportPanel();
  elements.undoBanner.hidden = true;
  elements.copyButton.disabled = false;
  elements.applyButton.disabled = true;
  setEditorDisabled(false);
  renderRows();
  renderSummary();
  renderUrlPreview();
}
```

- [x] **Step 4: Run tests and verify GREEN**

Run: `node --test tests/popup.test.js tests/popup-behavior.test.js`

Expected: all popup tests PASS.

- [x] **Step 5: Commit the behavior change**

```sh
git add extension/popup.html extension/popup.js tests/popup.test.js tests/popup-behavior.test.js
git commit -m "refactor: remove redundant reload action"
```

### Task 2: Increase popup scale and package the result

**Files:**
- Modify: `tests/popup.test.js`
- Modify: `extension/popup.css`
- Rebuild ignored artifact: `dist/paramease-v0.2.0.zip`

**Interfaces:**
- Consumes: the existing `.app`, `.content`, `.params-list`, `.topbar`, and `.actionbar` layout.
- Produces: a `480 × 600px` popup with larger type and controls while preserving list-only scrolling.

- [x] **Step 1: Write the failing CSS contract**

Update the shell assertion from `440px` to `480px`, then add:

```js
assert.match(css, /body \{[^}]*font-size: 14px;/s);
assert.match(css, /\.brand h1 \{[^}]*font-size: 16px;/s);
assert.match(css, /\.table-head \{[^}]*font-size: 11px;/s);
assert.match(css, /\.actionbar > span \{[^}]*font-size: 12px;/s);
```

- [x] **Step 2: Run the CSS test and verify RED**

Run: `node --test tests/popup.test.js`

Expected: FAIL because the current popup width and font sizes are smaller.

- [x] **Step 3: Apply the minimal scale changes**

Update `extension/popup.css` with these exact targets while retaining existing colors and component structure:

```css
html, body { width: 480px; height: 600px; }
body { font-size: 14px; }
button { min-width: 42px; min-height: 42px; }
.topbar, .actionbar { padding: 14px 18px; }
.brand h1 { font-size: 16px; }
.content { padding: 16px; }
.url-input { padding: 12px 14px; font-size: 12px; }
.search-wrap output { font-size: 12px; }
.table-head { font-size: 11px; }
.table-head button { font-size: 12px; }
.import-panel textarea, .import-actions button { font-size: 12px; }
.param-row { min-height: 66px; padding: 10px 12px; }
.param-row .encoded { font-size: 11px; }
.field-error { font-size: 12px; }
.undo-banner, .status { font-size: 13px; }
.actionbar > span { font-size: 12px; }
```

Increase adjacent input padding and gaps by 1–2px only where needed to keep the scale visually consistent. Keep `.params-list { flex: 1; min-height: 0; overflow-y: auto; }` and outer `overflow: hidden` unchanged.

- [x] **Step 4: Verify targeted and full tests**

Run: `node --test tests/popup.test.js && npm run check && git diff --check`

Expected: all 39 repository tests PASS and no whitespace errors.

- [x] **Step 5: Rebuild and inspect the ZIP**

```sh
rm -f dist/paramease-v0.2.0.zip
(cd extension && zip -qr ../dist/paramease-v0.2.0.zip . -x '*.DS_Store')
unzip -t dist/paramease-v0.2.0.zip
unzip -p dist/paramease-v0.2.0.zip manifest.json
```

Expected: archive test reports no errors; root `manifest.json` reports version `0.2.0` and permissions `activeTab`, `storage`.

- [x] **Step 6: Commit the readability change**

```sh
git add extension/popup.css tests/popup.test.js docs/superpowers/plans/2026-07-14-popup-readable-layout.md
git commit -m "style: improve popup readability"
```
