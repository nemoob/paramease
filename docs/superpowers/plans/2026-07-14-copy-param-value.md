# ParamEase Parameter Value Copy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a per-row action that copies the current decoded parameter value, then publish the verified change as ParamEase v0.2.1.

**Architecture:** Extend the existing dynamically rendered value cell with one local button and reuse `navigator.clipboard.writeText` plus the existing status notice. Keep the three-column parameter row, placing the copy action inside the value cell so the delete action and popup shell remain unchanged.

**Tech Stack:** Manifest V3, native HTML/CSS/JavaScript, Node.js `node:test`, GitHub Actions release workflow.

## Global Constraints

- Copy the current decoded `row.value`, including unsaved edits and empty strings.
- On failure, focus and select the corresponding value input.
- Keep the popup at `480 × 600px` and preserve list-only scrolling.
- Add no permissions, dependencies, remote assets, background scripts, content scripts, or network requests.
- Publish as `v0.2.1` only after the complete repository check and ZIP integrity check pass.
- Preserve `docs/how-i-built-paramease-with-ai.zh-CN.md` as an unrelated untracked file.

---

### Task 1: Add the per-value copy interaction

**Files:**
- Modify: `tests/popup-behavior.test.js`
- Modify: `tests/popup.test.js`
- Modify: `extension/popup.js`
- Modify: `extension/popup.css`

**Interfaces:**
- Consumes: `row.value`, `navigator.clipboard.writeText(value)`, `setStatus(message, kind)`, and the existing `FakeElement.select()` test helper.
- Produces: `.value-wrap`, `.copy-value-button`, success text `参数值已复制`, and failure text `复制失败，请手动复制`.

- [x] **Step 1: Write failing clipboard behavior tests**

Change the popup test loader signature to:

```js
async function loadPopup({ tabs, storageError = null, clipboardError = null, share = null }) {
```

Replace the `navigatorValue` declaration with:

```js
const navigatorValue = {
  clipboard: {
    async writeText(value) {
      if (clipboardError) throw clipboardError;
      clipboardWrites.push(value);
    },
  },
  ...(share ? { share } : {}),
};
```

Add the success test:

```js
test("parameter row copies its current decoded value", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?title=%E4%B8%AD%E5%89%A7" }],
  });
  t.after(environment.restore);

  const { clipboardWrites, elements } = environment;
  const valueWrap = elements["params-list"].children[0].children[1];
  const valueInput = valueWrap.children[0];
  valueInput.value = "新中剧 + 1";
  await valueInput.dispatch("input");
  await valueWrap.children[1].dispatch("click");

  assert.deepEqual(clipboardWrites, ["新中剧 + 1"]);
  assert.equal(elements.status.textContent, "参数值已复制");
  assert.equal(elements["apply-button"].disabled, false);
});
```

Add the failure test:

```js
test("parameter value copy failure selects the editable value", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?token=abc" }],
    clipboardError: new Error("clipboard unavailable"),
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  const valueWrap = elements["params-list"].children[0].children[1];
  const valueInput = valueWrap.children[0];
  await valueWrap.children[1].dispatch("click");

  assert.equal(document.activeElement, valueInput);
  assert.equal(valueInput.selected, true);
  assert.equal(elements.status.textContent, "复制失败，请手动复制");
  assert.equal(elements.status.dataset.kind, "error");
});
```

Add the empty-value test:

```js
test("parameter row can copy an empty value", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?empty=" }],
  });
  t.after(environment.restore);

  const { clipboardWrites, elements } = environment;
  const valueWrap = elements["params-list"].children[0].children[1];
  await valueWrap.children[1].dispatch("click");

  assert.deepEqual(clipboardWrites, [""]);
  assert.equal(elements.status.textContent, "参数值已复制");
});
```

- [x] **Step 2: Write the failing layout contract**

Add to `tests/popup.test.js`:

```js
test("parameter values reserve an inline copy action", async () => {
  const css = await readFile("extension/popup.css", "utf8");
  assert.match(css, /\.value-wrap \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/s);
  assert.match(css, /\.value-wrap \.encoded \{[^}]*grid-column: 1 \/ -1;/s);
  assert.match(css, /\.copy-value-button \{[^}]*min-width: 42px;/s);
});
```

- [x] **Step 3: Run targeted tests and verify RED**

Run: `node --test tests/popup-behavior.test.js tests/popup.test.js`

Expected: FAIL because each value cell currently contains only the input and encoded preview, and the CSS classes do not exist.

- [x] **Step 4: Implement the minimal row action**

In `createParamRow(row)`, assign the wrapper class, create the copy button, and preserve the encoded preview as the third child:

```js
const valueWrap = document.createElement("div");
valueWrap.className = "value-wrap";
const encoded = document.createElement("div");
encoded.className = "encoded";

const valueInput = createInput(row.value, "参数值", (value) => {
  row.value = value;
  updateEncoded(value);
  markDirty();
});

const copyValue = document.createElement("button");
copyValue.type = "button";
copyValue.className = "copy-value-button";
copyValue.textContent = "复制";
copyValue.setAttribute("aria-label", `复制参数 ${row.key || "空参数名"} 的值`);
copyValue.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(row.value);
    setStatus("参数值已复制");
  } catch {
    valueInput.focus();
    valueInput.select();
    setStatus("复制失败，请手动复制", "error");
  }
});

updateEncoded(row.value);
valueWrap.append(valueInput, copyValue, encoded);
```

Add the compact value layout to `extension/popup.css`:

```css
.value-wrap { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: center; min-width: 0; }
.value-wrap .encoded { grid-column: 1 / -1; }
.copy-value-button { min-width: 42px; min-height: 32px; padding: 0 8px; border: 0; border-radius: 8px; color: var(--muted); background: var(--surface-muted); font-size: 11px; }
```

- [x] **Step 5: Run targeted tests and verify GREEN**

Run: `node --test tests/popup-behavior.test.js tests/popup.test.js`

Expected: all popup tests PASS.

- [x] **Step 6: Commit the interaction**

```sh
git add extension/popup.js extension/popup.css tests/popup-behavior.test.js tests/popup.test.js docs/superpowers/plans/2026-07-14-copy-param-value.md
git commit -m "feat: add parameter value copy action"
```

### Task 2: Prepare and verify v0.2.1

**Files:**
- Modify: `package.json`
- Modify: `extension/manifest.json`
- Modify: `README.md`
- Modify: `docs/usage.zh-CN.md`
- Modify: `docs/chrome-web-store-listing.zh-CN.md`
- Modify: `site/install.html`
- Modify: `tests/manifest.test.js`
- Modify: `tests/community.test.js`
- Modify: `tests/site.test.js`
- Rebuild ignored artifact: `dist/paramease-v0.2.1.zip`

**Interfaces:**
- Consumes: existing version equality test and fixed release download links.
- Produces: consistent `0.2.1` metadata, documentation, website download links, and release ZIP.

- [x] **Step 1: Write failing v0.2.1 contracts**

Change the expected version in `tests/manifest.test.js`:

```js
assert.equal(manifest.version, "0.2.1");
```

Change release URLs and labels in `tests/community.test.js` and `tests/site.test.js` from `v0.2.0` to `v0.2.1`.

- [x] **Step 2: Run version tests and verify RED**

Run: `node --test tests/manifest.test.js tests/community.test.js tests/site.test.js`

Expected: FAIL because metadata and download links still reference `0.2.0`.

- [x] **Step 3: Update release metadata and documentation**

Set `package.json.version` and `extension/manifest.json.version` to `0.2.1`. Update README and `site/install.html` download URLs and labels to `v0.2.1`.

Add this README feature bullet:

```markdown
- Copy the current decoded value from any individual parameter row.
```

Add this usage text under parameter editing:

```markdown
每一行参数值右侧都有“复制”按钮，用于复制该行当前显示的解码后 value；尚未应用的编辑结果也可以直接复制。
```

Add the same capability to the Chrome Web Store detailed feature list without changing privacy declarations or permissions.

- [x] **Step 4: Run the full repository check**

Run: `npm run check && git diff --check`

Expected: all tests PASS with zero failures and no whitespace errors.

- [x] **Step 5: Build and verify the v0.2.1 ZIP**

```sh
rm -f dist/paramease-v0.2.1.zip
(cd extension && zip -qr ../dist/paramease-v0.2.1.zip . -x '*.DS_Store')
unzip -t dist/paramease-v0.2.1.zip
unzip -p dist/paramease-v0.2.1.zip manifest.json
shasum -a 256 dist/paramease-v0.2.1.zip
```

Expected: no archive errors; root manifest reports version `0.2.1` and permissions `activeTab`, `storage`.

- [x] **Step 6: Commit the release metadata**

```sh
git add package.json extension/manifest.json README.md docs/usage.zh-CN.md docs/chrome-web-store-listing.zh-CN.md site/install.html tests/manifest.test.js tests/community.test.js tests/site.test.js
git commit -m "chore: prepare v0.2.1 release"
```

### Task 3: Publish and verify GitHub Release

**Files:**
- No repository file changes.

**Interfaces:**
- Consumes: branch `codex/v0.2.1-value-copy`, tag `v0.2.1`, and `.github/workflows/release.yml`.
- Produces: updated remote `main` plus GitHub Release asset `paramease-v0.2.1.zip`.

- [ ] **Step 1: Re-run release verification immediately before push**

Run: `npm run check && git status --short --branch`

Expected: all tests PASS; the only untracked path is `docs/how-i-built-paramease-with-ai.zh-CN.md`.

- [ ] **Step 2: Push the release branch and fast-forward main**

```sh
git fetch origin main
git merge-base --is-ancestor origin/main HEAD
git push -u origin codex/v0.2.1-value-copy
git push origin HEAD:main
```

Expected: both pushes succeed without force.

- [ ] **Step 3: Create and push the release tag**

```sh
git tag -a v0.2.1 -m "ParamEase v0.2.1"
git push origin v0.2.1
```

Expected: GitHub accepts the new tag and starts the Release workflow.

- [ ] **Step 4: Verify the remote release asset**

Download `https://github.com/nemoob/paramease/releases/download/v0.2.1/paramease-v0.2.1.zip` to `/tmp/paramease-v0.2.1.zip`, then run:

```sh
unzip -t /tmp/paramease-v0.2.1.zip
unzip -p /tmp/paramease-v0.2.1.zip manifest.json
shasum -a 256 /tmp/paramease-v0.2.1.zip
```

Expected: the remote archive is valid and its root manifest reports version `0.2.1` with only `activeTab` and `storage` permissions.
