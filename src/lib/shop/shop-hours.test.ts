import assert from "node:assert/strict";
import { test } from "node:test";
import { bangkokClock, durationText, hoursState, normalizeTime, parseTime } from "./shop-hours.ts";

// Bangkok = UTC+7, so 23:00 Bangkok on 8 Dec = 16:00 UTC.
const bkk = (hhmm: string, day = 8) => {
  const [h, m] = hhmm.split(":").map(Number);
  return Date.UTC(2026, 11, day, h - 7, m);
};
const hours = { hoursOn: "on", openTime: "23:00", closeTime: "02:00" };

test("times parse and normalise", () => {
  assert.equal(parseTime("23:00"), 1380);
  assert.equal(parseTime("9.30"), 570);
  assert.equal(normalizeTime(" 2:00 "), "02:00");
  for (const bad of ["24:00", "12:60", "noon", "", null, "1230"]) assert.equal(parseTime(bad), null, String(bad));
});

test("23:00-02:00 crosses midnight", () => {
  assert.equal(hoursState(hours, bkk("22:59")).open, false);
  assert.equal(hoursState(hours, bkk("23:00")).open, true);
  assert.equal(hoursState(hours, bkk("00:30")).open, true);
  assert.equal(hoursState(hours, bkk("01:59")).open, true);
  assert.equal(hoursState(hours, bkk("02:00")).open, false);
  assert.equal(hoursState(hours, bkk("12:00")).open, false);
});

test("minutes until the next change", () => {
  assert.equal(hoursState(hours, bkk("22:00")).minutesToChange, 60);
  assert.equal(hoursState(hours, bkk("01:30")).minutesToChange, 30);
  assert.equal(hoursState(hours, bkk("02:00")).minutesToChange, 21 * 60);
});

test("same-day range and switched off", () => {
  const day = { hoursOn: "on", openTime: "09:00", closeTime: "18:00" };
  assert.equal(hoursState(day, bkk("08:59")).open, false);
  assert.equal(hoursState(day, bkk("12:00")).open, true);
  assert.equal(hoursState(day, bkk("18:00")).open, false);
  const off = hoursState({ ...hours, hoursOn: "off" }, bkk("12:00"));
  assert.equal(off.open, true);
  assert.equal(off.enforced, false);
  // Broken or equal times never lock the shop.
  assert.equal(hoursState({ hoursOn: "on", openTime: "x", closeTime: "02:00" }, bkk("12:00")).open, true);
  assert.equal(hoursState({ hoursOn: "on", openTime: "02:00", closeTime: "02:00" }, bkk("12:00")).open, true);
});

test("Bangkok clock and durations", () => {
  assert.equal(bangkokClock(bkk("23:05")), "23:05:00");
  assert.equal(bangkokClock(bkk("00:01", 9)), "00:01:00");
  assert.equal(durationText(65, "th"), "1 ชม. 5 นาที");
  assert.equal(durationText(120, "en"), "2 h");
  assert.equal(durationText(0, "th"), "0 นาที");
});
