# ParamEase

![ParamEase product preview](site/assets/og-image.png)

Tune URL parameters without the mess.

ParamEase is a local-first Chrome extension for editing GET parameters and inspecting the current tab's Fetch/XHR requests.

[Website](https://paramease.nemoob.cn) · [GitHub](https://github.com/nemoob/paramease) · [Agent Skill](#agent-skill)

[中文使用说明](docs/usage.zh-CN.md) · [Installation guide](site/install.html) · [Privacy policy](site/privacy.html)

## Features

- Search decoded parameter names and values without changing their order.
- Merge or replace parameters by pasting a complete URL or query string.
- Edit, add, remove, and undo changes to individual parameters, including duplicate names.
- Copy the current decoded value from any individual parameter row.
- Temporarily disable parameters without deleting or reordering them.
- Highlight modified, added, and disabled rows, then Restore the original URL with undo.
- Convert Unix timestamps locally and fill recognized time parameters with the current time.
- Copy the edited URL or apply it to the current tab while preserving its path and fragment.
- Open Request capture in a persistent side panel after entering a required URL keyword, storing only matching Fetch/XHR requests from the explicitly selected tab.
- Inspect decoded Query values and request bodies when Chrome provides them, then copy a URL directly from a result row or copy a sanitized cURL for bash/zsh.
- Work entirely in the browser with no account, telemetry, or data sent by ParamEase.

## Installation

1. [Download ParamEase v0.4.1](https://github.com/nemoob/paramease/releases/latest/download/paramease-v0.4.1.zip) and extract it.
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

Open an HTTP or HTTPS page, select ParamEase from the Chrome toolbar, then search or edit its GET parameters. Use **Import** to merge or replace parameters from a complete URL or query string. Use **Copy URL** to copy the current result or **Apply and refresh** to navigate the active tab. Unsupported pages such as `chrome://` URLs remain unchanged.

Select **Request capture** to open the side panel. Enter a URL keyword before starting capture, then explicitly press Start or Refresh and capture. Requests that do not match are not saved. Each result row lets you copy its URL directly. On first use, Chrome asks for optional host access to HTTP and HTTPS sites. ParamEase records only matching Fetch/XHR request metadata and request bodies from the selected tab when Chrome makes them available; it never reads response bodies. Records are limited to 200 per tab and kept only for the browser session.

## Themes

Choose Precision, Aurora, or Command from the popup. Precision is the default, and the selected theme is restored the next time ParamEase opens.

## Permissions

- `activeTab` grants temporary access to the current tab only after the user opens ParamEase. It does not provide persistent browsing access.
- `storage` saves the selected theme in local storage, plus bounded capture records and one user-selected interface draft URL in `storage.session`.
- `sidePanel` keeps the Request capture workspace visible while you use the selected page.
- `webRequest` observes Fetch/XHR lifecycle metadata without changing page traffic or reading response bodies.
- Optional HTTP/HTTPS host access is requested only from the first explicit capture action, not during installation.

## Privacy

ParamEase processes URLs and captured request data locally. It sends no data itself and includes no analytics, ads, accounts, or remote code. Sensitive headers and structured fields are masked before display and clipboard output, but captured business data can still be sensitive and should be handled carefully. A sanitized cURL intentionally omits credentials, targets bash/zsh syntax (not Windows `cmd.exe`), and is not guaranteed to reproduce an authenticated request. See [SECURITY.md](SECURITY.md) for reporting security issues.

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

For extension UI changes, also load `extension/` in Chrome and smoke-test parameter editing plus Request capture keyword filtering, permission, tab isolation, pause, search, per-row URL copy, and redaction behavior.

## Release

Push a tag matching `v*` to run checks, package only the contents of `extension/`, and create a GitHub Release containing `paramease-<tag>.zip`. The static `site/` directory is deployed to Vercel.

## Contributing

Focused contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Security

Do not report unpatched vulnerabilities in a public issue. Follow [SECURITY.md](SECURITY.md) instead.

## License

ParamEase is available under the [MIT License](LICENSE).
