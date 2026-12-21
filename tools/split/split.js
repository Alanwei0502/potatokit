// 分帳計算核心：全部用「分」（金額 × 100 的整數）計算，避免小數誤差。
(function (root) {
  // 把使用者打的字轉成「分」。接受全形數字、千分位逗號，也可以打 120+80 直接加總。
  function parse(input) {
    if (input == null) return null;
    let s = String(input)
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[．。]/g, ".")
      .replace(/[＋]/g, "+")
      .replace(/[,，\s$元]/g, "");
    if (!s) return null;
    if (!/^\+?\d*\.?\d+(\+\d*\.?\d+)*\+?$/.test(s)) return NaN;
    const total = s.split("+").filter(Boolean).reduce((a, x) => a + Number(x), 0);
    return Math.round(total * 100);
  }

  // 一張帳單平分。step：每人金額進位到多少「分」（1 = 算到小數、100 = 1 元、1000 = 10 元）
  function simple({ total, people, svc = 0, step = 100 }) {
    const sum = Math.round(total * (1 + svc / 100));
    const exact = sum / people;
    const each = step === 1 ? Math.round(exact) : Math.ceil(exact / step - 1e-9) * step;
    return { sum, exact, each, extra: each * people - sum };
  }

  // 多筆花費結算。
  // members：成員 id 陣列
  // expenses：[{ id, payer, method: "equal"|"items", amount, who: {id:bool}, items: {id:分}, svc }]
  // unit：結算金額的最小單位（100 = 元、1 = 分）
  function settle({ members, expenses, unit = 100 }) {
    const paid = {}, owed = {};
    members.forEach((m) => { paid[m] = 0; owed[m] = 0; });
    let total = 0;
    const used = [];

    for (const e of expenses) {
      if (!(e.payer in paid)) continue;
      if (e.method === "items") {
        const parts = members.map((m) => [m, Math.max(0, (e.items && e.items[m]) || 0)]).filter(([, v]) => v > 0);
        const sub = parts.reduce((a, [, v]) => a + v, 0);
        if (sub <= 0) continue;
        const sum = Math.round(sub * (1 + (e.svc || 0) / 100));
        parts.forEach(([m, v]) => { owed[m] += (v * sum) / sub; });
        paid[e.payer] += sum;
        total += sum;
        used.push({ id: e.id, amount: sum });
      } else {
        const who = members.filter((m) => !e.who || e.who[m] !== false);
        if (!(e.amount > 0) || !who.length) continue;
        who.forEach((m) => { owed[m] += e.amount / who.length; });
        paid[e.payer] += e.amount;
        total += e.amount;
        used.push({ id: e.id, amount: e.amount });
      }
    }

    // 差額取整到 unit，並用「最大餘數法」讓大家加起來剛好是 0
    const raw = members.map((m) => (paid[m] - owed[m]) / unit);
    const floors = raw.map(Math.floor);
    let left = -floors.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - floors[i], i])
      .sort((a, b) => b[0] - a[0])
      .forEach(([, i]) => { if (left > 0) { floors[i] += 1; left -= 1; } });
    const net = {};
    members.forEach((m, i) => { net[m] = floors[i] * unit; });

    return { paid, owed, net, total, used, transfers: minTransfers(net) };
  }

  // 用最少次數轉帳結清：先配對「剛好相等」的人，剩下的大的配大的。
  function minTransfers(net) {
    const cred = [], debt = [];
    for (const [m, v] of Object.entries(net)) {
      if (v > 0) cred.push({ m, v });
      else if (v < 0) debt.push({ m, v: -v });
    }
    const out = [];
    for (const d of debt) {
      const c = cred.find((x) => x.v === d.v);
      if (c) { out.push({ from: d.m, to: c.m, amount: d.v }); c.v = 0; d.v = 0; }
    }
    const C = cred.filter((x) => x.v > 0), D = debt.filter((x) => x.v > 0);
    while (C.length && D.length) {
      C.sort((a, b) => b.v - a.v);
      D.sort((a, b) => b.v - a.v);
      const c = C[0], d = D[0], x = Math.min(c.v, d.v);
      out.push({ from: d.m, to: c.m, amount: x });
      c.v -= x; d.v -= x;
      if (!c.v) C.shift();
      if (!d.v) D.shift();
    }
    return out;
  }

  const api = { parse, simple, settle, minTransfers };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.split = api;
})(typeof window !== "undefined" ? window : globalThis);
