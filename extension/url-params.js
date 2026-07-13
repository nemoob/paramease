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
 * @param {ParamRow[]} rows
 * @returns {string}
 */
export function buildUrl(input, rows) {
  const url = new URL(input);
  url.search = "";
  for (const row of rows) {
    url.searchParams.append(row.key, row.value);
  }
  return url.toString();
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
