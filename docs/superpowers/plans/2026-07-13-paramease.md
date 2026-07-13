# ParamEase Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a GitHub-ready Chrome Manifest V3 extension that searches and edits URL GET parameters, plus a polished static product site for ParamEase.

**Architecture:** Keep the extension and promotional site in separate `extension/` and `site/` directories inside one repository. Put all URL manipulation in a DOM-free ES module, keep the popup as a thin Chrome API and rendering layer, and publish the static site directly with GitHub Pages.

**Tech Stack:** Native HTML, CSS, JavaScript ES modules, Chrome Manifest V3 APIs, Node.js 20+ built-in test runner, GitHub Actions, GitHub Pages, SVG/PNG assets.

## Global Constraints

- Product name is `ParamEase`; repository name is `paramease`.
- Use native HTML, CSS, and JavaScript with zero runtime and development dependencies.
- Support Chrome Manifest V3 and HTTP/HTTPS tabs only.
- Manifest permissions must be exactly `activeTab` and `storage`.
- Do not add a service worker, content script, options page, remote code, analytics, network request, account, or backend.
- Preserve duplicate parameter names, row order, URL fragments, and empty values.
- Default theme is Precision; optional themes are Aurora and Command.
- Persist only the theme name in `chrome.storage.local`.
- Do not display a dynamic browser action badge.
- Use the approved popup visual as the source of truth: `/Users/nemoob/dev/workspace/codex/.superpowers/brainstorm/58957-1783928712/content/layout-theme-system.html`.
- Use the approved landing-page visual as the source of truth: `/Users/nemoob/dev/workspace/codex/.superpowers/brainstorm/58957-1783928712/content/landing-page-concept.html`.
- Require Node.js 20 or newer; CI runs Node.js 24.
- Keep comments rare and concise; code and labels should explain themselves.

---

## File Map

```text
extension/url-params.js       Pure URL parsing, building, filtering, validation, encoding preview
extension/manifest.json       Manifest V3 metadata and minimum permission declaration
extension/popup.html          Accessible popup structure
extension/popup.css           Shared layout plus three CSS-variable themes
extension/popup.js            Chrome API access, popup state, DOM rendering and events
extension/icons/              One SVG source plus four required PNG sizes
site/index.html               Promotional landing page
site/install.html             Unpacked extension and GitHub Release installation instructions
site/privacy.html             Plain-language privacy disclosure
site/styles.css               Responsive marketing-site styles
site/app.js                   Theme-preview interaction only
site/assets/logo.svg          Site copy of the ParamEase logo
site/assets/og-image.png      Social card and README hero image
tests/*.test.js               Node built-in tests for logic and static contracts
.github/                      Community health files and GitHub workflows
docs/release-checklist.md     Repeatable manual release and smoke checklist
```

---

### Task 1: Repository Foundation and URL Parameter Core

**Files:**
- Create: `.gitignore`
- Create: `AGENTS.md`
- Create: `package.json`
- Create: `extension/url-params.js`
- Create: `tests/url-params.test.js`

**Interfaces:**
- Consumes: Native `URL` and `URLSearchParams`.
- Produces: `parseUrl(input)`, `buildUrl(input, rows)`, `filterRows(rows, query)`, `encodeParamValue(value)`, and `validateNewParamKey(key)`.

- [ ] **Step 1: Add the package metadata and failing URL tests**

Create `package.json`:

```json
{
  "name": "paramease",
  "version": "0.1.0",
  "private": true,
  "description": "Search, edit, add, and remove URL query parameters from a Chrome popup.",
  "type": "module",
  "engines": {
    "node": ">=20"
  },
  "scripts": {
    "test": "node --test",
    "check": "node --check extension/url-params.js && node --test"
  },
  "license": "MIT"
}
```

Create `tests/url-params.test.js`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildUrl,
  encodeParamValue,
  filterRows,
  parseUrl,
  validateNewParamKey,
} from "../extension/url-params.js";

test("parseUrl returns decoded ordered rows and keeps duplicate keys", () => {
  const rows = parseUrl("https://example.com/path?tag=first&title=%E4%B8%AD%E5%89%A7&tag=last#part");
  assert.deepEqual(rows, [
    { id: "row-0", key: "tag", value: "first" },
    { id: "row-1", key: "title", value: "中剧" },
    { id: "row-2", key: "tag", value: "last" },
  ]);
});

test("parseUrl handles empty queries, empty keys, empty values, plus and emoji", () => {
  assert.deepEqual(parseUrl("https://example.com/path"), []);
  assert.deepEqual(parseUrl("https://example.com/?=value&empty=&space=hello+world&emoji=%F0%9F%9A%80"), [
    { id: "row-0", key: "", value: "value" },
    { id: "row-1", key: "empty", value: "" },
    { id: "row-2", key: "space", value: "hello world" },
    { id: "row-3", key: "emoji", value: "🚀" },
  ]);
});

test("parseUrl rejects malformed URLs", () => {
  assert.throws(() => parseUrl("not a URL"), TypeError);
});

test("buildUrl preserves order, duplicates and fragment", () => {
  const rows = [
    { id: "row-0", key: "tag", value: "first" },
    { id: "row-1", key: "title", value: "中剧" },
    { id: "row-2", key: "tag", value: "last" },
  ];
  assert.equal(
    buildUrl("https://example.com/path?old=1#part", rows),
    "https://example.com/path?tag=first&title=%E4%B8%AD%E5%89%A7&tag=last#part",
  );
});

test("buildUrl removes the query when no rows remain", () => {
  assert.equal(buildUrl("https://example.com/path?old=1#part", []), "https://example.com/path#part");
});

test("filterRows matches decoded key and value without changing order", () => {
  const rows = [
    { id: "row-0", key: "channel", value: "home" },
    { id: "row-1", key: "title", value: "中剧" },
    { id: "row-2", key: "source", value: "HOME_FEED" },
  ];
  assert.deepEqual(filterRows(rows, "home").map(({ id }) => id), ["row-0", "row-2"]);
  assert.deepEqual(filterRows(rows, "中剧").map(({ id }) => id), ["row-1"]);
  assert.deepEqual(filterRows(rows, ""), rows);
});

test("encodeParamValue shows the URLSearchParams encoding", () => {
  assert.equal(encodeParamValue("中剧 + 100%"), "%E4%B8%AD%E5%89%A7+%2B+100%25");
});

test("validateNewParamKey rejects blank keys and accepts visible keys", () => {
  assert.equal(validateNewParamKey(""), "请输入参数名");
  assert.equal(validateNewParamKey("   "), "请输入参数名");
  assert.equal(validateNewParamKey(" title "), null);
});
```

- [ ] **Step 2: Run the URL tests and confirm the expected failure**

Run: `node --test tests/url-params.test.js`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `extension/url-params.js`.

- [ ] **Step 3: Implement the pure URL module**

Create `extension/url-params.js`:

```js
/**
 * @typedef {{ id: string, key: string, value: string }} ParamRow
 */

/**
 * @param {string} input
 * @returns {ParamRow[]}
 */
export function parseUrl(input) {
  const url = new URL(input);
  return Array.from(url.searchParams.entries(), ([key, value], index) => ({
    id: `row-${index}`,
    key,
    value,
  }));
}

/**
 * @param {string} input
 * @param {ParamRow[]} rows
 * @returns {string}
 */
export function buildUrl(input, rows) {
  const url = new URL(input);
  url.search = "";
  for (const row of rows) {
    url.searchParams.append(row.key, row.value);
  }
  return url.toString();
}

/**
 * @param {ParamRow[]} rows
 * @param {string} query
 * @returns {ParamRow[]}
 */
export function filterRows(rows, query) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return rows;
  }
  return rows.filter(({ key, value }) =>
    `${key}\n${value}`.toLocaleLowerCase().includes(normalizedQuery),
  );
}

/**
 * @param {string} value
 * @returns {string}
 */
export function encodeParamValue(value) {
  const params = new URLSearchParams();
  params.append("value", value);
  return params.toString().slice("value=".length);
}

/**
 * @param {string} key
 * @returns {string | null}
 */
export function validateNewParamKey(key) {
  return key.trim() ? null : "请输入参数名";
}
```

- [ ] **Step 4: Run the URL tests and confirm they pass**

Run: `node --test tests/url-params.test.js`

Expected: 8 tests pass, 0 fail.

- [ ] **Step 5: Add repository-local agent and ignore rules**

Create `.gitignore`:

```gitignore
.DS_Store
.idea/
.vscode/
coverage/
dist/
*.zip
```

Create `AGENTS.md`:

```md
# ParamEase contributor instructions

Ponytail lite mode is enabled.

- Prefer the smallest correct change and native browser APIs.
- Do not add dependencies, build tools, background workers, content scripts, or permissions unless a reviewed requirement needs them.
- Keep URL logic pure and covered by `node:test`.
- Preserve duplicate query parameters and their order.
- Keep extension code free of remote scripts, styles, fonts, analytics, and network calls.
- Run `npm run check` before every commit.
```

- [ ] **Step 6: Run the task-level verification**

Run: `npm run check`

Expected: JavaScript syntax check succeeds and all 8 tests pass.

- [ ] **Step 7: Commit the core**

```bash
git add .gitignore AGENTS.md package.json extension/url-params.js tests/url-params.test.js
git commit -m "feat: add URL parameter core"
```

---

### Task 2: Manifest V3 and Brand Icons

**Files:**
- Create: `extension/manifest.json`
- Create: `extension/icons/icon-source.svg`
- Create: `extension/icons/icon-16.png`
- Create: `extension/icons/icon-32.png`
- Create: `extension/icons/icon-48.png`
- Create: `extension/icons/icon-128.png`
- Create: `tests/manifest.test.js`

**Interfaces:**
- Consumes: Chrome Manifest V3 schema and the later `popup.html` entry point.
- Produces: A loadable extension manifest and icon assets referenced by both `icons` and `action.default_icon`.

- [ ] **Step 1: Write the failing manifest and icon contract tests**

Create `tests/manifest.test.js`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("manifest uses MV3 and only the approved permissions", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "extension/manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["activeTab", "storage"]);
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.equal("host_permissions" in manifest, false);
  assert.equal("background" in manifest, false);
  assert.equal("content_scripts" in manifest, false);
});

for (const size of [16, 32, 48, 128]) {
  test(`icon-${size}.png has the expected PNG dimensions`, async () => {
    const file = await readFile(path.join(root, `extension/icons/icon-${size}.png`));
    assert.equal(file.toString("ascii", 1, 4), "PNG");
    assert.equal(file.readUInt32BE(16), size);
    assert.equal(file.readUInt32BE(20), size);
  });
}
```

- [ ] **Step 2: Run the manifest tests and confirm the expected failure**

Run: `node --test tests/manifest.test.js`

Expected: FAIL with `ENOENT` for `extension/manifest.json`.

- [ ] **Step 3: Create the exact Manifest V3 metadata**

Create `extension/manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "ParamEase",
  "version": "0.1.0",
  "description": "Search, edit, add, and remove URL query parameters from the current tab.",
  "permissions": ["activeTab", "storage"],
  "action": {
    "default_title": "Open ParamEase",
    "default_popup": "popup.html",
    "default_icon": {
      "16": "icons/icon-16.png",
      "32": "icons/icon-32.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png"
    }
  },
  "icons": {
    "16": "icons/icon-16.png",
    "32": "icons/icon-32.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  }
}
```

- [ ] **Step 4: Create the SVG source and render all PNG sizes**

Create `extension/icons/icon-source.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-labelledby="title">
  <title id="title">ParamEase parameter sliders</title>
  <defs>
    <linearGradient id="background" x1="16" y1="12" x2="112" y2="116" gradientUnits="userSpaceOnUse">
      <stop stop-color="#9B7DFF"/>
      <stop offset="0.58" stop-color="#694FEB"/>
      <stop offset="1" stop-color="#38D4BD"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="112" height="112" rx="30" fill="url(#background)"/>
  <g fill="none" stroke="#FFFFFF" stroke-linecap="round" stroke-width="8">
    <path d="M32 42H96"/>
    <path d="M32 64H96"/>
    <path d="M32 86H96"/>
  </g>
  <g fill="#FFFFFF">
    <circle cx="50" cy="42" r="10"/>
    <circle cx="79" cy="64" r="10"/>
    <circle cx="59" cy="86" r="10"/>
  </g>
</svg>
```

Run:

```bash
rsvg-convert -w 16 -h 16 -o extension/icons/icon-16.png extension/icons/icon-source.svg
rsvg-convert -w 32 -h 32 -o extension/icons/icon-32.png extension/icons/icon-source.svg
rsvg-convert -w 48 -h 48 -o extension/icons/icon-48.png extension/icons/icon-source.svg
rsvg-convert -w 128 -h 128 -o extension/icons/icon-128.png extension/icons/icon-source.svg
```

Expected: Four PNG files are created without warnings.

- [ ] **Step 5: Run manifest and full tests**

Run: `node --test tests/manifest.test.js && npm test`

Expected: 5 manifest tests and all URL tests pass.

- [ ] **Step 6: Commit the manifest and icons**

```bash
git add extension/manifest.json extension/icons tests/manifest.test.js
git commit -m "feat: add Manifest V3 metadata and icons"
```

---

### Task 3: Functional Extension Popup and Theme Persistence

**Files:**
- Create: `extension/popup.html`
- Create: `extension/popup.css`
- Create: `extension/popup.js`
- Create: `tests/popup.test.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: `parseUrl`, `buildUrl`, `filterRows`, `encodeParamValue`, and `validateNewParamKey` from Task 1; `chrome.tabs` through `activeTab`; `chrome.storage.local` through `storage`.
- Produces: An accessible popup with the fixed element IDs below and a single in-memory state object `{ tabId, originalUrl, rows, dirty, deleted, theme }`.

- [ ] **Step 1: Write the failing popup static-contract tests**

Create `tests/popup.test.js`:

```js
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
```

- [ ] **Step 2: Run the popup tests and confirm the expected failure**

Run: `node --test tests/popup.test.js`

Expected: FAIL with `ENOENT` for `extension/popup.html`.

- [ ] **Step 3: Port the approved popup structure into accessible HTML**

Create `extension/popup.html` with this exact control hierarchy and no inline script:

```html
<!doctype html>
<html lang="zh-CN" data-theme="precision">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>ParamEase</title>
    <link rel="stylesheet" href="popup.css">
  </head>
  <body>
    <main class="app" aria-labelledby="app-title">
      <header class="topbar">
        <div class="brand">
          <img src="icons/icon-32.png" width="28" height="28" alt="">
          <h1 id="app-title">ParamEase</h1>
        </div>
        <div class="topbar-actions">
          <button id="reload-button" class="icon-button" type="button" aria-label="重新读取当前页面">↻</button>
          <button id="theme-button" class="icon-button" type="button" aria-label="选择主题" aria-expanded="false">⚙</button>
        </div>
      </header>

      <section id="theme-panel" class="theme-panel" aria-label="外观主题" hidden>
        <label><input type="radio" name="theme" value="precision"> Precision</label>
        <label><input type="radio" name="theme" value="aurora"> Aurora</label>
        <label><input type="radio" name="theme" value="command"> Command</label>
      </section>

      <section class="content">
        <label class="visually-hidden" for="url-input">编辑后的完整 URL</label>
        <input id="url-input" class="url-input" type="text" readonly>

        <div class="search-wrap">
          <label class="visually-hidden" for="search-input">搜索参数名或参数值</label>
          <input id="search-input" type="search" placeholder="搜索参数名或参数值" autocomplete="off">
          <output id="match-count" for="search-input">0</output>
        </div>

        <div class="table-head" aria-hidden="true"><span>参数名</span><span>参数值</span><span></span></div>
        <div id="params-list" class="params-list" aria-label="URL 参数列表"></div>
        <p id="empty-state" class="empty-state" hidden>当前 URL 没有参数，可以在下方添加。</p>

        <form id="add-form" class="add-form" novalidate>
          <div>
            <label class="visually-hidden" for="new-key">新参数名</label>
            <input id="new-key" type="text" placeholder="参数名" autocomplete="off">
          </div>
          <div>
            <label class="visually-hidden" for="new-value">新参数值</label>
            <input id="new-value" type="text" placeholder="参数值" autocomplete="off">
          </div>
          <button id="add-button" type="submit" aria-label="添加参数">＋</button>
          <p id="add-error" class="field-error" aria-live="polite"></p>
        </form>

        <aside id="undo-banner" class="undo-banner" hidden>
          <span>参数已删除</span>
          <button id="undo-button" type="button">撤销</button>
        </aside>

        <p id="status" class="status" aria-live="polite"></p>
      </section>

      <footer class="actionbar">
        <span id="summary">共 0 个参数</span>
        <div>
          <button id="copy-button" type="button" disabled>复制链接</button>
          <button id="apply-button" class="primary" type="button" disabled>应用并刷新</button>
        </div>
      </footer>
    </main>
    <script type="module" src="popup.js"></script>
  </body>
</html>
```

- [ ] **Step 4: Implement popup styling from the approved mockup**

Create `extension/popup.css` by porting the Precision layout from the approved popup mockup. The file must define this token contract first, then style every class used by `popup.html` without changing the element IDs:

```css
:root,
:root[data-theme="precision"] {
  color-scheme: light;
  --page: #f4f5f7;
  --surface: #ffffff;
  --surface-muted: #f0f1f3;
  --text: #181a20;
  --muted: #777c87;
  --border: #e0e2e7;
  --accent: #654feb;
  --accent-contrast: #ffffff;
  --danger: #c43b52;
  --shadow: 0 18px 50px rgb(25 20 55 / 14%);
  --font: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

:root[data-theme="aurora"] {
  color-scheme: dark;
  --page: #0d1018;
  --surface: #171724;
  --surface-muted: #20202f;
  --text: #f4f3fb;
  --muted: #9a9dac;
  --border: #2b2b3d;
  --accent: #8e75ff;
  --accent-contrast: #ffffff;
  --danger: #ff7d91;
  --shadow: 0 18px 60px rgb(0 0 0 / 35%);
  --font: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

:root[data-theme="command"] {
  color-scheme: dark;
  --page: #07100f;
  --surface: #0c1715;
  --surface-muted: #10201c;
  --text: #d7eee7;
  --muted: #769088;
  --border: #1d3a32;
  --accent: #72f6cd;
  --accent-contrast: #07100f;
  --danger: #ff8798;
  --shadow: 0 18px 60px rgb(0 0 0 / 42%);
  --font: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

* { box-sizing: border-box; }
html, body { width: 440px; min-height: 600px; margin: 0; }
body { background: var(--page); color: var(--text); font-family: var(--font); }
button, input { font: inherit; }
button { min-width: 40px; min-height: 40px; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.app { min-height: 600px; display: flex; flex-direction: column; }
.topbar, .actionbar { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: var(--surface); }
.topbar { border-bottom: 1px solid var(--border); }
.brand, .topbar-actions, .actionbar > div { display: flex; align-items: center; gap: 8px; }
.brand h1 { margin: 0; font-size: 15px; }
.icon-button { border: 1px solid var(--border); border-radius: 10px; color: var(--muted); background: var(--surface-muted); }
.theme-panel { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--border); background: var(--surface); }
.theme-panel[hidden] { display: none; }
.theme-panel label { padding: 9px; border: 1px solid var(--border); border-radius: 10px; font-size: 11px; }
.content { flex: 1; padding: 14px; }
.url-input, .search-wrap, .param-row, .add-form input { border: 1px solid var(--border); background: var(--surface); color: var(--text); }
.url-input { width: 100%; padding: 11px 12px; border-radius: 10px; font: 10px ui-monospace, SFMono-Regular, monospace; }
.search-wrap { display: grid; grid-template-columns: 1fr auto; align-items: center; margin-top: 10px; border-radius: 10px; }
.search-wrap input { min-width: 0; padding: 11px 12px; border: 0; background: transparent; color: inherit; }
.search-wrap output { margin-right: 10px; color: var(--muted); font-size: 10px; }
.table-head, .param-row { display: grid; grid-template-columns: .75fr 1.35fr 44px; gap: 8px; align-items: center; }
.table-head { padding: 13px 10px 7px; color: var(--muted); font-size: 9px; font-weight: 700; text-transform: uppercase; }
.params-list { max-height: 282px; overflow-y: auto; border-radius: 11px; box-shadow: var(--shadow); }
.param-row { min-height: 62px; padding: 9px 10px; border-bottom: 1px solid var(--border); background: var(--surface); }
.param-row:last-child { border-bottom: 0; }
.param-row input { min-width: 0; width: 100%; border: 0; background: transparent; color: var(--text); }
.param-row .encoded { color: var(--muted); font-size: 9px; overflow-wrap: anywhere; }
.delete-button { border: 0; border-radius: 9px; color: var(--danger); background: var(--surface-muted); }
.empty-state { padding: 30px 16px; color: var(--muted); text-align: center; }
.add-form { display: grid; grid-template-columns: .8fr 1.2fr 44px; gap: 7px; margin-top: 10px; }
.add-form input { width: 100%; padding: 10px; border-radius: 9px; }
.add-form button { border: 0; border-radius: 9px; color: var(--accent-contrast); background: var(--accent); }
.field-error { grid-column: 1 / -1; min-height: 16px; margin: 0; color: var(--danger); font-size: 10px; }
.undo-banner, .status { margin: 10px 0 0; font-size: 11px; }
.undo-banner { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; border-radius: 9px; background: var(--surface-muted); }
.undo-banner[hidden] { display: none; }
.status { min-height: 16px; color: var(--muted); }
.actionbar { margin-top: auto; border-top: 1px solid var(--border); }
.actionbar > span { color: var(--muted); font-size: 10px; }
.actionbar button { padding: 0 12px; border: 0; border-radius: 9px; color: var(--text); background: var(--surface-muted); }
.actionbar .primary { color: var(--accent-contrast); background: var(--accent); }
.actionbar button:disabled { cursor: not-allowed; opacity: .45; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior: auto !important; transition: none !important; animation: none !important; } }
```

- [ ] **Step 5: Implement popup state, rendering, Chrome APIs and events**

Create `extension/popup.js`. Use only DOM node creation for parameter values; never interpolate URL data into `innerHTML`. The implementation must contain these exact state fields and functions:

```js
import {
  buildUrl,
  encodeParamValue,
  filterRows,
  parseUrl,
  validateNewParamKey,
} from "./url-params.js";

const SUPPORTED_PROTOCOLS = new Set(["http:", "https:"]);
const THEMES = new Set(["precision", "aurora", "command"]);

const state = {
  tabId: null,
  originalUrl: "",
  rows: [],
  dirty: false,
  deleted: null,
  theme: "precision",
};

let nextRowId = 0;

const elements = {
  reloadButton: document.getElementById("reload-button"),
  themeButton: document.getElementById("theme-button"),
  themePanel: document.getElementById("theme-panel"),
  urlInput: document.getElementById("url-input"),
  searchInput: document.getElementById("search-input"),
  matchCount: document.getElementById("match-count"),
  paramsList: document.getElementById("params-list"),
  emptyState: document.getElementById("empty-state"),
  addForm: document.getElementById("add-form"),
  newKey: document.getElementById("new-key"),
  newValue: document.getElementById("new-value"),
  addError: document.getElementById("add-error"),
  summary: document.getElementById("summary"),
  undoBanner: document.getElementById("undo-banner"),
  undoButton: document.getElementById("undo-button"),
  status: document.getElementById("status"),
  copyButton: document.getElementById("copy-button"),
  applyButton: document.getElementById("apply-button"),
};

function setStatus(message, kind = "info") {
  elements.status.textContent = message;
  elements.status.dataset.kind = kind;
}

function currentUrl() {
  return buildUrl(state.originalUrl, state.rows);
}

function markDirty() {
  state.dirty = true;
  elements.applyButton.disabled = false;
  renderSummary();
  renderUrlPreview();
}

function renderSummary() {
  elements.summary.textContent = `共 ${state.rows.length} 个参数${state.dirty ? " · 有修改" : ""}`;
}

function renderUrlPreview() {
  elements.urlInput.value = state.originalUrl ? currentUrl() : "";
}

function createInput(value, label, onInput) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  input.setAttribute("aria-label", label);
  input.addEventListener("input", (event) => onInput(event.currentTarget.value));
  return input;
}

function createParamRow(row) {
  const item = document.createElement("div");
  item.className = "param-row";
  item.dataset.rowId = row.id;

  const keyInput = createInput(row.key, "参数名", (value) => {
    row.key = value;
    markDirty();
  });

  const valueWrap = document.createElement("div");
  const encoded = document.createElement("div");
  encoded.className = "encoded";
  const updateEncoded = (value) => {
    const preview = encodeParamValue(value);
    encoded.textContent = preview === value ? "" : `编码后：${preview}`;
    encoded.hidden = preview === value;
  };
  const valueInput = createInput(row.value, "参数值", (value) => {
    row.value = value;
    updateEncoded(value);
    markDirty();
  });
  updateEncoded(row.value);
  valueWrap.append(valueInput, encoded);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "delete-button";
  remove.textContent = "×";
  remove.setAttribute("aria-label", `删除参数 ${row.key || "空参数名"}`);
  remove.addEventListener("click", () => deleteRow(row.id));

  item.append(keyInput, valueWrap, remove);
  return item;
}

function renderRows() {
  const visibleRows = filterRows(state.rows, elements.searchInput.value);
  elements.paramsList.replaceChildren(...visibleRows.map(createParamRow));
  elements.matchCount.textContent = String(visibleRows.length);
  elements.emptyState.hidden = state.rows.length !== 0;
}

function deleteRow(rowId) {
  const index = state.rows.findIndex(({ id }) => id === rowId);
  if (index < 0) return;
  const [row] = state.rows.splice(index, 1);
  state.deleted = { row, index };
  elements.undoBanner.hidden = false;
  markDirty();
  renderRows();
}

function undoDelete() {
  if (!state.deleted) return;
  state.rows.splice(state.deleted.index, 0, state.deleted.row);
  state.deleted = null;
  elements.undoBanner.hidden = true;
  markDirty();
  renderRows();
}

function addRow() {
  const key = elements.newKey.value;
  const error = validateNewParamKey(key);
  elements.addError.textContent = error || "";
  if (error) {
    elements.newKey.focus();
    return;
  }
  state.rows.push({ id: `row-${nextRowId++}`, key: key.trim(), value: elements.newValue.value });
  elements.newKey.value = "";
  elements.newValue.value = "";
  markDirty();
  renderRows();
  elements.newKey.focus();
}

async function readTheme() {
  try {
    const { theme = "precision" } = await chrome.storage.local.get("theme");
    state.theme = THEMES.has(theme) ? theme : "precision";
  } catch {
    state.theme = "precision";
    setStatus("主题读取失败，已使用默认主题");
  }
  applyTheme(state.theme);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector(`input[name="theme"][value="${theme}"]`).checked = true;
}

async function saveTheme(theme) {
  if (!THEMES.has(theme)) return;
  state.theme = theme;
  applyTheme(theme);
  try {
    await chrome.storage.local.set({ theme });
  } catch {
    setStatus("主题保存失败，本次打开期间仍然有效", "error");
  }
}

async function loadCurrentTab({ confirmDiscard = false } = {}) {
  if (confirmDiscard && state.dirty && !window.confirm("重新读取会丢弃未应用的修改，继续吗？")) return;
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
  elements.undoBanner.hidden = true;
  elements.copyButton.disabled = false;
  elements.applyButton.disabled = true;
  renderRows();
  renderSummary();
  renderUrlPreview();
}

async function copyUrl() {
  try {
    await navigator.clipboard.writeText(currentUrl());
    setStatus("链接已复制");
  } catch {
    elements.urlInput.focus();
    elements.urlInput.select();
    setStatus("复制失败，请手动复制", "error");
  }
}

async function applyUrl() {
  try {
    await chrome.tabs.update(state.tabId, { url: currentUrl() });
    window.close();
  } catch {
    setStatus("应用失败，修改内容已保留", "error");
  }
}

function bindEvents() {
  elements.searchInput.addEventListener("input", renderRows);
  elements.addForm.addEventListener("submit", (event) => { event.preventDefault(); addRow(); });
  elements.undoButton.addEventListener("click", undoDelete);
  elements.copyButton.addEventListener("click", copyUrl);
  elements.applyButton.addEventListener("click", applyUrl);
  elements.reloadButton.addEventListener("click", () => loadCurrentTab({ confirmDiscard: true }).catch(showLoadError));
  elements.urlInput.addEventListener("click", () => elements.urlInput.select());
  elements.themeButton.addEventListener("click", () => {
    elements.themePanel.hidden = !elements.themePanel.hidden;
    elements.themeButton.setAttribute("aria-expanded", String(!elements.themePanel.hidden));
  });
  document.querySelectorAll('input[name="theme"]').forEach((input) => {
    input.addEventListener("change", () => saveTheme(input.value));
  });
}

function showLoadError(error) {
  const knownMessages = new Set(["无法读取当前标签页", "当前页面不支持 URL 参数编辑"]);
  const message = error instanceof Error && knownMessages.has(error.message)
    ? error.message
    : "链接格式无效";
  setStatus(message, "error");
  elements.copyButton.disabled = true;
  elements.applyButton.disabled = true;
}

async function init() {
  bindEvents();
  await readTheme();
  await loadCurrentTab();
}

init().catch(showLoadError);
```

- [ ] **Step 6: Expand the syntax-check script**

Change `package.json` scripts to:

```json
{
  "test": "node --test",
  "check": "node --check extension/url-params.js && node --check extension/popup.js && node --test"
}
```

- [ ] **Step 7: Run popup and full checks**

Run: `node --test tests/popup.test.js && npm run check`

Expected: Popup contract tests, syntax checks, and all previous tests pass.

- [ ] **Step 8: Commit the popup**

```bash
git add extension/popup.html extension/popup.css extension/popup.js tests/popup.test.js package.json
git commit -m "feat: add parameter editor popup"
```

---

### Task 4: Promotional Site, Installation, Privacy and Social Image

**Files:**
- Create: `site/index.html`
- Create: `site/install.html`
- Create: `site/privacy.html`
- Create: `site/styles.css`
- Create: `site/app.js`
- Create: `site/assets/logo.svg`
- Create: `site/assets/og-image.png`
- Create: `tests/site.test.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: Approved landing mockup, ParamEase icon geometry, three theme names.
- Produces: A standalone GitHub Pages artifact rooted at `site/`; `site/app.js` exposes no public API and only changes `data-preview-theme`.

- [ ] **Step 1: Write the failing static-site contract tests**

Create `tests/site.test.js`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("site pages contain the required product, install and privacy content", async () => {
  const [home, install, privacy] = await Promise.all([
    readFile("site/index.html", "utf8"),
    readFile("site/install.html", "utf8"),
    readFile("site/privacy.html", "utf8"),
  ]);
  assert.match(home, /ParamEase/);
  assert.match(home, /自动解码/);
  assert.match(home, /即时搜索/);
  assert.match(home, /一键应用/);
  assert.match(home, /本地运行/);
  assert.match(home, /install\.html/);
  assert.match(install, /chrome:\/\/extensions/);
  assert.match(install, /加载已解压的扩展程序/);
  assert.match(privacy, /不收集/);
  assert.match(privacy, /不传输/);
  assert.match(privacy, /主题/);
});

test("site uses local assets and exposes all theme previews", async () => {
  const [home, styles, script] = await Promise.all([
    readFile("site/index.html", "utf8"),
    readFile("site/styles.css", "utf8"),
    readFile("site/app.js", "utf8"),
  ]);
  assert.doesNotMatch(home, /<script[^>]+src=["']https?:/);
  assert.doesNotMatch(home, /<link[^>]+href=["']https?:/);
  assert.match(styles, /data-preview-theme="precision"/);
  assert.match(styles, /data-preview-theme="aurora"/);
  assert.match(styles, /data-preview-theme="command"/);
  assert.match(script, /data-preview-theme/);
});
```

- [ ] **Step 2: Run the site tests and confirm the expected failure**

Run: `node --test tests/site.test.js`

Expected: FAIL with `ENOENT` for `site/index.html`.

- [ ] **Step 3: Port the approved homepage into production HTML and CSS**

Use `/Users/nemoob/dev/workspace/codex/.superpowers/brainstorm/58957-1783928712/content/landing-page-concept.html` as the exact visual source. Split its embedded styles into `site/styles.css` and make these production changes:

1. Keep the ParamEase name and slider icon.
2. Keep the hero, popup preview, three proof points, three feature cards, theme preview, icon section and footer.
3. Replace the inactive Chrome/GitHub buttons with one working relative link: `<a class="button primary" href="install.html">安装 ParamEase</a>`.
4. Do not render a GitHub or Release external link until a real repository remote exists.
5. Add these exact metadata fields:

```html
<meta name="description" content="ParamEase 是一个本地运行的 Chrome URL 参数搜索与编辑工具。">
<meta property="og:title" content="ParamEase — Tune URL parameters without the mess.">
<meta property="og:description" content="搜索、编辑、新增和删除当前页面的 GET 参数。">
<meta property="og:image" content="assets/og-image.png">
<meta name="theme-color" content="#0b0d12">
```

6. Include `<script type="module" src="app.js"></script>` immediately before `</body>`.
7. Add a semantic footer with links to `install.html` and `privacy.html`.

Use the mockup's existing CSS values for the dark grid background, purple-to-mint gradient, card radii, popup preview and responsive breakpoint. Add these required production rules:

```css
[data-preview-theme="precision"] .product-preview { --preview-page: #f4f5f7; --preview-surface: #ffffff; --preview-text: #181a20; --preview-accent: #654feb; }
[data-preview-theme="aurora"] .product-preview { --preview-page: #0d1018; --preview-surface: #171724; --preview-text: #f4f3fb; --preview-accent: #8e75ff; }
[data-preview-theme="command"] .product-preview { --preview-page: #07100f; --preview-surface: #0c1715; --preview-text: #d7eee7; --preview-accent: #72f6cd; }
.theme-choice[aria-pressed="true"] { border-color: #8c7bff; box-shadow: inset 0 0 0 1px #8c7bff; }
@media (max-width: 900px) { .hero, .icon-section { grid-template-columns: 1fr; } .features { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior: auto !important; transition: none !important; animation: none !important; } }
```

- [ ] **Step 4: Add theme-preview behavior**

Create `site/app.js`:

```js
const choices = document.querySelectorAll("[data-theme-choice]");
const preview = document.querySelector("[data-preview-theme]");

for (const choice of choices) {
  choice.addEventListener("click", () => {
    const theme = choice.dataset.themeChoice;
    preview.dataset.previewTheme = theme;
    for (const item of choices) {
      item.setAttribute("aria-pressed", String(item === choice));
    }
  });
}
```

- [ ] **Step 5: Add installation and privacy pages**

Create `site/install.html` using the same navigation, footer, fonts and color tokens as the homepage. The page must include these numbered steps:

```html
<ol class="steps">
  <li>下载并解压 ParamEase Release 压缩包。</li>
  <li>在 Chrome 地址栏打开 <code>chrome://extensions</code>。</li>
  <li>打开右上角“开发者模式”。</li>
  <li>点击“加载已解压的扩展程序”，选择解压后的目录。</li>
  <li>将 ParamEase 固定到工具栏，打开任意 HTTP 或 HTTPS 页面开始使用。</li>
</ol>
```

Create `site/privacy.html` with these exact commitments:

```html
<ul>
  <li>ParamEase 不收集、保存、传输或出售访问 URL、参数名或参数值。</li>
  <li>URL 的解析、搜索、编辑和重建全部在浏览器本地完成。</li>
  <li>扩展不会发送网络请求，也不包含分析、广告或错误追踪服务。</li>
  <li>浏览器本地存储只保存用户选择的主题名称。</li>
  <li>卸载扩展会移除该主题设置。</li>
</ul>
```

- [ ] **Step 6: Add the site logo and generate the social image**

Create `site/assets/logo.svg` with the same SVG content as `extension/icons/icon-source.svg`.

Generate `site/assets/og-image.png` from the approved landing page after it is rendered in a browser at 1200 × 630. The captured frame must contain the ParamEase name, slogan, slider icon and product popup. Use the local browser screenshot capability, then verify the PNG dimensions with:

Run: `identify -format '%wx%h' site/assets/og-image.png`

Expected: `1200x630`.

- [ ] **Step 7: Expand the project check and run site verification**

Change `package.json` scripts to:

```json
{
  "test": "node --test",
  "check": "node --check extension/url-params.js && node --check extension/popup.js && node --check site/app.js && node --test"
}
```

Run: `node --test tests/site.test.js && npm run check`

Expected: Site contract tests, all previous tests and all syntax checks pass.

- [ ] **Step 8: Commit the promotional site**

```bash
git add site tests/site.test.js package.json
git commit -m "feat: add ParamEase promotional site"
```

---

### Task 5: GitHub Community Health and Project Documentation

**Files:**
- Create: `README.md`
- Create: `LICENSE`
- Create: `CONTRIBUTING.md`
- Create: `SECURITY.md`
- Create: `CODE_OF_CONDUCT.md`
- Create: `.github/ISSUE_TEMPLATE/bug.yml`
- Create: `.github/ISSUE_TEMPLATE/feature.yml`
- Create: `.github/pull_request_template.md`
- Create: `tests/community.test.js`

**Interfaces:**
- Consumes: Package scripts, site assets, extension permissions and installation flow.
- Produces: GitHub Community Profile files, contributor entry points and user documentation.

- [ ] **Step 1: Write the failing community-health test**

Create `tests/community.test.js`:

```js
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
});
```

- [ ] **Step 2: Run the community test and confirm the expected failure**

Run: `node --test tests/community.test.js`

Expected: FAIL because the root community files do not exist.

- [ ] **Step 3: Write README and legal/community files**

Create `README.md` with this exact section order:

```md
# ParamEase

![ParamEase product preview](site/assets/og-image.png)

Tune URL parameters without the mess.

ParamEase is a local-first Chrome extension for searching, editing, adding, and removing GET parameters on the current tab.

## Features
## Installation
## Usage
## Themes
## Permissions
## Privacy
## Development
## Testing
## Release
## Contributing
## Security
## License
```

Fill each section with concrete repository commands and product behavior. The Permissions section must state that `activeTab` grants temporary access only after the user opens ParamEase and `storage` saves only the selected theme. The Development section must use `node --version`, `npm run check`, and Chrome's “Load unpacked” flow; do not include `npm install`.

Create `LICENSE` with the standard MIT License text and this copyright line:

```text
Copyright (c) 2026 ParamEase contributors
```

Create `CONTRIBUTING.md` with: create a branch, make a focused change, run `npm run check`, manually smoke the extension when UI changes, open a pull request, and avoid new permissions/dependencies without an approved issue.

Create `SECURITY.md` with supported version `0.1.x`, instructions to use GitHub private vulnerability reporting when enabled, and a fallback instruction to contact the maintainer through the repository owner's GitHub profile. Explicitly ask reporters not to open public issues for unpatched vulnerabilities.

Create `CODE_OF_CONDUCT.md` using Contributor Covenant 2.1 verbatim, with enforcement handled by repository maintainers through the repository owner's GitHub profile.

- [ ] **Step 4: Add issue and pull request templates**

Create `.github/ISSUE_TEMPLATE/bug.yml` with required Chrome version, ParamEase version, affected URL shape with sensitive values removed, reproduction steps, expected behavior and screenshots.

Create `.github/ISSUE_TEMPLATE/feature.yml` with problem, proposed behavior, alternatives and permission/privacy impact.

Create `.github/pull_request_template.md`:

```md
## Summary

## Verification

- [ ] `npm run check`
- [ ] Chrome popup smoke test when extension files changed
- [ ] Desktop and mobile site check when site files changed

## Scope

- [ ] No new dependency
- [ ] No new extension permission
- [ ] No remote code, analytics, or network request
```

- [ ] **Step 5: Run community and full checks**

Run: `node --test tests/community.test.js && npm run check`

Expected: Community tests and all previous tests pass.

- [ ] **Step 6: Commit community documentation**

```bash
git add README.md LICENSE CONTRIBUTING.md SECURITY.md CODE_OF_CONDUCT.md .github tests/community.test.js
git commit -m "docs: add GitHub community standards"
```

---

### Task 6: CI, GitHub Pages and Tagged Releases

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/pages.yml`
- Create: `.github/workflows/release.yml`
- Create: `tests/workflows.test.js`

**Interfaces:**
- Consumes: `npm run check`, the `site/` directory and the `extension/` directory.
- Produces: Read-only CI, Pages deployment, and `v*` tag releases named `paramease-<tag>.zip`.

- [ ] **Step 1: Write the failing workflow security tests**

Create `tests/workflows.test.js`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("CI uses Node 24, read-only contents and the repository check", async () => {
  const workflow = await readFile(".github/workflows/ci.yml", "utf8");
  assert.match(workflow, /contents: read/);
  assert.match(workflow, /node-version: 24/);
  assert.match(workflow, /npm run check/);
  assert.doesNotMatch(workflow, /npm (ci|install)/);
  assert.doesNotMatch(workflow, /pull_request_target/);
});

test("Pages uploads only the site directory with minimum deploy permissions", async () => {
  const workflow = await readFile(".github/workflows/pages.yml", "utf8");
  assert.match(workflow, /path: site/);
  assert.match(workflow, /pages: write/);
  assert.match(workflow, /id-token: write/);
  assert.match(workflow, /environment:\s*\n\s*name: github-pages/);
});

test("release runs checks and zips only extension contents", async () => {
  const workflow = await readFile(".github/workflows/release.yml", "utf8");
  assert.match(workflow, /npm run check/);
  assert.match(workflow, /cd extension/);
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /contents: write/);
});
```

- [ ] **Step 2: Run workflow tests and confirm the expected failure**

Run: `node --test tests/workflows.test.js`

Expected: FAIL with `ENOENT` for `.github/workflows/ci.yml`.

- [ ] **Step 3: Add the CI workflow**

Create `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v6
        with:
          node-version: 24
          package-manager-cache: false
      - run: npm run check
```

- [ ] **Step 4: Add the GitHub Pages workflow**

Create `.github/workflows/pages.yml`:

```yaml
name: Deploy Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v4
        with:
          path: site

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Deploy
        id: deployment
        uses: actions/deploy-pages@v4
```

- [ ] **Step 5: Add the tagged release workflow**

Create `.github/workflows/release.yml`:

```yaml
name: Release Extension

on:
  push:
    tags: ["v*"]

permissions:
  contents: write

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v6
        with:
          node-version: 24
          package-manager-cache: false
      - run: npm run check
      - name: Package extension
        shell: bash
        run: |
          cd extension
          zip -r "../paramease-${GITHUB_REF_NAME}.zip" .
      - name: Create GitHub Release
        env:
          GH_TOKEN: ${{ github.token }}
        run: gh release create "$GITHUB_REF_NAME" "paramease-${GITHUB_REF_NAME}.zip" --generate-notes
```

- [ ] **Step 6: Run workflow and full checks**

Run: `node --test tests/workflows.test.js && npm run check`

Expected: Workflow security tests and all previous tests pass.

- [ ] **Step 7: Commit automation**

```bash
git add .github/workflows tests/workflows.test.js
git commit -m "ci: add checks pages and releases"
```

---

### Task 7: Browser Verification and Release Checklist

**Files:**
- Create: `docs/release-checklist.md`
- Modify if verification finds defects: only the smallest affected extension, site, test or documentation files.

**Interfaces:**
- Consumes: Complete extension, site, tests, workflows and documentation.
- Produces: A verified release candidate and a repeatable maintainer checklist.

- [ ] **Step 1: Run all automated checks from a clean repository state**

Run:

```bash
npm run check
git diff --check
git status --short
```

Expected: All tests pass, `git diff --check` is silent, and no unexpected files are present.

- [ ] **Step 2: Verify the static site over HTTP**

Run: `python3 -m http.server 4173 --directory site`

In another shell, run:

```bash
curl -fsS http://127.0.0.1:4173/ >/dev/null
curl -fsS http://127.0.0.1:4173/install.html >/dev/null
curl -fsS http://127.0.0.1:4173/privacy.html >/dev/null
```

Expected: All three requests exit 0.

Open `http://127.0.0.1:4173/` in a browser and verify:

- Desktop and mobile layouts do not overflow horizontally.
- Theme preview switches among Precision, Aurora and Command.
- Install and privacy links work.
- Keyboard focus is visible.
- Reduced-motion mode removes nonessential movement.

- [ ] **Step 3: Load and smoke-test the extension in Chrome**

Use `chrome://extensions`, enable Developer mode, choose “Load unpacked”, and select `/Users/nemoob/dev/workspace/codex/paramease/extension`.

Verify these exact cases:

1. `https://example.com/?title=%E4%B8%AD%E5%89%A7&tag=first&tag=last#part` renders decoded Chinese and both `tag` rows.
2. Searching `中剧` shows one row; searching `tag` shows two rows.
3. Editing the second `tag` changes only that row.
4. Deleting the first `tag` and clicking Undo restores it at the original index.
5. Adding `space=hello world` produces `space=hello+world` in the URL preview.
6. Copy Link writes the edited URL without navigating.
7. Apply and Refresh navigates the active tab and keeps `#part`.
8. Precision is the default; Aurora and Command persist after closing and reopening the popup.
9. Opening ParamEase on `chrome://extensions` shows the unsupported-page message and no editable rows.
10. No extension error appears in `chrome://extensions`.

- [ ] **Step 4: Build and inspect the release ZIP locally**

Run:

```bash
mkdir -p dist
rm -f dist/paramease-v0.1.0.zip
(cd extension && zip -qr ../dist/paramease-v0.1.0.zip .)
unzip -l dist/paramease-v0.1.0.zip
```

Expected: `manifest.json` is at the ZIP root; no `site/`, `tests/`, `.git/` or documentation files are present.

- [ ] **Step 5: Write the repeatable release checklist**

Create `docs/release-checklist.md`:

```md
# ParamEase Release Checklist

- [ ] Update the version in `package.json` and `extension/manifest.json`.
- [ ] Run `npm run check`.
- [ ] Load `extension/` unpacked in Chrome with no extension errors.
- [ ] Complete the URL parsing, editing, duplicate-key, theme and restricted-page smoke tests.
- [ ] Serve `site/` locally and verify desktop, mobile, install and privacy pages.
- [ ] Confirm the extension requests only `activeTab` and `storage`.
- [ ] Confirm the extension contains no remote code, analytics or network calls.
- [ ] Push `main` and confirm CI and Pages succeed.
- [ ] Create and push a `v*` tag.
- [ ] Download the GitHub Release ZIP and confirm `manifest.json` is at its root.
```

- [ ] **Step 6: Re-run verification after any fixes**

Run: `npm run check && git diff --check`

Expected: All checks pass with no whitespace errors.

- [ ] **Step 7: Commit the verified release checklist and any surgical fixes**

```bash
git add docs/release-checklist.md extension site tests README.md
git commit -m "chore: verify initial ParamEase release"
```

The commit must include only files actually changed during verification; omit unchanged pathspecs from `git add` if Git reports no matching changes.

---

## Final Acceptance

- `npm run check` passes on Node.js 20+ and CI Node.js 24.
- Chrome loads `extension/` without errors.
- GET parameters can be searched, edited, added, deleted, undone, copied and applied.
- Duplicate names, row order, empty values, encoded text and fragments are preserved correctly.
- Only `activeTab` and `storage` are declared.
- No background worker, content script, remote code, analytics or network request exists.
- All three themes work and persist; no dynamic badge is shown.
- The promotional site matches the approved visual direction and works on desktop and mobile.
- README, license, contributing, security, conduct, issue and PR templates are present.
- CI, Pages and tagged-release workflows use minimum permissions.
- The release ZIP contains only extension files with `manifest.json` at its root.
