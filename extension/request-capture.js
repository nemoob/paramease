export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_RECORDS = 200;

const SENSITIVE_NAME = /(?:authorization|proxy-authorization|cookie|set-cookie|password|passwd|token|secret|session|api[-_]?key)/i;
const REDACTED_VALUE = "[已隐藏]";
const CURL_HEADER_ALLOWLIST = new Set(["accept", "content-type"]);

function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}

function redactValues(value) {
  if (Array.isArray(value)) {
    return value.map(redactValues);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([name, nestedValue]) => [
      name,
      SENSITIVE_NAME.test(name) ? REDACTED_VALUE : redactValues(nestedValue),
    ]));
  }
  return value;
}

function limitUtf8(text) {
  const encoded = new TextEncoder().encode(text);
  if (encoded.byteLength <= MAX_BODY_BYTES) {
    return { text, truncated: false };
  }
  let end = MAX_BODY_BYTES;
  let limited = new TextDecoder().decode(encoded.subarray(0, end));
  while (new TextEncoder().encode(limited).byteLength > MAX_BODY_BYTES) {
    end -= 1;
    limited = new TextDecoder().decode(encoded.subarray(0, end));
  }
  return { text: limited, truncated: true };
}

function joinRawBytes(raw) {
  const chunks = raw
    .map(({ bytes }) => bytes && new Uint8Array(bytes))
    .filter(Boolean);
  if (chunks.length === 0) {
    return null;
  }
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return joined;
}

function sanitizeRequestUrl(value) {
  const parsed = new URL(value);
  let redacted = Boolean(parsed.username || parsed.password);
  parsed.username = "";
  parsed.password = "";

  const query = Array.from(parsed.searchParams.entries()).map(([name, queryValue]) => {
    if (SENSITIVE_NAME.test(name)) {
      redacted = true;
      return [name, REDACTED_VALUE];
    }
    return [name, queryValue];
  });
  if (redacted && query.some(([name]) => SENSITIVE_NAME.test(name))) {
    parsed.search = "";
    for (const [name, queryValue] of query) {
      parsed.searchParams.append(name, queryValue);
    }
  }

  return {
    url: parsed.href,
    path: `${parsed.pathname}${parsed.search}`,
    query,
    redacted,
  };
}

export function createRequestRecord(details) {
  const parsed = new URL(details.url);
  const sanitizedUrl = sanitizeRequestUrl(details.url);
  return {
    requestId: details.requestId,
    tabId: details.tabId,
    method: details.method,
    url: sanitizedUrl.url,
    domain: parsed.host,
    path: sanitizedUrl.path,
    query: sanitizedUrl.query,
    urlRedacted: sanitizedUrl.redacted,
    requestHeaders: [],
    requestBody: null,
    startedAt: details.timeStamp,
    completedAt: null,
    duration: null,
    statusCode: null,
    fromCache: false,
    error: "",
  };
}

export function mergeRequestEvent(record, eventName, details) {
  if (eventName === "headers") {
    return { ...record, requestHeaders: sanitizeHeaders(details.requestHeaders || []) };
  }
  if (eventName === "body") {
    return { ...record, requestBody: decodeRequestBody(details.requestBody) };
  }
  const completedAt = details.timeStamp ?? record.completedAt;
  const duration = completedAt === null ? null : Math.max(0, completedAt - record.startedAt);
  if (eventName === "completed") {
    return { ...record, completedAt, duration, statusCode: details.statusCode ?? null, fromCache: Boolean(details.fromCache) };
  }
  if (eventName === "error") {
    return { ...record, completedAt, duration, error: details.error || "请求失败" };
  }
  return record;
}

export function sanitizeHeaders(headers) {
  return headers.map(({ name, value = "" }) => {
    const redacted = SENSITIVE_NAME.test(name);
    return { name, value: redacted ? REDACTED_VALUE : value, redacted };
  });
}

export function decodeRequestBody(requestBody) {
  if (requestBody?.formData) {
    const limited = limitUtf8(JSON.stringify(redactValues(requestBody.formData), null, 2));
    return { kind: "form", ...limited, unsafeRaw: false };
  }

  const bytes = requestBody?.raw && joinRawBytes(requestBody.raw);
  if (!bytes) {
    return { kind: "empty", text: "", truncated: false, unsafeRaw: false };
  }

  const decoded = new TextDecoder().decode(bytes);
  try {
    const limited = limitUtf8(JSON.stringify(redactValues(JSON.parse(decoded)), null, 2));
    return { kind: "json", ...limited, unsafeRaw: false };
  } catch {
    return { kind: "raw", ...limitUtf8(decoded), unsafeRaw: true };
  }
}

export function buildSanitizedCurl(record) {
  const headers = record.requestHeaders || [];
  const safeHeaders = headers.filter(({ name, redacted }) => (
    CURL_HEADER_ALLOWLIST.has(name.toLocaleLowerCase())
    && !redacted
    && !SENSITIVE_NAME.test(name)
  ));
  const omittedHeaders = headers.length !== safeHeaders.length;
  const redactedHeaders = headers.some(({ name, redacted }) => redacted || SENSITIVE_NAME.test(name));
  const body = record.requestBody;
  const omittedRawBody = Boolean(body?.unsafeRaw);
  const sanitizedUrl = sanitizeRequestUrl(record.url);
  const parts = ["curl", "-X", shellQuote(record.method), shellQuote(sanitizedUrl.url)];

  for (const { name, value = "" } of safeHeaders) {
    parts.push("-H", shellQuote(`${name}: ${value}`));
  }
  if (body?.text && !omittedRawBody) {
    parts.push("--data-raw", shellQuote(body.text));
  }

  return {
    command: parts.join(" "),
    redacted: Boolean(record.urlRedacted) || sanitizedUrl.redacted
      || redactedHeaders || Boolean(body?.text?.includes(REDACTED_VALUE)),
    omittedHeaders,
    omittedRawBody,
  };
}

export function matchesRequest(record, query) {
  const needle = String(query).trim().toLocaleLowerCase();
  if (!needle) {
    return true;
  }
  const headers = (record.requestHeaders || []).flatMap(({ name, value }) => [name, value]);
  const queryValues = (record.query || []).flat();
  return [
    record.method,
    record.url,
    ...queryValues,
    ...headers,
    record.requestBody?.text,
  ].some((value) => String(value ?? "").toLocaleLowerCase().includes(needle));
}

export function trimRequestRecords(records, maximum = MAX_RECORDS) {
  return maximum > 0 ? records.slice(-maximum) : [];
}
