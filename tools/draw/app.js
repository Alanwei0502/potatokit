(function () {
  const PK = window.PotatoKit;
  const Draw = PK.tools.draw;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const KEY = "potatokit.draw.v1";
  const fmt = (n) => n.toLocaleString(PK.locale());

  // ---------- 狀態 ----------
  const store = Draw.createStore(() => localStorage, KEY, (ok) => {
    // 大螢幕會蓋住設定頁，兩邊都要看得到
    $("save-warn").textContent = $("stage-warn").textContent = ok ? "" : t("draw.save.fail");
  });
  let saved = store.load();
  if (!saved) {
    saved = { prizes: [["p1", "draw.prize.default.1", "3"], ["p2", "draw.prize.default.2", "2"], ["p3", "draw.prize.default.3", "1"]]
      .map(([id, name, count]) => ({ id, name: t(name), count })) };
  }
  const s = Draw.clampState(saved);
  const save = () => store.save(s);
  // 打字時不用每個字都存；抽獎一律馬上存
  const saveSoon = () => store.saveSoon(s);
  window.addEventListener("pagehide", store.flush);

  const prizeName = (p) => p.name.trim() || t("draw.prize.n", { n: Draw.prizeNo(s, p) });
  const el = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  };

  // ---------- 設定頁：參加者 ----------
  function renderPeople() {
    const numbers = s.mode === "numbers";
    const locked = s.winners.length > 0;
    $("panel-names").hidden = numbers;
    $("panel-numbers").hidden = !numbers;
    $("mode-locked").hidden = !locked;
    document.querySelectorAll('input[name="mode"]').forEach((r) => { r.checked = r.value === s.mode; r.disabled = locked; });

    const max = fmt(Draw.MAX_PEOPLE);
    const r = numbers ? Draw.parseNumbers(s.from, s.to, s.skip) : Draw.parseNames(s.names);
    let text;
    $("skip-error").textContent = r.bad && r.bad.length ? t("draw.skip.bad", { text: r.bad.join(PK.lang === "en" ? ", " : "、") }) : "";
    if (r.error === "bad") text = t("draw.count.bad");
    else if (r.error === "big") text = t("draw.count.big", { max });
    else if (!r.people.length) text = t("draw.count.none");
    else {
      text = t(numbers ? "draw.count.numbers" : "draw.count", { n: fmt(r.people.length) });
      if (r.dup) text += t("draw.count.dup", { n: fmt(r.dup) });
      if (r.over) text += t("draw.count.over", { max });
      if (r.skipped) text += t("draw.count.skipped", { n: fmt(r.skipped) });
    }
    $("people-count").textContent = text;
    renderOpen(r.people, !!(r.bad && r.bad.length));
  }
  function renderOpen(people, skipBad) {
    const slots = s.prizes.reduce((n, p) => n + Draw.countOf(p), 0);
    // 加碼獎不佔一般獎的人數，只看一般獎夠不夠
    const normal = s.prizes.filter((p) => !p.all && Draw.remaining(s, p.id) > 0);
    const need = normal.reduce((n, p) => n + Draw.remaining(s, p.id), 0);
    const left = normal.length ? Draw.eligible(s, normal[0].id, people).length : 0;
    const few = s.prizes.find((p) => p.all && Draw.remaining(s, p.id) > Draw.eligible(s, p.id, people).length);
    // 填錯的先擋下來，不然會少抽一個獎，或抽到不該抽的號碼。名額填 0 是刻意不抽，可以
    const wrong = s.prizes.find((p) => !["", "zero"].includes(Draw.countProblem(p)));
    $("open").disabled = !people.length || !slots || skipBad || !!wrong;
    $("open-hint").textContent = !people.length ? t("draw.open.nopeople")
      : skipBad ? t("draw.open.skip")
      : wrong ? t("draw.open.count", { prize: prizeName(wrong) })
      : !slots ? t("draw.open.noprizes")
      : need > left ? t("draw.open.short", { slots: fmt(need), n: fmt(left) })
      : few ? t("draw.open.short.bonus", { prize: prizeName(few), slots: fmt(Draw.remaining(s, few.id)), n: fmt(Draw.eligible(s, few.id, people).length) })
      : t("draw.open.hint");
  }
  document.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener("change", () => { s.mode = r.value; save(); renderPeople(); }));
  ["names", "from", "to", "skip"].forEach((id) => {
    $(id).value = s[id];
    $(id).addEventListener("input", (e) => { s[id] = e.target.value; saveSoon(); renderPeople(); });
  });

  // ---------- 設定頁：獎項 ----------
  function renderPrizes() {
    const list = $("prizes");
    list.textContent = "";
    s.prizes.forEach((p, i) => {
      const li = el("li", "prize");
      li.dataset.id = p.id;
      const grip = el("button", "prize-grip");
      grip.type = "button";
      const name = el("input");
      name.type = "text";
      name.maxLength = Draw.MAX_NAME;
      name.value = p.name;
      name.placeholder = t("draw.prize.n", { n: Draw.prizeNo(s, p) });
      name.setAttribute("aria-label", t("draw.prize.name", { n: i + 1 }));

      const countBox = el("div", "prize-count");
      const count = el("input");
      count.type = "text";
      count.inputMode = "numeric";
      count.maxLength = 3;
      count.value = p.count;
      const unit = el("span", "", t("draw.prize.unit"));
      unit.setAttribute("aria-hidden", "true");
      countBox.append(count, unit);

      const drawn = Draw.isDrawn(s, p.id);
      const x = el("button", "prize-x", "×");
      x.type = "button";
      x.disabled = drawn;   // 已經抽過的獎不能刪，否則得獎紀錄會跟著不見

      const check = el("label", "check");
      const all = el("input");
      all.type = "checkbox";
      all.checked = p.all;
      all.disabled = drawn;
      check.append(all, el("span", "", t("draw.prize.all")));
      const n = Draw.winnersOf(s, p.id).length;
      const done = el("p", "prize-done", drawn ? t("draw.prize.done", { n }) : "");

      const relabel = () => {
        count.setAttribute("aria-label", t("draw.prize.count", { prize: prizeName(p) }));
        x.setAttribute("aria-label", t("draw.prize.remove", { prize: prizeName(p) }));
        grip.setAttribute("aria-label", t("draw.prize.move", { prize: prizeName(p) }));
      };
      relabel();
      const error = el("p", "note prize-error");
      error.id = "count-error-" + p.id;
      error.setAttribute("role", "alert");
      count.setAttribute("aria-describedby", error.id);
      const checkCount = () => {
        const problem = Draw.countProblem(p);
        error.textContent = problem ? t("draw.prize.count." + problem, { max: Draw.MAX_COUNT }) : "";
        count.setAttribute("aria-invalid", String(!!problem && problem !== "zero"));
      };
      checkCount();
      name.addEventListener("input", () => { p.name = name.value; saveSoon(); relabel(); renderPeople(); renderResults(); });
      count.addEventListener("input", () => { p.count = count.value; saveSoon(); checkCount(); renderPeople(); renderResults(); });
      all.addEventListener("change", () => { Draw.setBonus(s, p.id, all.checked); all.checked = p.all; save(); renderPeople(); });
      x.addEventListener("click", () => {
        s.prizes.splice(s.prizes.indexOf(p), 1);
        if (s.current === p.id) s.current = s.prizes.length ? s.prizes[0].id : "";
        save();
        renderPrizes();
        renderPeople();
        $("add-prize").focus();
      });
      li.append(grip, name, countBox, x, error, check, done);
      list.appendChild(li);
    });
    $("add-prize").disabled = $("add-prize-top").disabled = s.prizes.length >= Draw.MAX_PRIZES;
  }
  // 上面的按鈕加在最前面，下面的加在最後面
  function addPrize(top) {
    const id = "p" + (Math.max(0, ...s.prizes.map((p) => parseInt(p.id.slice(1), 10) || 0)) + 1);
    s.prizes[top ? "unshift" : "push"]({ id, name: "", count: "1", all: false });
    if (!s.current) s.current = id;
    save();
    renderPrizes();
    renderPeople();
    renderResults();
    $("prizes")[top ? "firstElementChild" : "lastElementChild"].querySelector("input").focus();
  }
  $("add-prize-top").addEventListener("click", () => addPrize(true));
  $("add-prize").addEventListener("click", () => addPrize(false));

  // ---------- 設定頁：拖曳把手調整獎項順序（鍵盤：在把手上按上下鍵） ----------
  const prizeList = $("prizes");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let drag = null;   // { li, id, y, offY, ty }
  const slide = (node, dy) => {
    if (dy && !calm.matches) node.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 180, easing: "cubic-bezier(.2,.8,.2,1)" });
  };
  /** 照 ids 的順序存起來並重畫，回傳移動的那一項 */
  function commitOrder(ids, moved) {
    s.prizes.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    save();
    renderPrizes();
    renderPeople();
    renderResults();
    $("sort-live").textContent = t("sort.moved", { name: prizeName(Draw.prizeOf(s, moved)), n: ids.indexOf(moved) + 1 });
    return [...prizeList.children].find((li) => li.dataset.id === moved);
  }
  function dragMove() {
    const { li } = drag;
    const top = () => prizeList.getBoundingClientRect().top + li.offsetTop;   // 排版上的位置，不含拖曳位移
    const wantTop = drag.y - drag.offY;
    const center = wantTop + li.offsetHeight / 2;
    const mid = (n) => prizeList.getBoundingClientRect().top + n.offsetTop + n.offsetHeight / 2;
    // 只搬旁邊的項目，不搬正在拖的這個：它一離開 DOM，瀏覽器就會中斷拖曳
    const swap = (n, move) => { const before = n.offsetTop; move(); slide(n, before - n.offsetTop); };
    let n;
    while ((n = li.nextElementSibling) && center > mid(n)) { const x = n; swap(x, () => li.before(x)); }
    while ((n = li.previousElementSibling) && center < mid(n)) { const x = n; swap(x, () => li.after(x)); }
    drag.ty = wantTop - top();
    li.style.transform = `translateY(${drag.ty}px)`;
  }
  function dragScroll() {
    if (!drag) return;
    const edge = 70;
    const v = drag.y < edge ? -Math.ceil((edge - drag.y) / 6) : drag.y > innerHeight - edge ? Math.ceil((drag.y - innerHeight + edge) / 6) : 0;
    if (v) { scrollBy(0, v); dragMove(); }
    requestAnimationFrame(dragScroll);
  }
  prizeList.addEventListener("pointerdown", (e) => {
    const grip = e.target.closest(".prize-grip");
    if (!grip || e.button !== 0 || drag) return;
    const li = grip.closest(".prize");
    drag = { li, id: e.pointerId, y: e.clientY, offY: e.clientY - li.getBoundingClientRect().top, ty: 0 };
    grip.setPointerCapture(e.pointerId);
    li.classList.add("dragging");
    dragScroll();
  });
  prizeList.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.y = e.clientY;
    dragMove();
  });
  function dragEnd(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { li, ty } = drag;
    drag = null;
    li.classList.remove("dragging");
    li.style.transform = "";
    const ids = [...prizeList.children].map((n) => n.dataset.id);
    if (ids.join() === s.prizes.map((p) => p.id).join()) slide(li, ty);
    else slide(commitOrder(ids, li.dataset.id), ty);
  }
  prizeList.addEventListener("pointerup", dragEnd);
  prizeList.addEventListener("pointercancel", dragEnd);
  prizeList.addEventListener("keydown", (e) => {
    if (!e.target.closest(".prize-grip") || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const id = e.target.closest(".prize").dataset.id;
    const ids = s.prizes.map((p) => p.id);
    const i = ids.indexOf(id), j = i + (e.key === "ArrowUp" ? -1 : 1);
    if (drag || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    commitOrder(ids, id).querySelector(".prize-grip").focus();
  });

  // ---------- 設定頁：結果 ----------
  function voidTag(w) {
    return t(w.back && !Draw.isBlocked(s, w.key) ? "draw.voided.back" : Draw.hasWon(s, w.key, w) ? "draw.voided.won" : "draw.voided");
  }
  function renderResults() {
    $("results").hidden = !s.winners.length;
    const box = $("result-list");
    box.textContent = "";
    for (const p of s.prizes) {
      const list = s.winners.filter((w) => w.prize === p.id);
      if (!list.length) continue;
      const group = el("div", "result-group");
      group.appendChild(el("h3", "", t("draw.results.head", { prize: prizeName(p), n: Draw.winnersOf(s, p.id).length, count: Draw.countOf(p) })));
      const ul = el("ul");
      for (const w of list) {
        const li = el("li", w.void ? "is-void" : "");
        li.appendChild(el("span", "", w.label));
        const button = (key, run) => {
          const btn = el("button", "link-btn", t(key));
          btn.type = "button";
          btn.setAttribute("aria-label", `${t(key)} ${w.label}`);
          btn.addEventListener("click", () => {
            const at = [...box.querySelectorAll("li")].indexOf(li);
            run();
            save();
            renderSetup();
            // 清單重畫後，焦點還給同一列，鍵盤才能接著操作
            const next = box.querySelectorAll("li")[at].querySelector("button:not(:disabled)");
            if (next) next.focus();
          });
          li.appendChild(btn);
          return btn;
        };
        if (!w.void) button("draw.void", () => Draw.cancel(s, w, false));
        else {
          li.appendChild(el("span", "void-tag", voidTag(w)));
          if (Draw.canRejoin(s, w)) button("draw.rejoin", () => Draw.rejoin(s, w));
          const btn = button("draw.restore", () => Draw.restore(w));
          if (!Draw.canRestore(s, w)) { btn.disabled = true; btn.title = t("draw.restore.no"); }
        }
        ul.appendChild(li);
      }
      group.appendChild(ul);
      box.appendChild(group);
    }
  }
  function renderSetup() {
    renderPeople();
    renderPrizes();
    renderResults();
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
  }
  let copyTimer = 0;
  $("copy").addEventListener("click", async () => {
    const parts = s.prizes.map((p) => [p, Draw.winnersOf(s, p.id)]).filter(([, w]) => w.length)
      .map(([p, w]) => [t("draw.copy.head", { prize: prizeName(p), n: w.length }), ...w.map((x) => x.label)].join("\n"));
    await copyText(parts.join("\n\n"));
    $("copy").textContent = t("draw.copied");
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { $("copy").textContent = t("draw.copy"); }, 1600);
  });
  $("clear").addEventListener("click", () => {
    if (!confirm(t("draw.clear.confirm"))) return;
    s.winners = [];
    s.current = s.prizes.length ? s.prizes[0].id : "";
    save();
    renderSetup();
    $("open").focus();
  });

  // ---------- 大螢幕 ----------
  const stage = $("stage"), board = $("board"), go = $("go"), voidDialog = $("void-dialog");
  const behind = document.querySelectorAll("body > header, body > main, body > footer");
  const ROLL_MS = 5000;   // 按下開始後倒數多久開獎
  const GUARD_MS = 700;   // 剛換獎項、剛揭曉時不理會按鍵，避免連按兩下就跳過
  let open = false;
  let fresh = [];         // 剛抽出來的這一批，用黃色標出來
  let roll = null;        // 滾動中：{ end, timer, samples }
  let fit = null;         // 現在畫面上的格子：{ cells, total, textWidth }
  let minWidth = 0;       // 這一批滾動時的字寬，揭曉後沿用，格子才不會忽然變大變小
  let busyUntil = 0;
  let voiding = null;

  const ruler = el("span", "draw-measure");
  ruler.setAttribute("aria-hidden", "true");
  document.body.appendChild(ruler);
  const measure = (str) => { ruler.textContent = str; return ruler.getBoundingClientRect().width / 100; };

  /** 決定大螢幕上的主按鈕現在要做什麼 */
  function action() {
    if (roll) return { type: "rolling" };
    if (!s.current) return { type: "none" };
    if (Draw.remaining(s, s.current) > 0 && Draw.eligible(s, s.current).length > 0) return { type: "start" };
    const next = Draw.nextPrize(s, s.current);
    return next ? { type: "next", prize: next } : { type: "none" };
  }

  /** 畫面上的剩餘名額：滾動時還沒揭曉，先不扣掉正在抽的這一批 */
  const shownLeft = () => (s.current ? Draw.remaining(s, s.current) + (roll ? fresh.length : 0) : 0);

  function renderBar() {
    const select = $("stage-select"), batch = $("stage-batch");
    select.textContent = "";
    for (const p of s.prizes) if (Draw.countOf(p) > 0) select.appendChild(new Option(prizeName(p), p.id));
    select.value = s.current;
    const left = shownLeft();
    batch.textContent = "";
    for (const n of [1, 2, 3, 5, 10, 20, 50]) if (n < left) batch.appendChild(new Option(t("draw.stage.batch.n", { n }), n));
    batch.appendChild(new Option(left ? t("draw.stage.batch.all", { n: left }) : "—", "all"));
    batch.value = String(s.batch);
    if (batch.selectedIndex < 0) batch.value = "all";
    select.disabled = !!roll;
    batch.disabled = !!roll || left === 0;

    const a = action();
    go.disabled = a.type === "none" || a.type === "rolling";
    go.textContent = a.type === "rolling" ? t("draw.stage.rolling")
      : a.type === "start" ? t("draw.stage.start")
      : a.type === "next" ? t("draw.stage.next", { prize: prizeName(a.prize) })
      : t(Draw.allDrawn(s) ? "draw.stage.finished" : "draw.stage.nobody");
  }

  /** 依照現在的畫面大小調整格子。尺寸都用 em，只要改字級，不必重畫（重畫會重播動畫、丟掉焦點） */
  function fitBoard() {
    if (!fit) return;
    const { cols, size } = Draw.layout(fit.total, fit.textWidth, board.clientWidth, board.clientHeight);
    fit.cells.style.fontSize = size + "px";
    // 多留一點點，免得小數誤差讓最後一格被擠到下一行
    fit.cells.style.width = cols * (fit.textWidth + Draw.CELL.padX) + (cols - 1) * Draw.CELL.gap + 0.01 + "em";
  }
  function renderBoard() {
    board.textContent = "";
    fit = null;
    const old = Draw.winnersOf(s, s.current).filter((w) => !fresh.includes(w));
    const now = fresh.filter((w) => !w.void);
    const total = old.length + now.length;
    if (!total) {
      const people = Draw.eligible(s, s.current);
      const key = !people.length ? "draw.stage.nobody" : s.mode === "numbers" ? "draw.stage.ready.numbers" : "draw.stage.ready";
      board.appendChild(el("p", "stage-ready", t(key, { n: fmt(people.length) })));
      return;
    }
    const textWidth = Math.max(minWidth, ...[...old, ...now].map((w) => measure(w.label)));
    const cellWidth = textWidth + Draw.CELL.padX;
    const cells = el("div", "cells");
    fit = { cells, total, textWidth };
    fitBoard();
    const add = (node) => { node.style.width = cellWidth + "em"; cells.appendChild(node); return node; };
    const winnerCell = (w, isNew) => {
      const b = el("button", isNew ? "cell is-new" : "cell", w.label);
      b.type = "button";
      b.disabled = !!roll;
      b.addEventListener("click", () => askVoid(w));
      return b;
    };
    old.forEach((w) => add(winnerCell(w, false)));
    if (!roll) now.forEach((w) => add(winnerCell(w, true)));
    board.appendChild(cells);
    if (roll) now.forEach((w, i) => spin(add(el("div", "cell is-rolling")), w.label, i, now.length));
  }

  /**
   * 像拉霸機的滾輪：一長條名字往上捲，越來越慢，最後停在得獎的人。
   * 整條是一個元素（名字用換行隔開）、只動 transform，瀏覽器能跟著螢幕更新率跑，一次抽很多名也不卡。
   */
  function spin(cell, label, i, total) {
    cell.setAttribute("aria-hidden", "true");
    if (calm.matches) { cell.classList.add("is-still"); cell.textContent = "？"; return; }
    // 每格捲的長度不同，看起來才不會整齊劃一；格子多時縮短，省記憶體
    const steps = (total > 100 ? 25 : total > 20 ? 40 : 60) - (i % 5) * 2;
    const names = Array.from({ length: steps }, () => roll.samples[Math.floor(Math.random() * roll.samples.length)]);
    const reel = el("div", "reel", [...names, label].join("\n"));
    cell.appendChild(reel);
    const anim = reel.animate(
      [{ transform: "translateY(0)" }, { transform: `translateY(${-steps * Draw.CELL.height}em)` }],
      { duration: ROLL_MS, easing: "cubic-bezier(.3, .6, .3, 1)", fill: "forwards" }
    );
    anim.currentTime = ROLL_MS - (roll.end - performance.now());   // 滾到一半重畫（例如換語言）：從原本的進度接下去
  }

  function renderStage() {
    if (!open) return;
    const prize = Draw.prizeOf(s, s.current);
    $("stage-prize").textContent = prize ? prizeName(prize) : "";
    const left = shownLeft();
    $("stage-left").classList.toggle("is-count", !!roll);
    if (roll) countdown();
    else $("stage-left").textContent = prize ? t(left ? "draw.stage.left" : "draw.stage.full", { count: Draw.countOf(prize), n: left }) : "";
    renderBar();
    renderBoard();
  }

  function countdown() {
    const text = String(Math.max(1, Math.ceil((roll.end - performance.now()) / 1000)));
    if ($("stage-left").textContent !== text) $("stage-left").textContent = text;
  }
  function start() {
    // 結果先抽好、先存檔，滾動和倒數只是效果：中途重新整理也不會變成重抽
    const pool = Draw.eligible(s, s.current);
    fresh = Draw.draw(s, s.current, s.batch);
    if (!fresh.length) return;
    Draw.record(s, fresh);
    save();
    $("stage-live").textContent = "";
    // 滾動用的名字：太長的少數幾個不放，免得為了它們把所有字都縮小
    const samples = Draw.pick(pool, 60, () => Math.floor(Math.random() * 4294967296)).map((p) => [p.label, measure(p.label)]).sort((a, b) => a[1] - b[1]);
    minWidth = Math.max(samples[Math.floor((samples.length - 1) * 0.8)][1], ...fresh.map((w) => measure(w.label)));
    roll = {
      samples: samples.filter((x) => x[1] <= minWidth).map((x) => x[0]),
      end: performance.now() + ROLL_MS,
      timer: setInterval(() => { if (performance.now() >= roll.end) reveal(); else countdown(); }, 50),
    };
    renderStage();
  }
  function reveal() {
    clearInterval(roll.timer);
    roll = null;
    busyUntil = performance.now() + GUARD_MS;
    renderStage();
    go.focus({ preventScroll: true });   // 滾動時按鈕停用會失去焦點，還給它，空白鍵才能接著用
    $("stage-live").textContent = t("draw.stage.live", { prize: prizeName(Draw.prizeOf(s, s.current)), names: fresh.map((w) => w.label).join(PK.lang === "en" ? ", " : "、") });
  }
  function selectPrize(id) {
    s.current = id;
    fresh = [];
    minWidth = 0;
    save();
    renderStage();
  }
  function press() {
    if (performance.now() < busyUntil) return;
    busyUntil = performance.now() + GUARD_MS;
    sync();   // 抽之前再確認一次，別的分頁有沒有抽過
    if (!open) return;
    if (refill) enterFullscreen();
    const a = action();
    if (a.type === "start") start();
    else if (a.type === "next") selectPrize(a.prize.id);
  }

  go.addEventListener("click", press);
  $("stage-select").addEventListener("change", (e) => { selectPrize(e.target.value); go.focus(); });
  $("stage-batch").addEventListener("change", (e) => {
    s.batch = e.target.value === "all" ? "all" : Number(e.target.value);
    save();
    go.focus();
  });

  // ---------- 取消得獎 ----------
  function askVoid(w) {
    if (roll) return;
    voiding = w;
    $("void-title").textContent = t("draw.void.title", { name: w.label });
    const can = Draw.canRejoin(s, w);
    $("void-back").hidden = !can;
    $("void-won").hidden = can;
    voidDialog.showModal();
  }
  function closeVoid(back) {
    if (voiding && back != null) { Draw.cancel(s, voiding, back); save(); }
    voidDialog.close();
    renderStage();
  }
  $("void-out").addEventListener("click", () => closeVoid(false));
  $("void-back").addEventListener("click", () => closeVoid(true));
  $("void-cancel").addEventListener("click", () => closeVoid());
  voidDialog.addEventListener("close", () => { voiding = null; if (open) go.focus(); });

  // ---------- 開關大螢幕 ----------
  // 螢幕不要暗掉：切到別的視窗時系統會自動放掉，回來要重新申請
  let wakeLock = null, waking = false;
  async function keepAwake() {
    if (!open || document.hidden || wakeLock || waking || !("wakeLock" in navigator)) return;
    waking = true;   // 還在申請時不要再申請一次，否則先拿到的那個會放不掉
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!open) { lock.release().catch(() => {}); return; }
      wakeLock = lock;
      lock.addEventListener("release", () => { if (wakeLock === lock) wakeLock = null; });
    } catch (_) {} finally { waking = false; }
  }
  let refill = false;      // 按 Esc 關對話框時，瀏覽器也順便離開了全螢幕：下次按主按鈕再進去
  let dialogEsc = -Infinity;
  voidDialog.addEventListener("cancel", () => { dialogEsc = performance.now(); });
  const exitFullscreen = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };

  function openStage() {
    if (open) return;
    sync();
    if ($("open").disabled) return;
    open = true;
    fresh = [];
    minWidth = 0;
    // 還沒開始抽，或上次選的獎名額是 0：從第一個有名額的開始
    const cur = Draw.prizeOf(s, s.current);
    if (!s.winners.length || !cur || !Draw.countOf(cur)) s.current = s.prizes.find((p) => Draw.countOf(p) > 0).id;
    stage.hidden = false;
    document.documentElement.classList.add("stage-open");
    behind.forEach((n) => { n.inert = true; });
    renderStage();
    go.focus({ preventScroll: true });
    keepAwake();
    enterFullscreen();
  }
  function enterFullscreen() {
    refill = false;
    // 有些瀏覽器不支援網頁全螢幕：畫面本來就蓋滿視窗，進不去也能用
    const root = document.documentElement;
    if (root.requestFullscreen) {
      root.requestFullscreen({ navigationUI: "hide" }).then(() => { if (!open) exitFullscreen(); }).catch(() => {});
    }
  }
  function closeStage() {
    if (!open) return;
    if (roll) { clearInterval(roll.timer); roll = null; }
    open = false;
    if (voidDialog.open) voidDialog.close();
    stage.hidden = true;
    document.documentElement.classList.remove("stage-open");
    behind.forEach((n) => { n.inert = false; });
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    exitFullscreen();
    renderSetup();
    $("open").focus({ preventScroll: true });
  }
  $("open").addEventListener("click", openStage);
  $("close").addEventListener("click", closeStage);
  // 用系統的方式離開全螢幕（Esc、Android 返回鍵）也算收起來
  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement) return;
    // 取消得獎的對話框開著時按 Esc，是要關對話框，不是收起大螢幕
    if (voidDialog.open || performance.now() - dialogEsc < 500) {
      if (voidDialog.open) voidDialog.close();
      refill = true;
    } else closeStage();
  });
  document.addEventListener("visibilitychange", keepAwake);

  document.addEventListener("keydown", (e) => {
    if (!open || voidDialog.open) return;
    if (e.key === "Escape") { closeStage(); return; }
    if (e.key !== " " && e.key !== "Enter" && e.key !== "PageDown") return;
    // 焦點在選單、別的按鈕上時，空白鍵和 Enter 照原本的用途；簡報筆的下一頁一律當成主按鈕
    const control = e.target.closest("button, select");
    if (e.key !== "PageDown" && control && control !== go) return;
    e.preventDefault();
    if (!e.repeat) press();
  });
  // 空白鍵在放開時才會觸發按鈕的 click，上面已經處理過，這裡擋掉免得算兩次
  go.addEventListener("keyup", (e) => { if (e.key === " ") e.preventDefault(); });

  // ---------- 別的分頁改過：換成最新的內容，免得用舊資料抽、或把對方的結果蓋掉 ----------
  function sync() {
    const next = store.refresh();
    if (!next) return;
    const { current, batch } = s;
    Object.assign(s, Draw.clampState(next));
    drag = null;
    if (voidDialog.open) voidDialog.close();
    ["names", "from", "to", "skip"].forEach((id) => { if ($(id).value !== s[id]) $(id).value = s[id]; });
    renderSetup();
    if (!open) return;
    // 大螢幕停在原本的獎，不跟著對方跳；正在揭曉的這一批換成新資料裡的同一筆
    s.batch = batch;
    const cur = Draw.prizeOf(s, current) || s.prizes.find((p) => Draw.countOf(p) > 0);
    if (!cur) { closeStage(); return; }
    s.current = cur.id;
    fresh = fresh.map((f) => s.winners.find((w) => w.prize === f.prize && w.key === f.key)).filter(Boolean);
    renderStage();
  }
  window.addEventListener("storage", (e) => { if (e.key === KEY) sync(); });
  // 分頁在背景被凍結時收不到通知，回來時再看一次
  window.addEventListener("pageshow", sync);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });

  new ResizeObserver(() => { if (open) fitBoard(); }).observe(board);
  document.addEventListener("potatokit:langchange", () => { renderSetup(); renderStage(); });
  renderSetup();
})();
