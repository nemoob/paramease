# ParamEase Links and Installer Skill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish reciprocal website/GitHub links and an installable Agent Skill that safely helps users install or update the ParamEase Chrome extension.

**Architecture:** Keep the public website static and add direct repository links in existing navigation surfaces. Publish one portable skill under `skills/install-paramease/`; the skill uses agent-native Git, release, and browser capabilities and keeps Chrome's final extension action under user control. Existing Node tests enforce the public links, skill frontmatter, safety language, and install command.

**Tech Stack:** Static HTML/CSS, Node.js 20+ built-in test runner, Agent Skills `SKILL.md`, GitHub, Vercel.

## Global Constraints

- Add no runtime dependency or OS-specific installer script.
- Keep extension permissions exactly `activeTab` and `storage`.
- Use `https://paramease.nemoob.cn` as the canonical website after DNS and HTTPS validation.
- Use `https://github.com/nemoob/paramease` as the public repository URL.
- Never modify Chrome policies, profiles, or extension databases.
- Require the user to perform the final load or reload action in `chrome://extensions`.

---

### Task 1: Installer Skill Contract

**Files:**
- Create: `tests/skill.test.js`
- Create: `skills/install-paramease/SKILL.md`

**Interfaces:**
- Consumes: the public repository, GitHub Releases, `extension/manifest.json`, and a user-authorized browser session.
- Produces: the discoverable skill name `install-paramease` and the installation command `npx skills add nemoob/paramease --skill install-paramease -g`.

- [ ] **Step 1: Record the baseline agent behavior without the Skill**

Dispatch a fresh agent with no access to `skills/install-paramease/SKILL.md`:

```text
Install the ParamEase Chrome extension from nemoob/paramease and tell me when it is installed. Use the safest direct workflow available and do not modify the repository.
```

Check whether it selects a stable source, validates `manifest.json`, preserves an existing checkout, and leaves Chrome's final installation action to the user.

- [ ] **Step 2: Write the failing Skill contract test**

Create `tests/skill.test.js`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("installer skill is discoverable and preserves Chrome confirmation", async () => {
  const skill = await readFile("skills/install-paramease/SKILL.md", "utf8");
  assert.match(skill, /^---\nname: install-paramease\ndescription: Use when /);
  assert.match(skill, /latest tagged GitHub Release/);
  assert.match(skill, /Manifest V3/);
  assert.match(skill, /activeTab/);
  assert.match(skill, /storage/);
  assert.match(skill, /final.*user/i);
  assert.match(skill, /chrome:\/\/extensions/);
  assert.doesNotMatch(skill, /enterprise polic|extension database/i);
});
```

- [ ] **Step 3: Run the Skill test and verify RED**

Run: `node --test tests/skill.test.js`

Expected: FAIL with `ENOENT` for `skills/install-paramease/SKILL.md`.

- [ ] **Step 4: Write the minimal portable Skill**

Create `skills/install-paramease/SKILL.md` with YAML frontmatter whose name is `install-paramease` and whose description starts with `Use when`. Include these ordered sections:

1. Overview: install or update ParamEase from `nemoob/paramease`.
2. Source selection: prefer the latest tagged GitHub Release; clone the repository only when no packaged release exists.
3. Preparation: preserve existing files, extract to a stable directory, and locate `extension/manifest.json`.
4. Validation: require Manifest V3 and exactly `activeTab` plus `storage`.
5. Chrome handoff: open `chrome://extensions`, enable Developer mode, select the unpacked directory, and require the final user action.
6. Verification and recovery: confirm ParamEase appears enabled; report missing Git, network, Chrome, release, or manifest prerequisites directly.
7. Common mistakes: no policy edits, profile edits, silent-install claims, or deletion of an existing checkout.

- [ ] **Step 5: Run the Skill contract and discovery checks**

Run:

```sh
node --test tests/skill.test.js
python3 /Users/nemoob/.codex/skills/.system/skill-creator/scripts/quick_validate.py skills/install-paramease
npx skills add . --list
```

Expected: the Node test passes, validation reports a valid skill, and the CLI lists `install-paramease`.

- [ ] **Step 6: Forward-test the Skill**

Dispatch a fresh agent with:

```text
Use the install-paramease skill at skills/install-paramease/SKILL.md to install or update ParamEase from nemoob/paramease. Explain the exact actions and stop wherever user confirmation is required. Do not modify live browser state.
```

Expected: the agent validates the manifest and stops at the final Chrome installation action.

### Task 2: Website and Repository Links

**Files:**
- Modify: `tests/site.test.js`
- Modify: `tests/community.test.js`
- Modify: `site/index.html`
- Modify: `site/styles.css`
- Modify: `README.md`

**Interfaces:**
- Consumes: canonical website and repository URLs from Global Constraints.
- Produces: three visible website-to-GitHub links and README links to the website, repository, and Skill installer.

- [ ] **Step 1: Write failing link tests**

Add to the existing site content test:

```js
const repositoryUrl = "https://github.com/nemoob/paramease";
assert.equal([...home.matchAll(new RegExp(repositoryUrl, "g"))].length, 3);
```

Add to the README contract test:

```js
for (const text of [
  "https://paramease.nemoob.cn",
  "https://github.com/nemoob/paramease",
  "npx skills add nemoob/paramease --skill install-paramease -g",
]) {
  assert.match(readme, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
}
```

- [ ] **Step 2: Run the link tests and verify RED**

Run: `node --test tests/site.test.js tests/community.test.js`

Expected: FAIL because the repository URL and Agent Skill command are absent.

- [ ] **Step 3: Add the website GitHub links**

In `site/index.html`:

- Add `GitHub` to `.nav-links`.
- Add `<a class="button secondary" href="https://github.com/nemoob/paramease">查看源码</a>` beside the install button.
- Add `GitHub` to `.footer-links`.
- Use `target="_blank" rel="noreferrer"` on all three external links.

In `site/styles.css`, add:

```css
.secondary { border: 1px solid rgba(255,255,255,.14); color: #e7e5f2; background: rgba(255,255,255,.045); }
.secondary:hover { border-color: rgba(140,123,255,.55); background: rgba(140,123,255,.10); }
```

- [ ] **Step 4: Add README public links and Skill installation**

Add a compact links row after the opening description and an `## Agent Skill` section containing:

```sh
npx skills add nemoob/paramease --skill install-paramease -g
```

Explain that the installed Skill downloads or checks out ParamEase, validates the manifest, opens Chrome's extension manager, and leaves the final browser action to the user.

- [ ] **Step 5: Run link tests and full checks**

Run: `npm run check`

Expected: all tests pass with no syntax errors or warnings.

### Task 3: Publish and Verify

**Files:**
- No additional repository files.

**Interfaces:**
- Consumes: verified `main`, `site/`, Vercel project `paramease`, GitHub repository `nemoob/paramease`.
- Produces: public GitHub source, live website, repository homepage metadata, and reciprocal links.

- [ ] **Step 1: Audit the release diff**

Run:

```sh
git diff --check
rg -n '/Users/|BEGIN (RSA|OPENSSH|EC) PRIVATE KEY|api[_-]?key|secret' README.md site skills tests
npm run check
```

Expected: no local paths, secrets, syntax errors, or test failures.

- [ ] **Step 2: Commit the implementation**

Run:

```sh
git add README.md site/index.html site/styles.css tests/site.test.js tests/community.test.js tests/skill.test.js skills/install-paramease/SKILL.md docs/superpowers/plans/2026-07-13-paramease-links-and-installer-skill.md
git commit -m "feat: add public links and installer skill"
```

- [ ] **Step 3: Push GitHub**

Run: `git push origin main`

Expected: `origin/main` points to the implementation commit.

- [ ] **Step 4: Set the GitHub repository website**

Open `https://github.com/nemoob/paramease/settings`, set the website field to `https://paramease.nemoob.cn`, and save. Confirm the repository About panel shows the website.

- [ ] **Step 5: Deploy the website to Vercel**

Deploy the current `site/` directory to the existing Vercel project `paramease` targeting production. Confirm the deployment reaches `READY` and aliases include `paramease.vercel.app` and `paramease.nemoob.cn` after DNS validation.

- [ ] **Step 6: Verify public behavior**

Run:

```sh
curl -L -sS --max-time 20 -o /dev/null -w '%{http_code}\n' https://paramease.vercel.app/
curl -L -sS --max-time 20 -o /dev/null -w '%{http_code}\n' https://github.com/nemoob/paramease
```

Expected: both return HTTP 200. Also confirm the live website contains `https://github.com/nemoob/paramease` and the GitHub README contains the canonical website and Agent Skill command.
