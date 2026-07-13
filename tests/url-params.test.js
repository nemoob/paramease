import test from "node:test";
import assert from "node:assert/strict";
import {
  buildUrl,
  encodeParamValue,
  filterRows,
  parseUrl,
  validateNewParamKey,
} from "../extension/url-params.js";

test("parseUrl returns decoded ordered rows and keeps duplicate keys", () => {
  const rows = parseUrl("https://example.com/path?tag=first&title=%E4%B8%AD%E5%89%A7&tag=last#part");
  assert.deepEqual(rows, [
    { id: "row-0", key: "tag", value: "first" },
    { id: "row-1", key: "title", value: "中剧" },
    { id: "row-2", key: "tag", value: "last" },
  ]);
});

test("parseUrl handles empty queries, empty keys, empty values, plus and emoji", () => {
  assert.deepEqual(parseUrl("https://example.com/path"), []);
  assert.deepEqual(parseUrl("https://example.com/?=value&empty=&space=hello+world&emoji=%F0%9F%9A%80"), [
    { id: "row-0", key: "", value: "value" },
    { id: "row-1", key: "empty", value: "" },
    { id: "row-2", key: "space", value: "hello world" },
    { id: "row-3", key: "emoji", value: "🚀" },
  ]);
});

test("parseUrl rejects malformed URLs", () => {
  assert.throws(() => parseUrl("not a URL"), TypeError);
});

test("buildUrl preserves order, duplicates and fragment", () => {
  const rows = [
    { id: "row-0", key: "tag", value: "first" },
    { id: "row-1", key: "title", value: "中剧" },
    { id: "row-2", key: "tag", value: "last" },
  ];
  assert.equal(
    buildUrl("https://example.com/path?old=1#part", rows),
    "https://example.com/path?tag=first&title=%E4%B8%AD%E5%89%A7&tag=last#part",
  );
});

test("buildUrl removes the query when no rows remain", () => {
  assert.equal(buildUrl("https://example.com/path?old=1#part", []), "https://example.com/path#part");
});

test("filterRows matches decoded key and value without changing order", () => {
  const rows = [
    { id: "row-0", key: "channel", value: "home" },
    { id: "row-1", key: "title", value: "中剧" },
    { id: "row-2", key: "source", value: "HOME_FEED" },
  ];
  assert.deepEqual(filterRows(rows, "home").map(({ id }) => id), ["row-0", "row-2"]);
  assert.deepEqual(filterRows(rows, "中剧").map(({ id }) => id), ["row-1"]);
  assert.deepEqual(filterRows(rows, ""), rows);
});

test("encodeParamValue shows the URLSearchParams encoding", () => {
  assert.equal(encodeParamValue("中剧 + 100%"), "%E4%B8%AD%E5%89%A7+%2B+100%25");
});

test("validateNewParamKey rejects blank keys and accepts visible keys", () => {
  assert.equal(validateNewParamKey(""), "请输入参数名");
  assert.equal(validateNewParamKey("   "), "请输入参数名");
  assert.equal(validateNewParamKey(" title "), null);
});
