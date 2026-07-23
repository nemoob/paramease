# ParamEase

![ParamEase product preview](site/assets/og-image.png)

Tune URL parameters without the mess.

ParamEase is a local-first Chrome extension for editing GET parameters, inspecting the current tab's Fetch/XHR requests, and formatting JSON documents opened directly in a tab.

[Website](https://paramease.nemoob.cn) · [GitHub](https://github.com/nemoob/paramease) · [Agent Skill](#agent-skill)

[中文使用说明](docs/usage.zh-CN.md) · [Installation guide](site/install.html) · [Privacy policy](site/privacy.html)

## Features

- Search decoded parameter names and values without changing their order, return to search with `Ctrl`/`Command` + `F`, clear it with `Escape`, then press Enter to edit matching values or Shift+Enter to edit their names with the current/total match position visible.
- Merge or replace parameters by pasting a complete URL or query string, then undo the latest batch import when needed.
- Edit, add, remove, or clear all parameters, with undo support that preserves duplicate names and their order.
- Restore unfinished parameter edits and unsubmitted add/import text for pages and request drafts after accidentally closing and reopening ParamEase in the same source tab.
- Copy the current decoded value from any individual parameter row.
- Temporarily disable parameters without deleting or reordering them.
- Highlight modified, added, and disabled rows, then Restore the original URL with undo.
- Convert Unix timestamps locally and fill recognized time parameters with the current time.
- Copy the edited URL or safely apply it with the button or `Ctrl`/`Command` + `Enter`, while preserving its path and fragment; Copy and Apply keep unfinished add/import input, and Apply stops if the page changed during editing.
- Open Request capture in a persistent side panel after entering a required URL keyword, storing only matching Fetch/XHR requests from the explicitly selected tab.
- Inspect decoded Query values and request bodies when Chrome provides them, then copy a URL directly from a result row or copy a sanitized cURL for bash/zsh.
- Explicitly enable a full-page JSON viewer for top-level JSON documents opened directly over HTTP or HTTPS.
- Search JSON keys and values, expand or collapse branches, copy formatted JSON, switch to the original source, or restore Chrome's original page.
- Leave a JSON page untouched when its original document structure has already been changed by the page or another viewer.
- Work entirely in the browser with no account, telemetry, or data sent by ParamEase.

## Installation

1. [Download ParamEase v0.5.0](https://github.com/nemoob/paramease/releases/latest/download/paramease-v0.5.0.zip) and extract it.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose the extracted directory containing `manifest.json`.
5. Pin ParamEase from Chrome's extensions menu for quick access.

For development, clone this repository and load the `extension/` directory instead.

## Agent Skill

```sh
npx skills add nemoob/paramease --skill install-paramease -g
```

The installed Skill downloads or checks out ParamEase, validates the manifest, and opens Chrome's extension manager. The final browser action remains with the user.

## Usage

Open an HTTP or HTTPS page and select ParamEase from the Chrome toolbar. Parameter search receives focus automatically, so you can type immediately to filter decoded names and values. Press `Ctrl`/`Command` + `F` to return to search from another control, `Escape` to clear the filter, Enter to edit matching values in order and wrap to the first, or Shift+Enter to do the same for matching names. After navigation starts, the count shows the current/total match position, such as `2/5`; changing or clearing the search resets it. Edit GET parameters, use **Import** to merge or replace parameters from a complete URL or query string, or use **Clear parameters** to remove the complete query with undo. Unfinished row edits and unsubmitted add/import text are restored with the relevant input area expanded if the popup closes and you reopen ParamEase on the same tab and page. Then use **Copy URL** or **Apply and refresh**. If the add or import area still contains unfinished input, either action keeps it, reopens the relevant area, and waits for you to finish or clear it. Unsupported pages such as `chrome://` URLs remain unchanged.

Select **Request capture** to open the side panel. If the parameter editor has unfinished work, ParamEase keeps its popup open until the latest session draft is saved; a save failure leaves the popup open with the complete edit and an error instead of closing it. Enter a URL keyword before starting capture, then explicitly press Start or Refresh and capture. Requests that do not match are not saved. Each result row lets you copy its URL directly. If site access has not already been granted, Chrome asks for optional HTTP/HTTPS access from this action. ParamEase records only matching Fetch/XHR request metadata and request bodies from the selected tab when Chrome makes them available; Request capture never reads Fetch/XHR response bodies. Records are limited to 200 per tab and kept only for the browser session.

When a captured request URL is sent to the parameter editor, unfinished edits are restored after reopening ParamEase in the same source tab. If the request draft has unfinished changes or add/import input, exiting asks for confirmation before discarding it; canceling keeps the complete draft. A confirmed exit returns to any unfinished edits for the active page. Request drafts remain copy-only and cannot navigate the page.

Open **Settings** and explicitly enable **JSON page formatting** to use the full-page viewer. Chrome asks for optional HTTP/HTTPS site access from that action, then ParamEase uses `scripting` to register its bundled isolated content script dynamically; there is no statically declared `content_scripts` entry. On subsequent top-level JSON documents opened directly in a tab, the viewer provides search, branch folding, formatted copy, Pretty/Raw switching, and **Restore original page**. It exits without changing the page if the document is not still Chrome's original plain JSON DOM, including when another viewer has already transformed it.

The JSON viewer reads only the directly opened document that is already displayed in the selected tab. Parsing and rendering happen locally in that page, and the JSON content is neither uploaded nor persisted by ParamEase. This is separate from Request capture: the capture feature still does not read Fetch/XHR response bodies.

## Themes

Choose Precision, Aurora, or Command from the popup. Precision is the default, and the selected theme is restored the next time ParamEase opens.

## Permissions

- `activeTab` grants temporary access to the current tab only after the user opens ParamEase. It does not provide persistent browsing access.
- `storage` saves the selected theme and JSON-viewer enabled setting in local storage, plus unfinished per-tab page and request-draft edits, bounded capture records, and one user-selected interface draft URL in `storage.session`.
- `sidePanel` keeps the Request capture workspace visible while you use the selected page.
- `webRequest` observes Fetch/XHR lifecycle metadata without changing page traffic or reading response bodies.
- `scripting` dynamically registers or unregisters the bundled full-page JSON viewer after the user changes its setting; the manifest has no static content scripts.
- Optional HTTP/HTTPS host access is requested only when the user explicitly starts Request capture or enables JSON page formatting, never during installation.

## Privacy

ParamEase processes URLs, captured request data, and directly opened JSON documents locally. It sends no data itself and includes no analytics, ads, accounts, or remote code. Captured sensitive headers and structured fields are masked before display and clipboard output, but captured business data can still be sensitive and should be handled carefully. The JSON viewer preserves document values and does not redact them; JSON is copied only after a user action, so review sensitive content before sharing it. A sanitized cURL intentionally omits credentials, targets bash/zsh syntax (not Windows `cmd.exe`), and is not guaranteed to reproduce an authenticated request. See [SECURITY.md](SECURITY.md) for reporting security issues.

## Development

Check that Node.js 20 or newer is available:

```sh
node --version
```

Run the repository checks:

```sh
npm run check
```

To run a development build, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `extension/`. Reload ParamEase from that page after changing extension files.

## Testing

Run syntax and automated contract tests with:

```sh
npm run check
```

For extension UI changes, also load `extension/` in Chrome and smoke-test parameter editing; Request capture keyword filtering, permission, tab isolation, pause, search, per-row URL copy, and redaction behavior; plus JSON viewer opt-in permission, supported-document detection, controls, restore, disable, and compatibility exit behavior.

## Release

Push a tag matching `v*` to run checks, package only the contents of `extension/`, and create a GitHub Release containing `paramease-<tag>.zip`. The static `site/` directory is deployed to Vercel.

## Contributing

Focused contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Security

Do not report unpatched vulnerabilities in a public issue. Follow [SECURITY.md](SECURITY.md) instead.

## License

ParamEase is available under the [MIT License](LICENSE).
