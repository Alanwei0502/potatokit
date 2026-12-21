(function () {
  const PK = window.PotatoKit;
  const C = PK.tools.imageCompress;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const SETTINGS_KEY = "potatokit.image-compress.v1";

  const items = [];          // { id, file, status, result, url, el, error }
  let supported = { "image/jpeg": true, "image/png": true, "image/webp": false, "image/avif": false };
  let gen = 0;               // 設定變更時 +1，讓進行中的舊結果作廢
  let pumping = false;
  let nextId = 1;

  // ---- 設定 ----
  const defaults = { format: "auto", mode: "quality", quality: 80, targetKB: 500, maxEdge: 0 };
  let settings = defaults;
  try { settings = Object.assign({}, defaults, JSON.parse(localStorage.getItem(SETTINGS_KEY))); } catch (_) {}

  const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
  const setRadio = (name, value) => {
    const el = document.querySelector(`input[name="${name}"][value="${value}"]`);
    if (el) el.checked = true;
  };

  function readSettings() {
    settings = {
      format: radio("format"),
      mode: radio("mode"),
      quality: Number($("quality").value),
      targetKB: Math.max(10, Number($("target").value) || defaults.targetKB),
      maxEdge: Number($("max-edge").value) || 0,
    };
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
  }

  function applySettingsToForm() {
    setRadio("format", supported[settings.format] || settings.format === "auto" ? settings.format : "auto");
    setRadio("mode", settings.mode);
    $("quality").value = settings.quality;
    $("target").value = settings.targetKB;
    $("max-edge").value = String(settings.maxEdge);
    if ($("max-edge").selectedIndex < 0) $("max-edge").value = "0";
  }

  function renderSettingsUI() {
    const fmt = radio("format");
    const key = fmt === "auto" ? "auto" : fmt.split("/")[1];
    $("format-hint").textContent = t(`image-compress.format.hint.${key}`);
    const isSize = radio("mode") === "size";
    $("quality-group").classList.toggle("hidden", isSize);
    $("size-group").classList.toggle("hidden", !isSize);
    const png = fmt === "image/png";
    $("quality").disabled = png;
    $("quality-val").textContent = png ? t("image-compress.quality.png") : `${$("quality").value}%`;
    document.querySelectorAll("#target-chips .chip").forEach((c) =>
      c.setAttribute("aria-pressed", String(Number(c.dataset.kb) === Number($("target").value))));
  }

  // ---- 格式化 ----
  function fmtBytes(n) {
    const loc = PK.locale();
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toLocaleString(loc, { maximumFractionDigits: n < 10240 ? 1 : 0 })} KB`;
    return `${(n / 1048576).toLocaleString(loc, { maximumFractionDigits: n < 10485760 ? 2 : 1 })} MB`;
  }
  const fmtDim = (w, h) => `${w}×${h}`;
  const fmtLabel = (type) => (type === "image/jpeg" ? "JPEG" : type.split("/")[1].toUpperCase().replace("WEBP", "WebP"));

  function outName(it) {
    const r = it.result;
    if (r && r.kept) return it.file.name;
    const base = it.file.name.replace(/\.[^.]+$/, "") || "image";
    return `${base}-min.${C.EXT[r.type]}`;
  }

  // ---- 檔案清單 ----
  function createItemEl(it) {
    const li = document.createElement("li");
    li.className = "file";
    li.innerHTML = `
      <img class="file-thumb loading" alt="">
      <div class="file-info">
        <div class="file-name"></div>
        <div class="file-meta"></div>
        <div class="file-note"></div>
      </div>
      <div class="file-actions">
        <button type="button" class="mini-btn" data-act="compare">🔍</button>
        <button type="button" class="mini-btn" data-act="download">⬇︎</button>
        <button type="button" class="mini-btn remove" data-act="remove">✕</button>
      </div>`;
    li.querySelector(".file-name").textContent = it.file.name;
    li.querySelector(".file-name").title = it.file.name;
    li.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn) return;
      if (btn.dataset.act === "compare") openCompare(it);
      if (btn.dataset.act === "download") download(it.result.blob, outName(it));
      if (btn.dataset.act === "remove") removeItem(it);
    });
    it.el = li;
    $("list").appendChild(li);
  }

  function updateItem(it) {
    const el = it.el;
    if (!el) return;
    const [cmpBtn, dlBtn, rmBtn] = el.querySelectorAll("button");
    [[cmpBtn, "image-compress.compare"], [dlBtn, "image-compress.download"], [rmBtn, "image-compress.remove"]].forEach(([b, k]) => {
      b.title = t(k);
      b.setAttribute("aria-label", `${t(k)}：${it.file.name}`);
    });
    const ready = it.status === "done";
    cmpBtn.disabled = dlBtn.disabled = !ready;

    const thumb = el.querySelector(".file-thumb");
    thumb.classList.toggle("loading", it.status === "pending" || it.status === "working");
    if (it.url && thumb.getAttribute("src") !== it.url) thumb.src = it.url;

    const meta = el.querySelector(".file-meta");
    const note = el.querySelector(".file-note");
    note.className = "file-note";
    note.textContent = "";

    if (it.status === "error") {
      meta.textContent = fmtBytes(it.file.size);
      note.textContent = t("image-compress.error");
      note.classList.add("error");
      return;
    }
    if (!ready) {
      meta.textContent = `${fmtBytes(it.file.size)} · ${t(it.status === "working" ? "image-compress.status.working" : "image-compress.status.waiting")}`;
      return;
    }
    const r = it.result;
    const diff = r.blob.size / it.file.size - 1;
    const pct = Math.round(Math.abs(diff) * 100);
    const badge = r.kept
      ? ""
      : `<span class="save-badge${diff > 0 ? " bigger" : ""}">${diff > 0 ? "+" : "−"}${pct}%</span>`;
    const dims = r.width !== r.origWidth || r.height !== r.origHeight
      ? ` · ${fmtDim(r.origWidth, r.origHeight)} → ${fmtDim(r.width, r.height)}`
      : ` · ${fmtDim(r.width, r.height)}`;
    meta.innerHTML = `${fmtBytes(it.file.size)} → <b>${fmtBytes(r.blob.size)}</b>${badge}<br>${fmtLabel(r.type)}${dims}`;
    const notes = [];
    if (r.kept) notes.push(t("image-compress.kept"));
    if (!r.met) { notes.push(t("image-compress.notMet")); note.classList.add("warn"); }
    if (r.capped) notes.push(t("image-compress.capped"));
    note.textContent = notes.join(" ");
  }

  function renderSummary() {
    $("results").classList.toggle("hidden", items.length === 0);
    if (!items.length) return;
    const done = items.filter((i) => i.status === "done");
    const busy = items.some((i) => i.status === "pending" || i.status === "working");
    if (busy) {
      $("summary").textContent = t("image-compress.summary.working", { done: done.length, n: items.length });
    } else {
      const from = done.reduce((s, i) => s + i.file.size, 0);
      const to = done.reduce((s, i) => s + i.result.blob.size, 0);
      const pct = from ? Math.round((1 - to / from) * 100) : 0;
      $("summary").innerHTML = t(pct > 0 ? "image-compress.summary" : "image-compress.summary.bigger", {
        n: done.length, from: fmtBytes(from), to: fmtBytes(to), pct,
      });
    }
    const dl = $("download-all");
    dl.disabled = busy || done.length === 0;
    dl.textContent = done.length === 1 ? t("image-compress.downloadOne") : t("image-compress.downloadAll");
    $("share-all").hidden = !(done.length && canShare(done));
    $("share-all").disabled = busy;
  }

  // ---- 處理佇列（一次一張，避免手機記憶體不足） ----
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      for (;;) {
        const it = items.find((i) => i.status === "pending");
        if (!it) break;
        const my = gen;
        it.status = "working";
        updateItem(it);
        renderSummary();
        let result = null, failed = false;
        try {
          result = await C.compress(it.file, {
            format: settings.format,
            mode: settings.mode,
            quality: settings.quality / 100,
            targetBytes: settings.targetKB * 1024,
            maxEdge: settings.maxEdge,
            supported,
          });
        } catch (err) {
          console.error(err);
          failed = true;
        }
        if (my !== gen || !items.includes(it)) continue; // 設定改了或被移除：丟掉這次結果
        if (failed) {
          it.status = "error";
        } else {
          // 沒換格式、沒縮尺寸，壓完卻沒有比較小（或原檔已符合目標大小）→ 保留原檔
          const sameType = result.type === it.file.type;
          const sameDim = result.width === result.origWidth && result.height === result.origHeight;
          const fitsTarget = settings.mode === "size" && it.file.size <= settings.targetKB * 1024;
          if (sameType && sameDim && (result.blob.size >= it.file.size || fitsTarget)) {
            result = { ...result, blob: it.file, kept: true, met: true };
          }
          if (it.url) URL.revokeObjectURL(it.url);
          it.result = result;
          it.url = URL.createObjectURL(result.blob);
          it.status = "done";
        }
        updateItem(it);
        renderSummary();
        await new Promise((r) => setTimeout(r, 0)); // 讓畫面有機會更新
      }
    } finally {
      pumping = false;
      renderSummary();
    }
  }

  let reprocessTimer = null;
  function reprocess(delay = 250) {
    clearTimeout(reprocessTimer);
    reprocessTimer = setTimeout(() => {
      gen++;
      items.forEach((i) => { if (i.status !== "error") i.status = "pending"; updateItem(i); });
      renderSummary();
      pump();
    }, delay);
  }

  function addFiles(fileList) {
    const files = [...fileList];
    const images = files.filter((f) => f.type.startsWith("image/") || /\.(heic|heif|avif|webp)$/i.test(f.name));
    const skipped = files.length - images.length;
    images.forEach((file) => {
      const it = { id: nextId++, file, status: "pending", result: null, url: null };
      items.push(it);
      createItemEl(it);
      updateItem(it);
    });
    if (skipped) alert(t("image-compress.notImage", { n: skipped }));
    renderSummary();
    if (images.length) {
      pump();
      $("results").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function removeItem(it) {
    const i = items.indexOf(it);
    if (i < 0) return;
    items.splice(i, 1);
    if (it.url) URL.revokeObjectURL(it.url);
    it.el.remove();
    renderSummary();
  }

  function clearAll() {
    gen++;
    items.splice(0).forEach((it) => { if (it.url) URL.revokeObjectURL(it.url); it.el.remove(); });
    renderSummary();
  }

  // ---- 下載與分享 ----
  function download(blob, name) {
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // 檔名重複時加上 (2)、(3)
  function uniqueNames(list) {
    const used = new Map();
    return list.map((it) => {
      let name = outName(it);
      const n = used.get(name) || 0;
      used.set(name, n + 1);
      if (n) name = name.replace(/(\.[^.]+)?$/, ` (${n + 1})$1`);
      return { name, blob: it.result.blob, type: it.result.type };
    });
  }

  function toFiles(list) {
    return uniqueNames(list).map((f) => new File([f.blob], f.name, { type: f.blob.type || f.type }));
  }

  function canShare(list) {
    try { return !!(navigator.canShare && navigator.canShare({ files: toFiles(list.slice(0, 1)) })); } catch (_) { return false; }
  }

  $("download-all").addEventListener("click", async () => {
    const done = items.filter((i) => i.status === "done");
    if (!done.length) return;
    if (done.length === 1) return download(done[0].result.blob, outName(done[0]));
    const btn = $("download-all");
    btn.disabled = true;
    btn.textContent = t("image-compress.zipping");
    try {
      const zip = await PK.tools.miniZip.makeZip(uniqueNames(done));
      const stamp = new Date().toISOString().slice(0, 10);
      download(zip, `potatokit-images-${stamp}.zip`);
    } finally {
      renderSummary();
    }
  });

  $("share-all").addEventListener("click", async () => {
    const done = items.filter((i) => i.status === "done");
    try { await navigator.share({ files: toFiles(done) }); } catch (_) { /* 使用者取消 */ }
  });

  $("clear").addEventListener("click", clearAll);

  // ---- 前後比較 ----
  let cmpBeforeUrl = null;
  function openCompare(it) {
    const dlg = $("compare");
    if (cmpBeforeUrl) URL.revokeObjectURL(cmpBeforeUrl);
    cmpBeforeUrl = URL.createObjectURL(it.file);
    $("cmp-before").src = cmpBeforeUrl;
    $("cmp-after").src = it.url;
    $("compare-title").textContent = it.file.name;
    $("cmp-label-before").textContent = t("image-compress.before", { size: fmtBytes(it.file.size) });
    $("cmp-label-after").textContent = t("image-compress.after", { size: fmtBytes(it.result.blob.size) });
    $("cmp-range").value = 50;
    $("compare-stage").style.setProperty("--pos", "50%");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  function closeCompare() {
    const dlg = $("compare");
    if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
  }
  $("compare").addEventListener("close", () => {
    if (cmpBeforeUrl) { URL.revokeObjectURL(cmpBeforeUrl); cmpBeforeUrl = null; }
    $("cmp-before").removeAttribute("src");
  });
  $("compare-close").addEventListener("click", closeCompare);
  $("compare").addEventListener("click", (e) => { if (e.target === $("compare")) closeCompare(); }); // 點背景關閉
  $("cmp-range").addEventListener("input", (e) => $("compare-stage").style.setProperty("--pos", `${e.target.value}%`));

  // ---- 選檔、拖放、貼上 ----
  $("file").addEventListener("change", (e) => {
    addFiles(e.target.files);
    e.target.value = ""; // 同一張可以再選一次
  });
  const dz = $("dropzone");
  ["dragenter", "dragover"].forEach((ev) => document.addEventListener(ev, (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    dz.classList.add("dragging");
  }));
  ["dragleave", "drop"].forEach((ev) => document.addEventListener(ev, (e) => {
    if (ev === "dragleave" && e.relatedTarget) return;
    dz.classList.remove("dragging");
  }));
  document.addEventListener("drop", (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    addFiles(e.dataTransfer.files);
  });
  document.addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); addFiles(files); }
  });

  // ---- 設定變更 ----
  $("settings").addEventListener("input", (e) => {
    readSettings();
    renderSettingsUI();
    if (items.length) reprocess(e.target.id === "quality" || e.target.id === "target" ? 350 : 0);
  });
  $("target-chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    $("target").value = chip.dataset.kb;
    $("settings").dispatchEvent(new Event("input"));
  });
  $("target").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });

  document.addEventListener("potatokit:langchange", () => {
    renderSettingsUI();
    items.forEach(updateItem);
    renderSummary();
  });

  // ---- 啟動 ----
  (async () => {
    supported = await C.detectFormats();
    $("f-avif").disabled = !supported["image/avif"];
    document.querySelector('label[for="f-avif"]').classList.toggle("unsupported", !supported["image/avif"]);
    $("f-avif").classList.toggle("unsupported", !supported["image/avif"]);
    $("f-webp").disabled = !supported["image/webp"];
    document.querySelector('label[for="f-webp"]').classList.toggle("unsupported", !supported["image/webp"]);
    applySettingsToForm();
    renderSettingsUI();
  })();
  applySettingsToForm();
  renderSettingsUI();
  renderSummary();
})();
