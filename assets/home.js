// 首頁：工具卡片展開／收合、長按拖曳排序、分享給朋友。
(function () {
  const PK = window.PotatoKit;
  const t = (k, v) => PK.t(k, v);
  const $ = (id) => document.getElementById(id);
  const grid = $("tool-grid");
  if (!grid) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // =====================================================================
  // 卡片展開／收合（只有手機）：點卡片任何地方都是切換，只有「開工」會進入工具。
  // 平板以上（760px 起）空間夠，卡片固定展開、不能收合。
  // =====================================================================
  const wide = window.matchMedia("(min-width: 760px)");
  const OPEN_KEY = "potatokit.home.open";   // 這次開著的卡片（從工具按返回時維持原樣）
  let opened = [];
  try { opened = JSON.parse(sessionStorage.getItem(OPEN_KEY)) || []; } catch (_) {}

  function setOpen(card, open) {
    card.classList.toggle("open", open);
    card.querySelector(".tool-head").setAttribute("aria-expanded", String(open));
    card.querySelector(".tool-more").inert = !open;   // 收起來時裡面的按鈕不能被 Tab 到
  }
  // 依螢幕寬度切換：寬螢幕全部展開，標題不再是可以按的開關；窄螢幕回到使用者自己開的狀態
  function syncLayout() {
    cards.forEach((card) => {
      const head = card.querySelector(".tool-head");
      if (wide.matches) {
        card.classList.add("open");
        card.querySelector(".tool-more").inert = false;
        head.removeAttribute("aria-expanded");
        head.removeAttribute("aria-controls");
        head.tabIndex = -1;
      } else {
        head.setAttribute("aria-controls", card.querySelector(".tool-more").id);
        head.removeAttribute("tabindex");
        setOpen(card, opened.includes(card.dataset.tool));
      }
    });
  }
  function rememberOpen() {
    opened = [...grid.querySelectorAll(".tool-card.open")].map((c) => c.dataset.tool);
    try { sessionStorage.setItem(OPEN_KEY, JSON.stringify(opened)); } catch (_) {}
  }

  const cards = [...grid.querySelectorAll(".tool-card")];
  const defaultOrder = cards.map((c) => c.dataset.tool);
  cards.forEach((card) => {
    const name = card.querySelector(".tool-name");
    const go = card.querySelector(".tag");
    if (name && go) {
      name.id = `name-${card.dataset.tool}`;
      go.setAttribute("aria-describedby", card.dataset.tool === "more" ? name.id : `${name.id} sort-kbd`);   // 「開工」的報讀名稱帶上工具名
    }
    if (card.dataset.tool !== "more") card.querySelector(".tool-head").setAttribute("aria-describedby", "sort-kbd");
  });

  let justDragged = false;
  // 拖曳放開後瀏覽器會補一個 click，攔下來，不要順便展開／收合
  grid.addEventListener("click", (e) => {
    if (justDragged) { e.stopPropagation(); e.preventDefault(); justDragged = false; }
  }, true);

  grid.addEventListener("click", (e) => {
    if (e.target.closest("a") || wide.matches) return;   // 開工：照常進入工具；寬螢幕不收合
    const card = e.target.closest(".tool-card");
    if (!card) return;
    setOpen(card, !card.classList.contains("open"));
    rememberOpen();
  });
  syncLayout();
  wide.addEventListener("change", syncLayout);

  // =====================================================================
  // 排序：長按卡片拖曳（觸控、滑鼠），或 Alt＋上下鍵（鍵盤）。順序存在這台裝置。
  // =====================================================================
  const ORDER_KEY = "potatokit.home.order";
  const byId = Object.fromEntries(cards.map((c) => [c.dataset.tool, c]));
  const currentOrder = () => [...grid.querySelectorAll(".tool-card")].map((c) => c.dataset.tool);
  const isDefault = (ids) => ids.join() === defaultOrder.join();

  function loadOrder() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(ORDER_KEY)) || []; } catch (_) {}
    const tools = defaultOrder.filter((id) => id !== "more");
    const ids = saved.filter((id) => tools.includes(id));
    tools.forEach((id) => { if (!ids.includes(id)) ids.push(id); });   // 之後新增的工具接在後面
    return [...ids, "more"];                                         // 「更多工具」永遠在最後
  }
  function saveOrder() {
    const ids = currentOrder();
    try {
      if (isDefault(ids)) localStorage.removeItem(ORDER_KEY);
      else localStorage.setItem(ORDER_KEY, JSON.stringify(ids.filter((id) => id !== "more")));
    } catch (_) {}
    $("order-reset").hidden = isDefault(ids);
  }

  // FLIP：先記下位置 → 改 DOM 順序 → 從舊位置滑到新位置
  function flip(change, skip) {
    const before = reduceMotion.matches ? null : new Map(cards.map((c) => [c, c.getBoundingClientRect()]));
    change();
    if (!before) return;
    cards.forEach((c) => {
      if (c === skip) return;
      const a = before.get(c), b = c.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (dx || dy) c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
    });
  }

  function applyOrder(ids, animate) {
    const run = () => ids.forEach((id) => grid.appendChild(byId[id]));
    animate ? flip(run) : run();
    $("order-reset").hidden = isDefault(ids);
  }
  applyOrder(loadOrder(), false);

  $("order-reset").addEventListener("click", () => {
    applyOrder(defaultOrder, true);
    saveOrder();
    $("sort-live").textContent = t("sort.reset");
  });

  // ---- 長按拖曳 ----
  const LONG_PRESS = 380, SLOP = 8;
  let press = null;   // { card, id, x, y, timer }
  let drag = null;    // { card, id, offX, offY, tx, ty, px, py }

  grid.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || drag) return;
    const card = e.target.closest(".tool-card");
    if (!card || card.dataset.tool === "more" || e.target.closest("a")) return;
    press = { card, id: e.pointerId, x: e.clientX, y: e.clientY };
    card.classList.add("pressing");
    press.timer = setTimeout(() => startDrag(e.pointerId, press.x, press.y), LONG_PRESS);
  });

  function cancelPress() {
    if (!press) return;
    clearTimeout(press.timer);
    press.card.classList.remove("pressing");
    press = null;
  }

  function startDrag(pointerId, x, y) {
    if (!press) return;
    const card = press.card;
    card.classList.remove("pressing");
    press = null;
    const r = layoutRect(card);
    drag = { card, id: pointerId, offX: x - r.left, offY: y - r.top, tx: 0, ty: 0, px: x, py: y, lock: null };
    card.classList.add("dragging");
    document.body.classList.add("drag-active");
    try { card.setPointerCapture(pointerId); } catch (_) {}
    if (navigator.vibrate) navigator.vibrate(12);
    autoScroll();
  }

  // 卡片「排版上」的位置（不含拖曳位移和滑動動畫），grid 是 position: relative
  function layoutRect(c) {
    const g = grid.getBoundingClientRect();
    const left = g.left + c.offsetLeft, top = g.top + c.offsetTop;
    return { left, top, right: left + c.offsetWidth, bottom: top + c.offsetHeight };
  }
  const inside = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

  function position() {
    const { card } = drag;
    const base = layoutRect(card);
    drag.tx = drag.px - drag.offX - base.left;
    drag.ty = drag.py - drag.offY - base.top;
    card.style.transform = `translate(${drag.tx}px, ${drag.ty}px) scale(1.03)`;
  }

  function reorder() {
    const { card, px, py } = drag;
    // 剛換過位置的卡片：手指離開它之前不再換，避免兩張卡片來回跳
    if (drag.lock && !inside(layoutRect(drag.lock), px, py)) drag.lock = null;
    const target = cards.find((c) => c !== card && c !== drag.lock && c.dataset.tool !== "more" && inside(layoutRect(c), px, py));
    if (!target) return;
    const order = currentOrder();
    const from = order.indexOf(card.dataset.tool), to = order.indexOf(target.dataset.tool);
    flip(() => grid.insertBefore(card, to > from ? target.nextSibling : target), card);
    drag.lock = target;
    position();
  }

  function autoScroll() {
    if (!drag) return;
    const edge = 70, y = drag.py;
    let v = 0;
    if (y < edge) v = -Math.ceil((edge - y) / 6);
    else if (y > innerHeight - edge) v = Math.ceil((y - (innerHeight - edge)) / 6);
    if (v) { scrollBy(0, v); position(); reorder(); }
    requestAnimationFrame(autoScroll);
  }

  grid.addEventListener("pointermove", (e) => {
    if (press && e.pointerId === press.id) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) cancelPress();   // 在捲動，不是長按
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    drag.px = e.clientX; drag.py = e.clientY;
    position();
    reorder();
  });

  function endDrag(e) {
    if (press && (!e || e.pointerId === press.id)) cancelPress();
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const { card } = drag;
    drag = null;
    document.body.classList.remove("drag-active");
    card.classList.remove("dragging");
    card.classList.add("dropping");
    card.style.transform = "";
    setTimeout(() => card.classList.remove("dropping"), 220);
    justDragged = true;
    setTimeout(() => (justDragged = false), 400);
    saveOrder();
    const n = currentOrder().indexOf(card.dataset.tool) + 1;
    $("sort-live").textContent = t("sort.moved", { name: card.querySelector(".tool-name").textContent, n });
  }
  grid.addEventListener("pointerup", endDrag);
  grid.addEventListener("pointercancel", endDrag);
  grid.addEventListener("contextmenu", (e) => { if (press || drag) e.preventDefault(); });
  // 拖曳時不讓手機捲動畫面（需要 passive: false 才能擋）
  document.addEventListener("touchmove", (e) => { if (drag) e.preventDefault(); }, { passive: false });

  // ---- 鍵盤：Alt＋上下（左右）方向鍵移動 ----
  grid.addEventListener("keydown", (e) => {
    if (!e.altKey || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const card = e.target.closest(".tool-card");
    if (!card || card.dataset.tool === "more") return;
    e.preventDefault();
    const order = currentOrder().filter((id) => id !== "more");
    const i = order.indexOf(card.dataset.tool);
    const j = i + (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1);
    if (j < 0 || j >= order.length) return;
    order.splice(i, 1);
    order.splice(j, 0, card.dataset.tool);
    applyOrder([...order, "more"], true);
    saveOrder();
    const keep = e.target.closest(".tag, .tool-head");
    (keep && keep.isConnected ? keep : card.querySelector(wide.matches ? ".tag" : ".tool-head")).focus();
    $("sort-live").textContent = t("sort.moved", { name: card.querySelector(".tool-name").textContent, n: j + 1 });
  });

  // =====================================================================
  // 分享給朋友
  // =====================================================================
  const dialog = $("share-dialog");
  const shareUrl = new URL(".", location.href).href.replace(/[?#].*$/, "");
  let qrDrawn = false;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  async function drawQR() {
    if (qrDrawn) return;
    try {
      // 用 QR Code 產生器同一套程式，離線快取裡已經有
      if (!window.QR) await loadScript("tools/qrcode/qr.js");
      if (!window.QRRender) await loadScript("tools/qrcode/render.js");
      const q = QR.encode(shareUrl, "M");
      $("share-qr").innerHTML = QRRender.toSVG(q, { fg: "#241c17", bg: "#ffffff", style: "square" });
      qrDrawn = true;
    } catch (_) {
      $("share-qr").hidden = true;
    }
  }

  $("share-url").textContent = shareUrl;

  if (!navigator.share) {
    $("share-copy").classList.remove("btn-ghost");   // 沒有系統分享時，複製連結就是主要按鈕
  } else {
    $("share-native").hidden = false;
    $("share-native").addEventListener("click", () => {
      navigator.share({ title: "PotatoKit", text: t("share.text"), url: shareUrl }).catch(() => {});
    });
  }

  $("share-open").addEventListener("click", () => {
    drawQR();
    dialog.showModal();
  });
  $("share-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });   // 點旁邊的暗色區域關閉

  $("share-copy").addEventListener("click", async () => {
    const btn = $("share-copy");
    try { await navigator.clipboard.writeText(shareUrl); }
    catch (_) {
      const ta = document.createElement("textarea");
      ta.value = shareUrl; ta.style.position = "fixed"; ta.style.opacity = "0";
      dialog.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    btn.textContent = t("share.copied");
    setTimeout(() => (btn.textContent = t("share.copy")), 1500);
  });
})();
