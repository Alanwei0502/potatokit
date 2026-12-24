(function () {
  const PK = window.PotatoKit;
  const Draw = PK.tools.draw;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const KEY = "potatokit.draw.v1";
  const fmt = (n) => n.toLocaleString(PK.locale());

  // ---------- 狀態 ----------
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (_) {}
  if (!saved) {
    saved = { prizes: [["p1", "draw.prize.default.1", "3"], ["p2", "draw.prize.default.2", "2"], ["p3", "draw.prize.default.3", "1"]]
      .map(([id, name, count]) => ({ id, name: t(name), count })) };
  }
  const s = Draw.clampState(saved);
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    let ok = true;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { ok = false; }
    $("save-warn").textContent = ok ? "" : t("draw.save.fail");
  }
  // 打字時不用每個字都存；抽獎一律馬上存
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); };
  window.addEventListener("pagehide", save);

  const prizeName = (p) => p.name.trim() || t("draw.prize.n", { n: s.prizes.indexOf(p) + 1 });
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
    if (r.error === "big") text = t("draw.count.big", { max });
    else if (!r.people.length) text = t("draw.count.none");
    else {
      text = t(numbers ? "draw.count.numbers" : "draw.count", { n: fmt(r.people.length) });
      if (r.dup) text += t("draw.count.dup", { n: fmt(r.dup) });
      if (r.over) text += t("draw.count.over", { max });
      if (r.skipped) text += t("draw.count.skipped", { n: fmt(r.skipped) });
    }
    $("people-count").textContent = text;
    renderOpen(r.people);
  }
  function renderOpen(people) {
    const slots = s.prizes.reduce((n, p) => n + Draw.countOf(p), 0);
    // 加碼獎不佔一般獎的人數，只看一般獎夠不夠
    const normal = s.prizes.filter((p) => !p.all && Draw.remaining(s, p.id) > 0);
    const need = normal.reduce((n, p) => n + Draw.remaining(s, p.id), 0);
    const left = normal.length ? Draw.eligible(s, normal[0].id, people).length : 0;
    $("open").disabled = !people.length || !slots;
    $("open-hint").textContent = !people.length ? t("draw.open.nopeople")
      : !slots ? t("draw.open.noprizes")
      : need > left ? t("draw.open.short", { slots: fmt(need), n: fmt(left) })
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
      const name = el("input");
      name.type = "text";
      name.maxLength = Draw.MAX_NAME;
      name.value = p.name;
      name.placeholder = t("draw.prize.n", { n: i + 1 });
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

      const drawn = s.winners.some((w) => w.prize === p.id);
      const x = el("button", "prize-x", "×");
      x.type = "button";
      x.disabled = drawn;   // 已經抽過的獎不能刪，否則得獎紀錄會跟著不見

      const check = el("label", "check");
      const all = el("input");
      all.type = "checkbox";
      all.checked = p.all;
      check.append(all, el("span", "", t("draw.prize.all")));
      const n = Draw.winnersOf(s, p.id).length;
      const done = el("p", "prize-done", drawn ? t("draw.prize.done", { n }) : "");

      const relabel = () => {
        count.setAttribute("aria-label", t("draw.prize.count", { prize: prizeName(p) }));
        x.setAttribute("aria-label", t("draw.prize.remove", { prize: prizeName(p) }));
      };
      relabel();
      name.addEventListener("input", () => { p.name = name.value; saveSoon(); relabel(); renderResults(); });
      count.addEventListener("input", () => { p.count = count.value; saveSoon(); renderPeople(); renderResults(); });
      all.addEventListener("change", () => { p.all = all.checked; save(); renderPeople(); });
      x.addEventListener("click", () => {
        s.prizes.splice(s.prizes.indexOf(p), 1);
        if (s.current === p.id) s.current = s.prizes.length ? s.prizes[0].id : "";
        save();
        renderPrizes();
        renderPeople();
        $("add-prize").focus();
      });
      li.append(name, countBox, x, check, done);
      list.appendChild(li);
    });
    $("add-prize").disabled = s.prizes.length >= Draw.MAX_PRIZES;
  }
  $("add-prize").addEventListener("click", () => {
    const id = "p" + (Math.max(0, ...s.prizes.map((p) => parseInt(p.id.slice(1), 10) || 0)) + 1);
    s.prizes.push({ id, name: "", count: "1", all: false });
    if (!s.current) s.current = id;
    save();
    renderPrizes();
    renderPeople();
    $("prizes").lastElementChild.querySelector("input").focus();
  });

  // ---------- 設定頁：結果 ----------
  function setVoid(w, value) {
    w.void = value;
    save();
    renderSetup();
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
        if (w.void) li.appendChild(el("span", "void-tag", t("draw.voided")));
        const btn = el("button", "link-btn", t(w.void ? "draw.restore" : "draw.void"));
        btn.type = "button";
        btn.setAttribute("aria-label", t(w.void ? "draw.restore.name" : "draw.void.name", { name: w.label }));
        if (w.void && !Draw.canRestore(s, w)) { btn.disabled = true; btn.title = t("draw.restore.full"); }
        btn.addEventListener("click", () => setVoid(w, !w.void));
        li.appendChild(btn);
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
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ROLL_MS = 80;     // 滾動時多久換一次名字
  const GUARD_MS = 700;   // 剛開始、剛揭曉時不理會按鍵，避免連按兩下就跳過
  let open = false;
  let fresh = [];         // 剛抽出來的這一批，用黃色標出來
  let roll = null;        // 滾動中：{ timer, samples, cells }
  let busyUntil = 0;
  let voiding = null;

  const ruler = el("span", "draw-measure");
  ruler.setAttribute("aria-hidden", "true");
  document.body.appendChild(ruler);
  const measure = (str) => { ruler.textContent = str; return ruler.getBoundingClientRect().width / 100; };

  /** 決定大螢幕上的主按鈕現在要做什麼 */
  function action() {
    if (roll) return { type: "stop" };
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
    go.disabled = a.type === "none";
    go.textContent = a.type === "stop" ? t("draw.stage.stop")
      : a.type === "start" ? t("draw.stage.start")
      : a.type === "next" ? t("draw.stage.next", { prize: prizeName(a.prize) })
      : t("draw.stage.finished");
  }

  function renderBoard() {
    board.textContent = "";
    const old = Draw.winnersOf(s, s.current).filter((w) => !fresh.includes(w));
    const now = fresh.filter((w) => !w.void);
    const total = old.length + now.length;
    if (!total) {
      const people = Draw.eligible(s, s.current);
      const key = !people.length ? "draw.stage.nobody" : s.mode === "numbers" ? "draw.stage.ready.numbers" : "draw.stage.ready";
      board.appendChild(el("p", "stage-ready", t(key, { n: fmt(people.length) })));
      return;
    }
    const texts = [...old.map((w) => w.label), ...(roll ? roll.samples : now.map((w) => w.label))];
    const textWidth = Math.max(...texts.map(measure));
    const { cols, size } = Draw.layout(total, textWidth, board.clientWidth, board.clientHeight);
    const cellWidth = textWidth + Draw.CELL.padX;
    const cells = el("div", "cells");
    cells.style.fontSize = size + "px";
    // 多留一點點，免得小數誤差讓最後一格被擠到下一行
    cells.style.width = cols * cellWidth + (cols - 1) * Draw.CELL.gap + 0.01 + "em";
    const add = (node) => { node.style.width = cellWidth + "em"; cells.appendChild(node); return node; };
    const winnerCell = (w, isNew) => {
      const b = el("button", isNew ? "cell is-new" : "cell", w.label);
      b.type = "button";
      b.disabled = !!roll;
      b.addEventListener("click", () => askVoid(w));
      return b;
    };
    old.forEach((w) => add(winnerCell(w, false)));
    if (roll) roll.cells = now.map(() => add(el("div", "cell is-rolling")));
    else now.forEach((w) => add(winnerCell(w, true)));
    board.appendChild(cells);
    if (roll) tick();
  }

  function renderStage() {
    if (!open) return;
    const prize = Draw.prizeOf(s, s.current);
    $("stage-prize").textContent = prize ? prizeName(prize) : "";
    const left = shownLeft();
    $("stage-left").textContent = prize ? t(left ? "draw.stage.left" : "draw.stage.full", { count: Draw.countOf(prize), n: left }) : "";
    renderBar();
    renderBoard();
  }

  function tick() {
    roll.cells.forEach((c) => { c.textContent = roll.samples[Math.floor(Math.random() * roll.samples.length)]; });
  }
  function start() {
    // 結果先抽好、先存檔，滾動只是效果：中途重新整理也不會變成重抽
    const pool = Draw.eligible(s, s.current);
    fresh = Draw.draw(s, s.current, s.batch);
    if (!fresh.length) return;
    s.winners.push(...fresh);
    save();
    $("stage-live").textContent = "";
    if (calm.matches) { reveal(); return; }
    const samples = Draw.pick(pool, 40, () => Math.floor(Math.random() * 4294967296)).map((p) => p.label);
    roll = { samples, cells: [], timer: setInterval(tick, ROLL_MS) };
    renderStage();
  }
  function reveal() {
    if (roll) { clearInterval(roll.timer); roll = null; }
    renderStage();
    $("stage-live").textContent = t("draw.stage.live", { prize: prizeName(Draw.prizeOf(s, s.current)), names: fresh.map((w) => w.label).join(PK.lang === "en" ? ", " : "、") });
  }
  function selectPrize(id) {
    s.current = id;
    fresh = [];
    save();
    renderStage();
  }
  function press() {
    if (performance.now() < busyUntil) return;
    busyUntil = performance.now() + GUARD_MS;
    const a = action();
    if (a.type === "start") start();
    else if (a.type === "stop") reveal();
    else if (a.type === "next") selectPrize(a.prize.id);
  }

  go.addEventListener("click", press);
  $("stage-select").addEventListener("change", (e) => { selectPrize(e.target.value); go.focus(); });
  $("stage-batch").addEventListener("change", (e) => {
    s.batch = e.target.value === "all" ? "all" : Number(e.target.value);
    save();
    go.focus();
  });

  // ---------- 不在場作廢 ----------
  function askVoid(w) {
    if (roll) return;
    voiding = w;
    $("void-title").textContent = t("draw.void.title", { name: w.label });
    voidDialog.showModal();
  }
  $("void-cancel").addEventListener("click", () => voidDialog.close());
  $("void-ok").addEventListener("click", () => {
    if (voiding) { voiding.void = true; save(); }
    voidDialog.close();
    renderStage();
  });
  voidDialog.addEventListener("close", () => { voiding = null; if (open) go.focus(); });

  // ---------- 開關大螢幕 ----------
  // 螢幕不要暗掉：切到別的視窗時系統會自動放掉，回來要重新申請
  let wakeLock = null;
  async function keepAwake() {
    if (!open || document.hidden || wakeLock || !("wakeLock" in navigator)) return;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!open) { lock.release().catch(() => {}); return; }
      wakeLock = lock;
      lock.addEventListener("release", () => { if (wakeLock === lock) wakeLock = null; });
    } catch (_) {}
  }
  const exitFullscreen = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };

  function openStage() {
    if (open) return;
    open = true;
    fresh = [];
    // 上次選的獎名額是 0（或還沒選過）時，換成第一個有名額的
    const cur = Draw.prizeOf(s, s.current);
    if (!cur || !Draw.countOf(cur)) s.current = s.prizes.find((p) => Draw.countOf(p) > 0).id;
    stage.hidden = false;
    document.documentElement.classList.add("stage-open");
    behind.forEach((n) => { n.inert = true; });
    renderStage();
    go.focus({ preventScroll: true });
    keepAwake();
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
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) closeStage(); });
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

  new ResizeObserver(() => { if (open) renderBoard(); }).observe(board);
  document.addEventListener("potatokit:langchange", () => { renderSetup(); renderStage(); });
  renderSetup();
})();
