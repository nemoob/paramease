# ParamEase contributor instructions

Ponytail lite mode is enabled.

- Prefer the smallest correct change and native browser APIs.
- Do not add dependencies, build tools, background workers, content scripts, or permissions unless a reviewed requirement needs them.
- Keep URL logic pure and covered by `node:test`.
- Preserve duplicate query parameters and their order.
- Keep extension code free of remote scripts, styles, fonts, analytics, and network calls.
- Run `npm run check` before every commit.
