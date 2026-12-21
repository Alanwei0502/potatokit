// 分帳計算核心：node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { parse, simple, settle, minTransfers } = require("../tools/split/split.js");

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

test("parse：轉成「分」，接受全形、千分位、加總", () => {
  assert.equal(parse("120"), 12000);
  assert.equal(parse("１２０+80"), 20000);
  assert.equal(parse("1,234.5"), 123450);
  assert.equal(parse("$ 99 元"), 9900);
  assert.equal(parse("0.1+0.2"), 30);
  assert.equal(parse(""), null);
  assert.equal(parse(null), null);
  assert.ok(Number.isNaN(parse("abc")));
  assert.ok(Number.isNaN(parse("1-2")));
});

test("simple：服務費＋進位到 1 元，多收的列在 extra", () => {
  const r = simple({ total: 100000, people: 3, svc: 10, step: 100 });
  assert.equal(r.sum, 110000);
  assert.equal(r.each, 36700);
  assert.equal(r.extra, 36700 * 3 - 110000);
});

test("simple：整除時不會多收", () => {
  const r = simple({ total: 90000, people: 3 });
  assert.equal(r.each, 30000);
  assert.equal(r.extra, 0);
});

test("settle：平均分，代墊的人收回", () => {
  const r = settle({
    members: ["a", "b", "c"],
    expenses: [{ id: 1, payer: "a", method: "equal", amount: 30000 }],
  });
  assert.deepEqual(r.net, { a: 20000, b: -10000, c: -10000 });
  assert.equal(r.total, 30000);
  assert.deepEqual(r.transfers.map((t) => [t.from, t.to, t.amount]).sort(), [["b", "a", 10000], ["c", "a", 10000]]);
});

test("settle：取消勾選的人不分這筆", () => {
  const r = settle({
    members: ["a", "b", "c"],
    expenses: [{ id: 1, payer: "a", method: "equal", amount: 20000, who: { c: false } }],
  });
  assert.deepEqual(r.net, { a: 10000, b: -10000, c: 0 });
});

test("settle：各付各的，服務費按比例分攤", () => {
  const r = settle({
    members: ["a", "b"],
    expenses: [{ id: 1, payer: "a", method: "items", items: { a: 10000, b: 30000 }, svc: 10 }],
  });
  assert.equal(r.total, 44000);
  assert.deepEqual(r.net, { a: 33000, b: -33000 });
});

test("settle：除不盡時取整到元，大家加起來剛好是 0", () => {
  const r = settle({
    members: ["a", "b", "c"],
    expenses: [{ id: 1, payer: "a", method: "equal", amount: 10000 }],
  });
  assert.equal(sum(r.net), 0);
  for (const v of Object.values(r.net)) assert.ok(v % 100 === 0, `${v} 不是整數元`);
});

test("settle：付款人不在名單、金額無效的花費會被略過", () => {
  const r = settle({
    members: ["a", "b"],
    expenses: [
      { id: 1, payer: "x", method: "equal", amount: 1000 },
      { id: 2, payer: "a", method: "equal", amount: 0 },
    ],
  });
  assert.equal(r.total, 0);
  assert.deepEqual(r.used, []);
  assert.deepEqual(r.transfers, []);
});

test("minTransfers：金額剛好相等的人優先配對", () => {
  const out = minTransfers({ a: 500, b: -500, c: 300, d: -300 });
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((t) => [t.from, t.to, t.amount]).sort(), [["b", "a", 500], ["d", "c", 300]]);
});

test("minTransfers：轉完之後每個人都結清", () => {
  const net = { a: 700, b: 200, c: -400, d: -350, e: -150 };
  const left = { ...net };
  for (const t of minTransfers(net)) { left[t.from] += t.amount; left[t.to] -= t.amount; }
  assert.ok(Object.values(left).every((v) => v === 0));
});
