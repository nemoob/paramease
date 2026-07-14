# ParamEase Timestamp Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a fully local timestamp panel plus safe timestamp recognition and current-time filling for URL parameters.

**Architecture:** Keep timestamp parsing and formatting in a small pure `timestamp.js` module, while `popup.js` owns the panel lifecycle, clipboard feedback, and row mutations. Only recognized time-like keys get inline previews, preventing numeric IDs from being mistaken for timestamps.

**Tech Stack:** Manifest V3, native HTML/CSS/JavaScript, `Intl.DateTimeFormat`, Node.js `node:test`.

## Global Constraints

- Support 10-digit Unix seconds and 13-digit Unix milliseconds.
- Use browser-local time and expose the IANA timezone or UTC offset.
- Require both a time-like key and numeric timestamp shape for automatic row previews.
- Update current values once per second only while the panel is open and stop the timer on close.
- Keep all calculations local and add no permissions, network calls, dependencies, or persisted URL data.
- Preserve the existing `480 × 600px` list-only scrolling layout and all three themes.
- Preserve `docs/how-i-built-paramease-with-ai.zh-CN.md` as unrelated and untracked.

---

### Task 1: Pure timestamp parsing, detection, and formatting

**Files:**
- Create: `extension/timestamp.js`
- Create: `tests/timestamp.test.js`

**Interfaces:**
- Produces: `timestampPrecision(key, value)`, `parseTimestampInput(value)`, `currentTimestamps(now)`, `formatLocalDateTime(milliseconds)`, and `localTimeZone()`.

- [x] **Step 1: Write failing timestamp tests**

```js
import {
  currentTimestamps,
  formatLocalDateTime,
  localTimeZone,
  parseTimestampInput,
  timestampPrecision,
} from "../extension/timestamp.js";

test("recognizes time-like keys without treating numeric IDs as timestamps", () => {
  assert.equal(timestampPrecision("ts", "1720958400"), "seconds");
  assert.equal(timestampPrecision("request_time", "1720958400000"), "milliseconds");
  assert.equal(timestampPrecision("startTime", "1720958400"), "seconds");
  assert.equal(timestampPrecision("uid", "1720958400"), null);
  assert.equal(timestampPrecision("timestamp", "not-a-time"), null);
});

test("converts seconds, milliseconds, and ISO local input", () => {
  assert.equal(parseTimestampInput("1720958400"), 1720958400000);
  assert.equal(parseTimestampInput("1720958400000"), 1720958400000);
  assert.equal(Number.isFinite(parseTimestampInput("2026-07-14T12:00:00")), true);
  assert.equal(parseTimestampInput("invalid"), null);
});

test("generates current values from an injected clock", () => {
  assert.deepEqual(currentTimestamps(1720958400123), {
    seconds: "1720958400",
    milliseconds: "1720958400123",
  });
  assert.match(formatLocalDateTime(1720958400000), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.ok(localTimeZone());
});
```

- [x] **Step 2: Run timestamp tests and verify RED**

Run: `node --test tests/timestamp.test.js`

Expected: FAIL because `extension/timestamp.js` does not exist.

- [x] **Step 3: Implement the pure module**

Use strict regular expressions for precision, a case-insensitive time-like key expression covering `ts`, `timestamp`, `time`, `startTime`, `endTime`, and names ending in `Time`, `_time`, `Timestamp`, or `_timestamp`. Parse numeric input directly and nonnumeric input with `Date.parse`. Format with `Intl.DateTimeFormat("sv-SE", { year, month, day, hour, minute, second, hour12: false })` and normalize the separator to one space.

- [x] **Step 4: Run timestamp tests and verify GREEN**

Run: `node --test tests/timestamp.test.js`

Expected: all timestamp tests PASS.

- [x] **Step 5: Commit timestamp core**

```sh
git add extension/timestamp.js tests/timestamp.test.js docs/superpowers/plans/2026-07-14-timestamp-tools.md
git commit -m "feat: add local timestamp utilities"
```

### Task 2: Header timestamp panel

**Files:**
- Modify: `extension/popup.html`
- Modify: `extension/popup.js`
- Modify: `tests/popup-behavior.test.js`
- Modify: `tests/popup.test.js`

**Interfaces:**
- Consumes: all `timestamp.js` exports and existing `setStatus()` clipboard behavior.
- Produces: `timestamp-button`, `timestamp-panel`, current second/millisecond outputs, converter input/output, timezone label, and a timer active only while open.

- [ ] **Step 1: Add fake elements and failing behavior tests**

Add the panel IDs to `ELEMENT_TAGS`, then test opening, fixed current values by temporarily replacing `Date.now`, copying both precisions, converting valid input, rejecting invalid input, and closing the panel.

```js
await elements["timestamp-button"].dispatch("click");
assert.equal(elements["timestamp-panel"].hidden, false);
assert.equal(elements["timestamp-seconds"].value.length, 10);
assert.equal(elements["timestamp-milliseconds"].value.length, 13);
await elements["copy-timestamp-seconds"].dispatch("click");
assert.deepEqual(clipboardWrites, [elements["timestamp-seconds"].value]);

elements["timestamp-converter-input"].value = "1720958400000";
await elements["timestamp-convert-button"].dispatch("click");
assert.equal(elements["converted-seconds"].value, "1720958400");
assert.equal(elements["converted-milliseconds"].value, "1720958400000");
```

- [ ] **Step 2: Run popup tests and verify RED**

Run: `node --test tests/popup-behavior.test.js tests/popup.test.js`

Expected: FAIL because the panel and controls do not exist.

- [ ] **Step 3: Implement panel markup and lifecycle**

Add a clock SVG button beside share, an in-body panel with readonly current/conversion outputs and explicit copy buttons, converter input/button/error, and timezone output. In `popup.js`, keep `let timestampTimer = null`; opening calls `updateCurrentTime()` and `setInterval(updateCurrentTime, 1000)`, while closing always calls `clearInterval(timestampTimer)` and resets it to `null`. Opening the timestamp panel closes the theme panel and vice versa.

Clipboard failure focuses and selects the corresponding readonly output and sets `复制失败，请手动复制`.

- [ ] **Step 4: Add panel layout contracts and styles**

Test and implement `.timestamp-panel`, `.timestamp-grid`, `.timestamp-output`, converter error, theme colors, `[hidden]`, and fixed-shell behavior. The panel must reduce available list space rather than adding body scrolling.

- [ ] **Step 5: Run popup tests and commit**

Run: `node --test tests/popup-behavior.test.js tests/popup.test.js`

Expected: all popup tests PASS.

```sh
git add extension/popup.html extension/popup.js extension/popup.css tests/popup-behavior.test.js tests/popup.test.js docs/superpowers/plans/2026-07-14-timestamp-tools.md
git commit -m "feat: add timestamp converter panel"
```

### Task 3: Timestamp-aware rows and current-time fill

**Files:**
- Modify: `extension/popup.js`
- Modify: `extension/popup.css`
- Modify: `tests/popup-behavior.test.js`
- Modify: `tests/popup.test.js`

**Interfaces:**
- Consumes: `timestampPrecision()`, `parseTimestampInput()`, `formatLocalDateTime()`, `currentTimestamps()`.
- Produces: `.timestamp-preview` and `.fill-current-time` only for recognized rows.

- [ ] **Step 1: Write failing row behavior tests**

Test that `timestamp=1720958400` renders a readable preview and fill action, `uid=1720958400` does not, a seconds row receives 10 digits, a milliseconds row receives 13 digits, and editing to invalid text removes the preview.

```js
const timeRow = elements["params-list"].children[0];
const valueWrap = timeRow.children[2];
assert.match(valueWrap.textContent, /\d{4}-\d{2}-\d{2}/);
const fill = valueWrap.children.find(({ className }) => className === "fill-current-time");
await fill.dispatch("click");
assert.match(valueWrap.children[0].value, /^\d{10}$/);
```

- [ ] **Step 2: Run behavior tests and verify RED**

Run: `node --test tests/popup-behavior.test.js`

Expected: FAIL because recognized rows have no time preview or fill action.

- [ ] **Step 3: Implement timestamp row metadata**

In `createParamRow`, derive precision from the current key/value. For recognized rows append a preview containing formatted local time and a `使用当前时间` button. The button uses current seconds or milliseconds matching the current precision, assigns both `row.value` and the input value, refreshes encoded/time previews, calls `markDirty()`, and preserves focus. Key or value input changes refresh the row so recognition appears or disappears immediately.

- [ ] **Step 4: Add style contracts and verify GREEN**

Add `.timestamp-preview` and `.fill-current-time` styles that span the value grid, use text plus an action, wrap safely, and retain readable contrast in every theme.

Run: `node --test tests/popup-behavior.test.js tests/popup.test.js`

Expected: all popup tests PASS.

- [ ] **Step 5: Commit row timestamp support**

```sh
git add extension/popup.js extension/popup.css tests/popup-behavior.test.js tests/popup.test.js docs/superpowers/plans/2026-07-14-timestamp-tools.md
git commit -m "feat: add timestamp-aware parameter rows"
```

### Task 4: v0.3.0 documentation, metadata, package, and verification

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
- Rebuild ignored artifact: `dist/paramease-v0.3.0.zip`

**Interfaces:**
- Produces: consistent `0.3.0` metadata and local verified release candidate; publishing remains a separate approval.

- [ ] **Step 1: Write failing v0.3.0 contracts**

Update version and fixed download expectations to `0.3.0`; require README text for parameter disabling, restore, and local timestamp conversion.

- [ ] **Step 2: Run release contract tests and verify RED**

Run: `node --test tests/manifest.test.js tests/community.test.js tests/site.test.js`

Expected: FAIL because metadata and links remain `0.2.1`.

- [ ] **Step 3: Update metadata, website, and documentation**

Set package/manifest version to `0.3.0`, update download links, and document switches, explicit state chips, restore/undo, timestamp panel, recognized key rules, local timezone behavior, privacy boundary, and unchanged permissions.

- [ ] **Step 4: Run full verification and build the ZIP**

```sh
npm run check
git diff --check
rm -f dist/paramease-v0.3.0.zip
(cd extension && zip -qr ../dist/paramease-v0.3.0.zip . -x '*.DS_Store')
unzip -t dist/paramease-v0.3.0.zip
unzip -p dist/paramease-v0.3.0.zip manifest.json
shasum -a 256 dist/paramease-v0.3.0.zip
```

Expected: all tests PASS, archive integrity succeeds, manifest reports `0.3.0`, and permissions remain exactly `activeTab` and `storage`.

- [ ] **Step 5: Commit the verified release candidate**

```sh
git add package.json extension/manifest.json README.md docs/usage.zh-CN.md docs/chrome-web-store-listing.zh-CN.md site/install.html tests/manifest.test.js tests/community.test.js tests/site.test.js docs/superpowers/plans/2026-07-14-timestamp-tools.md
git commit -m "chore: prepare v0.3.0 release"
```
