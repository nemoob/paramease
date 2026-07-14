/**
 * @typedef {{ id: string, key: string, value: string }} ParamRow
 */

/**
 * @param {string} input
 * @returns {ParamRow[]}
 */
export function parseUrl(input) {
  const url = new URL(input);
  return Array.from(url.searchParams.entries(), ([key, value], index) => ({
    id: `row-${index}`,
    key,
    value,
  }));
}

/**
 * @param {string} input
 * @returns {ParamRow[]}
 */
export function parseImportInput(input) {
  const value = input.trim();
  if (!value) throw new TypeError("Import input is empty");

  let url;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
    url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new TypeError("Unsupported import URL");
    }
  } else {
    const query = value.startsWith("?") ? value.slice(1) : value;
    url = new URL(`https://paramease.invalid/?${query}`);
  }

  const rows = parseUrl(url.toString());
  if (rows.length === 0) throw new TypeError("Import input has no parameters");
  return rows;
}

/**
 * @param {string} input
 * @param {ParamRow[]} rows
 * @returns {string}
 */
export function buildUrl(input, rows) {
  const url = new URL(input);
  const rawRows = url.search.slice(1).split("&").filter(Boolean);
  const originalRows = new Map(parseUrl(input).map((row, index) => [
    row.id,
    { ...row, raw: rawRows[index] },
  ]));
  const query = rows.filter((row) => row.enabled !== false).map((row) => {
    const original = originalRows.get(row.id);
    if (original?.key === row.key && original.value === row.value) {
      return original.raw;
    }
    const params = new URLSearchParams();
    params.append(row.key, row.value);
    return params.toString();
  }).join("&");
  url.search = query ? `?${query}` : "";
  return url.toString();
}

/**
 * @param {ParamRow & { enabled?: boolean }} row
 * @param {ParamRow[]} originalRows
 * @returns {"unchanged" | "modified" | "added" | "disabled"}
 */
export function getRowState(row, originalRows) {
  if (row.enabled === false) return "disabled";
  const original = originalRows.find(({ id }) => id === row.id);
  if (!original) return "added";
  return original.key === row.key && original.value === row.value ? "unchanged" : "modified";
}

/**
 * @param {ParamRow[]} originalRows
 * @param {(ParamRow & { enabled?: boolean })[]} rows
 * @returns {number}
 */
export function countRowChanges(originalRows, rows) {
  const changed = rows.filter((row) => getRowState(row, originalRows) !== "unchanged").length;
  const currentIds = new Set(rows.map(({ id }) => id));
  return changed + originalRows.filter(({ id }) => !currentIds.has(id)).length;
}

/**
 * @param {ParamRow[]} rows
 * @param {string} query
 * @returns {ParamRow[]}
 */
export function filterRows(rows, query) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return rows;
  }
  return rows.filter(({ key, value }) =>
    `${key}\n${value}`.toLocaleLowerCase().includes(normalizedQuery),
  );
}

/**
 * @param {string} value
 * @returns {string}
 */
export function encodeParamValue(value) {
  const params = new URLSearchParams();
  params.append("value", value);
  return params.toString().slice("value=".length);
}

/**
 * @param {string} key
 * @returns {string | null}
 */
export function validateNewParamKey(key) {
  return key.trim() ? null : "请输入参数名";
}
