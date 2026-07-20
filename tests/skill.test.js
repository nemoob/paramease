import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("installer skill is discoverable and preserves Chrome confirmation", async () => {
  const skill = await readFile("skills/install-paramease/SKILL.md", "utf8");
  assert.match(skill, /^---\nname: install-paramease\ndescription: Use when /);
  assert.match(skill, /https:\/\/github\.com\/nemoob\/paramease/);
  assert.match(skill, /latest tagged GitHub Release/);
  assert.match(skill, /release artifact[^.\n]*`manifest\.json`[^.\n]*root/i);
  assert.match(skill, /clone fallback[^.\n]*`extension\/manifest\.json`/i);
  assert.match(skill, /Manifest V3/);
  assert.match(skill, /activeTab/);
  assert.match(skill, /storage/);
  assert.match(skill, /sidePanel/);
  assert.match(skill, /webRequest/);
  assert.match(skill, /`host_permissions`[^.\n]*absent or empty/i);
  assert.match(skill, /`optional_permissions`[^.\n]*absent or empty/i);
  assert.match(skill, /`optional_host_permissions`[^.\n]*http:\/\/\*\/\*[^.\n]*https:\/\/\*\/\*/i);
  assert.match(skill, /`content_scripts`[^.\n]*absent or empty/i);
  assert.match(skill, /final.*user/i);
  assert.match(skill, /chrome:\/\/extensions/);
  assert.doesNotMatch(skill, /enterprise polic|extension database/i);
});
