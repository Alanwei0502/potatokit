(function () {
  const PK = window.PotatoKit;
  const Split = PK.tools.split;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const KEY = "potatokit.split.v1";

  // ---------- 狀態（輸入框原始字串，方便存起來、原樣還原） ----------
  let uid = 1;
  const newId = () => "x" + (uid++).toString(36) + Date.now().toString(36).slice(-3);
  const newMember = () => ({ id: newId(), name: "" });
  const newExpense = (members) => ({
    id: newId(), title: "", method: "equal", amount: "",
    payer: members[0] ? members[0].id : "", who: {}, items: {}, svc: "0",
  });
  function defaultMulti() {
    const members = [newMember(), newMember(), newMember()];
    return { members, expenses: [newExpense(members)], round: "100" };
  }
  let state = { mode: "simple", simple: { total: "", people: "2", svc: "0", round: "100" }, multi: defaultMulti() };

  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && saved.simple && saved.multi && Array.isArray(saved.multi.members)) state = saved;
  } catch (_) {}
  let saveTimer = null;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {} }, 250);
  };

  // ---------- 小工具 ----------
  const cents = (s) => { const v = Split.parse(s); return Number.isFinite(v) ? v : 0; };
  const fmt = (c, exact) => (c / 100).toLocaleString(PK.locale(), {
    minimumFractionDigits: exact && c % 100 ? 2 : 0, maximumFractionDigits: 2,
  });
  const money = (c, exact) => t("split.money", { n: fmt(c, exact) });
  const big = (c, exact) => (PK.lang === "en" ? "$" : "") + fmt(c, exact);
  const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
  const setRadio = (name, v) => { const el = document.querySelector(`input[name="${name}"][value="${v}"]`); if (el) el.checked = true; };
  const memberName = (id) => {
    const i = state.multi.members.findIndex((m) => m.id === id);
    if (i < 0) return "?";
    return state.multi.members[i].name.trim() || t("split.member.default", { n: i + 1 });
  };
  const expenseTitle = (e, i) => e.title.trim() || t("split.expense.default", { n: i + 1 });

  // 點數字欄位就全選、按 Enter 收起鍵盤
  document.addEventListener("focusin", (e) => {
    if (e.target.matches('input[inputmode="decimal"], input[inputmode="numeric"]')) setTimeout(() => e.target.select(), 0);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches("input[type=text]")) e.target.blur();
  });

  // ---------- 複製、分享 ----------
  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    btn.textContent = t("split.copied");
    setTimeout(() => (btn.textContent = t("split.copy")), 1500);
  }
  const canShare = !!navigator.share;

  // =====================================================================
  // 模式一：一張帳單平分
  // =====================================================================
  let simpleText = "";
  function renderSimple() {
    const s = state.simple;
    const total = cents(s.total);
    let people = parseInt(String(s.people).replace(/[^\d]/g, ""), 10);
    $("s-total").setAttribute("aria-invalid", String(Number.isNaN(Split.parse(s.total))));
    document.querySelector('.step-btn[data-step="-1"]').disabled = !(people > 1);
    document.querySelector('.step-btn[data-step="1"]').disabled = people >= 99;

    if (!(total > 0) || !(people >= 1)) {
      $("s-each").textContent = "—";
      $("s-detail").textContent = "";
      $("s-copy").disabled = $("s-share").disabled = true;
      simpleText = "";
      syncSticky();
      return;
    }
    people = Math.min(people, 99);
    const svc = Number(s.svc), step = Number(s.round);
    const r = Split.simple({ total, people, svc, step });
    const exactDisp = (r.exact / 100).toLocaleString(PK.locale(), { maximumFractionDigits: 2 });
    let detail = t("split.s.detail", {
      total: money(total, true),
      svc: svc ? t("split.s.detail.svc", { pct: svc, sum: money(r.sum, true) }) : "",
      n: people,
      exact: t("split.money", { n: exactDisp }),
    });
    if (r.extra > 0) detail += t("split.s.extra", { extra: money(r.extra, true) });
    $("s-each").textContent = big(r.each, true);
    $("s-detail").textContent = detail;
    $("s-copy").disabled = $("s-share").disabled = false;
    simpleText = t("split.text.simple", { detail, each: money(r.each, true) }) + "\n" + t("split.text.footer");
    syncSticky();
  }

  $("simple-form").addEventListener("input", (e) => {
    const s = state.simple;
    if (e.target.id === "s-total") s.total = e.target.value;
    if (e.target.id === "s-people") s.people = e.target.value;
    if (e.target.name === "s-svc") s.svc = e.target.value;
    if (e.target.name === "s-round") s.round = e.target.value;
    save(); renderSimple();
  });
  document.querySelectorAll(".step-btn").forEach((b) => b.addEventListener("click", () => {
    const cur = parseInt(state.simple.people, 10) || 0;
    const next = Math.max(1, Math.min(99, cur + Number(b.dataset.step)));
    state.simple.people = String(next);
    $("s-people").value = next;
    save(); renderSimple();
  }));
  $("s-people").addEventListener("blur", () => {
    const n = Math.max(1, Math.min(99, parseInt(state.simple.people, 10) || 1));
    state.simple.people = String(n); $("s-people").value = n; save(); renderSimple();
  });
  $("s-copy").addEventListener("click", () => simpleText && copyText(simpleText, $("s-copy")));
  if (canShare) {
    $("s-share").hidden = false;
    $("s-share").addEventListener("click", () => simpleText && navigator.share({ text: simpleText }).catch(() => {}));
  }

  // =====================================================================
  // 模式二：多筆花費結算
  // =====================================================================
  const M = () => state.multi;

  // 重畫後把焦點放回原本的欄位（用 data-key 對應）
  function keepFocus(fn) {
    const key = document.activeElement && document.activeElement.dataset.key;
    fn();
    if (key) { const el = document.querySelector(`[data-key="${key}"]`); if (el) el.focus(); }
  }

  function renderMembers() {
    const ul = $("members");
    ul.textContent = "";
    M().members.forEach((m, i) => {
      const li = $("tpl-member").content.firstElementChild.cloneNode(true);
      const input = li.querySelector(".member-name");
      input.value = m.name;
      input.placeholder = t("split.member.ph", { n: i + 1 });
      input.dataset.key = `mem-${m.id}`;
      input.dataset.id = m.id;
      input.setAttribute("aria-label", t("split.member.ph", { n: i + 1 }));
      const del = li.querySelector(".member-del");
      del.dataset.id = m.id;
      del.dataset.key = `memdel-${m.id}`;
      del.setAttribute("aria-label", t("split.member.del", { name: memberName(m.id) }));
      del.disabled = M().members.length <= 2;
      ul.appendChild(li);
    });
  }

  function nameSpan(id, tag = "span") {
    const el = document.createElement(tag);
    el.dataset.mname = id;
    el.textContent = memberName(id);
    return el;
  }

  function renderExpenses() {
    const box = $("expenses");
    box.textContent = "";
    const members = M().members;
    M().expenses.forEach((e, i) => {
      const card = $("tpl-expense").content.firstElementChild.cloneNode(true);
      card.dataset.id = e.id;

      const title = card.querySelector(".exp-title");
      title.value = e.title;
      title.placeholder = t("split.expense.ph", { n: i + 1 });
      title.setAttribute("aria-label", t("split.expense.ph", { n: i + 1 }));
      title.dataset.key = `title-${e.id}`;
      const del = card.querySelector(".exp-del");
      del.setAttribute("aria-label", t("split.expense.del"));
      del.dataset.key = `expdel-${e.id}`;

      // 分攤方式（radio 需要唯一的 name / id）
      card.querySelectorAll(".exp-method input").forEach((r) => {
        r.name = `method-${e.id}`;
        r.id = `method-${e.id}-${r.value}`;
        r.dataset.key = r.id;
        r.checked = r.value === e.method;
        r.nextElementSibling.htmlFor = r.id;
      });
      const items = e.method === "items";
      card.querySelector(".exp-amount-field").hidden = items;
      card.querySelector(".row").classList.toggle("single", items);
      card.querySelector(".exp-equal").hidden = items;
      card.querySelector(".exp-items").hidden = !items;

      const amount = card.querySelector(".exp-amount");
      amount.value = e.amount;
      amount.id = `amount-${e.id}`;
      amount.dataset.key = amount.id;
      card.querySelector(".exp-amount-label").htmlFor = amount.id;

      const payer = card.querySelector(".exp-payer");
      payer.id = `payer-${e.id}`;
      payer.dataset.key = payer.id;
      card.querySelector(".exp-payer-label").htmlFor = payer.id;
      members.forEach((m) => payer.appendChild(Object.assign(nameSpan(m.id, "option"), { value: m.id })));
      if (!members.some((m) => m.id === e.payer)) e.payer = members[0].id;
      payer.value = e.payer;

      // 誰要分
      const chips = card.querySelector(".exp-chips");
      members.forEach((m) => {
        const label = document.createElement("label");
        label.className = "chip";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = m.id;
        cb.checked = e.who[m.id] !== false;
        cb.dataset.key = `who-${e.id}-${m.id}`;
        label.append(cb, nameSpan(m.id));
        chips.appendChild(label);
      });
      card.querySelector(".exp-all").dataset.key = `all-${e.id}`;

      // 各付各的
      const rows = card.querySelector(".item-rows");
      members.forEach((m) => {
        const row = document.createElement("div");
        row.className = "item-row";
        const who = nameSpan(m.id, "label");
        who.className = "who";
        who.htmlFor = `item-${e.id}-${m.id}`;
        const wrap = document.createElement("div");
        wrap.className = "money";
        const inp = document.createElement("input");
        inp.type = "text";
        inp.inputMode = "decimal";
        inp.enterKeyHint = "done";
        inp.placeholder = "0";
        inp.id = `item-${e.id}-${m.id}`;
        inp.dataset.key = inp.id;
        inp.dataset.member = m.id;
        inp.value = e.items[m.id] || "";
        const unit = document.createElement("span");
        unit.className = "money-unit";
        unit.textContent = t("split.unit");
        wrap.append(inp, unit);
        row.append(who, wrap);
        rows.appendChild(row);
      });
      card.querySelectorAll(".exp-svc input").forEach((r) => {
        r.name = `svc-${e.id}`;
        r.id = `svc-${e.id}-${r.value}`;
        r.dataset.key = r.id;
        r.checked = r.value === String(e.svc);
        r.nextElementSibling.htmlFor = r.id;
      });

      box.appendChild(card);
    });
    PK.apply && PK.apply(box);
  }

  // 名字改了：只更新有顯示名字的地方，不重畫（才不會打斷輸入）
  function refreshNames() {
    document.querySelectorAll("[data-mname]").forEach((el) => (el.textContent = memberName(el.dataset.mname)));
    document.querySelectorAll(".member-del").forEach((b) => b.setAttribute("aria-label", t("split.member.del", { name: memberName(b.dataset.id) })));
  }

  function toExpense(e) {
    return {
      id: e.id, payer: e.payer, method: e.method, amount: cents(e.amount),
      who: e.who, svc: Number(e.svc) || 0,
      items: Object.fromEntries(Object.entries(e.items).map(([k, v]) => [k, cents(v)])),
    };
  }

  let multiText = "", transferCount = 0, hasResult = false;
  function renderSettle() {
    const members = M().members.map((m) => m.id);
    const unit = Number(M().round);
    const exact = unit === 1;

    // 每筆花費自己的提示（小計、還沒填）
    M().expenses.forEach((e) => {
      const card = document.querySelector(`.expense[data-id="${e.id}"]`);
      if (!card) return;
      const x = toExpense(e);
      let warn = "", sum = "";
      if (e.method === "items") {
        const sub = members.reduce((a, m) => a + (x.items[m] || 0), 0);
        if (sub > 0) {
          const total = Math.round(sub * (1 + x.svc / 100));
          sum = t("split.items.sum", {
            sub: money(sub, true),
            svc: x.svc ? t("split.items.svc", { pct: x.svc }) : "",
            payer: memberName(e.payer),
            total: money(total, true),
          });
        }
      } else {
        const nobody = !members.some((m) => e.who[m] !== false);
        if (nobody) warn = t("split.warn.nobody");
        card.querySelector(".exp-all").textContent = t(members.every((m) => e.who[m] !== false) ? "split.who.none" : "split.who.all");
      }
      card.querySelector(".exp-sum").textContent = sum;
      card.querySelector(".exp-warn").textContent = warn;
      const amt = card.querySelector(".exp-amount");
      amt.setAttribute("aria-invalid", String(Number.isNaN(Split.parse(e.amount))));
    });

    const r = Split.settle({ members, expenses: M().expenses.map(toExpense), unit });
    hasResult = r.used.length > 0;
    $("m-empty").hidden = hasResult;
    $("m-out").hidden = !hasResult;
    $("m-copy").disabled = $("m-share").disabled = !hasResult;
    transferCount = r.transfers.length;
    if (!hasResult) { multiText = ""; syncSticky(); return; }

    $("m-total").textContent = r.transfers.length
      ? t("split.m.total", { total: money(r.total, true), n: r.used.length, count: r.transfers.length })
      : t("split.m.even", { total: money(r.total, true), n: r.used.length });

    const ol = $("transfers");
    ol.textContent = "";
    r.transfers.forEach((tr) => {
      const li = document.createElement("li");
      const arrow = document.createElement("span");
      arrow.className = "arrow";
      arrow.textContent = "→";
      arrow.setAttribute("aria-label", t("split.m.pays"));
      const amt = document.createElement("span");
      amt.className = "amt";
      amt.textContent = money(tr.amount, exact);
      li.append(nameSpan(tr.from), arrow, nameSpan(tr.to), amt);
      ol.appendChild(li);
    });

    const tbody = $("balances");
    tbody.textContent = "";
    members.forEach((m) => {
      const tr = document.createElement("tr");
      const td = (text, cls) => { const c = document.createElement("td"); c.textContent = text; if (cls) c.className = cls; return c; };
      const name = document.createElement("td");
      name.appendChild(nameSpan(m));
      const owed = exact ? Math.round(r.owed[m]) : Math.round(r.owed[m] / 100) * 100;
      const n = r.net[m];
      tr.append(
        name,
        td(fmt(r.paid[m], true)),
        td(fmt(owed, exact)),
        td((n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n), exact), n > 0 ? "pos" : n < 0 ? "neg" : "")
      );
      tbody.appendChild(tr);
    });
    const rounded = !exact && members.some((m) => Math.abs(r.owed[m] % 100) > 0.001);
    $("m-note").textContent = rounded ? t("split.m.note") : "";

    // 複製／分享用的文字：成員 → 每筆花費（誰付、誰分）→ 每個人 → 最少轉帳
    // 會貼到聊天室：每行都短，手機上不會被折斷；只有總額和轉帳金額寫「元」
    const sep = t("split.text.sep");
    const names = (ids) => ids.map(memberName).join(sep);
    const num = (c, ex = true) => fmt(c, ex);
    const circled = (n) => (n <= 20 ? String.fromCharCode(0x245f + n) : n + ".");   // ①～⑳
    const lines = [
      t("split.text.multi.head", { total: money(r.total, true), n: r.used.length }),
      t("split.text.members", { count: members.length, names: names(members) }),
      "",
      t("split.text.items"),
    ];
    let no = 0;
    M().expenses.forEach((e, i) => {
      const u = r.used.find((x) => x.id === e.id);
      if (!u) return;
      no += 1;
      const x = toExpense(e);
      const head = { no: circled(no), title: expenseTitle(e, i), amount: money(u.amount, true) };
      if (e.method === "items") {
        const parts = members.filter((m) => (x.items[m] || 0) > 0);
        const sub = parts.reduce((a, m) => a + x.items[m], 0);
        lines.push(t("split.text.item.items", { ...head, svc: x.svc ? t("split.text.svc", { pct: x.svc }) : "" }));
        lines.push(t("split.text.payer", { payer: memberName(e.payer) }));
        lines.push(t("split.text.share.items", {
          parts: parts.map((m) => t("split.text.part", { name: memberName(m), amount: num(Math.round((x.items[m] * u.amount) / sub)) })).join(sep),
        }));
      } else {
        const who = members.filter((m) => e.who[m] !== false);
        const out = members.filter((m) => e.who[m] === false);
        const each = num(Math.round(u.amount / who.length));
        lines.push(t("split.text.item", head));
        lines.push(t("split.text.payer", { payer: memberName(e.payer) }));
        // 誰分：全部的人／除了少數幾個／直接列名字，挑短的寫
        lines.push(who.length === 1
          ? t(who[0] === e.payer ? "split.text.share.self" : "split.text.share.one", { name: memberName(who[0]) })
          : !out.length ? t("split.text.share.all", { count: who.length, each })
          : out.length < who.length ? t("split.text.share.except", { names: names(out), count: who.length, each })
          : t("split.text.share.some", { names: names(who), each }));
      }
    });

    // 每個人：付了多少、該出多少、還要付或收回多少（該出 = 付了 − 差額，加起來剛好等於總額）
    const people = members.filter((m) => r.paid[m] || Math.abs(r.owed[m]) > 0.001);
    if (people.length) {
      lines.push("", t("split.text.people"));
      people.forEach((m) => {
        const n = r.net[m];
        const result = n > 0 ? t("split.text.result.get", { n: num(n, exact) })
          : n < 0 ? t("split.text.result.pay", { n: num(-n, exact) }) : t("split.text.result.even");
        lines.push(t("split.text.person", { name: memberName(m), paid: num(r.paid[m]), owed: num(r.paid[m] - n, exact), result }));
      });
    }

    lines.push("");
    if (r.transfers.length) {
      lines.push(t("split.text.transfers", { count: r.transfers.length }));
      r.transfers.forEach((tr) => lines.push(t("split.text.transfer", { from: memberName(tr.from), to: memberName(tr.to), amount: money(tr.amount, exact) })));
      if (rounded) lines.push(t("split.text.rounded"));
    } else {
      lines.push(t("split.text.settle"), t("split.text.even"));
    }
    lines.push("", t("split.text.footer"));
    multiText = lines.join("\n");
    syncSticky();
  }

  function renderMulti() {
    keepFocus(() => { renderMembers(); renderExpenses(); });
    renderSettle();
  }

  // ---- 成員 ----
  $("members").addEventListener("input", (e) => {
    if (!e.target.classList.contains("member-name")) return;
    const m = M().members.find((x) => x.id === e.target.dataset.id);
    if (m) m.name = e.target.value;
    refreshNames(); save(); renderSettle();
  });
  $("members").addEventListener("click", (e) => {
    const btn = e.target.closest(".member-del");
    if (!btn || btn.disabled) return;
    const id = btn.dataset.id;
    if (M().expenses.some((x) => x.payer === id && (cents(x.amount) > 0 || Object.values(x.items).some((v) => cents(v) > 0)))) {
      $("member-warn").textContent = t("split.member.inuse", { name: memberName(id) });
      return;
    }
    $("member-warn").textContent = "";
    M().members = M().members.filter((m) => m.id !== id);
    M().expenses.forEach((x) => { delete x.who[id]; delete x.items[id]; });
    save(); renderMulti();
    const next = document.querySelector(".member-name");
    if (next) next.focus();
  });
  $("add-member").addEventListener("click", () => {
    const m = newMember();
    M().members.push(m);
    $("member-warn").textContent = "";
    save(); renderMulti();
    document.querySelector(`[data-key="mem-${m.id}"]`).focus();
  });

  // ---- 花費 ----
  const findExp = (el) => { const card = el.closest(".expense"); return card && M().expenses.find((x) => x.id === card.dataset.id); };
  $("expenses").addEventListener("input", (ev) => {
    const el = ev.target, e = findExp(el);
    if (!e) return;
    if (el.classList.contains("exp-title")) e.title = el.value;
    else if (el.classList.contains("exp-amount")) e.amount = el.value;
    else if (el.classList.contains("exp-payer")) e.payer = el.value;
    else if (el.type === "checkbox") e.who[el.value] = el.checked;
    else if (el.dataset.member) e.items[el.dataset.member] = el.value;
    else if (el.name === `svc-${e.id}`) e.svc = el.value;
    else if (el.name === `method-${e.id}`) {
      e.method = el.value;
      save(); renderMulti();
      return;
    }
    save(); renderSettle();
  });
  $("expenses").addEventListener("click", (ev) => {
    const e = findExp(ev.target);
    if (!e) return;
    if (ev.target.closest(".exp-del")) {
      const idx = M().expenses.indexOf(e);
      M().expenses.splice(idx, 1);
      save(); renderMulti();
      const titles = document.querySelectorAll(".exp-title");
      (titles[Math.min(idx, titles.length - 1)] || $("add-expense")).focus();
    } else if (ev.target.closest(".exp-all")) {
      const all = M().members.every((m) => e.who[m.id] !== false);
      M().members.forEach((m) => (e.who[m.id] = !all));
      save(); renderMulti();
    }
  });
  $("add-expense").addEventListener("click", () => {
    const e = newExpense(M().members);
    const last = M().expenses[M().expenses.length - 1];
    if (last) e.payer = last.payer;   // 常常是同一個人一直先付
    M().expenses.push(e);
    save(); renderMulti();
    const el = document.querySelector(`[data-key="amount-${e.id}"]`);
    el.closest(".expense").scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
  });

  // ---- 結算 ----
  document.querySelectorAll('input[name="m-round"]').forEach((r) => r.addEventListener("change", () => {
    M().round = r.value; save(); renderSettle();
  }));
  $("m-copy").addEventListener("click", () => multiText && copyText(multiText, $("m-copy")));
  if (canShare) {
    $("m-share").hidden = false;
    $("m-share").addEventListener("click", () => multiText && navigator.share({ text: multiText }).catch(() => {}));
  }
  $("m-reset").addEventListener("click", () => {
    if (!confirm(t("split.reset.confirm"))) return;
    state.multi = defaultMulti();
    setRadio("m-round", "100");
    $("member-warn").textContent = "";
    save(); renderMulti();
    scrollTo({ top: 0, behavior: "smooth" });
  });

  // =====================================================================
  // 模式切換、底部浮動結果
  // =====================================================================
  const sticky = $("sticky-total");
  let resultVisible = true;
  function syncSticky() {
    const simple = state.mode === "simple";
    $("sticky-label").textContent = t(simple ? "split.sticky" : "split.sticky.multi");
    $("sticky-amount").textContent = simple ? $("s-each").textContent : t("split.sticky.count", { n: transferCount });
    const has = simple ? $("s-each").textContent !== "—" : hasResult;
    const hide = resultVisible || !has;
    sticky.hidden = hide;
    sticky.inert = hide;
  }
  let observer = null;
  function watchResult() {
    if (!("IntersectionObserver" in window)) return;
    if (observer) observer.disconnect();
    observer = new IntersectionObserver(([entry]) => {
      resultVisible = entry.isIntersecting || entry.boundingClientRect.top < 0;
      syncSticky();
    });
    observer.observe($(state.mode === "simple" ? "s-result" : "m-result"));
  }
  sticky.addEventListener("click", () => $(state.mode === "simple" ? "s-result" : "m-result").scrollIntoView({ behavior: "smooth", block: "start" }));

  function showMode() {
    $("panel-simple").hidden = state.mode !== "simple";
    $("panel-multi").hidden = state.mode !== "multi";
    resultVisible = true;
    watchResult();
    syncSticky();
  }
  document.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener("change", () => {
    state.mode = r.value; save(); showMode();
  }));

  document.addEventListener("potatokit:langchange", () => { renderSimple(); renderMulti(); });

  // ---------- 開始 ----------
  setRadio("mode", state.mode);
  $("s-total").value = state.simple.total;
  $("s-people").value = state.simple.people;
  setRadio("s-svc", state.simple.svc);
  setRadio("s-round", state.simple.round);
  setRadio("m-round", state.multi.round);
  renderSimple();
  renderMulti();
  showMode();
})();
