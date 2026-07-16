# ParamEase Integrated Request Capture Design

**Date:** 2026-07-16  
**Target release:** v0.4.0  
**Status:** Proposed for user review

## Summary

ParamEase v0.4.0 adds an integrated request-capture workspace for product managers who need to answer a simple question: “What APIs did this page call while I used it?”

The existing URL-parameter popup remains the default toolbar experience. A new header action opens a persistent Chrome side panel that records Fetch/XHR requests from the explicitly selected tab. The side panel supports start, refresh-and-capture, pause, clear, search, request details, copying the URL, and copying a sanitized cURL command.

This is the accurate capture variant approved by the user. It requests broad HTTP/HTTPS host access only when the user starts capture for the first time. It never captures tabs that the user did not explicitly start, never stores records in `storage.local`, and never reads response bodies.

## Goals

- Let a non-developer discover which business APIs a page calls without opening DevTools.
- Capture cross-origin Fetch/XHR requests from one explicitly selected tab.
- Show method, URL, domain, status, timing, Query parameters, request headers, and request body when Chrome exposes them.
- Provide a searchable, readable list rather than a raw HAR table.
- Copy a request URL or a sanitized cURL command.
- Send a selected request URL into the existing ParamEase editor as a transient copy-only draft.
- Keep capture data local, session-only, bounded, and isolated by tab.
- Preserve the current parameter-editor workflow when the capture feature is unused.

## Non-goals

- Response-body capture or JSON response inspection.
- Request replay, modification, blocking, mocking, or throttling.
- WebSocket frame inspection.
- Images, scripts, stylesheets, fonts, media, or other static assets.
- HAR import/export.
- Persistent request history, cloud sync, analytics, accounts, or a backend.
- Capturing every open tab or automatically starting on browser launch.
- Producing an authentication-complete cURL containing cookies, authorization tokens, or secrets.

## Product Boundary

ParamEase remains one extension with two focused surfaces:

1. **Toolbar popup — Parameter tool.** This remains the default surface and keeps its current URL editing workflow.
2. **Side panel — Request capture.** This stays open while the user interacts with the page and owns all capture controls and results.

The popup adds one “接口抓取” icon button. Clicking it opens the side panel for the current tab. The side panel includes an “打开参数工具” shortcut; it opens the existing popup rather than duplicating the full parameter editor inside the side panel.

The visual mockup is directional rather than a promise to embed two complete editors in one document. Keeping one editor implementation avoids two diverging parameter workflows.

## User Flow

### Opening request capture

1. The user opens an HTTP or HTTPS page.
2. The user opens ParamEase and selects “接口抓取”.
3. ParamEase opens its side panel for the active tab.
4. Unsupported pages such as `chrome://`, extension pages, and local browser settings show a disabled state and no permission prompt.

### First capture permission

1. The user presses “开始抓取” or “刷新并抓取”.
2. If HTTP/HTTPS host access has not been granted, ParamEase explains that accurate cross-origin capture needs access to page requests.
3. The permission request occurs only from this explicit user gesture.
4. If the user denies access, capture does not start and the panel shows a recovery action. Existing parameter features continue to work.

### Capture controls

- **开始抓取:** start recording subsequent Fetch/XHR requests without reloading or clearing existing results.
- **刷新并抓取:** clear the current tab’s results, start recording, then reload that tab to capture initialization requests.
- **暂停:** stop accepting new events while retaining captured records for inspection.
- **清空:** remove all records for the current tab after confirmation only when records exist.

Closing the side panel pauses capture through the panel connection closing. Reopening it restores the current browser-session records. Closing the tab removes that tab’s records. Closing Chrome clears all records because only session storage is used.

### Request list

The default list contains only `xmlhttprequest` resource events, which covers browser Fetch/XHR traffic. Each row shows:

- method;
- status code or error state;
- path;
- domain;
- elapsed time;
- a short Query or request-body summary when available.

The list is ordered newest first. Search matches the decoded URL, domain, method, Query values, and visible body preview. Filters include Fetch/XHR and status groups only; static-asset filters are not added because those assets are outside the product goal.

### Request details

Selecting a row shows:

- full URL;
- method and status;
- start time and duration;
- decoded Query parameters in original order;
- sanitized request headers;
- sanitized JSON, form, or text request-body preview;
- “复制 URL”, “复制 cURL”, and “编辑参数” actions.

“编辑参数” stores the selected request URL as a transient draft in `chrome.storage.session`, then opens the existing popup. The popup labels the draft as an interface URL, enables editing and copying, disables “应用并刷新”, and provides “退出接口草稿” to return to the current page URL. This prevents accidental navigation of the product page to an API endpoint.

## Permissions

The manifest adds:

```json
{
  "minimum_chrome_version": "127",
  "permissions": ["activeTab", "storage", "sidePanel", "webRequest"],
  "optional_host_permissions": ["http://*/*", "https://*/*"],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "side_panel": {
    "default_path": "sidepanel.html"
  }
}
```

Reasons:

- `activeTab` continues to identify and update only the user-selected tab.
- `storage` keeps the theme and uses `chrome.storage.session` for transient request state.
- `sidePanel` provides a UI that remains visible while the page is used.
- `webRequest` observes request lifecycle events without modifying traffic.
- Optional HTTP/HTTPS host access is required for accurate cross-origin observation and is not requested during installation.
- Chrome 127 is the minimum because the side panel’s “打开参数工具” flow uses the generally available `chrome.action.openPopup()` API.

No `debugger`, `tabs`, `scripting`, `<all_urls>` required host permission, remote-code permission, or response-body capability is added.

## Architecture

### `background.js`

The Manifest V3 service worker owns capture state and Chrome event listeners.

- Maintains a set of explicitly capturing tab IDs.
- Registers `webRequest` observation listeners once and immediately ignores every event whose `tabId` is not active in capture state.
- Combines lifecycle events by `requestId`.
- Persists bounded snapshots to `chrome.storage.session` so service-worker suspension does not lose the visible list.
- Broadcasts small state-change messages to the side panel.
- Pauses a tab when its side-panel port disconnects.
- Removes a tab’s state when the tab closes.

### `request-capture.js`

A dependency-free pure module handles:

- request-event normalization;
- lifecycle-event merging;
- Query decoding without changing order or duplicate names;
- request-body decoding;
- sensitive-data redaction;
- body and record size limits;
- sanitized cURL generation;
- search matching.

Keeping these operations outside Chrome event handlers makes them deterministic and unit-testable.

### `sidepanel.html`, `sidepanel.css`, and `sidepanel.js`

The side panel renders the approved visual direction and communicates with the service worker through a long-lived runtime port.

- One capture toolbar.
- One search/filter row.
- One request list.
- One selected-request detail region.
- Empty, permission-denied, paused, disconnected, and unsupported-page states.

It uses local assets only and shares ParamEase theme variables. Common color and control tokens may be extracted from `popup.css` into one small shared stylesheet when doing so removes duplication; no UI framework or build dependency is introduced.

### Existing popup changes

The current editor remains intact except for:

- the “接口抓取” header action;
- opening the side panel for the current tab;
- consuming an optional interface-draft URL from session storage;
- copy-only draft labeling and exit behavior.

The existing URL parsing and parameter-row logic remains the source of truth for draft editing.

## Data Model and Limits

Capture state is keyed by tab ID:

```text
tabId
  running
  startedAt
  records[]
    requestId
    method
    url
    requestHeaders
    requestBody
    startedAt
    completedAt
    statusCode
    error
```

Limits:

- maximum 200 records per tab;
- maximum 64 KiB decoded request-body preview per record;
- newest records retained when the limit is reached;
- no response-body storage;
- no request data in `storage.local` or `storage.sync`;
- no data sent over the network by ParamEase.

The side panel shows a visible notice when an older record or oversized body was truncated.

## Sensitive-data Handling

Request inspection can expose account and business data. ParamEase therefore applies the following rules before state reaches the UI:

- Header names matching `authorization`, `proxy-authorization`, `cookie`, `set-cookie`, `token`, `secret`, or `api-key` are replaced with `[已隐藏]`.
- Structured JSON and form fields whose keys match `password`, `passwd`, `authorization`, `cookie`, `token`, `secret`, `session`, or `apiKey` are replaced with `[已隐藏]` recursively.
- Raw bodies that cannot be parsed are truncated and labeled as unsanitized text; the cURL action excludes that raw body unless the user explicitly confirms copying it.
- Sanitized cURL never contains cookies or authorization credentials.
- Clipboard actions always show a success notice stating whether sensitive fields were removed.

These rules reduce accidental disclosure but do not claim perfect secret detection. The UI and privacy documentation state that captured requests may contain sensitive business data and should not be shared blindly.

## cURL Output

The generated command includes:

- request method;
- shell-quoted URL;
- safe headers such as `Accept` and `Content-Type`;
- sanitized request body when available.

It excludes browser-generated transport headers, cookies, authorization credentials, and response headers. The command is intended for request inspection and handoff, not guaranteed authenticated replay.

## Error Handling

- **Permission denied:** remain stopped, explain the missing permission, and offer “重新授权”.
- **Unsupported page:** disable capture actions without prompting.
- **Side panel disconnected:** pause new capture and keep session records.
- **Service worker restarted:** restore bounded session state and reconnect listeners.
- **Request failed:** keep the row with an explicit failed state and error text.
- **Body unavailable:** show “浏览器未提供请求体” rather than an empty value.
- **Oversized body or list:** retain the bounded preview and show a truncation notice.
- **Popup opening unavailable:** keep the selected URL in the clipboard and explain how to open the parameter tool manually.
- **Clipboard failure:** select the value when possible and show a manual-copy fallback.

## Accessibility

- All capture controls use native buttons and labeled fields.
- Capture status is announced through an `aria-live` region.
- Request rows are keyboard selectable and retain focus after live updates.
- Method, status, and capture state use text labels in addition to color.
- The side panel supports widths from 320 px without horizontal scrolling.
- Motion follows the existing reduced-motion rule.

## Testing

### Automated tests

- Manifest contains only the reviewed permissions and keeps host permissions optional.
- Capture ignores all tabs except explicitly active tab IDs.
- Lifecycle events merge correctly when completion events arrive out of order or without optional fields.
- Fetch/XHR records preserve duplicate Query keys and decoded values.
- Sensitive headers and structured body fields are redacted.
- Raw and structured bodies respect the 64 KiB limit.
- Record eviction keeps the newest 200 entries.
- Sanitized cURL quotes shell content safely and never includes protected headers.
- Start, refresh-and-capture, pause, clear, permission denial, disconnect, and reconnection states behave correctly.
- Interface drafts open in copy-only mode and cannot navigate the active tab.
- Existing parameter editing, timestamp, theme, and import tests remain green.
- Side-panel markup contains no remote scripts, fonts, styles, or assets.

### Manual Chrome verification

- First-use permission approval and denial.
- Same-origin and cross-origin Fetch/XHR capture on a controlled test page.
- Start without refresh versus refresh-and-capture.
- Page interaction while the panel remains open.
- Pause on panel close and restore on reopen.
- Request failure and request-body truncation.
- Copy URL, sanitized cURL, and interface-draft editing.
- Tab isolation with two sites capturing independently.
- Packaged-extension installation and permission messaging.

## Documentation and Release

v0.4.0 updates:

- README feature and permission explanations;
- Chinese usage guide;
- privacy policy and Chrome Web Store disclosure;
- release checklist;
- website feature and installation copy;
- manifest and package version;
- tagged GitHub Release archive.

The website must not claim response inspection, request replay, or credential-complete cURL support.

## Acceptance Criteria

- A product manager can start capture without opening DevTools.
- Only the selected tab contributes records.
- Cross-origin Fetch/XHR requests appear with method, URL, status, timing, Query, and available request body.
- The side panel stays usable while the user operates the page.
- The user can search, pause, clear, copy the URL, copy sanitized cURL, and send a request URL to the parameter editor.
- Denied permissions leave all existing ParamEase features working.
- Captured data is session-only, bounded, redacted, and never transmitted by ParamEase.
- Response bodies are never requested or stored.
- Existing automated tests and the new capture suite pass before packaging.
