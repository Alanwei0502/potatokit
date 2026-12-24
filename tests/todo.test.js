// 懶人待辦核心：node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../tools/todo/todo.js");
const P = require("../tools/todo/potato.js");

const at = (y, m, d, h, min) => new Date(y, m - 1, d, h || 12, min || 0).getTime();
const NOW = at(2026, 12, 24);          // 星期四
const daysAgo = (n) => at(2026, 12, 24 - n);
const make = (items) => T.clampState({ items: items.map((it, i) => ({ id: i + 1, text: "事" + (i + 1), created: NOW, ...it })) }, NOW);
const texts = (rows) => rows.map((r) => r.text);
const on = (rows) => rows.filter((r) => r.on).map((r) => r.text);

// ---------- 發芽 ----------
test("發芽：3、7、14 天各長一階，用日曆天算", () => {
  const stage = (n) => T.stageOf({ created: daysAgo(n), done: 0 }, NOW);
  assert.deepEqual([0, 2, 3, 6, 7, 13, 14, 100].map(stage), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(T.ageOf({ created: at(2026, 12, 23, 23, 59), done: 0 }, at(2026, 12, 24, 0, 1)), 1);
});

test("發芽：做完就停在那天；時間被往回調也不會是負的", () => {
  assert.equal(T.stageOf({ created: daysAgo(20), done: daysAgo(16) }, NOW), 1);
  assert.equal(T.ageOf({ created: NOW, done: 0 }, daysAgo(5)), 0);
});

// ---------- 狀態 ----------
test("clampState：壞掉的資料丟掉，編號不會重複用到", () => {
  const s = T.clampState({ items: [null, { id: 1, text: "  a  b " }, { id: 1, text: "重複" }, { id: 7, text: "c", size: 99, done: "x" }, { id: 3, text: " " }], next: 2, old: -1, pick: { id: 5 } }, NOW);
  assert.deepEqual(s.items.map((it) => [it.id, it.text, it.size, it.created, it.done]), [[1, "a b", 0, NOW, 0], [7, "c", 0, NOW, 0]]);
  assert.deepEqual([s.next, s.old, s.pick], [8, 0, null]);
  for (const bad of [null, "x", [], { items: {} }]) assert.deepEqual(T.clampState(bad, NOW).items, []);
});

test("add：加在最上面、順序不變；滿了只加得下的", () => {
  const s = make([{}]);
  T.add(s, ["a", " ", "b"], NOW);
  assert.deepEqual(s.items.map((it) => it.text), ["a", "b", "事1"]);
  assert.equal(T.add(s, Array(600).fill("x"), NOW).length, T.MAX_OPEN - 3);
  assert.equal(T.add(s, ["y"], NOW).length, 0);
});

test("刪除、拆小都可以復原到原位", () => {
  const s = make([{}, {}, {}]), before = JSON.stringify(s.items);
  const gone = T.remove(s, 2);
  T.putBack(s, gone);
  T.putBack(s, gone);   // 按兩次也只有一件
  assert.equal(JSON.stringify(s.items), before);

  const r = T.split(s, 2, ["甲", "", "乙"], NOW);
  assert.deepEqual(s.items.map((it) => it.text), ["事1", "甲", "乙", "事3"]);
  T.unsplit(s, r);
  assert.equal(JSON.stringify(s.items), before);
  assert.equal(T.split(s, 2, [" "], NOW), null);
  assert.equal(JSON.stringify(s.items), before);
});

// ---------- 放太久要問 ----------
test("toAsk：放最久的先問，回答過隔 7 天才再問", () => {
  const s = make([{ created: daysAgo(13) }, { created: daysAgo(14) }, { created: daysAgo(30) }, { created: daysAgo(30), asked: daysAgo(6) }, { created: daysAgo(20), asked: daysAgo(7) }, { created: daysAgo(40), done: NOW }]);
  assert.deepEqual(T.toAsk(s, NOW).map((it) => it.id), [3, 5, 2]);
});

// ---------- 挑一件 ----------
test("pick：只挑做得完的，沒填多久的也算", () => {
  const s = make([{ size: 60 }, { size: 5 }, {}, { size: 5, done: NOW }]);
  assert.deepEqual(T.fits(s, 5).map((it) => it.id), [2, 3]);
  assert.deepEqual(T.fits(s, 60).map((it) => it.id), [1, 2, 3]);
  assert.equal(T.pick(make([{ size: 60 }]), 5, NOW), null);
  const all = make(T.SIZES.map((size) => ({ size })));   // 每一種時間都存得進去，時間越多能挑的越多
  assert.deepEqual(T.SIZES.map((m) => T.fits(all, m).length), T.SIZES.map((_, i) => i + 1));
});

test("pick：發芽的機會比較大", () => {
  const items = [{}, { created: daysAgo(14) }];   // 機會 1：8
  const chosen = (r) => T.pick(make(items), 5, NOW, () => r).id;
  assert.deepEqual([0, 0.11, 0.12, 0.999].map(chosen), [1, 1, 2, 2]);
});

test("pick：時間內再挑還是同一件，時間到才重新挑", () => {
  const s = make([{}, {}, {}]);
  assert.equal(T.pick(s, 5, NOW, () => 0).id, 1);
  assert.equal(T.pick(s, 60, NOW + 4 * 60000, () => 0.99).id, 1);
  assert.equal(T.currentPick(s, NOW + 5 * 60000), null);
  assert.equal(T.pick(s, 30, NOW + 5 * 60000, () => 0.99).id, 3);
  assert.equal(T.currentPick(s, NOW - 86400000), null);   // 時鐘被往回調，不會卡住
});

test("repick：只能換一次，不會換到同一件；做完就不算了", () => {
  const s = make([{}, {}, {}]);
  assert.equal(T.canRepick(s, NOW), false);
  T.pick(s, 5, NOW, () => 0);
  assert.equal(T.repick(s, NOW, () => 0).id, 2);
  assert.equal(T.repick(s, NOW, () => 0), null);
  T.complete(s, 2, NOW);
  assert.equal(T.currentPick(s, NOW), null);

  const one = make([{}, { size: 60 }]);
  T.pick(one, 5, NOW);
  assert.equal(T.canRepick(one, NOW), false);   // 沒有別件可以換
});

test("做完或刪掉就解除鎖定，復原後不會接著算；反悔也會解除", () => {
  const picked = () => { const s = make([{}, {}]); T.pick(s, 60, NOW, () => 0); return s; };
  const done = picked();
  T.complete(done, 1, NOW);
  T.undone(done, 1);
  assert.equal(T.currentPick(done, NOW), null);

  const gone = picked();
  T.putBack(gone, T.remove(gone, 1));
  assert.equal(T.currentPick(gone, NOW), null);

  const other = picked();   // 做完別件，不影響挑中的那件
  T.complete(other, 2, NOW);
  assert.equal(T.currentPick(other, NOW).id, 1);

  T.unpick(other);
  assert.equal(T.currentPick(other, NOW), null);
  assert.equal(T.openItems(other).length, 1);   // 事情還在清單上
});

// ---------- 收成 ----------
test("harvest：星期一開始算一週，分得出這週和上週", () => {
  assert.equal(T.weekStart(at(2026, 12, 27, 23), 0), new Date(2026, 11, 21).getTime());   // 星期日還是同一週
  const s = make([{ done: at(2026, 12, 21, 0, 1) }, { done: at(2026, 12, 20, 23, 59) }, { done: at(2026, 12, 14, 1) }, { done: at(2026, 12, 13) }, {}]);
  assert.deepEqual(T.harvest(s, NOW, 0).map((it) => it.id), [1]);
  assert.deepEqual(T.harvest(s, NOW, -1).map((it) => it.id), [3, 2]);
});

test("prune：上週以前的只留數量，總數不變", () => {
  const s = make([{ done: at(2026, 12, 13) }, { done: NOW }, { created: daysAgo(300) }]);
  assert.equal(T.total(s), 2);
  assert.equal(T.prune(s, NOW), 1);
  assert.deepEqual([T.total(s), s.old, s.items.map((it) => it.id)], [2, 1, [2, 3]]);
});

// ---------- 貼上變清單 ----------
test("parseText：去掉各種符號和編號", () => {
  const src = "- 買牛奶\n* 繳電費\n• 寄包裹\n1. 訂餐廳\n2) 洗車\n（3）倒垃圾\n四、澆花\n☐ 掃地\n- [ ] 拖地\n-曬衣服\n>  回信\n1. - 雙層";
  assert.deepEqual(on(T.parseText(src)), ["買牛奶", "繳電費", "寄包裹", "訂餐廳", "洗車", "倒垃圾", "澆花", "掃地", "拖地", "曬衣服", "回信", "雙層"]);
});

test("parseText：看起來像編號的內容要留著", () => {
  const src = ["3.5 吋硬碟", "7-11 拿包裹", "1:1 會議", "12/25 聚餐", "2 顆蛋", "-5 度要關水", "2026 報稅"];
  assert.deepEqual(texts(T.parseText(src.join("\n"))), src);
});

test("parseText：全部擠在一行也能拆", () => {
  assert.deepEqual(texts(T.parseText("買牛奶、繳電費；寄包裹")), ["買牛奶", "繳電費", "寄包裹"]);
  assert.deepEqual(texts(T.parseText("1. 買牛奶 2. 繳 3.5 元 3. 寄包裹")), ["買牛奶", "繳 3.5 元", "寄包裹"]);
  assert.deepEqual(texts(T.parseText("①買牛奶②繳電費")), ["買牛奶", "繳電費"]);
  assert.deepEqual(texts(T.parseText("1、買牛奶")), ["買牛奶"]);
  assert.deepEqual(texts(T.parseText("打給媽媽，問過年幾點到")), ["打給媽媽，問過年幾點到"]);
});

test("parseText：標題、打勾的、已經有的預設不加", () => {
  const rows = T.parseText("待辦事項：\n[x] 訂票\n☑ 報名\n買牛奶\n買牛奶\n繳電費\n-----\n\n2026/12/24（四）", ["繳電費"]);
  assert.deepEqual(rows.map((r) => [r.text, r.on, r.note]), [["待辦事項：", false, "title"], ["訂票", false, "done"], ["報名", false, "done"], ["買牛奶", true, ""], ["繳電費", false, "dup"]]);
});

test("parseText：LINE 匯出的聊天記錄只留訊息；太長的截短", () => {
  assert.deepEqual(texts(T.parseText("10:32\t王小明\t記得帶電腦\n下午03:05\tAmy\t訂會議室")), ["記得帶電腦", "訂會議室"]);
  const [r] = T.parseText("長".repeat(T.MAX_TEXT + 1));
  assert.deepEqual([r.text.length, r.on, r.note], [T.MAX_TEXT, true, "long"]);
  assert.deepEqual(T.parseText(""), []);
});

// ---------- 畫馬鈴薯 ----------
test("potato：同一顆每次都長一樣，不同顆不一樣", () => {
  assert.equal(P.potato(5, 2), P.potato(5, 2));
  assert.notEqual(P.potato(5, 2), P.potato(6, 2));
  assert.ok(!/NaN|undefined/.test([0, 1, 2, 3].map((n) => P.potato(9, n)).join("")));
});

test("pile：再多顆也都在框裡", () => {
  for (const n of [1, 7, 40, 300]) {
    const stages = Array.from({ length: n }, (_, i) => i % 4);
    const spots = P.pile(stages, 900, 500);
    assert.equal(spots.length, n);
    for (const p of spots) assert.ok(p.x >= -0.01 && p.y >= -0.01 && p.x + p.size <= 900.01 && p.y + p.size <= 500.01, `${n} 顆`);
  }
  assert.deepEqual(P.pile([], 900, 500), []);
});

test("card：文字會跳脫，不會弄壞圖片", () => {
  const svg = P.card([{ seed: 1, stage: 0 }], { title: "<b>&", range: "", big: "1", unit: "", lines: ['"x"'], foot: "" });
  assert.ok(svg.includes("&lt;b&gt;&amp;") && !svg.includes("<b>"));
});
