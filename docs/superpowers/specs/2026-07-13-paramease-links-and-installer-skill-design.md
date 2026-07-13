# ParamEase Links and Installer Skill Design

## Goal

Connect the public website and GitHub repository in both directions, and publish a portable Agent Skill that helps an agent install or update the ParamEase Chrome extension without bypassing browser security controls.

## Public links

- Treat `https://paramease.nemoob.cn` as the canonical website after DNS and HTTPS validation.
- Set the GitHub repository website field to the canonical website.
- Add GitHub links to the website navigation, hero actions, and footer.
- Add the website, GitHub repository, and Agent Skill installation command to `README.md`.

## Agent Skill

Create one portable skill at `skills/install-paramease/SKILL.md`. Do not add an installer dependency or an OS-specific script.

The skill triggers when a user asks an agent to install, set up, update, or reload ParamEase. It must:

1. Confirm that the user wants the browser extension installed or updated.
2. Prefer the latest tagged GitHub Release and fall back to cloning `nemoob/paramease` when no packaged release is available.
3. Prepare a stable local directory containing the unpacked `extension/` files.
4. Validate that `manifest.json` uses Manifest V3 and requests only `activeTab` and `storage`.
5. Open `chrome://extensions` and guide the user to enable Developer mode and select the unpacked directory.
6. Leave the final browser-extension installation or reload action to the user.

Agents install the skill with:

```sh
npx skills add nemoob/paramease --skill install-paramease -g
```

## Safety and failure handling

- Never modify Chrome enterprise policies, browser profiles, or extension databases.
- Never claim that an unpacked extension was installed until the browser shows it as loaded.
- Stop with a clear path and recovery step when Git, Node.js, network access, Chrome, or a tagged release is unavailable.
- Preserve an existing local checkout unless the user explicitly authorizes replacement.
- Keep the extension local-first; the new website links and Skill must not add runtime network requests to the extension.

## Verification

- Add a failing site test before adding GitHub links.
- Add a failing repository test before adding website and Skill installation links to `README.md`.
- Add a failing Skill contract test before creating `SKILL.md`.
- Run a baseline agent installation scenario without the Skill, then repeat it with the Skill and verify that the agent preserves the required user confirmation.
- Run `npm run check`, validate the Skill frontmatter, and confirm there are no local paths or secrets.
- Deploy the updated `site/` directory to Vercel, push `main` to GitHub, set the GitHub website field, and verify the public website and repository links.

## Out of scope

- Chrome Web Store publication
- Silent or policy-based extension installation
- Automatic domain registration
- Additional extension permissions, telemetry, accounts, or backend services
