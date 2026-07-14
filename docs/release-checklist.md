# ParamEase Release Checklist

- [ ] Update the version in `package.json` and `extension/manifest.json`.
- [ ] Run `npm run check`.
- [ ] Load `extension/` unpacked in Chrome with no extension errors.
- [ ] Complete the URL parsing, editing, duplicate-key, theme and restricted-page smoke tests.
- [ ] Serve `site/` locally and verify desktop, mobile, install and privacy pages.
- [ ] Confirm the extension requests only `activeTab` and `storage`.
- [ ] Confirm the extension contains no remote code, analytics or network calls.
- [ ] Complete the Chrome Web Store listing, privacy fields and assets using `docs/chrome-web-store-listing.zh-CN.md`.
- [ ] Push `main` and confirm CI succeeds.
- [ ] Create and push a `v*` tag.
- [ ] Download the GitHub Release ZIP and confirm `manifest.json` is at its root.
