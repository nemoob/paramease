# ParamEase v0.4.1 Capture Filter and UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require a URL keyword before capture, store only matching Fetch/XHR requests, add one-click URL copy to every result, and modernize the side panel for v0.4.1.

**Architecture:** Keep filter enforcement in the background service worker and presentation validation in the side panel. Persist the trimmed filter alongside each tab capture state, reuse the existing sanitized record URL for copying, and reshape only the existing side-panel HTML/CSS/JS without new dependencies.

**Tech Stack:** Chrome Extension Manifest V3, native JavaScript modules, HTML/CSS, Node.js built-in test runner.

## Global Constraints

- Capture filter is one required plain-text URL substring, matched case-insensitively.
- Empty or whitespace-only filters must never start capture.
- Changing the capture filter clears records from the previous filter.
- Per-row URL copy uses the already sanitized `record.url`.
- No remote assets, new dependencies, response-body access, or permission expansion.
- Manifest and package versions must both be exactly `0.4.1`.

---

### Task 1: Background Filter Contract

**Files:**
- Modify: `tests/request-capture.test.js`
- Modify: `tests/background.test.js`
- Modify: `extension/request-capture.js`
- Modify: `extension/background.js`

**Interfaces:**
- Consumes: runtime messages `{ type: "capture:start", tabId, urlFilter }`.
- Produces: capture state `{ tabId, running, startedAt, urlFilter, omittedRecords, records }` and URL substring filtering in `mergeEvent`.

- [ ] **Step 1: Write failing tests**

Add pure-helper tests asserting whitespace normalization, case-insensitive literal matching, and blank-filter rejection. Add background tests asserting an empty filter returns `{ ok: false }`, `urlFilter: "  API/Orders  "` is stored as `"API/Orders"`, only URL matches are captured, starting with a different filter clears prior records, and a v0.4.0 state without `urlFilter` is stopped and cleared.

- [ ] **Step 2: Verify RED**

Run `node --test tests/request-capture.test.js tests/background.test.js`. Expected: the new filter tests fail because helpers are missing, start messages currently accept no filter, and every request is recorded.

- [ ] **Step 3: Implement the minimum contract**

Add `normalizeUrlFilter()` and `matchesUrlFilter()` pure helpers, change empty state to include `urlFilter: ""`, reject empty start messages, reset history only when the normalized filter changes, and normalize every stored tab state read during persistence. Guard `mergeEvent` with:

```js
if (!matchesUrlFilter(details.url, state.urlFilter)) return null;
```

- [ ] **Step 4: Verify GREEN**

Run `node --test tests/request-capture.test.js tests/background.test.js`. Expected: all filter and background tests pass.

- [ ] **Step 5: Commit**

```bash
git add extension/request-capture.js extension/background.js tests/request-capture.test.js tests/background.test.js
git commit -m "feat: require a capture URL filter"
```

### Task 2: Filter-First Side-Panel Behavior

**Files:**
- Modify: `tests/sidepanel.test.js`
- Modify: `extension/sidepanel.html`
- Modify: `extension/sidepanel.js`

**Interfaces:**
- Consumes: restored `capture.urlFilter` and user input from `#capture-filter`.
- Produces: start/refresh messages containing `urlFilter`, disabled controls for blank filters, and context-specific empty-state copy.

- [ ] **Step 1: Write failing tests**

Add `capture-filter` and `capture-filter-help` to the fake DOM. Assert blank input disables start/refresh and does not request permission; a trimmed input sends `{ type: "capture:start", tabId: 7, urlFilter: "/api/order" }`; running state restores and locks the field; and changing the field after pause changes the next message.

- [ ] **Step 2: Verify RED**

Run `node --test tests/sidepanel.test.js`. Expected: failures for missing elements and filter payload.

- [ ] **Step 3: Implement minimum behavior**

Add a labeled URL keyword input before the capture controls. Track `urlFilterDraft` in local state, synchronize it from background state when untouched or running, disable it while running, and validate before permission requests. Extend `sendCaptureMessage(type, payload)` and pass `{ urlFilter }` for start operations.

- [ ] **Step 4: Verify GREEN**

Run `node --test tests/sidepanel.test.js`. Expected: all interaction tests pass.

- [ ] **Step 5: Commit**

```bash
git add extension/sidepanel.html extension/sidepanel.js tests/sidepanel.test.js
git commit -m "feat: add filter-first capture controls"
```

### Task 3: One-Click Result URL Copy

**Files:**
- Modify: `tests/sidepanel.test.js`
- Modify: `extension/sidepanel.js`

**Interfaces:**
- Consumes: sanitized `record.url` and existing `copyText` helper.
- Produces: `.request-row-copy` buttons that copy without changing the selected request.

- [ ] **Step 1: Write failing test**

Render two records, select one, click the other row's copy button, and assert clipboard receives that row's URL while detail selection remains unchanged.

- [ ] **Step 2: Verify RED**

Run `node --test tests/sidepanel.test.js`. Expected: no `.request-row-copy` control exists.

- [ ] **Step 3: Implement accessible row actions**

Render each row as a container with a `.request-row-main` selection button and a `.request-row-copy` button whose accessible label includes the request path. Call `copyText(record.url, ...)` directly from the copy action.

- [ ] **Step 4: Verify GREEN**

Run `node --test tests/sidepanel.test.js`. Expected: copying and selection tests pass.

- [ ] **Step 5: Commit**

```bash
git add extension/sidepanel.js tests/sidepanel.test.js
git commit -m "feat: copy captured URLs from the request list"
```

### Task 4: Professional Side-Panel Visual Refresh

**Files:**
- Modify: `extension/sidepanel.html`
- Modify: `extension/sidepanel.css`
- Modify: `extension/sidepanel.js`
- Modify: `tests/sidepanel.test.js`

**Interfaces:**
- Consumes: existing IDs and new filter/row class names.
- Produces: responsive filter card, compact controls, result cards, method/status badges, structured detail card, and visible notices.

- [ ] **Step 1: Write failing structural tests**

Assert the HTML contains `.capture-setup`, `.capture-filter-field`, `.results-header`, and the CSS defines card surfaces, `.request-row-main`, `.request-row-copy`, method/status badges, a mobile breakpoint, focus-visible styles, and no remote assets or nested scroll areas. Assert request selection uses `aria-pressed` on the main button instead of invalid `aria-selected` on a generic container.

- [ ] **Step 2: Verify RED**

Run `node --test tests/sidepanel.test.js`. Expected: new structure/style assertions fail.

- [ ] **Step 3: Apply the visual system**

Move the parameter-tool action into the header, reorganize existing controls into setup and results cards, and render separate method/status badges. Use `aria-pressed` on `.request-row-main`, with `data-selected` on the container for styling. Use the existing theme variables plus card radius, small elevation, stronger label hierarchy, grid-based rows, and responsive stacking below 420px. Keep every interactive target at least 42px and preserve reduced-motion support.

- [ ] **Step 4: Verify GREEN**

Run `node --test tests/sidepanel.test.js`. Expected: behavior and static style tests pass.

- [ ] **Step 5: Commit**

```bash
git add extension/sidepanel.html extension/sidepanel.css extension/sidepanel.js tests/sidepanel.test.js
git commit -m "style: refine the request capture workspace"
```

### Task 5: v0.4.1 Documentation and Package

**Files:**
- Modify: `extension/manifest.json`
- Modify: `package.json`
- Modify: `README.md`
- Modify: `docs/usage.zh-CN.md`
- Modify: `docs/release-checklist.md`
- Modify: `site/install.html`
- Modify: related contract tests
- Create ignored artifact: `dist/paramease-v0.4.1.zip`

**Interfaces:**
- Consumes: completed and reviewed extension directory.
- Produces: consistent v0.4.1 metadata, user guidance, and installable ZIP.

- [ ] **Step 1: Write failing version and documentation assertions**

Update contract tests to require manifest/package `0.4.1`, the v0.4.1 filename, mandatory filter guidance, and per-row URL copy guidance.

- [ ] **Step 2: Verify RED**

Run `npm run check`. Expected: version/documentation assertions fail while behavior tests remain green.

- [ ] **Step 3: Update metadata and user copy**

Replace active v0.4.0 download/install references with v0.4.1 and explain the filter-first capture flow. Do not rewrite historical v0.4.0 design documents.

- [ ] **Step 4: Verify, review, and package**

Run:

```bash
npm run check
git diff --check
```

After independent review approves, zip only `extension/`, verify with `unzip -t`, inspect manifest version, and calculate SHA-256.

- [ ] **Step 5: Commit**

```bash
git add extension/manifest.json package.json README.md docs/usage.zh-CN.md docs/release-checklist.md site/install.html tests
git commit -m "chore: prepare v0.4.1 release"
```
