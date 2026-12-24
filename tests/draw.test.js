// 抽獎機核心：node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../tools/draw/draw.js");

// 固定的亂數，測試結果才會每次一樣
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}
const labels = (r) => r.people.map((p) => p.label);
const make = (n, prizes) => D.clampState({ mode: "numbers", from: "1", to: String(n), prizes });
const P = (id, count, all) => ({ id, name: id, count: String(count), all: !!all });

test("parseNames：一行一人、去空白、重複只算一次、Excel 多欄接起來", () => {
  const r = D.parseNames(" 王小明 \r\n\n業務部\t李小華\n王小明\n");
  assert.deepEqual(labels(r), ["王小明", "業務部 李小華"]);
  assert.equal(r.dup, 1);
});

test("parseNames：只有一行才用頓號、逗號拆", () => {
  assert.deepEqual(labels(D.parseNames("王小明、李小華，Amy, Bob")), ["王小明", "李小華", "Amy", "Bob"]);
  assert.deepEqual(labels(D.parseNames("Wang, Alan\nLee, Amy")), ["Wang, Alan", "Lee, Amy"]);
  assert.deepEqual(labels(D.parseNames("")), []);
});

test("parseNames：超過人數上限會回報", () => {
  const r = D.parseNames(Array.from({ length: D.MAX_PEOPLE + 3 }, (_, i) => "a" + i).join("\n"));
  assert.equal(r.people.length, D.MAX_PEOPLE);
  assert.equal(r.over, 3);
});

test("parseNumbers：範圍、反過來填、全形、跳過的號碼", () => {
  assert.deepEqual(labels(D.parseNumbers("１", "5", "")), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(labels(D.parseNumbers("5", "3", "")), ["3", "4", "5"]);
  const r = D.parseNumbers("1", "10", "4， 7 ～ 9、99");
  assert.deepEqual(labels(r), ["1", "2", "3", "5", "6", "10"]);
  assert.equal(r.skipped, 4);
  assert.equal(D.parseNumbers("", "10", "").error, "empty");
  assert.equal(D.parseNumbers("-3", "10", "").error, "empty");
  assert.equal(D.parseNumbers("1", "9999999", "").error, "big");
});

test("clampState：壞掉的資料不會讓頁面掛掉", () => {
  for (const bad of [null, 3, "x", { prizes: 1, winners: {} }, { prizes: [null, { id: 3 }], winners: [null] }]) {
    const s = D.clampState(bad);
    assert.deepEqual([s.mode, s.prizes, s.winners, s.current, s.batch], ["names", [], [], "", "all"]);
  }
  const w = { prize: "a", key: "#:1", label: "1" };
  const s = D.clampState({ prizes: [P("a", 2), P("a", 9)], winners: [w, w, { ...w, prize: "gone" }], current: "gone" });
  assert.equal(s.prizes.length, 1);
  assert.equal(s.winners.length, 1);
  assert.equal(s.current, "a");
});

test("randomInt：超出整數倍的值會丟掉重抽", () => {
  const seq = [4294967295, 5];   // 2^32 不是 3 的倍數，最後一個值要丟掉
  assert.equal(D.randomInt(3, () => seq.shift()), 2);
  assert.equal(seq.length, 0);
});

test("pick：每個人的機會差不多", () => {
  const rand = seeded(1), hits = Array(10).fill(0), rounds = 20000;
  const list = hits.map((_, i) => i);
  for (let i = 0; i < rounds; i++) for (const x of D.pick(list, 3, rand)) hits[x]++;
  for (const h of hits) assert.ok(Math.abs(h - rounds * 0.3) < rounds * 0.015, String(hits));
  assert.deepEqual(list, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("draw：一般獎不重複中獎，不超過名額，人不夠就抽到沒人", () => {
  const s = make(10, [P("a", 6), P("b", 6)]), rand = seeded(2);
  s.winners.push(...D.draw(s, "a", 4, rand));
  assert.equal(D.remaining(s, "a"), 2);
  s.winners.push(...D.draw(s, "a", "all", rand));
  assert.equal(D.winnersOf(s, "a").length, 6);
  assert.deepEqual(D.draw(s, "a", 1, rand), []);
  s.winners.push(...D.draw(s, "b", "all", rand));
  assert.equal(D.winnersOf(s, "b").length, 4);
  assert.equal(new Set(s.winners.map((w) => w.key)).size, 10);
  assert.equal(D.nextPrize(s, "a"), null);
});

test("draw：加碼獎所有人都能抽，也不影響之後的一般獎", () => {
  const s = make(5, [P("a", 5), P("bonus", 5, true), P("bonus2", 5, true)]), rand = seeded(3);
  s.winners.push(...D.draw(s, "bonus", 5, rand));
  assert.equal(D.eligible(s, "bonus").length, 0);
  assert.equal(D.eligible(s, "a").length, 5);
  s.winners.push(...D.draw(s, "a", 5, rand));
  assert.equal(D.eligible(s, "bonus2").length, 5);
});

test("取消得獎：名額空出來，人不會再被抽到；補滿後就不能恢復", () => {
  const s = make(3, [P("a", 1), P("bonus", 3, true)]), rand = seeded(4);
  D.record(s, D.draw(s, "a", 1, rand));
  const gone = s.winners[0];
  D.cancel(s, gone, false);
  assert.equal(D.remaining(s, "a"), 1);
  assert.equal(D.canRestore(s, gone), true);
  for (const id of ["a", "bonus"]) assert.ok(!D.eligible(s, id).some((p) => p.key === gone.key));
  D.record(s, D.draw(s, "a", 1, rand));
  assert.equal(D.canRestore(s, gone), false);
});

test("放回名單：可以再抽到，又中同一個獎時只留一筆紀錄", () => {
  const s = make(1, [P("a", 1)]), rand = seeded(5);
  D.record(s, D.draw(s, "a", 1, rand));
  D.cancel(s, s.winners[0], false);
  assert.equal(D.eligible(s, "a").length, 0);
  assert.equal(D.canRejoin(s, s.winners[0]), true);
  D.rejoin(s, s.winners[0]);
  assert.equal(D.canRejoin(s, s.winners[0]), false);
  assert.equal(D.eligible(s, "a").length, 1);
  D.record(s, D.draw(s, "a", 1, rand));
  assert.equal(s.winners.length, 1);
  assert.equal(s.winners[0].void, false);
});

test("放回名單：已經中了其他一般獎就不行，加碼獎不算", () => {
  const s = make(1, [P("a", 1), P("b", 1), P("bonus", 1, true)]);
  const win = (prize) => ({ prize, key: "#:1", label: "1", void: false, back: false });
  s.winners = [win("a"), win("bonus")];
  const [a, bonus] = s.winners;
  D.cancel(s, bonus, true);            // 還中著 a，不能放回
  assert.deepEqual([bonus.void, bonus.back], [true, false]);
  D.restore(bonus);
  D.cancel(s, a, true);                // 只剩加碼獎，可以放回
  assert.deepEqual([a.void, a.back], [true, true]);
  assert.equal(D.eligible(s, "b").length, 1);
  D.record(s, [win("b")]);             // 放回後中了別的一般獎，原本的就不能恢復
  assert.equal(D.canRestore(s, a), false);
});

test("取消與放回的狀態存檔後讀得回來，舊資料也看得懂", () => {
  const w = { prize: "a", key: "#:1", label: "1", void: true };
  const load = (x) => D.clampState({ prizes: [P("a", 2)], winners: [x] }).winners[0].back;
  assert.equal(load(w), false);
  assert.equal(load({ ...w, back: true }), true);
  assert.equal(load({ ...w, void: false, back: true }), false);
});

test("名單中途增減，已經中獎的人不受影響", () => {
  const s = D.clampState({ names: "甲\n乙", prizes: [P("a", 1), P("b", 5)] });
  s.winners.push({ prize: "a", key: "n:乙", label: "乙", void: false });
  s.names = "新來的\n乙\n甲";
  assert.deepEqual(D.eligible(s, "b").map((p) => p.label), ["新來的", "甲"]);
});

test("nextPrize：往後找，找完再從頭", () => {
  const s = make(20, [P("a", 1), P("b", 0), P("c", 1)]);
  assert.equal(D.nextPrize(s, "a").id, "c");
  assert.equal(D.nextPrize(s, "c").id, "a");
});

test("layout：1 位到 500 位都塞得進大螢幕", () => {
  const { padX, height, gap } = D.CELL;
  for (const n of [1, 2, 7, 30, 500]) {
    for (const [w, h] of [[1920, 800], [360, 500]]) {
      const { cols, size } = D.layout(n, 3, w, h);
      const rows = Math.ceil(n / cols);
      assert.ok(size > 0);
      assert.ok((cols * (3 + padX) + (cols - 1) * gap) * size <= w + 0.01);
      assert.ok((rows * height + (rows - 1) * gap) * size <= h + 0.01);
    }
  }
});
