// 台電電費計算核心：node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { calcSeason, countSeasonDays, calculate, isSummerDay } = require("../tools/electricity/calc.js");
const RATES = require("../tools/electricity/rates.js");

// 測試用的固定費率，電價調整時測試不用跟著改
const FIXTURE = {
  summer: { startMonth: 6, startDay: 1, endMonth: 9, endDay: 30 },
  tiers: [
    { upTo: 100, summer: 2, nonSummer: 1 },
    { upTo: 200, summer: 4, nonSummer: 3 },
    { upTo: null, summer: 6, nonSummer: 5 },
  ],
};

test("累進級距：每月抄表", () => {
  const r = calcSeason(250, 1, "nonSummer", FIXTURE);
  assert.deepEqual(r.rows.map((x) => x.used), [100, 100, 50]);
  assert.equal(r.total, 100 * 1 + 100 * 3 + 50 * 5);
});

test("累進級距：兩個月抄表時級距度數乘以 2", () => {
  const r = calcSeason(250, 2, "summer", FIXTURE);
  assert.deepEqual(r.rows.map((x) => x.used), [200, 50, 0]);
  assert.equal(r.total, 200 * 2 + 50 * 4);
});

test("0 度不收錢、平均單價為 0", () => {
  const r = calculate({ kwh: 0, months: 2, summerRatio: 0 }, FIXTURE);
  assert.equal(r.total, 0);
  assert.equal(r.avgPrice, 0);
});

test("跨夏月時依天數比例加權，總額四捨五入", () => {
  const r = calculate({ kwh: 150, months: 1, summerRatio: 0.25 }, FIXTURE);
  const summer = 100 * 2 + 50 * 4, non = 100 * 1 + 50 * 3;
  assert.equal(r.exact, summer * 0.25 + non * 0.75);
  assert.equal(r.total, Math.round(r.exact));
});

test("夏月判斷包含 6/1 與 9/30", () => {
  const d = (s) => new Date(s + "T00:00:00Z");
  assert.equal(isSummerDay(d("2025-05-31"), FIXTURE), false);
  assert.equal(isSummerDay(d("2025-06-01"), FIXTURE), true);
  assert.equal(isSummerDay(d("2025-09-30"), FIXTURE), true);
  assert.equal(isSummerDay(d("2025-10-01"), FIXTURE), false);
});

test("計費天數：[上次抄表日, 本次抄表日)", () => {
  // 5/15–5/31 共 17 天、6/1–6/30 共 30 天、7/1–7/14 共 14 天
  assert.deepEqual(countSeasonDays("2025-05-15", "2025-07-15", FIXTURE), { total: 61, summer: 44, nonSummer: 17 });
  assert.equal(countSeasonDays("2025-07-15", "2025-07-15", FIXTURE), null);
  assert.equal(countSeasonDays("", "2025-07-15", FIXTURE), null);
});

test("目前的費率表格式正確", () => {
  assert.match(RATES.effectiveFrom, /^\d{4}-\d{2}-\d{2}$/);
  const caps = RATES.tiers.map((t) => t.upTo);
  assert.equal(caps.at(-1), null, "最後一級沒有上限");
  caps.slice(0, -1).forEach((c, i) => { if (i) assert.ok(c > caps[i - 1], "級距要由小到大"); });
  for (const t of RATES.tiers) {
    assert.ok(t.nonSummer > 0 && t.summer >= t.nonSummer, "夏月單價不低於非夏月");
  }
});
