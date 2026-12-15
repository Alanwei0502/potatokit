// 首頁：工具卡片展開／收合、依使用頻率排序、分享給朋友。
(function () {
  const PK = window.PotatoKit;
  const t = (k, v) => PK.t(k, v);
  const $ = (id) => document.getElementById(id);
  const grid = $("tool-grid");
  if (!grid) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // =====================================================================
  // 卡片展開／收合：點卡片任何地方都是切換，只有「開工」會進入工具
  // =====================================================================
  const OPEN_KEY = "potatokit.home.open";   // 這次開著的卡片（從工具按返回時維持原樣）
  let opened = [];
  try { opened = JSON.parse(sessionStorage.getItem(OPEN_KEY)) || []; } catch (_) {}

  function setOpen(card, open) {
    card.classList.toggle("open", open);
    card.querySelector(".tool-head").setAttribute("aria-expanded", String(open));
    card.querySelector(".tool-more").inert = !open;   // 收起來時裡面的按鈕不能被 Tab 到
  }
  function rememberOpen() {
    const ids = [...grid.querySelectorAll(".tool-card.open")].map((c) => c.dataset.tool);
    try { sessionStorage.setItem(OPEN_KEY, JSON.stringify(ids)); } catch (_) {}
  }

  const cards = [...grid.querySelectorAll(".tool-card")];
  const defaultOrder = cards.map((c) => c.dataset.tool);
  cards.forEach((card) => {
    const name = card.querySelector(".tool-name");
    const go = card.querySelector(".tag");
    if (name && go) {
      // 「開工」的報讀名稱帶上工具名；旁邊放「用過幾次」
      name.id = `name-${card.dataset.tool}`;
      go.setAttribute("aria-describedby", name.id);
      const foot = document.createElement("div");
      foot.className = "tool-foot";
      const uses = document.createElement("span");
      uses.className = "tool-uses";
      go.replaceWith(foot);
      foot.append(uses, go);
    }
    setOpen(card, opened.includes(card.dataset.tool));
  });

  grid.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;            // 開工：照常進入工具
    const card = e.target.closest(".tool-card");
    if (!card) return;
    if (String(window.getSelection ? window.getSelection() : "").length && !e.target.closest("button")) return; // 正在選取文字
    setOpen(card, !card.classList.contains("open"));
    rememberOpen();
  });

  // =====================================================================
  // 排序：常用（次數多的在前）／最近（最近用過的在前）／預設
  // =====================================================================
  const SORT_KEY = "potatokit.home.sort";
  let sortMode = "freq";
  try { sortMode = localStorage.getItem(SORT_KEY) || "freq"; } catch (_) {}
  if (!["freq", "recent", "default"].includes(sortMode)) sortMode = "freq";
  document.querySelector(`input[name="sort"][value="${sortMode}"]`).checked = true;

  function order(mode, usage) {
    const idx = (id) => defaultOrder.indexOf(id);
    const u = (id) => usage[id] || { count: 0, last: 0 };
    const tools = defaultOrder.filter((id) => id !== "more");
    if (mode === "freq") tools.sort((a, b) => u(b).count - u(a).count || u(b).last - u(a).last || idx(a) - idx(b));
    if (mode === "recent") tools.sort((a, b) => u(b).last - u(a).last || idx(a) - idx(b));
    return [...tools, "more"];                  // 「更多工具」永遠在最後
  }

  function applySort(animate) {
    const usage = PK.usage();
    const ids = order(sortMode, usage);
    const byId = Object.fromEntries(cards.map((c) => [c.dataset.tool, c]));

    // FLIP：記下舊位置 → 換順序 → 從舊位置滑到新位置
    const before = animate && !reduceMotion.matches ? new Map(cards.map((c) => [c, c.getBoundingClientRect()])) : null;
    ids.forEach((id) => grid.appendChild(byId[id]));
    if (before) {
      cards.forEach((c) => {
        const a = before.get(c), b = c.getBoundingClientRect();
        const dx = a.left - b.left, dy = a.top - b.top;
        if (dx || dy) c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
      });
    }

    cards.forEach((c) => {
      const el = c.querySelector(".tool-uses");
      if (el) { const n = (usage[c.dataset.tool] || {}).count || 0; el.textContent = n ? t("sort.uses", { n }) : ""; }
    });
    const any = Object.keys(usage).length > 0;
    const hint = $("sort-hint");
    hint.hidden = any || sortMode === "default";
    hint.textContent = t("sort.hint.empty");
  }

  document.querySelectorAll('input[name="sort"]').forEach((r) => r.addEventListener("change", () => {
    sortMode = r.value;
    try { localStorage.setItem(SORT_KEY, sortMode); } catch (_) {}
    applySort(true);
  }));
  // 從工具按返回（頁面從快取還原）時，依最新的使用紀錄重排
  window.addEventListener("pageshow", (e) => { if (e.persisted) applySort(false); });
  document.addEventListener("potatokit:langchange", () => applySort(false));
  applySort(false);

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

  function fillLinks() {
    const text = t("share.text");
    $("share-url").textContent = shareUrl;
    $("share-line").href = "https://social-plugins.line.me/lineit/share?url=" + encodeURIComponent(shareUrl) + "&text=" + encodeURIComponent(text);
    $("share-fb").href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(shareUrl);
  }

  if (navigator.share) {
    $("share-native").hidden = false;
    $("share-native").addEventListener("click", () => {
      navigator.share({ title: "PotatoKit", text: t("share.text"), url: shareUrl }).catch(() => {});
    });
  }

  $("share-open").addEventListener("click", () => {
    fillLinks();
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
  document.addEventListener("potatokit:langchange", fillLinks);
})();
