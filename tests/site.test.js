import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

function cssDeclaration(styles, selector, property) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rule = styles.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`));
  assert.ok(rule, `missing CSS rule: ${selector}`);
  const declaration = rule[1].match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`));
  assert.ok(declaration, `missing ${property} in ${selector}`);
  return declaration[1];
}

function hexColors(value) {
  return [...value.matchAll(/#[\da-f]{6}/gi)].map(([color]) => color);
}

function relativeLuminance(hex) {
  const channels = hex.match(/[\da-f]{2}/gi).map((channel) => Number.parseInt(channel, 16) / 255);
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(first, second) {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test("site pages contain the required product, install and privacy content", async () => {
  const [home, install, privacy] = await Promise.all([
    readFile("site/index.html", "utf8"),
    readFile("site/install.html", "utf8"),
    readFile("site/privacy.html", "utf8"),
  ]);
  const repositoryUrl = "https://github.com/nemoob/paramease";
  assert.equal([...home.matchAll(new RegExp(repositoryUrl, "g"))].length, 3);
  assert.match(home, /ParamEase/);
  assert.match(home, /自动解码/);
  assert.match(home, /批量导入/);
  assert.match(home, /即时搜索/);
  assert.match(home, /一键应用/);
  assert.match(home, /本地运行/);
  assert.match(home, /接口抓取/);
  assert.match(home, /整页 JSON/);
  assert.match(home, /Fetch\/XHR/);
  assert.match(home, /侧边栏/);
  assert.match(home, /先填写 URL 关键词/);
  assert.match(home, /未命中[^。]*不保存/);
  assert.match(home, /结果行[^。]*直接复制 URL/);
  assert.doesNotMatch(home, /只做 URL 参数/);
  assert.match(home, /install\.html/);
  assert.match(install, /https:\/\/github\.com\/nemoob\/paramease\/releases\/latest\/download\/paramease-v0\.5\.0\.zip/);
  assert.match(install, /paramease-v0\.5\.0\.zip/);
  assert.match(install, /直接下载 v0\.5\.0/);
  assert.match(install, /chrome:\/\/extensions/);
  assert.match(install, /加载已解压的扩展程序/);
  assert.match(privacy, /不收集/);
  assert.match(privacy, /不传输/);
  assert.match(privacy, /主题/);
  for (const text of ["可选网站访问权限", "当前标签页", "会话", "敏感", "接口抓取模块不读取 Fetch/XHR 响应正文"]) {
    assert.match(privacy, new RegExp(text));
  }
  assert.match(privacy, /先填写 URL 关键词/);
  assert.match(privacy, /未命中[^。]*不保存/);
  assert.match(privacy, /结果行[^。]*请求详情[^。]*复制 URL/);
  assert.match(privacy, /只有用户点击“复制 URL”按钮后[^。]*系统剪贴板/);
  assert.doesNotMatch(privacy, /该行的“复制 URL”按钮/);
  assert.match(privacy, /接口草稿[^。]*完整 URL[^。]*chrome\.storage\.session/);
  assert.match(privacy, /接口草稿[^。]*尚未应用[^。]*参数编辑[^。]*chrome\.storage\.session/);
  assert.match(privacy, /尚未应用[^。]*chrome\.storage\.session/);
  assert.match(privacy, /同一标签页[^。]*同一页面[^。]*恢复/);
  assert.match(privacy, /退出接口草稿[^。]*浏览器会话结束[^。]*删除/);
  assert.match(privacy, /整页 JSON 美化/);
  assert.match(privacy, /直接打开/);
  assert.match(privacy, /本地/);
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
  assert.match(packageJson.scripts.check, /node --check extension\/timestamp\.js/);
  assert.match(packageJson.scripts.check, /node --check extension\/request-capture\.js/);
  assert.match(packageJson.scripts.check, /node --check extension\/json-viewer-core\.js/);
  assert.match(packageJson.scripts.check, /node --check extension\/json-viewer-registration\.js/);
  assert.match(packageJson.scripts.check, /node --check extension\/json-viewer\.js/);
  assert.match(packageJson.scripts.check, /node --check extension\/background\.js/);
  assert.match(packageJson.scripts.check, /node --check extension\/sidepanel\.js/);
  assert.match(packageJson.scripts.check, /node --check site\/app\.js/);
});

test("small marketing text meets WCAG AA contrast", async () => {
  const styles = await readFile("site/styles.css", "utf8");
  const pageBackground = hexColors(cssDeclaration(styles, "body", "background"))[0];
  const ctaStops = hexColors(cssDeclaration(styles, ".primary", "background"));

  assert.equal(ctaStops.length, 2);
  for (const stop of ctaStops) {
    assert.ok(contrastRatio("#ffffff", stop) >= 4.5, `CTA contrast is too low at ${stop}`);
  }

  for (const selector of [".proof", ".footer-inner p"]) {
    const textColor = hexColors(cssDeclaration(styles, selector, "color"))[0];
    assert.ok(contrastRatio(textColor, pageBackground) >= 4.5, `${selector} contrast is too low`);
  }
});
