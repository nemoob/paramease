import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("manifest uses MV3 and only the approved permissions", async () => {
  const [manifest, packageJson, storeListing] = await Promise.all([
    readFile(path.join(root, "extension/manifest.json"), "utf8").then(JSON.parse),
    readFile(path.join(root, "package.json"), "utf8").then(JSON.parse),
    readFile(path.join(root, "docs/chrome-web-store-listing.zh-CN.md"), "utf8"),
  ]);
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, "0.5.0");
  assert.equal(packageJson.version, manifest.version);
  assert.equal(manifest.minimum_chrome_version, "127");
  assert.deepEqual(manifest.permissions, ["activeTab", "storage", "sidePanel", "webRequest", "scripting"]);
  assert.deepEqual(manifest.optional_host_permissions, ["http://*/*", "https://*/*"]);
  assert.deepEqual(manifest.background, { service_worker: "background.js", type: "module" });
  assert.equal("side_panel" in manifest, false);
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.equal(
    manifest.description,
    "编辑 URL 查询参数、抓取当前标签页的 Fetch/XHR 请求，并美化直接打开的 JSON 页面。",
  );
  assert.ok(manifest.description.length <= 132);
  assert.match(storeListing, new RegExp(`> ${manifest.description.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.equal("host_permissions" in manifest, false);
  assert.equal("content_scripts" in manifest, false);
});

for (const size of [16, 32, 48, 128]) {
  test(`icon-${size}.png has the expected PNG dimensions`, async () => {
    const file = await readFile(path.join(root, `extension/icons/icon-${size}.png`));
    assert.equal(file.toString("ascii", 1, 4), "PNG");
    assert.equal(file.readUInt32BE(16), size);
    assert.equal(file.readUInt32BE(20), size);
  });
}
