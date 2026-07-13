# ParamEase Popup Share and List Height Design

## Goal

Make better use of the fixed popup height and add a header action that shares the ParamEase product homepage.

## Layout

- Keep the popup shell fixed at 440 × 600 pixels so the outer document never scrolls.
- Keep the parameter list as the only vertical scroll container.
- Hide the empty add-error and status placeholders so their unused height is returned to the parameter list.
- When an error or status message is present, show it normally and let the flexing parameter list shrink within the fixed shell.

## Share action

- Add an accessible `share-button` to the header action group.
- Share the canonical product URL: `https://paramease.nemoob.cn`.
- When `navigator.share` is available, call it with the ParamEase title, a short product description, and the canonical URL.
- If system sharing is unavailable or fails for a reason other than user cancellation, copy the canonical URL to the clipboard and show a success or error status.
- Treat an `AbortError` as user cancellation and do not show an error.
- Disable no existing controls and request no new extension permissions.

## Verification

- Add popup contract coverage for the share control and the reclaimed empty-message space.
- Add behavior coverage for system sharing, clipboard fallback, and cancellation.
- Run the full repository check and verify the fixed 440 × 600 layout has no outer scrolling while the action bar remains visible.
