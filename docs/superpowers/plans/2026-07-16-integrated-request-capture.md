# Integrated Request Capture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a permission-gated, current-tab-only Fetch/XHR capture side panel to ParamEase v0.4.0 without regressing the existing parameter editor.

**Architecture:** Keep the toolbar popup as the parameter editor and add a Manifest V3 service worker plus a persistent side panel for capture. Pure request normalization, redaction, limits, search, and cURL generation live in one dependency-free module; Chrome event wiring stays in the service worker. Captured records are keyed by tab ID, bounded, and stored only in `chrome.storage.session`.

**Tech Stack:** Chrome Extension Manifest V3, native `chrome.webRequest`, `chrome.sidePanel`, `chrome.permissions`, `chrome.storage.session`, HTML/CSS/ES modules, Node.js built-in test runner.

## Global Constraints

- Target release is exactly `v0.4.0`; manifest and package versions must remain equal.
- Minimum Chrome version is exactly `127`.
- Required permissions are exactly `activeTab`, `storage`, `sidePanel`, and `webRequest`.
- Host access remains optional and is exactly `http://*/*` plus `https://*/*`; request it only from an explicit capture button click.
- Observe only `xmlhttprequest` events belonging to tab IDs explicitly placed in capture state.
- Never use `debugger`, `tabs`, `scripting`, required `<all_urls>`, response bodies, remote code, analytics, accounts, or a backend.
- Keep at most 200 newest records per tab and at most 64 KiB of decoded request-body preview per record.
- Store capture records and interface drafts only in `chrome.storage.session`; never write them to `storage.local` or `storage.sync`.
- Redact sensitive headers and structured fields before records reach UI state or clipboard output.
- Generated cURL excludes authentication credentials and is not presented as guaranteed authenticated replay.
- Preserve the existing untracked `docs/how-i-built-paramease-with-ai.zh-CN.md`; never stage it unless separately requested.
- Add no runtime dependency, UI framework, build system, remote asset, or unrelated refactor.

## File Structure

- Create `extension/request-capture.js`: normalization, lifecycle merging, redaction, limits, search, and cURL output.
- Create `extension/background.js`: capture state, `webRequest` wiring, session persistence, tab isolation, messages, and port cleanup.
- Create `extension/sidepanel.html`, `sidepanel.css`, and `sidepanel.js`: semantic capture workspace, approved visual direction, and behavior.
- Create `tests/request-capture.test.js`, `background.test.js`, and `sidepanel.test.js`.
- Modify `extension/manifest.json`, `package.json`, and their contract tests for v0.4.0.
- Modify `extension/popup.html`, `popup.css`, `popup.js`, and popup tests for the capture entry and interface draft.
- Modify README, usage, store listing, privacy, release checklist, website, and documentation tests.

---

### Task 1: Pure request capture domain module

**Files:**
- Create: `extension/request-capture.js`
- Create: `tests/request-capture.test.js`

**Interfaces:**
- Consumes: raw `chrome.webRequest`-shaped detail objects.
- Produces:
  - `createRequestRecord(details): RequestRecord`
  - `mergeRequestEvent(record, eventName, details): RequestRecord`
  - `sanitizeHeaders(headers): Array<{name, value, redacted}>`
  - `decodeRequestBody(requestBody): {kind, text, truncated, unsafeRaw}`
  - `buildSanitizedCurl(record): {command, redacted, omittedRawBody}`
  - `matchesRequest(record, query): boolean`
  - `trimRequestRecords(records, maximum = 200): RequestRecord[]`
  - constants `MAX_BODY_BYTES = 65536` and `MAX_RECORDS = 200`

- [ ] **Step 1: Write the failing lifecycle tests**

Create `tests/request-capture.test.js`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_BODY_BYTES,
  buildSanitizedCurl,
  createRequestRecord,
  decodeRequestBody,
  matchesRequest,
  mergeRequestEvent,
  sanitizeHeaders,
  trimRequestRecords,
} from "../extension/request-capture.js";

test("creates and completes one request record", () => {
  const started = createRequestRecord({
    requestId: "r1", tabId: 7, method: "GET",
    url: "https://api.example.com/items?tag=first&tag=last&q=%E4%B8%AD%E5%89%A7",
    timeStamp: 1000,
  });
  const completed = mergeRequestEvent(started, "completed", {
    statusCode: 200, fromCache: false, timeStamp: 1086,
  });
  assert.equal(completed.statusCode, 200);
  assert.equal(completed.duration, 86);
  assert.deepEqual(completed.query, [["tag", "first"], ["tag", "last"], ["q", "中剧"]]);
});

test("merges headers and failed lifecycle state", () => {
  const started = createRequestRecord({
    requestId: "r2", tabId: 7, method: "POST",
    url: "https://api.example.com/search", timeStamp: 2000,
  });
  const headers = mergeRequestEvent(started, "headers", {
    requestHeaders: [{ name: "Content-Type", value: "application/json" }],
  });
  const failed = mergeRequestEvent(headers, "error", {
    error: "net::ERR_FAILED", timeStamp: 2040,
  });
  assert.equal(failed.requestHeaders[0].name, "Content-Type");
  assert.equal(failed.error, "net::ERR_FAILED");
  assert.equal(failed.duration, 40);
});
```

- [ ] **Step 2: Run the tests and verify the module is missing**

Run `node --test tests/request-capture.test.js`.

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `extension/request-capture.js`.

- [ ] **Step 3: Implement request creation and lifecycle merging**

Create `extension/request-capture.js` beginning with:

```js
export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_RECORDS = 200;

export function createRequestRecord(details) {
  const parsed = new URL(details.url);
  return {
    requestId: details.requestId,
    tabId: details.tabId,
    method: details.method,
    url: details.url,
    domain: parsed.host,
    path: `${parsed.pathname}${parsed.search}`,
    query: Array.from(parsed.searchParams.entries()),
    requestHeaders: [],
    requestBody: null,
    startedAt: details.timeStamp,
    completedAt: null,
    duration: null,
    statusCode: null,
    fromCache: false,
    error: "",
  };
}

export function mergeRequestEvent(record, eventName, details) {
  if (eventName === "headers") {
    return { ...record, requestHeaders: sanitizeHeaders(details.requestHeaders || []) };
  }
  if (eventName === "body") {
    return { ...record, requestBody: decodeRequestBody(details.requestBody) };
  }
  const completedAt = details.timeStamp ?? record.completedAt;
  const duration = completedAt === null ? null : Math.max(0, completedAt - record.startedAt);
  if (eventName === "completed") {
    return { ...record, completedAt, duration, statusCode: details.statusCode ?? null, fromCache: Boolean(details.fromCache) };
  }
  if (eventName === "error") {
    return { ...record, completedAt, duration, error: details.error || "请求失败" };
  }
  return record;
}
```

- [ ] **Step 4: Add failing redaction, body, cURL, search, and limit tests**

Append:

```js
test("redacts sensitive headers case-insensitively", () => {
  assert.deepEqual(sanitizeHeaders([
    { name: "Authorization", value: "Bearer secret" },
    { name: "Cookie", value: "sid=secret" },
    { name: "Content-Type", value: "application/json" },
  ]), [
    { name: "Authorization", value: "[已隐藏]", redacted: true },
    { name: "Cookie", value: "[已隐藏]", redacted: true },
    { name: "Content-Type", value: "application/json", redacted: false },
  ]);
});

test("redacts nested JSON and truncates large raw bodies", () => {
  const bytes = new TextEncoder().encode(JSON.stringify({
    keyword: "中剧", account: { password: "secret", token: "abc" },
  })).buffer;
  const json = decodeRequestBody({ raw: [{ bytes }] });
  assert.equal(json.kind, "json");
  assert.match(json.text, /"password": "\[已隐藏\]"/);
  assert.equal(json.unsafeRaw, false);
  const raw = decodeRequestBody({ raw: [{
    bytes: new TextEncoder().encode("x".repeat(MAX_BODY_BYTES + 32)).buffer,
  }] });
  assert.equal(raw.truncated, true);
  assert.equal(new TextEncoder().encode(raw.text).byteLength <= MAX_BODY_BYTES, true);
});

test("builds shell-safe cURL without protected headers", () => {
  const record = {
    ...createRequestRecord({ requestId: "r3", tabId: 7, method: "POST", url: "https://api.example.com/search?q=it's", timeStamp: 1 }),
    requestHeaders: sanitizeHeaders([
      { name: "Authorization", value: "Bearer secret" },
      { name: "Content-Type", value: "application/json" },
    ]),
    requestBody: { kind: "json", text: "{\"keyword\":\"中剧\"}", truncated: false, unsafeRaw: false },
  };
  const result = buildSanitizedCurl(record);
  assert.match(result.command, /^curl -X POST/);
  assert.match(result.command, /Content-Type: application\/json/);
  assert.doesNotMatch(result.command, /Bearer secret|Authorization/);
  assert.equal(result.redacted, true);
});

test("searches decoded values and keeps the newest records", () => {
  const record = createRequestRecord({ requestId: "r4", tabId: 7, method: "GET", url: "https://api.example.com/search?q=%E4%B8%AD%E5%89%A7", timeStamp: 1 });
  assert.equal(matchesRequest(record, "中剧"), true);
  const records = Array.from({ length: 205 }, (_, index) => ({ requestId: String(index) }));
  assert.deepEqual(trimRequestRecords(records).map(({ requestId }) => requestId), records.slice(-200).map(({ requestId }) => requestId));
});
```

- [ ] **Step 5: Implement the remaining pure helpers**

Use exact matching and quoting rules:

```js
const SENSITIVE_NAME = /(?:authorization|proxy-authorization|cookie|set-cookie|password|passwd|token|secret|session|api[-_]?key)/i;
function shellQuote(value) { return `'${String(value).replaceAll("'", `'"'"'`)}'`; }
```

Join `requestBody.raw[].bytes` in order, decode UTF-8, prefer `formData`, recursively redact parsed JSON/form values, mark unparseable text `unsafeRaw: true`, and return an empty-body object when unavailable. cURL must omit redacted headers and unsafe raw bodies. Search method, URL, decoded Query pairs, headers, and body text. `trimRequestRecords` returns the final bounded slice without mutating input.

- [ ] **Step 6: Run domain and regression tests**

Run:

```bash
node --test tests/request-capture.test.js
npm run check
```

Expected: all new tests PASS and the existing 63 tests remain PASS.

- [ ] **Step 7: Commit the pure module**

```bash
git add extension/request-capture.js tests/request-capture.test.js
git commit -m "feat: add request capture domain helpers"
```

---

### Task 2: Service worker capture state and Chrome event wiring

**Files:**
- Create: `extension/background.js`
- Create: `tests/background.test.js`
- Modify: `extension/manifest.json`
- Modify: `tests/manifest.test.js`
- Modify: `package.json`
- Modify: `tests/site.test.js`

**Interfaces:**
- Consumes: all Task 1 exports.
- Produces runtime messages `capture:get-state`, `capture:start`, `capture:pause`, `capture:clear`, and `capture:open-panel`; responses are `{ok, state?, error?}`. A `capture-panel` port subscribes by sending `{type: "capture:subscribe", tabId}` and receives `{type: "capture:state", state}`.

- [ ] **Step 1: Write the failing manifest contract**

Change `tests/manifest.test.js` to assert:

```js
assert.equal(manifest.version, "0.4.0");
assert.equal(packageJson.version, manifest.version);
assert.equal(manifest.minimum_chrome_version, "127");
assert.deepEqual(manifest.permissions, ["activeTab", "storage", "sidePanel", "webRequest"]);
assert.deepEqual(manifest.optional_host_permissions, ["http://*/*", "https://*/*"]);
assert.deepEqual(manifest.background, { service_worker: "background.js", type: "module" });
assert.deepEqual(manifest.side_panel, { default_path: "sidepanel.html" });
assert.equal(manifest.action.default_popup, "popup.html");
assert.equal("host_permissions" in manifest, false);
assert.equal("content_scripts" in manifest, false);
```

Require package syntax checks for `request-capture.js` and `background.js` in `tests/site.test.js`. Task 3 adds the `sidepanel.js` syntax check after that file exists.

- [ ] **Step 2: Verify the metadata tests fail**

Run `node --test tests/manifest.test.js tests/site.test.js`.

Expected: FAIL because the repository is still v0.3.0.

- [ ] **Step 3: Apply v0.4.0 manifest and package metadata**

Preserve icons and `action.default_popup`, then add:

```json
"minimum_chrome_version": "127",
"permissions": ["activeTab", "storage", "sidePanel", "webRequest"],
"optional_host_permissions": ["http://*/*", "https://*/*"],
"background": { "service_worker": "background.js", "type": "module" },
"side_panel": { "default_path": "sidepanel.html" }
```

Set both versions to `0.4.0` and set `package.json` check to:

```json
"check": "node --check extension/url-params.js && node --check extension/timestamp.js && node --check extension/request-capture.js && node --check extension/background.js && node --check extension/popup.js && node --check site/app.js && node --test"
```

- [ ] **Step 4: Write failing fake-Chrome service-worker tests**

Create `tests/background.test.js` with a reusable event:

```js
function createEvent() {
  const listeners = [];
  return {
    addListener(listener) { listeners.push(listener); },
    async emit(...args) { return Promise.all(listeners.map((listener) => listener(...args))); },
    listeners,
  };
}
```

The fake Chrome object exposes runtime message/connect, the four `webRequest` events, `tabs.onRemoved/reload`, `sidePanel.open`, and promise-based session storage. Tests must prove:

```js
test("captures only explicitly started tab ids", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await env.sendMessage({ type: "capture:start", tabId: 7 });
  await env.events.before.emit({ requestId: "kept", tabId: 7, type: "xmlhttprequest", method: "GET", url: "https://api.example.com/kept", timeStamp: 1 });
  await env.events.before.emit({ requestId: "ignored", tabId: 8, type: "xmlhttprequest", method: "GET", url: "https://api.example.com/ignored", timeStamp: 2 });
  const response = await env.sendMessage({ type: "capture:get-state", tabId: 7 });
  assert.deepEqual(response.state.records.map(({ requestId }) => requestId), ["kept"]);
});

test("pause retains, clear removes, and tab close deletes state", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await env.sendMessage({ type: "capture:start", tabId: 7 });
  await env.emitRequest({ requestId: "r1", tabId: 7 });
  assert.equal((await env.sendMessage({ type: "capture:pause", tabId: 7 })).state.records.length, 1);
  assert.equal((await env.sendMessage({ type: "capture:clear", tabId: 7 })).state.records.length, 0);
  await env.events.tabRemoved.emit(7);
  assert.equal(env.sessionRemovals.includes("capture:7"), true);
});

test("panel disconnect pauses its subscribed tab", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await env.sendMessage({ type: "capture:start", tabId: 7 });
  const port = env.connectPanel(7);
  await port.onDisconnect.emit();
  assert.equal((await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state.running, false);
});
```

- [ ] **Step 5: Implement `background.js`**

Use:

```js
import { createRequestRecord, mergeRequestEvent, trimRequestRecords } from "./request-capture.js";
const states = new Map();
const ports = new Map();
const storageKey = (tabId) => `capture:${tabId}`;
const emptyState = (tabId) => ({ tabId, running: false, startedAt: null, records: [] });
const REQUEST_FILTER = { urls: ["<all_urls>"], types: ["xmlhttprequest"] };
```

Register:

```js
chrome.webRequest.onBeforeRequest.addListener(handleBeforeRequest, REQUEST_FILTER, ["requestBody"]);
chrome.webRequest.onBeforeSendHeaders.addListener(handleBeforeSendHeaders, REQUEST_FILTER, ["requestHeaders", "extraHeaders"]);
chrome.webRequest.onCompleted.addListener(handleCompleted, REQUEST_FILTER);
chrome.webRequest.onErrorOccurred.addListener(handleError, REQUEST_FILTER);
```

Every handler returns unless `states.get(details.tabId)?.running === true`. Upsert by `requestId`, trim to 200, persist with `chrome.storage.session.set`, and broadcast to subscribed ports. Load a missing tab state from `capture:<tabId>` on the first message after service-worker restart. `capture:open-panel` calls `chrome.sidePanel.open({tabId})`; unknown messages return `undefined`.

- [ ] **Step 6: Run service-worker and full tests**

Run:

```bash
node --test tests/request-capture.test.js tests/background.test.js tests/manifest.test.js
npm run check
```

Expected: all tests PASS.

- [ ] **Step 7: Commit service-worker support**

```bash
git add extension/background.js extension/manifest.json package.json tests/background.test.js tests/manifest.test.js tests/site.test.js
git commit -m "feat: add tab-isolated request capture service"
```

---

### Task 3: Side-panel shell and visual contracts

**Files:**
- Create: `extension/sidepanel.html`
- Create: `extension/sidepanel.css`
- Create: `extension/sidepanel.js`
- Create: `tests/sidepanel.test.js`
- Modify: `tests/popup.test.js`
- Modify: `package.json`
- Modify: `tests/site.test.js`

**Interfaces:**
- Consumes: Task 2 runtime message and port protocol.
- Produces: stable element IDs used by Task 4 behavior tests.

- [ ] **Step 1: Write failing static contracts**

Create `tests/sidepanel.test.js`:

```js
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
```

Extend `tests/popup.test.js` to require `open-capture-button` with an accessible label in the popup.

- [ ] **Step 2: Run static contracts and verify failure**

Run `node --test tests/sidepanel.test.js tests/popup.test.js`.

Expected: FAIL because the side-panel files and popup capture button are missing.

- [ ] **Step 3: Create semantic side-panel HTML**

Create `extension/sidepanel.html`:

```html
<!doctype html>
<html lang="zh-CN" data-theme="precision">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>ParamEase 接口抓取</title>
    <link rel="stylesheet" href="sidepanel.css">
  </head>
  <body>
    <main class="panel" aria-labelledby="panel-title">
      <header class="panel-header">
        <div class="brand"><img src="icons/icon-32.png" width="28" height="28" alt=""><h1 id="panel-title">ParamEase</h1></div>
        <output id="capture-status" class="status-chip" aria-live="polite">未开始</output>
      </header>
      <nav class="workspace-nav" aria-label="ParamEase 工作区">
        <button id="open-parameter-tool" type="button">打开参数工具</button>
        <span aria-current="page">接口抓取</span>
      </nav>
      <section class="capture-toolbar" aria-label="抓取控制">
        <button id="start-capture" class="primary" type="button">开始抓取</button>
        <button id="refresh-capture" type="button">刷新并抓取</button>
        <button id="pause-capture" type="button" disabled>暂停</button>
        <button id="clear-capture" type="button" disabled>清空</button>
      </section>
      <section id="permission-state" class="permission-state" hidden aria-live="polite"></section>
      <section class="capture-content">
        <label class="visually-hidden" for="request-search">搜索接口、域名或参数</label>
        <div class="search-wrap"><input id="request-search" type="search" placeholder="搜索接口、域名或参数"><output id="request-count">0</output></div>
        <label for="status-filter">状态</label>
        <select id="status-filter"><option value="all">全部</option><option value="2xx">2xx</option><option value="4xx">4xx</option><option value="5xx">5xx</option><option value="failed">失败</option></select>
        <div id="request-list" class="request-list" aria-label="捕获到的接口"></div>
        <p id="empty-state" class="empty-state">点击“开始抓取”后操作页面。</p>
        <section id="request-detail" class="request-detail" hidden aria-label="请求详情">
          <div id="request-detail-content"></div>
          <div class="detail-actions">
            <button id="copy-request-url" type="button">复制 URL</button>
            <button id="copy-request-curl" type="button">复制 cURL</button>
            <button id="edit-request-params" class="primary" type="button">编辑参数</button>
          </div>
        </section>
      </section>
      <p id="notice" class="notice" role="status" aria-live="polite"></p>
    </main>
    <script type="module" src="sidepanel.js"></script>
  </body>
</html>
```

- [ ] **Step 4: Add approved responsive styles**

Create `extension/sidepanel.css`, copying the three theme variable values from `popup.css` and using:

```css
* { box-sizing: border-box; }
html, body { margin: 0; min-width: 320px; min-height: 100%; }
body { background: var(--page-bg); color: var(--ink); font: 15px/1.5 system-ui, sans-serif; }
.panel { min-height: 100%; display: grid; grid-template-rows: auto auto auto auto 1fr auto; }
.panel-header, .workspace-nav, .capture-toolbar, .search-wrap, .detail-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.panel-header { justify-content: space-between; padding: 18px; border-bottom: 1px solid var(--line); }
.capture-toolbar, .workspace-nav, .capture-content, .permission-state { padding: 12px 16px; }
.capture-content { min-height: 0; }
.request-list { display: grid; }
.request-row { width: 100%; padding: 12px 0; text-align: left; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: inherit; }
.request-row[aria-selected="true"] { background: var(--selected-bg); }
.request-detail { padding: 14px 0; border-top: 1px solid var(--line); }
.notice { min-height: 22px; margin: 0; padding: 8px 16px; }
@media (max-width: 380px) { .capture-toolbar > button { flex: 1 1 calc(50% - 10px); } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior: auto !important; transition-duration: 0.01ms !important; } }
```

Use WCAG-AA text colors already approved in `popup.css`; add no remote fonts, gradients, fixed viewport height, or second internal scroll region.

- [ ] **Step 5: Create the importable module shell**

Create `extension/sidepanel.js`:

```js
export const CAPTURE_ORIGINS = ["http://*/*", "https://*/*"];
export const SUPPORTED_PROTOCOLS = new Set(["http:", "https:"]);

export function captureElements(root = document) {
  return Object.fromEntries([
    ["openParameterTool", "open-parameter-tool"], ["captureStatus", "capture-status"],
    ["startCapture", "start-capture"], ["refreshCapture", "refresh-capture"],
    ["pauseCapture", "pause-capture"], ["clearCapture", "clear-capture"],
    ["permissionState", "permission-state"], ["requestSearch", "request-search"],
    ["statusFilter", "status-filter"],
    ["requestCount", "request-count"], ["requestList", "request-list"],
    ["emptyState", "empty-state"], ["requestDetail", "request-detail"],
    ["requestDetailContent", "request-detail-content"], ["copyRequestUrl", "copy-request-url"],
    ["copyRequestCurl", "copy-request-curl"], ["editRequestParams", "edit-request-params"],
    ["notice", "notice"],
  ].map(([name, id]) => [name, root.getElementById(id)]));
}
```

Add `node --check extension/sidepanel.js` to `package.json` immediately after the background syntax check, and add the matching assertion to `tests/site.test.js`.

- [ ] **Step 6: Run static and full checks**

Run:

```bash
node --test tests/sidepanel.test.js tests/popup.test.js
npm run check
```

Expected: static contracts PASS and the full suite remains green.

- [ ] **Step 7: Commit the shell**

```bash
git add extension/sidepanel.html extension/sidepanel.css extension/sidepanel.js tests/sidepanel.test.js tests/popup.test.js
git commit -m "feat: add request capture side panel shell"
```

---

### Task 4: Side-panel permission, rendering, copy, and draft handoff

**Files:**
- Modify: `extension/sidepanel.js`
- Modify: `tests/sidepanel.test.js`

**Interfaces:**
- Consumes: Task 1 `buildSanitizedCurl()` and `matchesRequest()`; Task 2 messages/port; Task 3 DOM IDs.
- Produces: `{interfaceDraft: {tabId, url}}` in session storage for Task 5.

- [ ] **Step 1: Add fake DOM and fake Chrome test support**

Follow the `FakeElement`/`FakeDocument` pattern from `tests/popup-behavior.test.js`. Record `permissionRequests`, `sentMessages`, `clipboardWrites`, `tabReloads`, `sessionWrites`, and `popupOpens`. Implement promise-based `permissions.contains/request`, `runtime.sendMessage/connect`, `storage.session.set`, `tabs.query/reload`, `action.openPopup`, and clipboard writing.

- [ ] **Step 2: Write failing permission and toolbar tests**

```js
test("start requests optional origins only from its click", async (t) => {
  const env = await loadSidePanel({ permissionGranted: false, requestGranted: true });
  t.after(env.restore);
  assert.deepEqual(env.permissionRequests, []);
  await env.elements["start-capture"].dispatch("click");
  assert.deepEqual(env.permissionRequests, [{ origins: ["http://*/*", "https://*/*"] }]);
  assert.deepEqual(env.sentMessages.at(-1), { type: "capture:start", tabId: 7 });
});

test("denied permission leaves capture stopped", async (t) => {
  const env = await loadSidePanel({ permissionGranted: false, requestGranted: false });
  t.after(env.restore);
  await env.elements["start-capture"].dispatch("click");
  assert.equal(env.elements["capture-status"].textContent, "未授权");
  assert.match(env.elements["permission-state"].textContent, /需要访问页面请求/);
  assert.equal(env.sentMessages.some(({ type }) => type === "capture:start"), false);
});

test("refresh capture clears, starts, then reloads the active tab", async (t) => {
  const env = await loadSidePanel({ permissionGranted: true });
  t.after(env.restore);
  await env.elements["refresh-capture"].dispatch("click");
  assert.deepEqual(env.sentMessages.slice(-2), [{ type: "capture:clear", tabId: 7 }, { type: "capture:start", tabId: 7 }]);
  assert.deepEqual(env.tabReloads, [7]);
});
```

- [ ] **Step 3: Implement initialization, permission, and toolbar behavior**

Use:

```js
async function ensureCapturePermission() {
  const permission = { origins: CAPTURE_ORIGINS };
  if (await chrome.permissions.contains(permission)) return true;
  return chrome.permissions.request(permission);
}
```

Query one active tab, reject unsupported protocols, connect `capture-panel`, subscribe with its tab ID, and request origins only inside Start/Refresh handlers. Refresh must await clear, start, then `chrome.tabs.reload(tabId)`. Pause is enabled only while running; Clear only when records exist.

- [ ] **Step 4: Write failing render, search, copy, and draft tests**

Deliver a port state with two records and assert two rows, count `2`, and hidden empty state. Select one row and assert full URL, duplicate Query values, status, duration, sanitized headers, and body. Then assert:

```js
elements["request-search"].value = "中剧";
await elements["request-search"].dispatch("input");
assert.equal(elements["request-count"].textContent, "1");
elements["request-search"].value = "";
elements["status-filter"].value = "failed";
await elements["status-filter"].dispatch("change");
assert.equal(elements["request-count"].textContent, "1");
await elements["copy-request-url"].dispatch("click");
assert.deepEqual(clipboardWrites, [selected.url]);
await elements["copy-request-curl"].dispatch("click");
assert.doesNotMatch(clipboardWrites.at(-1), /Authorization|Cookie|secret/);
await elements["edit-request-params"].dispatch("click");
assert.deepEqual(sessionWrites.at(-1), { interfaceDraft: { tabId: 7, url: selected.url } });
assert.equal(popupOpens.length, 1);
```

- [ ] **Step 5: Implement safe live rendering**

Use state `{tabId, capture, selectedRequestId, search, statusFilter}`. Render native request-row buttons with `aria-selected`, newest first, without mutating records. Keep selection/focus by request ID after updates. Use `textContent` or text nodes for all captured values. Filter with `matchesRequest()` plus `all`, `2xx`, `4xx`, `5xx`, and `failed` status groups. Copy cURL through `buildSanitizedCurl()` and announce redaction or omitted raw body. Store the interface draft before `chrome.action.openPopup()`; if popup opening fails, copy URL and show the fallback. “打开参数工具” opens the popup without clearing capture state.

- [ ] **Step 6: Run behavior and full checks**

Run:

```bash
node --test tests/sidepanel.test.js tests/background.test.js tests/request-capture.test.js
npm run check
```

Expected: all behavior and regression tests PASS.

- [ ] **Step 7: Commit side-panel behavior**

```bash
git add extension/sidepanel.js tests/sidepanel.test.js
git commit -m "feat: add request capture side panel behavior"
```

---

### Task 5: Popup entry and copy-only interface draft

**Files:**
- Modify: `extension/popup.html`
- Modify: `extension/popup.css`
- Modify: `extension/popup.js`
- Modify: `tests/popup.test.js`
- Modify: `tests/popup-behavior.test.js`

**Interfaces:**
- Consumes: Task 4 `chrome.storage.session.interfaceDraft` and Task 2 `capture:open-panel`.
- Produces: the unchanged current-page editor plus a transient copy-only draft mode.

- [ ] **Step 1: Extend popup test fakes first**

Add `open-capture-button`, `interface-draft-banner`, and `exit-interface-draft` to `ELEMENT_TAGS`. Extend `loadPopup()` with session state, `chrome.storage.session.get/remove`, `chrome.runtime.sendMessage`, and returned `sessionRemovals` and `sentMessages` arrays.

- [ ] **Step 2: Write failing integration tests**

```js
test("capture entry opens the side panel for the current tab", async (t) => {
  const env = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(env.restore);
  await env.elements["open-capture-button"].dispatch("click");
  assert.deepEqual(env.sentMessages.at(-1), { type: "capture:open-panel", tabId: 7 });
});

test("interface draft is copy-only and cannot navigate", async (t) => {
  const draftUrl = "https://api.example.com/search?q=%E4%B8%AD%E5%89%A7&page=1";
  const env = await loadPopup({
    tabs: [{ id: 7, url: "https://product.example.com/page" }],
    interfaceDraft: { tabId: 7, url: draftUrl },
  });
  t.after(env.restore);
  assert.equal(env.elements["url-input"].value, draftUrl);
  assert.equal(env.elements["apply-button"].disabled, true);
  assert.equal(env.elements["exit-interface-draft"].hidden, false);
  await env.elements["apply-button"].dispatch("click");
  assert.deepEqual(env.updates, []);
});

test("exiting draft restores the active page editor", async (t) => {
  const env = await loadPopup({
    tabs: [{ id: 7, url: "https://product.example.com/page?a=1" }],
    interfaceDraft: { tabId: 7, url: "https://api.example.com/search?q=1" },
  });
  t.after(env.restore);
  await env.elements["exit-interface-draft"].dispatch("click");
  assert.equal(env.elements["url-input"].value, "https://product.example.com/page?a=1");
  assert.equal(env.sessionRemovals.includes("interfaceDraft"), true);
});
```

- [ ] **Step 3: Add popup controls and draft banner**

Add before the timestamp action:

```html
<button id="open-capture-button" class="icon-button" type="button" aria-label="打开接口抓取侧边栏">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h7"></path><circle cx="18" cy="12" r="2"></circle></svg>
</button>
```

Add above `.content`:

```html
<aside id="interface-draft-banner" class="interface-draft-banner" hidden>
  <span>正在编辑接口草稿，仅支持复制，不会跳转当前页面。</span>
  <button id="exit-interface-draft" type="button">退出接口草稿</button>
</aside>
```

Style the banner with the existing compact notice pattern and no new scroll region.

- [ ] **Step 4: Implement capture entry and draft state**

Extend state with `interfaceDraft: false` and `pageUrl: ""`. Initialization loads theme, active supported tab URL, then matching `storage.session.interfaceDraft`; load the draft only when tab IDs match. In draft mode `markDirty()` and `applyCurrentUrl()` always keep Apply disabled, while editing/copying/restoring remain available. Exit removes the draft and reloads `pageUrl`. Capture entry sends `{type: "capture:open-panel", tabId}`, closes the popup after `{ok: true}`, and reports failures.

- [ ] **Step 5: Run popup and regression tests**

Run:

```bash
node --test tests/popup-behavior.test.js tests/popup.test.js
npm run check
```

Expected: draft tests PASS and all existing editor behavior stays green.

- [ ] **Step 6: Commit popup integration**

```bash
git add extension/popup.html extension/popup.css extension/popup.js tests/popup.test.js tests/popup-behavior.test.js
git commit -m "feat: connect request capture to parameter editor"
```

---

### Task 6: Public documentation, privacy, packaging, and release readiness

**Files:**
- Modify: `README.md`
- Modify: `docs/usage.zh-CN.md`
- Modify: `docs/chrome-web-store-listing.zh-CN.md`
- Modify: `docs/release-checklist.md`
- Modify: `site/index.html`
- Modify: `site/install.html`
- Modify: `site/privacy.html`
- Modify: `tests/community.test.js`
- Modify: `tests/site.test.js`

**Interfaces:**
- Consumes: completed v0.4.0 behavior and exact privacy boundary.
- Produces: accurate public copy and a verified installable archive.

- [ ] **Step 1: Write failing documentation contracts**

Require README phrases:

```js
for (const text of [
  "Request capture", "Fetch/XHR", "side panel", "optional host access",
  "session", "sanitized cURL", "response bodies", "paramease-v0.4.0.zip",
]) assert.match(readme, new RegExp(text, "i"));
```

Require website copy:

```js
assert.match(index, /接口抓取|Fetch\/XHR|侧边栏/);
assert.match(install, /paramease-v0\.4\.0\.zip|直接下载 v0\.4\.0/);
for (const text of ["可选网站访问权限", "当前标签页", "会话", "敏感", "不读取响应正文"]) {
  assert.match(privacy, new RegExp(text));
}
```

- [ ] **Step 2: Verify public-copy tests fail**

Run `node --test tests/community.test.js tests/site.test.js`.

Expected: FAIL on missing request-capture and v0.4.0 copy.

- [ ] **Step 3: Update documentation and website**

State exactly that capture starts only after explicit action; optional HTTP/HTTPS access is requested on first use; only the selected tab’s Fetch/XHR metadata and available request bodies are recorded; response bodies are never read; bounded records remain in `storage.session`; sensitive values are masked but captured business data still needs careful handling; sanitized cURL is not guaranteed authenticated replay; existing URL editing stays local-first when capture is unused. Update all v0.3.0 download URLs to v0.4.0 and preserve website/GitHub reciprocal links.

- [ ] **Step 4: Strengthen release archive contracts**

Assert the workflow’s existing `cd extension` zip behavior includes `background.js`, `request-capture.js`, `sidepanel.html`, `sidepanel.css`, and `sidepanel.js`. Do not modify the workflow if the existing command already satisfies the contract.

- [ ] **Step 5: Run complete automated verification**

Run:

```bash
npm run check
git diff --check
```

Expected: every syntax check and Node test PASS with no whitespace errors.

- [ ] **Step 6: Verify the unpacked extension manually**

Load `extension/` in Chrome and verify installation, unchanged parameter editor, side-panel opening, permission denial and approval, same/cross-origin capture, Start versus Refresh and Capture, pause on panel close, restored session records, search, selection, clear, copy, interface draft, tab isolation, and secret redaction.

- [ ] **Step 7: Build and inspect the archive**

Run:

```bash
rm -f dist/paramease-v0.4.0.zip
(cd extension && zip -qr ../dist/paramease-v0.4.0.zip . -x '*.DS_Store')
unzip -t dist/paramease-v0.4.0.zip
unzip -p dist/paramease-v0.4.0.zip manifest.json | rg '"version"|"permissions"|"optional_host_permissions"'
shasum -a 256 dist/paramease-v0.4.0.zip
```

Expected: no archive errors; manifest reports v0.4.0, four required permissions, and optional HTTP/HTTPS origins.

- [ ] **Step 8: Commit release readiness**

```bash
git add README.md docs/usage.zh-CN.md docs/chrome-web-store-listing.zh-CN.md docs/release-checklist.md site/index.html site/install.html site/privacy.html tests/community.test.js tests/site.test.js extension/manifest.json package.json
git commit -m "chore: prepare v0.4.0 release"
```

Do not stage `dist/`; the tag workflow uploads generated archives.

---

## Final Review Gate

- [ ] Review `git diff origin/main...HEAD` for scope, permissions, privacy, captured-value DOM safety, and unrelated files.
- [ ] Run `npm run check` again after review.
- [ ] Independently inspect the ZIP and packaged manifest.
- [ ] Perform a security review of redaction, shell quoting, permission timing, and tab isolation.
- [ ] Keep the feature branch local until the user explicitly asks to push, merge, release, or deploy.
