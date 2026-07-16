export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_RECORDS = 200;
export const MAX_RECORD_BYTES = 256 * 1024;
export const MAX_CAPTURE_SESSION_BYTES = 4 * 1024 * 1024;

const SENSITIVE_NAME = /(?:authorization|proxy-authorization|cookie|set-cookie|password|passwd|token|secret|session|api[-_]?key|access[-_]?key|credential|signature|jwt|auth|client[-_]?secret|(?:^|[-_])code$|(?:^|[-_])state$)/i;
const REDACTED_VALUE = "[已隐藏]";
const OMITTED_BODY = "[请求体过大，内容已省略]";
const CURL_HEADER_ALLOWLIST = new Set(["accept", "content-type"]);
const MAX_REDACTION_DEPTH = 20;
const MAX_JSON_STRING_LAYERS = 20;

export function normalizeUrlFilter(value) {
  return String(value ?? "").trim();
}

export function matchesUrlFilter(url, urlFilter) {
  const normalizedFilter = normalizeUrlFilter(urlFilter).toLocaleLowerCase();
  return normalizedFilter !== ""
    && String(url ?? "").toLocaleLowerCase().includes(normalizedFilter);
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}

function redactValues(value, depth = 0) {
  if (depth >= MAX_REDACTION_DEPTH) {
    return REDACTED_VALUE;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValues(item, depth + 1));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([name, nestedValue]) => [
      name,
      SENSITIVE_NAME.test(name) ? REDACTED_VALUE : redactValues(nestedValue, depth + 1),
    ]));
  }
  if (typeof value === "string") {
    let parsed = value;
    for (let layers = 1; layers <= MAX_JSON_STRING_LAYERS; layers += 1) {
      const trimmed = parsed.trim();
      if (!["{", "[", "\""].includes(trimmed[0])) break;
      try {
        parsed = JSON.parse(parsed);
        if (parsed && typeof parsed === "object") {
          let redacted = JSON.stringify(redactValues(parsed, depth + 1));
          for (let encodedLayer = 1; encodedLayer < layers; encodedLayer += 1) {
            redacted = JSON.stringify(redacted);
          }
          return redacted;
        }
      } catch {
        break;
      }
      if (typeof parsed !== "string") break;
    }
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
  const chunks = [];
  let byteLength = 0;
  let truncated = false;
  for (const item of raw) {
    if (!item.bytes) continue;
    const chunk = new Uint8Array(item.bytes);
    const available = MAX_BODY_BYTES - byteLength;
    if (available <= 0) {
      truncated = true;
      continue;
    }
    const kept = chunk.subarray(0, available);
    chunks.push(kept);
    byteLength += kept.byteLength;
    if (kept.byteLength < chunk.byteLength) truncated = true;
  }
  if (chunks.length === 0) {
    return null;
  }
  const joined = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes: joined, truncated };
}

function omittedBody(kind) {
  return { kind, text: OMITTED_BODY, truncated: true, unsafeRaw: true };
}

function decodeFormData(formData) {
  const safeForm = Object.create(null);
  let previewBytes = 2;

  for (const name in formData) {
    if (!Object.hasOwn(formData, name)) continue;
    const originalValues = formData[name];
    if (name.length > MAX_BODY_BYTES) return omittedBody("form");
    let safeValues = REDACTED_VALUE;
    if (!SENSITIVE_NAME.test(name)) {
      safeValues = [];
      const values = Array.isArray(originalValues) ? originalValues : [originalValues];
      let valuesBytes = 2;
      for (const value of values) {
        if (typeof value === "string" && value.length > MAX_BODY_BYTES) return omittedBody("form");
        const safeValue = redactValues(value);
        valuesBytes += serializedBytes(safeValue) + 1;
        if (valuesBytes > MAX_BODY_BYTES) return omittedBody("form");
        safeValues.push(safeValue);
      }
    }

    const fieldBytes = serializedBytes({ [name]: safeValues });
    previewBytes += fieldBytes + 1;
    if (previewBytes > MAX_BODY_BYTES) return omittedBody("form");
    safeForm[name] = safeValues;
  }

  const limited = limitUtf8(JSON.stringify(safeForm, null, 2));
  return limited.truncated
    ? omittedBody("form")
    : { kind: "form", ...limited, unsafeRaw: false };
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
    return decodeFormData(requestBody.formData);
  }

  const raw = requestBody?.raw && joinRawBytes(requestBody.raw);
  if (!raw) {
    return { kind: "empty", text: "", truncated: false, unsafeRaw: false };
  }

  if (raw.truncated) {
    return omittedBody("raw");
  }
  const decoded = new TextDecoder().decode(raw.bytes);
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

function serializedBytes(value) {
  return new TextEncoder().encode(JSON.stringify(value) ?? "").byteLength;
}

export function fitCaptureStatesForSession(captureStates, maximumBytes = MAX_CAPTURE_SESSION_BYTES) {
  const fitted = Object.fromEntries(Object.entries(captureStates).map(([key, state]) => [key, {
    ...state,
    omittedRecords: Number(state.omittedRecords) || 0,
    records: [...(state.records || [])],
  }]));

  for (const state of Object.values(fitted)) {
    const kept = [];
    for (const record of state.records) {
      if (serializedBytes(record) > MAX_RECORD_BYTES) {
        state.omittedRecords += 1;
      } else {
        kept.push(record);
      }
    }
    state.records = kept;
  }

  let totalBytes = serializedBytes(fitted);
  if (totalBytes > maximumBytes) {
    const candidates = Object.entries(fitted).flatMap(([key, state]) => state.records.map((record, index) => ({
      key,
      index,
      startedAt: record.startedAt ?? 0,
      bytes: serializedBytes(record),
    }))).sort((left, right) => left.startedAt - right.startedAt
      || left.key.localeCompare(right.key)
      || left.index - right.index);
    const omittedIndexes = new Map();
    for (const candidate of candidates) {
      if (totalBytes <= maximumBytes) break;
      const indexes = omittedIndexes.get(candidate.key) ?? new Set();
      indexes.add(candidate.index);
      omittedIndexes.set(candidate.key, indexes);
      totalBytes -= candidate.bytes;
    }
    for (const [key, indexes] of omittedIndexes) {
      fitted[key].records = fitted[key].records.filter((_, index) => !indexes.has(index));
      fitted[key].omittedRecords += indexes.size;
    }
  }

  return fitted;
}
