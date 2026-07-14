const TEN_DIGITS = /^\d{10}$/;
const THIRTEEN_DIGITS = /^\d{13}$/;
const TIME_LIKE_KEY = /^(?:ts|timestamp|time|starttime|endtime|.*(?:_time|time|_timestamp|timestamp))$/i;
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * @param {string} key
 * @param {string} value
 * @returns {"seconds" | "milliseconds" | null}
 */
export function timestampPrecision(key, value) {
  if (!TIME_LIKE_KEY.test(key)) return null;
  if (TEN_DIGITS.test(value)) return "seconds";
  if (THIRTEEN_DIGITS.test(value)) return "milliseconds";
  return null;
}

/**
 * @param {string} value
 * @returns {number | null}
 */
export function parseTimestampInput(value) {
  const input = value.trim();
  if (!input) return null;
  let milliseconds;
  if (TEN_DIGITS.test(input)) {
    milliseconds = Number(input) * 1000;
  } else if (THIRTEEN_DIGITS.test(input)) {
    milliseconds = Number(input);
  } else {
    const match = input.match(LOCAL_DATE_TIME);
    if (!match) return null;
    const [, yearText, monthText, dayText, hourText, minuteText, secondText = "0"] = match;
    const parts = [yearText, monthText, dayText, hourText, minuteText, secondText].map(Number);
    const [year, month, day, hour, minute, second] = parts;
    const date = new Date(year, month - 1, day, hour, minute, second);
    const valid = date.getFullYear() === year
      && date.getMonth() === month - 1
      && date.getDate() === day
      && date.getHours() === hour
      && date.getMinutes() === minute
      && date.getSeconds() === second;
    if (!valid) return null;
    milliseconds = date.getTime();
  }
  return Number.isFinite(milliseconds) && !Number.isNaN(new Date(milliseconds).getTime())
    ? milliseconds
    : null;
}

/**
 * @param {number} now
 * @returns {{ seconds: string, milliseconds: string }}
 */
export function currentTimestamps(now = Date.now()) {
  return {
    seconds: String(Math.floor(now / 1000)),
    milliseconds: String(now),
  };
}

/**
 * @param {number} milliseconds
 * @returns {string}
 */
export function formatLocalDateTime(milliseconds) {
  return new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(milliseconds)).replace(",", "");
}

/**
 * @returns {string}
 */
export function localTimeZone() {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (timeZone) return timeZone;
  const minutes = -new Date().getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  const hours = String(Math.floor(Math.abs(minutes) / 60)).padStart(2, "0");
  const remainder = String(Math.abs(minutes) % 60).padStart(2, "0");
  return `UTC${sign}${hours}:${remainder}`;
}
