import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_BODY_BYTES,
  buildSanitizedCurl,
  createRequestRecord,
  decodeRequestBody,
  matchesRequest,
  mergeRequestEvent,
  sanitizeHeaders,
  trimRequestRecords,
} from "../extension/request-capture.js";

test("creates and completes one request record", () => {
  const started = createRequestRecord({
    requestId: "r1", tabId: 7, method: "GET",
    url: "https://api.example.com/items?tag=first&tag=last&q=%E4%B8%AD%E5%89%A7",
    timeStamp: 1000,
  });
  const completed = mergeRequestEvent(started, "completed", {
    statusCode: 200, fromCache: false, timeStamp: 1086,
  });
  assert.equal(completed.statusCode, 200);
  assert.equal(completed.duration, 86);
  assert.deepEqual(completed.query, [["tag", "first"], ["tag", "last"], ["q", "中剧"]]);
});

test("merges headers and failed lifecycle state", () => {
  const started = createRequestRecord({
    requestId: "r2", tabId: 7, method: "POST",
    url: "https://api.example.com/search", timeStamp: 2000,
  });
  const headers = mergeRequestEvent(started, "headers", {
    requestHeaders: [{ name: "Content-Type", value: "application/json" }],
  });
  const failed = mergeRequestEvent(headers, "error", {
    error: "net::ERR_FAILED", timeStamp: 2040,
  });
  assert.equal(failed.requestHeaders[0].name, "Content-Type");
  assert.equal(failed.error, "net::ERR_FAILED");
  assert.equal(failed.duration, 40);
});

test("redacts sensitive headers case-insensitively", () => {
  assert.deepEqual(sanitizeHeaders([
    { name: "Authorization", value: "Bearer secret" },
    { name: "Cookie", value: "sid=secret" },
    { name: "Content-Type", value: "application/json" },
  ]), [
    { name: "Authorization", value: "[已隐藏]", redacted: true },
    { name: "Cookie", value: "[已隐藏]", redacted: true },
    { name: "Content-Type", value: "application/json", redacted: false },
  ]);
});

test("redacts nested JSON and truncates large raw bodies", () => {
  const bytes = new TextEncoder().encode(JSON.stringify({
    keyword: "中剧", account: { password: "secret", token: "abc" },
  })).buffer;
  const json = decodeRequestBody({ raw: [{ bytes }] });
  assert.equal(json.kind, "json");
  assert.match(json.text, /"password": "\[已隐藏\]"/);
  assert.equal(json.unsafeRaw, false);
  const raw = decodeRequestBody({ raw: [{
    bytes: new TextEncoder().encode("x".repeat(MAX_BODY_BYTES + 32)).buffer,
  }] });
  assert.equal(raw.truncated, true);
  assert.equal(new TextEncoder().encode(raw.text).byteLength <= MAX_BODY_BYTES, true);
});

test("builds shell-safe cURL without protected headers", () => {
  const record = {
    ...createRequestRecord({ requestId: "r3", tabId: 7, method: "POST", url: "https://api.example.com/search?q=it's", timeStamp: 1 }),
    requestHeaders: sanitizeHeaders([
      { name: "Authorization", value: "Bearer secret" },
      { name: "Content-Type", value: "application/json" },
    ]),
    requestBody: { kind: "json", text: "{\"keyword\":\"中剧\"}", truncated: false, unsafeRaw: false },
  };
  const result = buildSanitizedCurl(record);
  assert.match(result.command, /^curl -X POST/);
  assert.match(result.command, /Content-Type: application\/json/);
  assert.doesNotMatch(result.command, /Bearer secret|Authorization/);
  assert.equal(result.redacted, true);
});

test("searches decoded values and keeps the newest records", () => {
  const record = createRequestRecord({ requestId: "r4", tabId: 7, method: "GET", url: "https://api.example.com/search?q=%E4%B8%AD%E5%89%A7", timeStamp: 1 });
  assert.equal(matchesRequest(record, "中剧"), true);
  const records = Array.from({ length: 205 }, (_, index) => ({ requestId: String(index) }));
  assert.deepEqual(trimRequestRecords(records).map(({ requestId }) => requestId), records.slice(-200).map(({ requestId }) => requestId));
});
