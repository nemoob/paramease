import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("full-page JSON viewer exposes the approved controls and safety boundaries", async () => {
  const source = await readFile("extension/json-viewer.js", "utf8");

  for (const label of [
    "JSON 查看器",
    "已自动美化",
    "搜索键或值",
    "全部展开",
    "全部折叠",
    "复制 JSON",
    "美化",
    "原始",
    "恢复原始页面",
  ]) {
    assert.match(source, new RegExp(label));
  }

  assert.match(source, /attachShadow\(\{ mode: "open" \}\)/);
  assert.match(source, /originalNodes = \[\.\.\.document\.body\.childNodes\]/);
  assert.match(source, /document\.body\.replaceChildren\(\.\.\.originalNodes\)/);
  assert.match(source, /navigator\.clipboard\.writeText\(formatted\)/);
  assert.match(source, /originalPre\.textContent === source/);
  assert.match(source, /nodeCount <= MAX_TREE_NODES/);
  assert.match(source, /\.large-json \{ white-space: pre; \}/);
  assert.match(source, /searchInput\.disabled = true/);
  assert.match(source, /finally \{\s*fallback\.remove\(\)/);
  assert.doesNotMatch(source, /innerHTML|outerHTML|eval\(|MutationObserver|JSON\.parse/);
  assert.doesNotMatch(source, /https?:\/\//);
});

test("viewer renders untrusted JSON only through text nodes", async () => {
  const source = await readFile("extension/json-viewer.js", "utf8");
  assert.match(source, /node\.textContent = text/);
  assert.match(source, /raw\.textContent = source/);
  assert.match(source, /tree\.textContent = formatted/);
});
