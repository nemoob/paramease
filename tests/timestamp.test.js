import test from "node:test";
import assert from "node:assert/strict";
import {
  currentTimestamps,
  formatLocalDateTime,
  localTimeZone,
  parseTimestampInput,
  timestampPrecision,
} from "../extension/timestamp.js";

test("recognizes time-like keys without treating numeric IDs as timestamps", () => {
  assert.equal(timestampPrecision("ts", "1720958400"), "seconds");
  assert.equal(timestampPrecision("request_time", "1720958400000"), "milliseconds");
  assert.equal(timestampPrecision("startTime", "1720958400"), "seconds");
  assert.equal(timestampPrecision("uid", "1720958400"), null);
  assert.equal(timestampPrecision("timestamp", "not-a-time"), null);
});

test("converts seconds, milliseconds, and ISO local input", () => {
  assert.equal(parseTimestampInput("1720958400"), 1720958400000);
  assert.equal(parseTimestampInput("1720958400000"), 1720958400000);
  assert.equal(Number.isFinite(parseTimestampInput("2026-07-14T12:00:00")), true);
  assert.equal(parseTimestampInput("invalid"), null);
  assert.equal(parseTimestampInput(""), null);
  assert.equal(parseTimestampInput("2026"), null);
  assert.equal(parseTimestampInput("0"), null);
  assert.equal(parseTimestampInput("12"), null);
  assert.equal(parseTimestampInput("2026-02-30T12:00:00"), null);
});

test("generates current values from an injected clock", () => {
  assert.deepEqual(currentTimestamps(1720958400123), {
    seconds: "1720958400",
    milliseconds: "1720958400123",
  });
  assert.match(formatLocalDateTime(1720958400000), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.ok(localTimeZone());
});
