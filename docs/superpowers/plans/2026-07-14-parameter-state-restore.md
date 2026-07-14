# ParamEase Parameter State and Restore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users temporarily disable parameters, see explicit row change states, and restore the popup's original URL with one undoable action.

**Architecture:** Add pure row-state helpers to `url-params.js`, then let `popup.js` derive all dirty, count, URL, and visual state from one immutable baseline plus editable rows. Reuse the existing undo banner for delete and restore snapshots instead of adding another history system.

**Tech Stack:** Manifest V3, native HTML/CSS/JavaScript, Node.js `node:test`.

## Global Constraints

- Preserve query order, duplicate names, original raw encoding, path, and fragment.
- Disabled rows stay searchable and in place but are omitted from copied/applied URLs.
- `已禁用` visually overrides `已修改` or `已新增` until the row is enabled again.
- Restore means the active URL captured when the popup opened and must be undoable once.
- Keep the popup at `480 × 600px`, with only the parameter list scrolling.
- Add no permissions, dependencies, storage of URL values, network requests, or persistence.
- Preserve `docs/how-i-built-paramease-with-ai.zh-CN.md` as unrelated and untracked.

---

### Task 1: Pure parameter-state helpers

**Files:**
- Modify: `extension/url-params.js`
- Modify: `tests/url-params.test.js`

**Interfaces:**
- Consumes: existing row objects `{ id, key, value }`; optional `enabled: false`.
- Produces: `getRowState(row, originalRows)`, `countRowChanges(originalRows, rows)`, and disabled-row filtering inside `buildUrl()`.

- [x] **Step 1: Write failing core tests**

Add imports for `getRowState` and `countRowChanges`, then add:

```js
test("buildUrl omits disabled rows while preserving enabled order and fragment", () => {
  const rows = parseUrl("https://example.com/path?tag=first&off=2&tag=last#part");
  rows[1].enabled = false;
  assert.equal(
    buildUrl("https://example.com/path?tag=first&off=2&tag=last#part", rows),
    "https://example.com/path?tag=first&tag=last#part",
  );
});

test("row state and change count do not double-count disabled modifications", () => {
  const original = parseUrl("https://example.com/?a=1&b=2");
  const rows = original.map((row) => ({ ...row, enabled: true }));
  rows[0].value = "changed";
  rows[0].enabled = false;
  rows.push({ id: "row-2", key: "new", value: "3", enabled: true });

  assert.equal(getRowState(rows[0], original), "disabled");
  assert.equal(getRowState(rows[1], original), "unchanged");
  assert.equal(getRowState(rows[2], original), "added");
  assert.equal(countRowChanges(original, rows), 2);
});

test("change count includes deleted original rows", () => {
  const original = parseUrl("https://example.com/?a=1&b=2");
  assert.equal(countRowChanges(original, [{ ...original[1], enabled: true }]), 1);
});
```

- [x] **Step 2: Run core tests and verify RED**

Run: `node --test tests/url-params.test.js`

Expected: FAIL because the two state helpers are not exported and `buildUrl` still serializes disabled rows.

- [x] **Step 3: Implement the pure helpers**

Add:

```js
export function getRowState(row, originalRows) {
  if (row.enabled === false) return "disabled";
  const original = originalRows.find(({ id }) => id === row.id);
  if (!original) return "added";
  return original.key === row.key && original.value === row.value ? "unchanged" : "modified";
}

export function countRowChanges(originalRows, rows) {
  const changed = rows.filter((row) => getRowState(row, originalRows) !== "unchanged").length;
  const currentIds = new Set(rows.map(({ id }) => id));
  return changed + originalRows.filter(({ id }) => !currentIds.has(id)).length;
}
```

Change `buildUrl` to serialize `rows.filter((row) => row.enabled !== false)`.

- [x] **Step 4: Run core tests and verify GREEN**

Run: `node --test tests/url-params.test.js`

Expected: all URL parameter tests PASS.

- [x] **Step 5: Commit the core**

```sh
git add extension/url-params.js tests/url-params.test.js docs/superpowers/plans/2026-07-14-parameter-state-restore.md
git commit -m "feat: add parameter working-state helpers"
```

### Task 2: Popup switches, state labels, restore, and undo

**Files:**
- Modify: `extension/popup.html`
- Modify: `extension/popup.js`
- Modify: `tests/popup-behavior.test.js`

**Interfaces:**
- Consumes: `getRowState()`, `countRowChanges()`, existing `buildUrl()`, and the existing undo banner.
- Produces: `state.originalRows`, per-row `enabled`, `toggle-row-*` controls, `restore-button`, `undo-message`, and a single `state.undo` record.

- [ ] **Step 1: Extend the fake DOM and write failing behavior tests**

Add `restore-button` and `undo-message` to `ELEMENT_TAGS`. Update row child indices for the new leading switch. Add tests that:

```js
test("disabling and re-enabling a parameter updates preview and state", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1&b=2#part" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  const firstRow = elements["params-list"].children[0];
  await firstRow.children[0].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?b=2#part");
  assert.equal(firstRow.children[0].attributes.get("aria-checked"), "false");
  assert.match(firstRow.className, /is-disabled/);
  assert.equal(elements.summary.textContent, "共 2 个参数 · 1 项改动");

  await elements["params-list"].children[0].children[0].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?a=1&b=2#part");
  assert.equal(elements["apply-button"].disabled, true);
});

test("modified and added rows expose explicit states", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(environment.restore);
  const { elements } = environment;
  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "2";
  await valueInput.dispatch("input");
  assert.match(elements["params-list"].children[0].textContent, /已修改/);

  elements["new-key"].value = "new";
  elements["new-value"].value = "3";
  await elements["add-form"].dispatch("submit");
  assert.match(elements["params-list"].children[1].textContent, /已新增/);
});

test("restore original is immediate and undo restores the working snapshot", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1&b=2" }] });
  t.after(environment.restore);
  const { elements } = environment;
  await elements["params-list"].children[0].children[0].dispatch("click");
  await elements["restore-button"].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?a=1&b=2");
  assert.equal(elements["undo-message"].textContent, "已恢复原始链接");
  assert.equal(elements["restore-button"].disabled, true);

  await elements["undo-button"].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?b=2");
  assert.equal(elements.status.textContent, "已撤销恢复");
});
```

- [ ] **Step 2: Run popup behavior tests and verify RED**

Run: `node --test tests/popup-behavior.test.js`

Expected: FAIL because the switch, restore controls, and row state labels do not exist.

- [ ] **Step 3: Implement baseline-derived state and one undo record**

Import the two helpers. Extend state with `originalRows: []` and `undo: null`. On load:

```js
const parsedRows = parseUrl(tab.url);
state.originalRows = parsedRows.map((row) => ({ ...row }));
state.rows = parsedRows.map((row) => ({ ...row, enabled: true }));
```

Replace dirty calculation with:

```js
const changeCount = countRowChanges(state.originalRows, state.rows);
state.dirty = hasLoadedTab() && changeCount > 0;
elements.applyButton.disabled = !state.dirty;
elements.restoreButton.disabled = !state.dirty;
```

Create each row switch before the key input:

```js
const toggle = document.createElement("button");
toggle.type = "button";
toggle.className = "row-switch";
toggle.setAttribute("role", "switch");
toggle.setAttribute("aria-checked", String(row.enabled !== false));
toggle.setAttribute("aria-label", `${row.enabled === false ? "启用" : "禁用"}参数 ${row.key || "空参数名"}`);
toggle.addEventListener("click", () => {
  row.enabled = row.enabled === false;
  markDirty();
  renderRows();
});
```

Derive `getRowState(row, state.originalRows)`, set `item.className = "param-row is-${rowState}"`, and append a state chip with `已修改`, `已新增`, or `已禁用`. A modified row also renders its original value note.

Replace delete-specific undo storage with:

```js
state.undo = { type: "delete", row, index };
state.undo = {
  type: "restore",
  rows: state.rows.map((row) => ({ ...row })),
};
```

`restoreOriginal()` snapshots working rows, clones `state.originalRows` with `enabled: true`, re-renders, and shows `已恢复原始链接`. `undoLastAction()` branches on `state.undo.type` and preserves the existing delete behavior.

- [ ] **Step 4: Run popup behavior tests and verify GREEN**

Run: `node --test tests/popup-behavior.test.js`

Expected: all behavior tests PASS.

- [ ] **Step 5: Commit popup behavior**

```sh
git add extension/popup.html extension/popup.js tests/popup-behavior.test.js docs/superpowers/plans/2026-07-14-parameter-state-restore.md
git commit -m "feat: add parameter state controls and restore"
```

### Task 3: Approved B visual treatment and documentation

**Files:**
- Modify: `extension/popup.css`
- Modify: `tests/popup.test.js`
- Modify: `docs/usage.zh-CN.md`

**Interfaces:**
- Consumes: `.row-switch`, `.state-chip`, `.original-value`, `.is-modified`, `.is-added`, `.is-disabled`, and `#restore-button`.
- Produces: explicit non-color-only state styling in all three themes without changing popup dimensions.

- [ ] **Step 1: Write failing style contracts**

Add assertions for a four-column row, switch, disabled text decoration, explicit chip, modified background, and unchanged fixed shell/list scrolling.

```js
test("parameter working states use the approved explicit treatment", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /\.param-row \{[^}]*grid-template-columns: 36px \.75fr 1\.35fr 48px;/s);
  assert.match(css, /\.row-switch \{[^}]*border-radius: 999px;/s);
  assert.match(css, /\.param-row\.is-disabled[^}]*text-decoration: line-through;/s);
  assert.match(css, /\.state-chip \{[^}]*font-size: 10px;/s);
  assert.match(css, /\.param-row\.is-modified/);
});
```

- [ ] **Step 2: Run style tests and verify RED**

Run: `node --test tests/popup.test.js`

Expected: FAIL because state selectors do not exist.

- [ ] **Step 3: Add minimal theme-aware styles and usage text**

Add theme variables for state surfaces, switch and chip styles, a four-column row, struck disabled fields, and a full-width `.row-meta` line inside the value cell. Document disable/re-enable, state chips, change count, immediate restore, and one-step undo in `docs/usage.zh-CN.md`.

- [ ] **Step 4: Run the complete check**

Run: `npm run check && git diff --check`

Expected: all tests PASS and no whitespace errors.

- [ ] **Step 5: Commit the visual treatment**

```sh
git add extension/popup.css tests/popup.test.js docs/usage.zh-CN.md docs/superpowers/plans/2026-07-14-parameter-state-restore.md
git commit -m "style: show explicit parameter change states"
```
