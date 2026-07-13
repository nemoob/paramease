import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("site pages contain the required product, install and privacy content", async () => {
  const [home, install, privacy] = await Promise.all([
    readFile("site/index.html", "utf8"),
    readFile("site/install.html", "utf8"),
    readFile("site/privacy.html", "utf8"),
  ]);
  assert.match(home, /ParamEase/);
  assert.match(home, /自动解码/);
  assert.match(home, /即时搜索/);
  assert.match(home, /一键应用/);
  assert.match(home, /本地运行/);
  assert.match(home, /install\.html/);
  assert.match(install, /chrome:\/\/extensions/);
  assert.match(install, /加载已解压的扩展程序/);
  assert.match(privacy, /不收集/);
  assert.match(privacy, /不传输/);
  assert.match(privacy, /主题/);
});

test("site uses local assets and exposes all theme previews", async () => {
  const [home, styles, script] = await Promise.all([
    readFile("site/index.html", "utf8"),
    readFile("site/styles.css", "utf8"),
    readFile("site/app.js", "utf8"),
  ]);
  assert.doesNotMatch(home, /<script[^>]+src=["']https?:/);
  assert.doesNotMatch(home, /<link[^>]+href=["']https?:/);
  assert.match(styles, /data-preview-theme="precision"/);
  assert.match(styles, /data-preview-theme="aurora"/);
  assert.match(styles, /data-preview-theme="command"/);
  assert.match(script, /data-preview-theme/);
});

test("project check validates the site script", async () => {
  const packageJson = JSON.parse(await readFile("package.json", "utf8"));
  assert.match(packageJson.scripts.check, /node --check site\/app\.js/);
});
