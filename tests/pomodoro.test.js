// 番茄鐘狀態機：node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../tools/pomodoro/pomodoro.js");

const MIN = P.MIN;
const settings = (o) => P.clampSettings({ focus: 25, short: 5, long: 15, every: 2, autoBreak: true, autoFocus: true, ...o });

test("clampSettings：超出範圍會夾住、非數字用預設值", () => {
  const s = P.clampSettings({ focus: 999, short: 0, long: "abc", every: 3.6 });
  assert.equal(s.focus, P.limits.focus[1]);
  assert.equal(s.short, P.limits.short[0]);
  assert.equal(s.long, P.defaults.long);
  assert.equal(s.every, 4);
  assert.deepEqual(P.clampSettings(null), P.defaults);
});

test("clampSettings：舊版的 auto 沿用到兩個開關", () => {
  const s = P.clampSettings({ auto: false });
  assert.equal(s.autoBreak, false);
  assert.equal(s.autoFocus, false);
});

test("開始、暫停、繼續：以結束時間計時", () => {
  const s = settings();
  const tm = P.fresh(s);
  P.start(tm, 0);
  assert.equal(P.remaining(tm, 10 * MIN), 15 * MIN);
  P.pause(tm, 10 * MIN);
  assert.equal(P.remaining(tm, 99 * MIN), 15 * MIN, "暫停時不會減少");
  P.start(tm, 100 * MIN);
  assert.equal(tm.endAt, 115 * MIN);
});

test("時間到換下一段；滿 every 個番茄後換長休息", () => {
  const s = settings({ every: 2 });
  const tm = P.fresh(s);
  P.start(tm, 0);
  let ev = P.tick(tm, s, 25 * MIN);
  assert.equal(ev.was, "focus");
  assert.equal(ev.natural, true);
  assert.equal(tm.phase, "short");
  assert.equal(tm.round, 1);
  P.tick(tm, s, 30 * MIN);                 // 短休息結束 → 專注
  ev = P.tick(tm, s, 55 * MIN);            // 第二個番茄
  assert.equal(tm.phase, "long");
  P.tick(tm, s, 70 * MIN);                 // 長休息結束，重新算一輪
  assert.equal(tm.phase, "focus");
  assert.equal(tm.round, 0);
});

test("還沒到時間 tick 不做事", () => {
  const s = settings();
  const tm = P.fresh(s);
  P.start(tm, 0);
  assert.equal(P.tick(tm, s, 24 * MIN), null);
});

test("提早跳過不算一個番茄，但專注時間照實算", () => {
  const s = settings();
  const tm = P.fresh(s);
  P.start(tm, 0);
  const ev = P.skip(tm, s, 10 * MIN);
  assert.equal(ev.natural, false);
  assert.equal(tm.round, 0);
  const st = P.record(null, ev, 10 * MIN);
  assert.equal(st.count, 0);
  assert.equal(st.ms, 10 * MIN);
});

test("離開很久才回來：只結算原本那一段，不憑空多算", () => {
  const s = settings();
  const tm = P.fresh(s);
  P.start(tm, 0);
  const ev = P.tick(tm, s, 500 * MIN);
  assert.equal(ev.late, 500 * MIN - 25 * MIN);
  assert.equal(tm.round, 1);
  assert.equal(tm.phase, "short");
  assert.equal(tm.status, "idle", "下一段停在開頭");
  assert.equal(tm.left, 5 * MIN);
});

test("自然結束的番茄記到今天", () => {
  const s = settings();
  const tm = P.fresh(s);
  const t0 = new Date(2026, 0, 1, 9, 0).getTime();
  P.start(tm, t0);
  const ev = P.tick(tm, s, t0 + 25 * MIN);
  const st = P.record(null, ev, t0 + 25 * MIN);
  assert.equal(st.count, 1);
  assert.equal(st.ms, 25 * MIN);
  assert.equal(st.day, "2026-01-01");
});

test("mmss：無條件進位到秒", () => {
  assert.equal(P.mmss(25 * MIN), "25:00");
  assert.equal(P.mmss(61001), "01:02");
  assert.equal(P.mmss(0), "00:00");
});
