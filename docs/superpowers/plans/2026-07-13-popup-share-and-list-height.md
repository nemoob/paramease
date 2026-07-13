# Popup Share and List Height Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the parameter list more usable height and add a header action that shares the ParamEase product homepage.

**Architecture:** Keep the existing fixed popup shell and flex layout. Reclaim unused vertical space with CSS, then add one self-contained share handler that uses the Web Share API when available and the existing clipboard/status patterns as fallback.

**Tech Stack:** Manifest V3 extension HTML/CSS/JavaScript, native Web Share and Clipboard APIs, `node:test`.

## Global Constraints

- Share only `https://paramease.nemoob.cn`, never the active or edited tab URL.
- Keep the popup shell fixed at 440 × 600 pixels with the parameter list as the only vertical scroll container.
- Request no new extension permissions and add no dependencies or remote assets.
- Treat `AbortError` as user cancellation without fallback or error messaging.

---

### Task 1: Reclaim Empty Message Space

**Files:**
- Modify: `tests/popup.test.js`
- Modify: `extension/popup.css`

**Interfaces:**
- Consumes: existing `.field-error`, `.status`, and flexing `.params-list` layout.
- Produces: empty messages leave the layout; non-empty messages keep their existing styling.

- [ ] **Step 1: Write the failing CSS contract test**

Add to the fixed-shell layout test:

```js
assert.match(css, /\.field-error:empty, \.status:empty \{ display: none; \}/);
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/popup.test.js`

Expected: FAIL because empty message elements still reserve height.

- [ ] **Step 3: Add the minimal CSS**

Add after the existing `.status` rule:

```css
.field-error:empty, .status:empty { display: none; }
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test tests/popup.test.js`

Expected: PASS.

---

### Task 2: Add the Product Share Action

**Files:**
- Modify: `extension/popup.html`
- Modify: `extension/popup.css`
- Modify: `extension/popup.js`
- Modify: `tests/popup.test.js`
- Modify: `tests/popup-behavior.test.js`

**Interfaces:**
- Consumes: `setStatus(message, kind)`, the header `.icon-button` pattern, `navigator.share`, and `navigator.clipboard.writeText`.
- Produces: `PRODUCT_URL` and `shareProduct()`; the `share-button` click handler invokes it.

- [ ] **Step 1: Write failing structure and behavior tests**

Add `share-button` to the required control list in `tests/popup.test.js`.

Add `"share-button": "button"` to `ELEMENT_TAGS`. Change the loader signature and navigator test double to capture sharing and clipboard behavior:

```js
async function loadPopup({ tabs, storageError = null, share = null }) {
  const clipboardWrites = [];
  // Keep the existing setup, then expose this navigator value.
  const navigatorValue = {
    clipboard: {
      async writeText(value) {
        clipboardWrites.push(value);
      },
    },
    ...(share ? { share } : {}),
  };
  // Use navigatorValue in Object.defineProperties and include
  // clipboardWrites in the returned environment.
}
```

Add these behavior tests:

```js
test("share button shares the ParamEase product homepage", async (t) => {
  const shared = [];
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    share: async (data) => shared.push(data),
  });
  t.after(environment.restore);

  await environment.elements["share-button"].dispatch("click");

  assert.deepEqual(shared, [{
    title: "ParamEase",
    text: "Tune URL parameters without the mess.",
    url: "https://paramease.nemoob.cn",
  }]);
});

test("share falls back to copying the product homepage", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  await environment.elements["share-button"].dispatch("click");

  assert.deepEqual(environment.clipboardWrites, ["https://paramease.nemoob.cn"]);
  assert.equal(environment.elements.status.textContent, "产品链接已复制");
});

test("cancelling system share does not copy or show an error", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    share: async () => { throw new DOMException("cancelled", "AbortError"); },
  });
  t.after(environment.restore);

  await environment.elements["share-button"].dispatch("click");

  assert.deepEqual(environment.clipboardWrites, []);
  assert.equal(environment.elements.status.textContent, "");
});
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `node --test tests/popup.test.js tests/popup-behavior.test.js`

Expected: FAIL because `share-button` and `shareProduct()` do not exist.

- [ ] **Step 3: Add the header button and icon styling**

Add an accessible `share-button` before reload:

```html
<button id="share-button" class="icon-button" type="button" aria-label="分享 ParamEase 产品链接" title="分享 ParamEase 产品链接">
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="18" cy="5" r="2.5"></circle>
    <circle cx="6" cy="12" r="2.5"></circle>
    <circle cx="18" cy="19" r="2.5"></circle>
    <path d="m8.2 10.8 7.5-4.3M8.2 13.2l7.5 4.3"></path>
  </svg>
</button>
```

Add local SVG styling:

```css
.icon-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
```

- [ ] **Step 4: Implement system sharing and clipboard fallback**

Add:

```js
const PRODUCT_URL = "https://paramease.nemoob.cn";

async function shareProduct() {
  const data = {
    title: "ParamEase",
    text: "Tune URL parameters without the mess.",
    url: PRODUCT_URL,
  };
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(data);
      setStatus("产品链接已分享");
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(PRODUCT_URL);
    setStatus("产品链接已复制");
  } catch {
    setStatus("分享失败，请访问 paramease.nemoob.cn", "error");
  }
}
```

Register `elements.shareButton` and bind its click event to `shareProduct`.

- [ ] **Step 5: Run focused and full verification**

Run:

```sh
node --test tests/popup.test.js tests/popup-behavior.test.js
npm run check
```

Expected: all tests pass with no syntax errors or warnings.

- [ ] **Step 6: Verify the popup viewport**

At 440 × 600 pixels, verify:

- outer `html` and `body` have equal client and scroll heights;
- `.params-list` is `overflow-y: auto` and taller when status/error text is empty;
- the three header actions and footer are visible.

- [ ] **Step 7: Commit and push**

```sh
git add extension/popup.html extension/popup.css extension/popup.js tests/popup.test.js tests/popup-behavior.test.js docs/superpowers/plans/2026-07-13-popup-share-and-list-height.md
git commit -m "feat: add product share action"
git push origin main
```
