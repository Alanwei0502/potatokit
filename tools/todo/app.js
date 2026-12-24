(function () {
  const PK = window.PotatoKit;
  const Todo = PK.tools.todo, Potato = PK.tools.potato;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const KEY = "potatokit.todo.v1";
  const fmt = (n) => n.toLocaleString(PK.locale());
  /** 幾點幾分；不是今天就加上日期 */
  function clock(ts) {
    const d = new Date(ts), time = d.toLocaleTimeString(PK.locale(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return d.toDateString() === new Date().toDateString() ? time : `${d.getMonth() + 1}/${d.getDate()} ${time}`;
  }
  const el = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  };
  const button = (className, text, label, onClick) => {
    const b = el("button", className, text);
    b.type = "button";
    if (label) b.setAttribute("aria-label", label);
    b.addEventListener("click", onClick);
    return b;
  };

  // ---------- 狀態：每次修改前先讀最新的存檔，別的分頁剛加的事才不會被蓋掉 ----------
  let s = Todo.clampState(null, Date.now());
  let unsaved = false;   // 上次沒存成功：手上的比存檔新，不能再讀回舊的
  function load() {
    if (unsaved) return;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw != null) s = Todo.clampState(JSON.parse(raw), Date.now());
    } catch (_) { /* 讀不到就用手上的 */ }
  }
  function change(fn) {
    load();
    const now = Date.now(), result = fn(now);
    Todo.prune(s, now);
    try { localStorage.setItem(KEY, JSON.stringify(s)); unsaved = false; } catch (_) { unsaved = true; }
    render();
    return result;
  }

  // ---------- 下方的提示，可以復原 ----------
  let toastTimer = 0, undo = null;
  function toast(text, potato, onUndo) {
    clearTimeout(toastTimer);
    undo = onUndo || null;
    $("toast-potato").innerHTML = potato || "";
    $("toast-undo").hidden = !undo;
    $("toast").hidden = false;
    $("toast-text").textContent = text;
    toastTimer = setTimeout(hideToast, 8000);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    undo = null;
    $("toast").hidden = true;
    $("toast-text").textContent = "";
  }
  $("toast-undo").addEventListener("click", () => {
    const fn = undo;
    hideToast();
    if (fn) change(fn);
    $("list-title").focus();
  });

  // ---------- 動作 ----------
  function finish(id) {
    const it = change((now) => Todo.complete(s, id, now));
    if (!it) return;
    const stage = Todo.stageOf(it, it.done);
    toast(stage ? t("todo.harvest.got.old", { n: Todo.ageOf(it, it.done) }) : t("todo.harvest.got"),
      Potato.potato(it.id, stage), () => Todo.undone(s, id));
  }
  function drop(id) {
    const gone = change(() => Todo.remove(s, id));
    if (gone) toast(t("todo.item.removed", { text: gone.item.text }), "", () => Todo.putBack(s, gone));
  }

  // ---------- 新增 ----------
  const full = () => t("todo.add.full", { max: fmt(Todo.MAX_OPEN) });
  $("add-form").addEventListener("submit", () => {
    const input = $("new-text"), text = input.value;
    if (!text.trim()) return input.focus();
    const added = change((now) => Todo.add(s, [text], now)).length;
    const cut = Array.from(text.replace(/\s+/g, " ").trim()).length > Todo.MAX_TEXT;
    $("add-warn").textContent = !added ? full() : cut ? t("todo.add.cut", { max: Todo.MAX_TEXT }) : "";
    if (added) input.value = "";
    input.focus();
  });
  // 貼上好幾行時，輸入框會把換行吃掉、全部黏成一件，所以改開「變成清單」
  $("new-text").addEventListener("paste", (e) => {
    const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    if (Todo.parseText(text).length < 2 || !/[\r\n]/.test(text.trim())) return;
    e.preventDefault();
    openPaste(text);
  });

  // ---------- 貼上變清單 ----------
  let rows = [], choice = new Map();   // choice：使用者自己勾過的，改了文字重新解析也要記得
  function openPaste(text) {
    choice = new Map();
    $("paste-text").value = text || "";
    load();
    renderPaste();
    $("paste").showModal();
    if (!text) $("paste-text").focus();
  }
  function renderPaste() {
    rows = Todo.parseText($("paste-text").value, Todo.openItems(s).map((it) => it.text));
    const list = $("paste-list");
    list.textContent = "";
    for (const row of rows) {
      if (choice.has(row.text)) row.on = choice.get(row.text);
      const li = el("li"), label = el("label", "check"), box = el("input"), body = el("span", "", row.text);
      box.type = "checkbox";
      box.checked = row.on;
      box.addEventListener("change", () => { row.on = box.checked; choice.set(row.text, row.on); renderPasteCount(); });
      if (row.note) body.append(el("small", "", t("todo.paste.note." + row.note)));
      label.append(box, body);
      li.append(label);
      list.append(li);
    }
    renderPasteCount();
  }
  function renderPasteCount() {
    const n = rows.filter((r) => r.on).length, room = Todo.room(s);
    $("paste-add").textContent = t("todo.paste.add", { n: fmt(Math.min(n, room)) });
    $("paste-add").disabled = !Math.min(n, room);
    $("paste-hint").textContent = !$("paste-text").value.trim() ? "" : !rows.length ? t("todo.paste.none")
      : n > room ? t("todo.paste.room", { n: fmt(room) }) : t("todo.paste.hint");
  }
  $("paste-open").addEventListener("click", () => openPaste(""));
  $("paste-text").addEventListener("input", renderPaste);
  $("paste-add").addEventListener("click", () => {
    const fresh = change((now) => Todo.add(s, rows.filter((r) => r.on).map((r) => r.text), now));
    $("paste").close();
    if (fresh.length) toast(t("todo.paste.added", { n: fmt(fresh.length) }), "", () => fresh.forEach((it) => Todo.remove(s, it.id)));
  });

  // ---------- 放太久的，來問一下 ----------
  let asking = 0;
  function renderAsk(now) {
    const list = Todo.toAsk(s, now), it = list[0];
    $("ask").hidden = !it;
    asking = it ? it.id : 0;
    if (!it) return;
    $("ask-potato").innerHTML = Potato.potato(it.id, 3);
    $("ask-title").textContent = t("todo.ask.title", { n: fmt(Todo.ageOf(it, now)) });
    $("ask-text").textContent = it.text;
    $("ask-more").textContent = list.length > 1 ? t("todo.ask.more", { n: fmt(list.length - 1) }) : "";
  }
  /** 記下問過了，隔幾天才會再問 */
  const answered = (id) => change((now) => { const it = Todo.find(s, id); if (it) it.asked = now; return it; });
  $("ask-now").addEventListener("click", () => { const id = asking; if (answered(id)) openFocus(id, true); });
  $("ask-drop").addEventListener("click", () => { drop(asking); $("list-title").focus(); });
  $("ask-later").addEventListener("click", () => {
    const id = asking;
    if (!answered(id)) return;
    toast(t("todo.ask.snoozed", { n: Todo.ASK_AGAIN_DAYS }), "", () => { const it = Todo.find(s, id); if (it) it.asked = 0; });
    $("list-title").focus();
  });

  let splitting = 0;
  $("ask-split").addEventListener("click", () => {
    const it = Todo.find(s, asking);
    if (!it) return;
    splitting = it.id;
    $("split-title").textContent = t("todo.split.title", { text: it.text });
    $("split-text").value = "";
    $("split-ok").disabled = true;
    $("split").showModal();
    $("split-text").focus();
  });
  const steps = () => Todo.parseText($("split-text").value).map((r) => r.text);
  $("split-text").addEventListener("input", () => { $("split-ok").disabled = !steps().length; });
  $("split-ok").addEventListener("click", () => {
    const result = change((now) => Todo.split(s, splitting, steps(), now));
    $("split").close();
    if (result) toast(t("todo.split.done", { n: fmt(result.fresh.length) }), "", () => Todo.unsplit(s, result));
    $("list-title").focus();
  });

  // ---------- 幫我挑一件 ----------
  let pickTimer = 0;
  function renderPick(now) {
    const current = Todo.currentPick(s, now);
    $("pick-card").hidden = !Todo.openItems(s).length;
    $("pick-choose").hidden = !!current;
    $("pick-current").hidden = !current;
    clearTimeout(pickTimer);
    if (!current) return;
    $("pick-current-text").textContent = t("todo.pick.current", { text: current.text, time: clock(s.pick.until) });
    pickTimer = setTimeout(() => { renderPick(Date.now()); renderFocus(Date.now()); }, s.pick.until - now + 50);   // 時間到，可以重新挑
  }
  document.querySelectorAll('input[name="minutes"]').forEach((r) => r.addEventListener("change", () => { $("pick-none").textContent = ""; }));
  $("pick-card").addEventListener("submit", () => {
    const minutes = Number(document.querySelector('input[name="minutes"]:checked').value);
    const it = change((now) => Todo.pick(s, minutes, now));
    $("pick-none").textContent = it ? "" : t("todo.pick.none");
    if (it) openFocus(it.id, false);
  });

  /** 反悔：解除鎖定，回到選時間的地方 */
  function cancelPick() {
    change(() => Todo.unpick(s));
    if ($("focus").open) $("focus").close();
    toast(t("todo.pick.cancelled"));
    document.querySelector('input[name="minutes"]:checked').focus();
  }
  $("pick-cancel").addEventListener("click", cancelPick);
  $("focus-cancel").addEventListener("click", cancelPick);

  // ---------- 只看這一件 ----------
  let focusId = 0, focusNow = false;   // focusNow：自己說要現在做的，不是挑的
  function openFocus(id, now) {
    focusId = id;
    focusNow = now;
    hideToast();
    renderFocus(Date.now());
    if (!$("focus").open) $("focus").showModal();
  }
  function renderFocus(now) {
    if (!focusId) return;
    const it = Todo.find(s, focusId);
    if (!it || it.done) { focusId = 0; $("focus").close(); return; }   // 在別的分頁做完或刪掉了
    const stage = Todo.stageOf(it, now), current = Todo.currentPick(s, now), picked = !focusNow && !!current && current.id === it.id;
    $("focus-lead").textContent = t(focusNow ? "todo.focus.lead.now" : picked && s.pick.again ? "todo.focus.lead.again" : "todo.focus.lead");
    $("focus-potato").innerHTML = Potato.potato(it.id, stage);
    $("focus-text").textContent = it.text;
    $("focus-text").classList.toggle("is-long", it.text.length > 30);
    $("focus-meta").textContent = [
      stage ? t("todo.focus.age", { n: fmt(Todo.ageOf(it, now)) }) : "",
      picked ? t("todo.focus.until", { time: clock(s.pick.until) }) : "",
    ].filter(Boolean).join(" · ");
    $("focus-again").hidden = !picked || !Todo.canRepick(s, now);
    $("focus-cancel").hidden = !picked;
  }
  $("focus").addEventListener("close", () => { focusId = 0; });
  $("focus-close").addEventListener("click", () => $("focus").close());
  $("focus-done").addEventListener("click", () => {
    const id = focusId;
    $("focus").close();
    finish(id);
    $("list-title").focus();
  });
  $("focus-again").addEventListener("click", () => {
    change((now) => { const it = Todo.repick(s, now); if (it) focusId = it.id; });
    $("focus-done").focus();
  });

  // ---------- 清單 ----------
  let editing = 0;
  function renderList(now) {
    const items = Todo.openItems(s), list = $("todos");
    $("open-count").textContent = items.length ? fmt(items.length) : "";
    $("list-hint").hidden = !items.length;
    $("list-empty").hidden = !!items.length;
    $("list-empty").textContent = t(Todo.total(s) ? "todo.list.clear" : "todo.list.empty");
    if (editing && items.some((it) => it.id === editing)) return;   // 正在改字，改完會再畫一次

    // 重畫之後把焦點放回原本的按鈕；那件不在了就放到同一個位置的下一件
    const active = list.contains(document.activeElement) ? document.activeElement : null;
    const key = active && active.dataset.key;
    const index = active ? [...list.children].indexOf(active.closest("li")) : -1;
    list.textContent = "";
    for (const it of items) list.append(row(it, now));
    if (!active) return;
    const next = list.children[Math.min(index, items.length - 1)];
    const target = (key && list.querySelector(`[data-key="${key}"]`)) || (next && next.querySelector("button")) || $("list-title");
    target.focus();
  }
  function row(it, now) {
    const stage = Todo.stageOf(it, now), li = el("li", "todo");
    const done = button("todo-done", null, t("todo.item.done", { text: it.text }), () => finish(it.id));
    done.innerHTML = Potato.potato(it.id, stage);
    done.dataset.key = "done-" + it.id;

    const body = el("div", "todo-body");
    const text = button("todo-text", it.text, t("todo.item.edit", { text: it.text }), () => edit(it, body, text));
    text.dataset.key = "text-" + it.id;
    const meta = el("div", "todo-meta");
    const size = el("select", "todo-size" + (it.size ? "" : " is-empty"));
    size.setAttribute("aria-label", t("todo.item.size", { text: it.text }));
    size.dataset.key = "size-" + it.id;
    for (const n of [0, ...Todo.SIZES]) {
      const o = el("option", "", t("todo.size." + n));
      o.value = n;
      o.selected = n === it.size;
      size.append(o);
    }
    size.addEventListener("change", () => change(() => { const x = Todo.find(s, it.id); if (x) x.size = Number(size.value); }));
    meta.append(size);
    if (stage) meta.append(el("span", "todo-age", t("todo.item.age." + stage, { n: fmt(Todo.ageOf(it, now)) })));
    body.append(text, meta);

    const x = button("todo-x", "×", t("todo.item.remove", { text: it.text }), () => drop(it.id));
    x.dataset.key = "x-" + it.id;
    li.append(done, body, x);
    return li;
  }
  function edit(it, body, text) {
    const input = el("textarea", "todo-edit");
    input.value = it.text;
    input.rows = Math.min(6, Math.max(1, Math.round(text.offsetHeight / 26)));
    input.maxLength = Todo.MAX_TEXT;
    input.enterKeyHint = "done";
    input.setAttribute("aria-label", t("todo.item.edit.label"));
    editing = it.id;
    text.replaceWith(input);
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    let over = false;
    const end = (save, refocus) => {
      if (over) return;
      over = true;
      editing = 0;
      const value = Todo.cleanText(input.value);
      change(() => { const x = Todo.find(s, it.id); if (x && save && value) x.text = value; });
      const back = refocus && $("todos").querySelector(`[data-key="text-${it.id}"]`);
      if (back) back.focus();
    };
    input.addEventListener("blur", () => end(true, false));
    input.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;   // 注音、拼音選字時的 Enter 不算
      if (e.key === "Enter") { e.preventDefault(); end(true, true); }
      if (e.key === "Escape") { e.preventDefault(); end(false, true); }
    });
  }

  // ---------- 收成 ----------
  const weekOffset = () => Number(document.querySelector('input[name="week"]:checked').value);
  const unit = (n) => t(n === 1 ? "todo.harvest.unit.one" : "todo.harvest.unit");
  function summary(items) {
    const ages = items.filter((it) => Todo.stageOf(it, it.done)).map((it) => Todo.ageOf(it, it.done));
    return ages.length ? t("todo.harvest.sprouted", { n: fmt(ages.length), days: fmt(Math.max(...ages)) }) : t("todo.harvest.fresh");
  }
  const potatoes = (items) => items.map((it) => ({ seed: it.id, stage: Todo.stageOf(it, it.done) }));
  function renderHarvest(now) {
    const offset = weekOffset(), items = Todo.harvest(s, now, offset), total = Todo.total(s);
    $("harvest-n").textContent = fmt(items.length);
    $("harvest-unit").textContent = unit(items.length);
    $("harvest-note").textContent = items.length ? summary(items) : t(offset ? "todo.harvest.empty.last" : "todo.harvest.empty.this");
    $("basket").hidden = $("done-box").hidden = $("image-open").hidden = !items.length;
    $("basket").innerHTML = items.length ? Potato.basket(potatoes(items)) : "";
    $("harvest-total").textContent = total ? t("todo.harvest.total", { n: fmt(total) }) : "";
    const list = $("done-list");
    list.textContent = "";
    for (const it of items.slice().reverse()) {
      const li = el("li");
      const day = new Date(it.done).toLocaleDateString(PK.locale(), { weekday: "short" });
      li.append(el("span", "done-day", day), el("span", "done-text", it.text),
        button("link-btn", t("todo.done.back"), t("todo.done.back.label", { text: it.text }), () => {
          change(() => Todo.undone(s, it.id));
          $("list-title").focus();
        }));
      list.append(li);
    }
  }
  document.querySelectorAll('input[name="week"]').forEach((r) => r.addEventListener("change", () => renderHarvest(Date.now())));

  // ---------- 收成圖 ----------
  let image = null;   // { blob, url, name }
  function toPng(svg) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onerror = () => reject(new Error("svg"));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = Potato.CARD.width;
        canvas.height = Potato.CARD.height;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("png"))), "image/png");
      };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }
  const toFile = () => new File([image.blob], image.name, { type: "image/png" });
  $("image-open").addEventListener("click", async () => {
    const now = Date.now(), offset = weekOffset(), items = Todo.harvest(s, now, offset);
    const date = (ts) => new Date(ts).toLocaleDateString(PK.locale(), { month: "numeric", day: "numeric" });
    const from = Todo.weekStart(now, offset), range = `${date(from)} – ${date(Todo.weekStart(now, offset + 1) - 1)}`;
    const svg = Potato.card(potatoes(items), {
      title: t("todo.image.heading"), range, big: fmt(items.length), unit: unit(items.length),
      lines: [summary(items)], foot: t("todo.image.foot"),
    });
    $("image-open").disabled = true;
    try {
      const blob = await toPng(svg), d = new Date(from), two = (n) => String(n).padStart(2, "0");
      image = { blob, url: URL.createObjectURL(blob), name: `potato-harvest-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}.png` };
      $("image-img").src = image.url;
      $("image-img").alt = t("todo.image.alt", { range, n: fmt(items.length) });
      $("image-share").hidden = !(navigator.canShare && navigator.canShare({ files: [toFile()] }));
      $("image").showModal();
    } catch (_) {
      toast(t("todo.image.fail"));
    }
    $("image-open").disabled = false;
  });
  $("image-share").addEventListener("click", async () => {
    try { await navigator.share({ files: [toFile()] }); } catch (_) { /* 使用者取消 */ }
  });
  $("image-save").addEventListener("click", () => {
    const a = el("a");
    a.href = image.url;
    a.download = image.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  $("image").addEventListener("close", () => {
    const { url } = image;
    $("image-img").removeAttribute("src");
    setTimeout(() => URL.revokeObjectURL(url), 30000);   // 剛按下載的話，等它存完
  });
  document.querySelectorAll("dialog [data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

  // ---------- 小提醒：同一顆馬鈴薯放久了的樣子 ----------
  function renderGrowth() {
    $("growth").textContent = "";
    [0, ...Todo.SPROUT_DAYS].forEach((n, stage) => {
      const li = el("li");
      li.innerHTML = Potato.potato(6, stage);
      li.append(el("span", "", n ? t("todo.growth.days", { n }) : t("todo.growth.new")));
      $("growth").append(li);
    });
  }

  // ---------- 畫面 ----------
  function render() {
    const now = Date.now();
    $("save-warn").textContent = unsaved ? t("todo.save.fail") : "";
    if (Todo.room(s)) { if ($("add-warn").textContent === full()) $("add-warn").textContent = ""; }
    renderAsk(now);
    renderPick(now);
    renderList(now);
    renderHarvest(now);
    renderFocus(now);
  }
  const refresh = () => { load(); render(); };
  window.addEventListener("storage", (e) => { if (e.key === KEY) refresh(); });
  // 放著過了一夜再打開，天數要重新算
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  document.addEventListener("potatokit:langchange", () => {
    $("add-warn").textContent = $("pick-none").textContent = "";
    hideToast();
    renderGrowth();
    render();
  });
  renderGrowth();
  refresh();
})();
