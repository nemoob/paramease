# ParamEase Parameter State and Timestamp Tools Design

**Status:** Approved direction, pending written-spec review

**Target:** ParamEase v0.3.0

**Visual choice:** B — explicit state labels

## Goal

Turn ParamEase into a safer URL-parameter debugging workflow by letting users temporarily disable parameters, understand every unsaved change, restore the original URL, and work with common timestamp parameters without leaving the extension.

All behavior remains local to the browser. The feature adds no permissions, network requests, analytics, accounts, or remote code.

## Scope

### Parameter enable and disable

- Every parameter row has an accessible on/off switch and starts enabled.
- Disabling a row keeps it in its original list position but excludes it from the URL preview, copied URL, and applied URL.
- Re-enabling the row restores it to the generated URL in the same relative order.
- Search continues to match disabled rows so a disabled parameter cannot become difficult to find.
- If every row is disabled, the generated URL has no query string and preserves the original path and fragment.
- Disabled state is temporary working state. It is not persisted after the popup closes and does not require the `storage` permission to hold URL data.

### Explicit change states

Rows use the approved B visual treatment:

- Unchanged: normal row with no state chip.
- Modified: purple-tinted row, `已修改` chip, and a compact original-value note.
- Added: purple-tinted row with an `已新增` chip.
- Disabled: gray row with struck-through key and value plus an `已禁用` chip.

`已禁用` takes visual precedence when a modified row is switched off. Re-enabling it reveals its previous modified or added state again.

The header shows a compact change count. The count includes modified, added, deleted, and disabled rows without double-counting one row that has multiple working-state changes.

Existing delete behavior remains available. A deleted row is removed from the list and can still be restored with the existing delete undo action.

### Restore original URL

- A `恢复原始` action appears in the footer and is disabled when there are no working changes.
- “Original” means the active tab URL captured when the popup opened.
- Selecting the action immediately restores the original rows, order, values, and enabled states.
- The status notice then offers one undo action that restores the complete pre-restore working snapshot.
- Only the latest restore snapshot needs to be retained. It remains in memory only while the popup is open.
- Applying the URL navigates the tab as it does today. The next popup open treats the newly loaded URL as the new original.

This immediate-restore-plus-undo behavior keeps the action fast while preventing accidental loss of unsaved edits.

## Timestamp Tool

### Header tool

A clock button in the popup header opens a compact local timestamp panel containing:

- Current local date and time.
- Current Unix timestamp in seconds, with a copy action.
- Current Unix timestamp in milliseconds, with a copy action.
- A converter that accepts either a 10-digit seconds timestamp, a 13-digit milliseconds timestamp, or a local date and time.
- Converted local date/time plus both seconds and milliseconds outputs.
- The detected local IANA timezone when available, such as `Asia/Shanghai`; otherwise a numeric UTC offset.

The current values update once per second only while the panel is open. Closing the panel stops the timer. Conversion and copying require no network request.

### Timestamp-aware parameter rows

ParamEase shows a readable time preview only when both conditions are true:

1. The value is exactly 10 numeric digits or 13 numeric digits.
2. The parameter name is time-like, including common forms such as `ts`, `timestamp`, `time`, `startTime`, `endTime`, `request_time`, or names ending in `Time`, `_time`, `Timestamp`, or `_timestamp`.

Requiring a time-like key prevents ordinary numeric identifiers such as `uid=1312654875` from being misidentified as timestamps.

For a recognized timestamp row:

- A compact decoded local-time preview appears beneath the value.
- A `使用当前时间` action replaces the value using the row's existing precision: seconds for 10 digits and milliseconds for 13 digits.
- Editing the value refreshes or removes the preview immediately.
- Invalid dates do not produce a preview and do not block ordinary parameter editing.

The general header converter remains available for values whose parameter names are not recognized.

## Data Flow

1. Opening the popup captures the active URL as the immutable baseline and creates editable row records.
2. Each row keeps its original identity and raw query text plus working key, value, enabled state, and origin state.
3. Rendering derives one display state for each row and the distinct changed-row count.
4. URL generation filters out disabled rows, then reuses the existing order-preserving encoding behavior for enabled rows.
5. Restore snapshots the complete working rows, returns to the baseline, and exposes one undo action.
6. Timestamp helpers parse, format, and generate values locally; they do not mutate a row until the user chooses a fill action.

## Error Handling

- Clipboard failures keep the relevant timestamp or parameter value selected and show the existing error notice pattern.
- Invalid converter input displays a local validation message and never changes the URL.
- Unsupported or out-of-range timestamp values remain ordinary parameter text.
- A failed active-tab read continues to lock URL editing and also disables restore and row timestamp fill actions.
- Theme or storage failures remain independent from parameter state and timestamp behavior.

## Accessibility and Layout

- Row controls use buttons with `role="switch"`, `aria-checked`, and parameter-specific accessible names.
- State is communicated by text chips as well as color and decoration.
- The timestamp panel and all copy/fill actions are keyboard reachable.
- Status and validation messages use the existing live region.
- The popup keeps its current outer dimensions and list-only scrolling. The timestamp panel opens within the body and does not add a second page scrollbar.
- Existing Precision, Aurora, and Command themes receive equivalent state colors with readable contrast.

## Testing

Automated tests cover:

- Disabled parameters being omitted while order, duplicate names, path, and fragment are preserved.
- Disable/re-enable, changed-row counting, modified/added/disabled precedence, and all-disabled URLs.
- Restore, undo restore, and interaction with the existing delete undo behavior.
- Timestamp seconds/milliseconds conversion with an injected fixed clock.
- Time-like key detection, false-positive protection for numeric IDs, fill-current behavior, and invalid inputs.
- Clipboard failure fallback, accessible switch attributes, theme contracts, and fixed popup scrolling.
- Manifest permissions remaining exactly `activeTab` and `storage`.

Manual Chrome verification covers keyboard use, visual states in all themes, long parameter lists, timer cleanup when closing the panel, copied URLs, and apply-and-refresh behavior.

## Out of Scope

- Server-synchronized or network-verified time.
- Selecting arbitrary world timezones or maintaining a timezone favorites list.
- Persistent URL history, disabled states, or parameter values.
- Accounts, cloud synchronization, telemetry, and team sharing.
- JSON, Base64, JWT, or nested-URL editors.
- Publishing v0.3.0 to GitHub or Vercel before implementation verification and explicit release approval.
