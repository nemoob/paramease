import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_BODY_BYTES,
  MAX_CAPTURE_SESSION_BYTES,
  buildSanitizedCurl,
  createRequestRecord,
  decodeRequestBody,
  matchesRequest,
  mergeRequestEvent,
  matchesUrlFilter,
  normalizeUrlFilter,
  sanitizeHeaders,
  fitCaptureStatesForSession,
  trimRequestRecords,
} from "../extension/request-capture.js";

test("normalizes URL filter whitespace", () => {
  assert.equal(normalizeUrlFilter("  API/Orders  "), "API/Orders");
  assert.equal(normalizeUrlFilter(undefined), "");
});

test("matches URL filters as case-insensitive literal substrings", () => {
  assert.equal(matchesUrlFilter("https://example.com/API/Orders?name=A.B", "api/orders?NAME=a.b"), true);
  assert.equal(matchesUrlFilter("https://example.com/API/Orders?name=axb", "api/orders?NAME=a.b"), false);
});

test("rejects blank URL filters", () => {
  assert.equal(matchesUrlFilter("https://example.com/api/orders", "   "), false);
});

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
    { name: "X-Api-Key", value: "mixed-case-secret" },
    { name: "Content-Type", value: "application/json" },
  ]), [
    { name: "Authorization", value: "[已隐藏]", redacted: true },
    { name: "Cookie", value: "[已隐藏]", redacted: true },
    { name: "X-Api-Key", value: "[已隐藏]", redacted: true },
    { name: "Content-Type", value: "application/json", redacted: false },
  ]);
});

test("redacts common credential and OAuth field names", () => {
  const headers = sanitizeHeaders([
    { name: "X-Amz-Credential", value: "credential-value" },
    { name: "X-Amz-Signature", value: "signature-value" },
    { name: "X-Auth", value: "auth-value" },
    { name: "X-JWT", value: "jwt-value" },
  ]);
  assert.equal(headers.every(({ value, redacted }) => value === "[已隐藏]" && redacted), true);

  const record = createRequestRecord({
    requestId: "oauth", tabId: 7, method: "GET",
    url: "https://api.example.com/callback?code=oauth-code&state=oauth-state&signature=signed&safe=1",
    timeStamp: 1,
  });
  assert.doesNotMatch(record.url, /oauth-code|oauth-state|signed/);
  assert.equal(new URL(record.url).searchParams.get("safe"), "1");

  const body = decodeRequestBody({ formData: { credential: ["secret"], nested: [JSON.stringify({ jwt: "nested-jwt" })] } });
  assert.doesNotMatch(body.text, /"credential": \[\s*"secret"/);
  assert.doesNotMatch(body.text, /nested-jwt/);
  assert.match(body.text, /\[已隐藏\]/);
});

test("redacts credentials inside JSON-encoded string fields", () => {
  const raw = new TextEncoder().encode(JSON.stringify({
    payload: JSON.stringify({ jwt: "raw-json-jwt", code: "raw-oauth-code", state: "raw-oauth-state" }),
  })).buffer;
  const body = decodeRequestBody({ raw: [{ bytes: raw }] });
  assert.equal(body.kind, "json");
  assert.doesNotMatch(body.text, /raw-json-jwt|raw-oauth-code|raw-oauth-state/);

  const record = {
    ...createRequestRecord({ requestId: "nested-json", tabId: 7, method: "POST", url: "https://api.example.com", timeStamp: 1 }),
    requestBody: body,
  };
  assert.doesNotMatch(buildSanitizedCurl(record).command, /raw-json-jwt|raw-oauth-code|raw-oauth-state/);
});

test("redacts credentials inside repeatedly JSON-encoded strings", () => {
  const secrets = { jwt: "double-jwt", code: "double-code", state: "double-state" };
  const raw = new TextEncoder().encode(JSON.stringify({
    payload: JSON.stringify(JSON.stringify(secrets)),
  })).buffer;
  const body = decodeRequestBody({ raw: [{ bytes: raw }] });
  const record = {
    ...createRequestRecord({ requestId: "double-json", tabId: 7, method: "POST", url: "https://api.example.com", timeStamp: 1 }),
    requestBody: body,
  };
  assert.doesNotMatch(body.text, /double-jwt|double-code|double-state/);
  assert.doesNotMatch(buildSanitizedCurl(record).command, /double-jwt|double-code|double-state/);
});

test("sanitizes URL credentials and sensitive query values before capture", () => {
  const record = createRequestRecord({
    requestId: "secure-url", tabId: 7, method: "GET",
    url: "https://alice:password123@api.example.com/items?access_token=secret-token&tag=first&tag=last&safe=1",
    timeStamp: 1,
  });
  const parsed = new URL(record.url);
  assert.equal(parsed.username, "");
  assert.equal(parsed.password, "");
  assert.equal(parsed.searchParams.get("access_token"), "[已隐藏]");
  assert.deepEqual(record.query, [
    ["access_token", "[已隐藏]"],
    ["tag", "first"],
    ["tag", "last"],
    ["safe", "1"],
  ]);
  assert.doesNotMatch(record.url, /alice|password123|secret-token/);
  assert.doesNotMatch(record.path, /password123|secret-token/);

  const curl = buildSanitizedCurl(record);
  assert.doesNotMatch(curl.command, /alice|password123|secret-token/);
  assert.equal(curl.redacted, true);
});

test("sanitizes sensitive query values inside absolute and relative URL parameters", () => {
  const secrets = ["nested-url-secret", "relative-url-secret"];
  const record = createRequestRecord({
    requestId: "nested-url", tabId: 7, method: "GET",
    url: "https://api.example.com/login?next=https%3A%2F%2Fexample.test%2Fcallback%3Faccess_token%3Dnested-url-secret&return_to=%2Fcallback%3Faccess_token%3Drelative-url-secret&safe=visible",
    timeStamp: 1,
  });

  for (const output of [record.url, record.path, JSON.stringify(record.query)]) {
    for (const secret of secrets) assert.doesNotMatch(output, new RegExp(secret));
  }
  assert.equal(new URL(record.url).searchParams.get("safe"), "visible");
  assert.equal(record.urlRedacted, true);

  const curl = buildSanitizedCurl(record);
  for (const secret of secrets) assert.doesNotMatch(curl.command, new RegExp(secret));
  assert.equal(curl.redacted, true);
});

test("sanitizes OAuth values in URL fragments and query-only relative references", () => {
  const secrets = ["fragment-secret", "relative-query-secret", "top-level-fragment-secret"];
  const nested = encodeURIComponent("https://example.test/callback#access_token=fragment-secret&safe=visible");
  const relative = encodeURIComponent("?access_token=relative-query-secret&safe=visible");
  const record = createRequestRecord({
    requestId: "fragment-url", tabId: 7, method: "GET",
    url: `https://api.example.com/login?next=${nested}&return_to=${relative}`,
    timeStamp: 1,
  });

  for (const output of [record.url, record.path, JSON.stringify(record.query), buildSanitizedCurl(record).command]) {
    for (const secret of secrets) assert.doesNotMatch(output, new RegExp(secret));
  }
  assert.equal(record.urlRedacted, true);
  assert.equal(buildSanitizedCurl(record).redacted, true);

  const topLevel = createRequestRecord({
    requestId: "top-fragment", tabId: 7, method: "GET",
    url: "https://api.example.com/callback#access_token=top-level-fragment-secret&safe=visible",
    timeStamp: 1,
  });
  assert.doesNotMatch(topLevel.url, /top-level-fragment-secret/);
  assert.equal(topLevel.urlRedacted, true);
});

test("sanitizes nested URL secrets in JSON and percent-encoded JSON string values", () => {
  const directSecret = "nested-body-secret";
  const encodedSecret = "encoded-body-secret";
  const encodedCallback = encodeURIComponent(`https://example.test/callback?access_token=${encodedSecret}&safe=visible`);
  const raw = new TextEncoder().encode(JSON.stringify({
    callback: `https://example.test/callback?access_token=${directSecret}&safe=visible`,
    encodedCallback,
    label: "keep this literal value",
  })).buffer;

  const body = decodeRequestBody({ raw: [{ bytes: raw }] });

  assert.equal(body.kind, "json");
  assert.doesNotMatch(body.text, new RegExp(`${directSecret}|${encodedSecret}`));
  assert.match(body.text, /keep this literal value/);
  const record = {
    ...createRequestRecord({ requestId: "nested-body", tabId: 7, method: "POST", url: "https://api.example.com", timeStamp: 1 }),
    requestBody: body,
  };
  const curl = buildSanitizedCurl(record);
  assert.doesNotMatch(curl.command, new RegExp(`${directSecret}|${encodedSecret}`));
  assert.equal(curl.redacted, true);
});

test("sanitizes query-string values nested in JSON fields", () => {
  const directSecret = "query-body-secret";
  const encodedSecret = "encoded-query-body-secret";
  const paddedSecret = "padded-query-secret";
  const spacedValueSecret = "spaced-value-secret";
  const raw = new TextEncoder().encode(JSON.stringify({
    payload: `access_token=${directSecret}&safe=visible`,
    encodedPayload: encodeURIComponent(`access_token=${encodedSecret}&safe=visible`),
    paddedPayload: `  access_token=${paddedSecret}&safe=visible  `,
    spacedValuePayload: `safe=hello world&access_token=${spacedValueSecret}`,
    label: "keep this literal value",
  })).buffer;

  const body = decodeRequestBody({ raw: [{ bytes: raw }] });
  const record = {
    ...createRequestRecord({ requestId: "query-body", tabId: 7, method: "POST", url: "https://api.example.com", timeStamp: 1 }),
    requestBody: body,
  };
  const curl = buildSanitizedCurl(record);

  assert.doesNotMatch(body.text, new RegExp(`${directSecret}|${encodedSecret}|${paddedSecret}|${spacedValueSecret}`));
  assert.match(body.text, /keep this literal value/);
  assert.doesNotMatch(curl.command, new RegExp(`${directSecret}|${encodedSecret}|${paddedSecret}|${spacedValueSecret}`));
  assert.equal(curl.redacted, true);
});

test("sanitizes URL secrets in non-sensitive headers and marks the displayed value redacted", () => {
  const [referer, paddedReferer] = sanitizeHeaders([
    { name: "Referer", value: "https://app.test/page?access_token=referer-secret&safe=visible" },
    { name: "X-Callback", value: "  https://app.test/page?access_token=padded-header-secret&safe=visible  " },
  ]);

  assert.equal(referer.name, "Referer");
  assert.equal(referer.redacted, true);
  assert.doesNotMatch(referer.value, /referer-secret/);
  assert.equal(new URL(referer.value).searchParams.get("safe"), "visible");
  assert.equal(paddedReferer.redacted, true);
  assert.doesNotMatch(paddedReferer.value, /padded-header-secret/);

  const record = {
    ...createRequestRecord({ requestId: "nested-header", tabId: 7, method: "GET", url: "https://api.example.com", timeStamp: 1 }),
    requestHeaders: [referer],
  };
  const curl = buildSanitizedCurl(record);
  assert.doesNotMatch(curl.command, /referer-secret/);
  assert.equal(curl.redacted, true);
});

test("redacts nested JSON and truncates large raw bodies", () => {
  const bytes = new TextEncoder().encode(JSON.stringify({
    keyword: "中剧", account: { password: "secret", token: "abc", credential: "cred", jwt: "signed" },
  })).buffer;
  const json = decodeRequestBody({ raw: [{ bytes }] });
  assert.equal(json.kind, "json");
  assert.match(json.text, /"password": "\[已隐藏\]"/);
  assert.doesNotMatch(json.text, /"credential": "cred"|"jwt": "signed"/);
  assert.equal(json.unsafeRaw, false);
  const raw = decodeRequestBody({ raw: [{
    bytes: new TextEncoder().encode("x".repeat(MAX_BODY_BYTES + 32)).buffer,
  }] });
  assert.equal(raw.truncated, true);
  assert.equal(new TextEncoder().encode(raw.text).byteLength <= MAX_BODY_BYTES, true);
});

test("limits raw request bytes before decoding or parsing", () => {
  const oversized = new Uint8Array(MAX_BODY_BYTES * 4).fill(97);
  const body = decodeRequestBody({ raw: [{ bytes: oversized.buffer }, { bytes: oversized.buffer }] });
  assert.equal(body.kind, "raw");
  assert.equal(body.truncated, true);
  assert.equal(body.unsafeRaw, true);
  assert.ok(new TextEncoder().encode(body.text).byteLength <= MAX_BODY_BYTES);
});

test("stops oversized form data before building a full preview", () => {
  const body = decodeRequestBody({
    formData: {
      visible: ["x".repeat(MAX_BODY_BYTES + 1)],
      token: ["must-not-be-read"],
    },
  });
  assert.deepEqual(body, {
    kind: "form",
    text: "[请求体过大，内容已省略]",
    truncated: true,
    unsafeRaw: true,
  });
  const record = {
    ...createRequestRecord({ requestId: "large-form", tabId: 7, method: "POST", url: "https://api.example.com", timeStamp: 1 }),
    requestBody: body,
  };
  assert.equal(buildSanitizedCurl(record).omittedRawBody, true);
  assert.doesNotMatch(buildSanitizedCurl(record).command, /must-not-be-read/);
});

test("omits truncated JSON instead of storing a partially redacted body", () => {
  const secret = "must-not-survive-truncation";
  const bytes = new TextEncoder().encode(JSON.stringify({
    token: secret,
    padding: "x".repeat(MAX_BODY_BYTES),
  })).buffer;
  const body = decodeRequestBody({ raw: [{ bytes }] });
  assert.equal(body.kind, "raw");
  assert.equal(body.truncated, true);
  assert.equal(body.unsafeRaw, true);
  assert.equal(body.text, "[请求体过大，内容已省略]");
  assert.doesNotMatch(body.text, new RegExp(secret));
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
  assert.match(result.command, /^curl -X 'POST'/);
  assert.match(result.command, /Content-Type: application\/json/);
  assert.doesNotMatch(result.command, /Bearer secret|Authorization/);
  assert.equal(result.redacted, true);
  assert.equal(result.omittedHeaders, true);
});

test("cURL keeps only explicitly safe headers case-insensitively", () => {
  const record = {
    ...createRequestRecord({ requestId: "safe-headers", tabId: 7, method: "GET", url: "https://api.example.com/items", timeStamp: 1 }),
    requestHeaders: sanitizeHeaders([
      { name: "aCcEpT", value: "application/json" },
      { name: "CONTENT-TYPE", value: "application/json" },
      { name: "Referer", value: "https://product.example/?token=leaked-secret" },
      { name: "Origin", value: "https://product.example" },
      { name: "Host", value: "api.example.com" },
      { name: "Content-Length", value: "12" },
      { name: "User-Agent", value: "browser-details" },
      { name: "Sec-Fetch-Site", value: "cross-site" },
    ]),
    requestBody: null,
  };

  const result = buildSanitizedCurl(record);
  assert.match(result.command, /aCcEpT: application\/json/);
  assert.match(result.command, /CONTENT-TYPE: application\/json/);
  assert.doesNotMatch(result.command, /Referer|leaked-secret|Origin|Host|Content-Length|User-Agent|Sec-Fetch/i);
  assert.equal(result.redacted, true);
  assert.equal(result.omittedHeaders, true);
});

test("cURL shell-quotes an untrusted HTTP method", () => {
  const record = createRequestRecord({
    requestId: "method-injection",
    tabId: 7,
    method: "PO`$&|'ST",
    url: "https://api.example.com/items",
    timeStamp: 1,
  });

  const result = buildSanitizedCurl(record);
  assert.equal(
    result.command,
    "curl -X 'PO`$&|'\"'\"'ST' 'https://api.example.com/items'",
  );
  assert.doesNotMatch(result.command, /-X PO/);
});

test("searches decoded values and keeps the newest records", () => {
  const record = createRequestRecord({ requestId: "r4", tabId: 7, method: "GET", url: "https://api.example.com/search?q=%E4%B8%AD%E5%89%A7", timeStamp: 1 });
  assert.equal(matchesRequest(record, "中剧"), true);
  const records = Array.from({ length: 205 }, (_, index) => ({ requestId: String(index) }));
  assert.deepEqual(trimRequestRecords(records).map(({ requestId }) => requestId), records.slice(-200).map(({ requestId }) => requestId));
});

test("fits records across tabs within a total session budget", () => {
  const largeBody = "x".repeat(64 * 1024);
  const makeRecord = (requestId, startedAt) => ({
    requestId, startedAt, method: "POST", url: `https://api.example.com/${requestId}`,
    requestHeaders: [], requestBody: { kind: "raw", text: largeBody, truncated: false, unsafeRaw: true },
  });
  const states = {
    "capture:7": { tabId: 7, running: true, startedAt: 1, omittedRecords: 0, records: Array.from({ length: 100 }, (_, i) => makeRecord(`a${i}`, i)) },
    "capture:8": { tabId: 8, running: true, startedAt: 2, omittedRecords: 0, records: Array.from({ length: 100 }, (_, i) => makeRecord(`b${i}`, 100 + i)) },
  };
  const fitted = fitCaptureStatesForSession(states, MAX_CAPTURE_SESSION_BYTES);
  const bytes = new TextEncoder().encode(JSON.stringify(fitted)).byteLength;
  assert.ok(bytes <= MAX_CAPTURE_SESSION_BYTES);
  assert.ok(fitted["capture:7"].omittedRecords + fitted["capture:8"].omittedRecords > 0);
  assert.ok(fitted["capture:8"].records.some(({ requestId }) => requestId === "b99"));
});

test("drops an individually oversized URL or header record", () => {
  const oversizedRecord = {
    requestId: "huge", startedAt: 1, method: "GET",
    url: `https://api.example.com/?value=${"x".repeat(400 * 1024)}`,
    requestHeaders: [{ name: "X-Large", value: "y".repeat(400 * 1024), redacted: false }],
    requestBody: null,
  };
  const fitted = fitCaptureStatesForSession({
    "capture:7": { tabId: 7, running: true, startedAt: 1, records: [oversizedRecord] },
  });
  assert.deepEqual(fitted["capture:7"].records, []);
  assert.equal(fitted["capture:7"].omittedRecords, 1);
});
