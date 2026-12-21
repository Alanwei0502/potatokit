(function () {
  const PK = window.PotatoKit;
  const { qr: QR, qrRender: QRRender } = PK.tools;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const SETTINGS_KEY = "potatokit.qrcode.v1"; // 只存外觀設定，不存內容（Wi‑Fi 密碼等）
  const DEFAULT_FG = "#241c17", DEFAULT_BG = "#ffffff";

  const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
  const setRadio = (name, value) => {
    const el = document.querySelector(`input[name="${name}"][value="${value}"]`);
    if (el) el.checked = true;
  };

  let current = null;   // { q, text, opts }
  let logo = null;      // { src: dataURL, img: HTMLImageElement }
  let userEcl = "M";    // 使用者自己選的容錯（放 Logo 時暫時鎖成 H）
  let detector = null;
  if ("BarcodeDetector" in window) {
    BarcodeDetector.getSupportedFormats?.().then((f) => { if (f.includes("qr_code")) detector = new BarcodeDetector({ formats: ["qr_code"] }); }).catch(() => {});
  }

  // ---- 設定存取 ----
  function loadSettings() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch (_) {}
    if (s.type) setRadio("type", s.type);
    if (s.ecl) { userEcl = s.ecl; setRadio("ecl", s.ecl); }
    if (s.style) setRadio("style", s.style);
    if (s.fg) $("fg").value = s.fg;
    if (s.bg) $("bg").value = s.bg;
    $("transparent").checked = !!s.transparent;
    if (s.px) $("px").value = String(s.px);
  }
  function saveSettings() {
    const s = { type: radio("type"), ecl: userEcl, style: radio("style"), fg: $("fg").value, bg: $("bg").value, transparent: $("transparent").checked, px: Number($("px").value) };
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (_) {}
  }

  // ---- 內容組字串 ----
  const wifiEsc = (s) => s.replace(/([\\;,:"])/g, "\\$1");

  function payload() {
    const type = radio("type");
    if (type === "text") return $("text").value;
    if (type === "wifi") {
      const ssid = $("wifi-ssid").value;
      if (!ssid) return "";
      const sec = $("wifi-sec").value;
      const pass = $("wifi-pass").value;
      return `WIFI:T:${sec};S:${wifiEsc(ssid)};${sec !== "nopass" ? `P:${wifiEsc(pass)};` : ""}${$("wifi-hidden").checked ? "H:true;" : ""};`;
    }
    if (type === "tel") {
      const num = $("tel").value.replace(/[^\d+*#]/g, "");
      return num ? `tel:${num}` : "";
    }
    if (type === "email") {
      const to = $("mail-to").value.trim();
      if (!to) return "";
      const q = [];
      if ($("mail-subject").value) q.push(`subject=${encodeURIComponent($("mail-subject").value)}`);
      if ($("mail-body").value) q.push(`body=${encodeURIComponent($("mail-body").value)}`);
      return `mailto:${to}${q.length ? "?" + q.join("&") : ""}`;
    }
    return "";
  }

  function caption() {
    if (radio("type") === "wifi" && $("wifi-ssid").value) return t("qrcode.wifi.caption", { ssid: $("wifi-ssid").value });
    return "";
  }

  // ---- 顏色檢查 ----
  function luminance(hex) {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  function colorWarning() {
    const fg = luminance($("fg").value);
    const bg = $("transparent").checked ? 1 : luminance($("bg").value);
    const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    if (fg > bg && ratio >= 1.5) return t("qrcode.warn.inverted");
    if (ratio < 3) return t("qrcode.warn.contrast");
    return "";
  }

  // ---- 產生 ----
  function opts() {
    return {
      fg: $("fg").value,
      bg: $("bg").value,
      transparent: $("transparent").checked,
      style: radio("style"),
      logo,
      title: payload(),
    };
  }

  function setActions(enabled) {
    ["dl-png", "dl-svg", "copy", "share", "print"].forEach((id) => ($(id).disabled = !enabled));
  }

  let checkTimer = null;
  function render() {
    const text = payload();
    const wantEcl = logo ? "H" : radio("ecl");
    document.querySelectorAll('input[name="ecl"]').forEach((r) => (r.disabled = !!logo));
    if (logo) setRadio("ecl", "H");
    $("ecl-hint").textContent = logo ? t("qrcode.ecl.locked") : t("qrcode.ecl.hint");
    $("color-warn").textContent = colorWarning();
    $("print-caption").textContent = caption();

    const bytes = new TextEncoder().encode(text).length;
    const max = Math.floor((QR.numDataCodewords(40, wantEcl) * 8 - QR.byteModeBits(40, 0)) / 8);
    $("text-count").textContent = radio("type") === "text" && bytes ? t("qrcode.text.count", { bytes: bytes.toLocaleString(PK.locale()), max: max.toLocaleString(PK.locale()) }) : "";
    $("qr-error").textContent = "";
    $("qr-check").textContent = "";
    $("qr-check").className = "qr-check";

    if (!text) {
      current = null;
      $("qr-svg").hidden = true;
      $("qr-empty").hidden = false;
      $("qr-info").textContent = "";
      setActions(false);
      return;
    }
    let q;
    try {
      q = QR.encode(text, wantEcl);
    } catch (err) {
      current = null;
      $("qr-svg").hidden = true;
      $("qr-empty").hidden = false;
      $("qr-info").textContent = "";
      $("qr-error").textContent = err.code === "TOO_LONG" ? t("qrcode.tooLong", { max: err.maxBytes.toLocaleString(PK.locale()) }) : String(err);
      setActions(false);
      return;
    }
    const o = opts();
    current = { q, text, opts: o };
    $("qr-svg").innerHTML = QRRender.toSVG(q, o);
    $("qr-svg").hidden = false;
    $("qr-empty").hidden = true;
    let info = t("qrcode.info", { v: q.version, n: q.size, ecl: q.ecl });
    if (q.ecl !== wantEcl) info += t("qrcode.info.boost", { from: wantEcl });
    if (q.version >= 15) info += " " + t("qrcode.dense");
    $("qr-info").textContent = info;
    setActions(true);

    // 用瀏覽器內建的掃描器實際讀一次（Chrome、Android 有；Safari 沒有就略過）
    clearTimeout(checkTimer);
    if (detector) {
      checkTimer = setTimeout(async () => {
        const snapshot = current;
        try {
          const canvas = QRRender.toCanvas(snapshot.q, { ...snapshot.opts, transparent: false, bg: snapshot.opts.transparent ? "#ffffff" : snapshot.opts.bg }, 600);
          const found = await detector.detect(canvas);
          if (snapshot !== current) return;
          const ok = found.some((b) => b.rawValue === snapshot.text);
          $("qr-check").textContent = t(ok ? "qrcode.check.ok" : "qrcode.check.bad");
          $("qr-check").className = `qr-check ${ok ? "ok" : "bad"}`;
        } catch (_) { /* 掃描器失敗就不顯示 */ }
      }, 300);
    }
  }

  // ---- 輸出 ----
  function fileBase() {
    const type = radio("type");
    if (type === "wifi") return `qrcode-wifi-${$("wifi-ssid").value}`.replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 60);
    return "qrcode";
  }
  function pngBlob() {
    const canvas = QRRender.toCanvas(current.q, current.opts, Number($("px").value));
    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  }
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

  $("dl-png").addEventListener("click", async () => { if (current) download(await pngBlob(), `${fileBase()}.png`); });
  $("dl-svg").addEventListener("click", () => {
    if (!current) return;
    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n` + QRRender.toSVG(current.q, current.opts);
    download(new Blob([svg], { type: "image/svg+xml" }), `${fileBase()}.svg`);
  });

  if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
    $("copy").hidden = false;
    $("copy").addEventListener("click", async () => {
      if (!current) return;
      try {
        // Safari 需要在點擊當下就呼叫 write，所以傳 Promise 進去
        await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob() })]);
        const btn = $("copy");
        btn.textContent = t("qrcode.copied");
        setTimeout(() => (btn.textContent = t("qrcode.copy")), 1500);
      } catch (_) { /* 使用者拒絕或不支援 */ }
    });
  }

  if (navigator.canShare && navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" })] })) {
    $("share").hidden = false;
    $("share").addEventListener("click", async () => {
      if (!current) return;
      const file = new File([await pngBlob()], `${fileBase()}.png`, { type: "image/png" });
      try { await navigator.share({ files: [file] }); } catch (_) { /* 取消 */ }
    });
  }

  $("print").addEventListener("click", () => window.print());
  $("px").addEventListener("change", saveSettings);

  // ---- 中間圖片 ----
  $("logo-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // 縮到 512px 以內，SVG 檔才不會太大
        const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        const src = c.toDataURL("image/png");
        const small = new Image();
        small.onload = () => {
          logo = { src, img: small };
          $("logo-thumb").src = src;
          $("logo-thumb").hidden = false;
          $("logo-remove").hidden = false;
          render();
        };
        small.src = src;
      };
      img.onerror = () => alert(t("qrcode.logo.error"));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  $("logo-remove").addEventListener("click", () => {
    logo = null;
    $("logo-thumb").hidden = true;
    $("logo-thumb").removeAttribute("src");
    $("logo-remove").hidden = true;
    document.querySelectorAll('input[name="ecl"]').forEach((r) => (r.disabled = false));
    setRadio("ecl", userEcl);
    render();
  });

  // ---- 其他互動 ----
  function showPanel() {
    const type = radio("type");
    document.querySelectorAll(".type-panel").forEach((p) => p.classList.toggle("hidden", p.dataset.type !== type));
  }

  $("pass-toggle").addEventListener("click", () => {
    const show = $("wifi-pass").type === "password";
    $("wifi-pass").type = show ? "text" : "password";
    $("pass-toggle").textContent = t(show ? "qrcode.wifi.hide" : "qrcode.wifi.show");
    $("pass-toggle").setAttribute("aria-pressed", String(show));
  });
  $("wifi-sec").addEventListener("change", () => {
    const open = $("wifi-sec").value === "nopass";
    $("wifi-pass").disabled = open;
  });

  $("reset-colors").addEventListener("click", () => {
    $("fg").value = DEFAULT_FG;
    $("bg").value = DEFAULT_BG;
    $("transparent").checked = false;
    saveSettings();
    render();
  });

  let renderTimer = null;
  const scheduleRender = () => { clearTimeout(renderTimer); renderTimer = setTimeout(render, 80); };
  $("content-form").addEventListener("input", (e) => {
    if (e.target.name === "type") { showPanel(); saveSettings(); }
    scheduleRender();
  });
  $("options-form").addEventListener("input", (e) => {
    if (e.target.id === "logo-file") return;
    if (e.target.name === "ecl" && !logo) userEcl = e.target.value;
    saveSettings();
    scheduleRender();
  });

  document.addEventListener("potatokit:langchange", () => {
    $("pass-toggle").textContent = t($("wifi-pass").type === "password" ? "qrcode.wifi.show" : "qrcode.wifi.hide");
    render();
  });

  loadSettings();
  showPanel();
  render();
})();
