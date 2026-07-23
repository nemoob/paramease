---
name: install-paramease
description: Use when installing or updating the ParamEase Chrome extension from the public nemoob/paramease repository.
---

# Install ParamEase

## Overview

Install or update ParamEase from the canonical public repository at https://github.com/nemoob/paramease without altering Chrome internals. To install this Agent Skill, use `npx skills add nemoob/paramease --skill install-paramease -g`.

## Source selection

Prefer the latest tagged GitHub Release and its packaged extension artifact. Clone the public repository only when no packaged release exists. Do not substitute an untagged branch or third-party download for a tagged release.

## Preparation

Preserve existing files and checkouts. Extract a release into a stable, versioned directory, or clone into a new stable directory when the fallback is required. Never delete or overwrite an existing checkout. The release artifact contains `manifest.json` at its root; the clone fallback contains `extension/manifest.json`. Use the directory containing the located manifest as the unpacked extension directory.

## Validation

Read the located manifest before opening Chrome. Require Manifest V3 (`"manifest_version": 3`) and require the `permissions` array to contain exactly `activeTab`, `storage`, `sidePanel`, `webRequest`, and `scripting`, with no missing or extra permissions. Require `optional_host_permissions` to contain exactly `http://*/*` and `https://*/*`; these origins are requested only when the user explicitly starts capture or enables full-page JSON formatting. Reject other permission entry points: `host_permissions` must be absent or empty, `optional_permissions` must be absent or empty, and static `content_scripts` must be absent or empty. The JSON viewer is registered dynamically only after the user enables it. Stop and report any mismatch.

## Chrome handoff

Open `chrome://extensions/`, enable Developer mode, choose **Load unpacked**, and navigate to the unpacked extension directory containing the located manifest. The final Chrome load or reload action must be performed by the user. Stop before that action and ask the user to complete it; an install request or an authorized browser session does not waive this handoff.

## Verification and recovery

After the user confirms the handoff, verify that ParamEase appears in Chrome and is enabled. Report missing Git, network access, Chrome, a usable release or clone source, or a valid manifest directly. Do not claim installation when verification is unavailable or incomplete.

## Common mistakes

- Do not edit browser or operating-system policies.
- Do not edit Chrome profile files or internal state.
- Do not claim a silent installation or successful load before the user completes the Chrome action.
- Do not delete, replace, or reset an existing checkout.
