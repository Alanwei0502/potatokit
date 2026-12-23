// 手機舉牌核心：node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../tools/sign/sign.js");

// 假的量字：中文 1、其他 0.5
const measure = (s) => Array.from(s).reduce((n, c) => n + (/[\u3000-\u9fff\uff00-\uffef]/.test(c) ? 1 : 0.5), 0);

test("clampSettings：不認得的值用預設，文字會截短", () => {
  assert.deepEqual(S.clampSettings(null), S.defaults);
  assert.deepEqual(S.clampSettings({ mode: "x", color: "toString", speed: "constructor", text: 3 }), S.defaults);
  assert.equal(S.clampSettings({ text: "字".repeat(500) }).text.length, S.MAX_TEXT);
  assert.equal(S.clampSettings({ mode: "scroll", hold: "portrait" }).hold, "portrait");
});

test("tokenize：中文拆字、英文不拆、標點黏著前後的字", () => {
  assert.deepEqual(S.tokenize("歡迎Mr. Wang！"), ["歡", "迎", "Mr.", " ", "Wang！"]);
  assert.deepEqual(S.tokenize("「你好」"), ["「你", "好」"]);
  assert.deepEqual(S.tokenize("好!!"), ["好!!"]);
});

test("tokenize：組合 emoji 不會被拆壞", () => {
  assert.deepEqual(S.tokenize("👨‍👩‍👧愛"), ["👨‍👩‍👧", "愛"]);
});

test("fit：結果塞得進框，而且再大一點就塞不下", () => {
  for (const [text, w, h] of [["歡迎王小明", 800, 360], ["歡迎王小明", 360, 800], ["Welcome home Alan", 800, 360], ["第一行\n第二行比較長", 500, 300]]) {
    const { size, lines } = S.fit(text, w, h, measure);
    assert.ok(size > 0);
    assert.ok(lines.length * S.LINE * size <= h + 0.01, text);
    for (const l of lines) assert.ok(measure(l) * size <= w + 0.01, l);
    assert.equal(lines.join("").replace(/\s/g, ""), text.replace(/\s/g, ""));
  }
});

test("fit：斷行平均，不會最後一行只剩一個字", () => {
  const { lines } = S.fit("一二三四五六", 450, 260, measure);
  assert.deepEqual(lines, ["一二三", "四五六"]);
});

test("fit：保留使用者的換行與空行", () => {
  assert.deepEqual(S.fit("甲\n\n乙", 500, 300, measure).lines, ["甲", "", "乙"]);
});

test("marquee：字越長跑越久、速度越快時間越短", () => {
  const short = S.marquee(4, 800, 360, "normal"), long = S.marquee(20, 800, 360, "normal");
  assert.ok(long.duration > short.duration);
  assert.ok(S.marquee(4, 800, 360, "fast").duration < short.duration);
  assert.equal(S.oneLine(" 安可\n 再一首 "), "安可　再一首");
});
