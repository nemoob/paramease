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
