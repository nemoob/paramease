import test from "node:test";
import assert from "node:assert/strict";
import {
  buildUrl,
  countRowChanges,
  encodeParamValue,
  filterRows,
  getRowState,
  parseImportInput,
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

test("parseImportInput accepts full URLs and query strings", () => {
  assert.deepEqual(
    parseImportInput("https://example.com/path?title=%E4%B8%AD%E5%89%A7&tag=first&tag=last#part"),
    [
      { id: "row-0", key: "title", value: "中剧" },
      { id: "row-1", key: "tag", value: "first" },
      { id: "row-2", key: "tag", value: "last" },
    ],
  );
  assert.deepEqual(parseImportInput("?a=1&empty="), [
    { id: "row-0", key: "a", value: "1" },
    { id: "row-1", key: "empty", value: "" },
  ]);
});

test("parseImportInput rejects empty input and URLs without parameters", () => {
  assert.throws(() => parseImportInput("   "), TypeError);
  assert.throws(() => parseImportInput("https://example.com/path"), TypeError);
  assert.throws(() => parseImportInput("ftp://example.com/?a=1"), TypeError);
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

test("buildUrl preserves raw query text for unchanged rows", () => {
  const url = "https://example.com/path?flag&space=hello%20world&lower=%2f&upper=%2F&tag=first&changed=old&tag=last#part";
  const rows = parseUrl(url);
  rows.find(({ key }) => key === "changed").value = "new value";

  assert.equal(
    buildUrl(url, rows),
    "https://example.com/path?flag&space=hello%20world&lower=%2f&upper=%2F&tag=first&changed=new+value&tag=last#part",
  );
});

test("buildUrl keeps raw rows aligned across empty query separators", () => {
  const url = "https://example.com/?first=%2f&&changed=old";
  const rows = parseUrl(url);
  rows.find(({ key }) => key === "changed").value = "new";

  assert.equal(buildUrl(url, rows), "https://example.com/?first=%2f&changed=new");
});

test("buildUrl omits disabled rows while preserving enabled order and fragment", () => {
  const url = "https://example.com/path?tag=first&off=2&tag=last#part";
  const rows = parseUrl(url);
  rows[1].enabled = false;

  assert.equal(buildUrl(url, rows), "https://example.com/path?tag=first&tag=last#part");
});

test("buildUrl removes the query when every row is disabled", () => {
  const url = "https://example.com/path?first=%2f&space=hello%20world#part";
  const rows = parseUrl(url).map((row) => ({ ...row, enabled: false }));
  assert.equal(buildUrl(url, rows), "https://example.com/path#part");
});

test("buildUrl keeps raw encoding for unchanged enabled rows beside disabled rows", () => {
  const url = "https://example.com/?first=%2f&off=x&space=hello%20world";
  const rows = parseUrl(url);
  rows[1].enabled = false;
  assert.equal(buildUrl(url, rows), "https://example.com/?first=%2f&space=hello%20world");
});

test("row state and change count do not double-count disabled modifications", () => {
  const original = parseUrl("https://example.com/?a=1&b=2");
  const rows = original.map((row) => ({ ...row, enabled: true }));
  rows[0].value = "changed";
  rows[0].enabled = false;
  rows.push({ id: "row-2", key: "new", value: "3", enabled: true });

  assert.equal(getRowState(rows[0], original), "disabled");
  assert.equal(getRowState(rows[1], original), "unchanged");
  assert.equal(getRowState(rows[2], original), "added");
  assert.equal(countRowChanges(original, rows), 2);
});

test("change count includes deleted original rows", () => {
  const original = parseUrl("https://example.com/?a=1&b=2");
  assert.equal(countRowChanges(original, [{ ...original[1], enabled: true }]), 1);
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
