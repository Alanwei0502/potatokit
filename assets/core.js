// PotatoKit 核心：深淺色主題、多語系（繁中／英文）、頁首切換按鈕。
// 放在 <head> 同步載入（不要加 defer），才能在畫面出現前套用主題與語言，避免閃爍。
(function () {
  const root = document.documentElement;
  const LS_THEME = "potatokit.theme";
  const LS_LANG = "potatokit.lang";
  const LANGS = ["zh-Hant", "en"];
  const HTML_LANG = { "zh-Hant": "zh-Hant-TW", en: "en" };

  const read = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };

  // ---------- 主題 ----------
  const media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  let themePref = read(LS_THEME);                       // "light" | "dark" | null（跟隨系統）
  if (themePref !== "light" && themePref !== "dark") themePref = null;
  const effectiveTheme = () => themePref || (media && media.matches ? "dark" : "light");
  function applyTheme() {
    root.dataset.theme = effectiveTheme();
    updateButtons();
  }
  if (media) {
    const onChange = () => { if (!themePref) applyTheme(); };
    media.addEventListener ? media.addEventListener("change", onChange) : media.addListener(onChange);
  }

  // ---------- 語言 ----------
  function detectLang() {
    const list = navigator.languages || [navigator.language || ""];
    for (const l of list) {
      const s = String(l).toLowerCase();
      if (s.startsWith("zh")) return "zh-Hant";
      if (s.startsWith("en")) return "en";
    }
    return "zh-Hant";
  }
  let lang = read(LS_LANG);
  if (!LANGS.includes(lang)) lang = detectLang();
  root.lang = HTML_LANG[lang];

  const dicts = { "zh-Hant": {}, en: {} };

  /** 翻譯：找不到時退回繁中，再找不到就回傳 key。{name} 會被 vars 取代。 */
  function t(key, vars) {
    let s = dicts[lang][key];
    if (s == null) s = dicts["zh-Hant"][key];
    if (s == null) return key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    return s;
  }

  /** 套用到頁面：data-i18n="key" 換文字；data-i18n-attr="屬性:key; 屬性:key" 換屬性 */
  function apply(scope) {
    const el = scope || document;
    el.querySelectorAll("[data-i18n]").forEach((n) => { n.textContent = t(n.dataset.i18n); });
    el.querySelectorAll("[data-i18n-attr]").forEach((n) => {
      n.dataset.i18nAttr.split(";").forEach((pair) => {
        const [attr, key] = pair.split(":").map((x) => x && x.trim());
        if (attr && key) n.setAttribute(attr, t(key));
      });
    });
    updateButtons();
    root.removeAttribute("data-i18n-pending");
  }

  function setLang(next) {
    if (!LANGS.includes(next) || next === lang) return;
    lang = next;
    write(LS_LANG, lang);
    root.lang = HTML_LANG[lang];
    apply();
    document.dispatchEvent(new CustomEvent("potatokit:langchange", { detail: { lang } }));
  }

  // 非繁中時，先把內容藏起來直到翻譯套用完成，避免先閃過中文（最多 1.5 秒保險）
  if (lang !== "zh-Hant") {
    root.setAttribute("data-i18n-pending", "");
    setTimeout(() => root.removeAttribute("data-i18n-pending"), 1500);
  }

  // ---------- 頁首按鈕 ----------
  const ICON_SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>';
  const ICON_MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';

  function updateButtons() {
    const themeBtn = document.getElementById("theme-toggle");
    if (themeBtn) {
      const dark = effectiveTheme() === "dark";
      themeBtn.innerHTML = dark ? ICON_SUN : ICON_MOON;
      const label = t(dark ? "theme.toLight" : "theme.toDark");
      themeBtn.setAttribute("aria-label", label);
      themeBtn.title = label;
    }
    const langBtn = document.getElementById("lang-toggle");
    if (langBtn) {
      langBtn.textContent = lang === "en" ? "中" : "EN";
      const label = t("lang.switch");
      langBtn.setAttribute("aria-label", label);
      langBtn.title = label;
      langBtn.lang = lang === "en" ? "zh-Hant" : "en";
    }
  }

  function mountButtons() {
    const slot = document.querySelector("[data-header-actions]");
    if (!slot || slot.childElementCount) return;
    slot.innerHTML =
      '<button type="button" class="icon-btn" id="lang-toggle"></button>' +
      '<button type="button" class="icon-btn" id="theme-toggle"></button>';
    document.getElementById("theme-toggle").addEventListener("click", () => {
      themePref = effectiveTheme() === "dark" ? "light" : "dark";
      write(LS_THEME, themePref);
      applyTheme();
    });
    document.getElementById("lang-toggle").addEventListener("click", () => {
      setLang(lang === "en" ? "zh-Hant" : "en");
    });
  }

  applyTheme();

  document.addEventListener("DOMContentLoaded", () => {
    mountButtons();
    apply();
  });

  // ---------- 共用字串（頁首、頁尾、首頁、安裝提示） ----------
  function add(more) {
    for (const l of LANGS) Object.assign(dicts[l], more[l] || {});
  }

  add({
    "zh-Hant": {
      "theme.toLight": "切換為淺色模式",
      "theme.toDark": "切換為深色模式",
      "lang.switch": "Switch to English",
      "brand.subtitle": "馬鈴薯工具箱",
      "footer.home": "PotatoKit 馬鈴薯工具箱 · 結果僅供參考",
      "footer.back": "← 回馬鈴薯工具箱",
      "app.version": "版本 {v}",
      "app.updated": "已下載新版 {v}・",
      "app.reload": "重新整理套用",
      "nav.home": "回馬鈴薯工具箱首頁",
      "install.title": "📱 把馬鈴薯帶回家",
      "install.hint": "加到手機主畫面，像 App 一樣一點就開，不用再開瀏覽器。",
      "install.ios": "在 Safari 點下方「分享」按鈕 → 選「加入主畫面」，就能像 App 一樣直接打開。",
      "install.btn": "安裝 App",
      "home.title": "PotatoKit 馬鈴薯工具箱",
      "home.desc": "PotatoKit 馬鈴薯工具箱：電費試算、分帳、網路測速、圖片壓縮、QR Code 等生活實用小工具，全部在你的裝置上處理，可安裝成 App、離線使用。",
      "home.bubble": "懶得弄？交給馬鈴薯。",
      "home.tools": "小工具",
      "sort.label": "排序方式",
      "sort.freq": "常用",
      "sort.recent": "最近",
      "sort.default": "預設",
      "sort.hint.empty": "多用幾次之後，你最常用的工具就會排在最前面。",
      "sort.uses": "用過 {n} 次",
      "share.open": "📣 分享給朋友",
      "share.title": "把 PotatoKit 分享給朋友",
      "share.lead": "朋友用手機相機掃這個 QR Code，或把連結傳給他。",
      "share.native": "分享…",
      "share.line": "傳到 LINE",
      "share.copy": "複製連結",
      "share.copied": "已複製 ✓",
      "share.close": "關閉",
      "share.text": "推薦你一個好用的小工具箱：電費試算、分帳、網速測試、圖片壓縮、QR Code，免安裝、資料不上傳、離線也能用 🥔",
      "home.intro": "這顆馬鈴薯每天提著工具箱上工，看起來很累，但交代的事都會做好。所有處理都在你的裝置上完成，不上傳資料，離線也能用。",
      "home.mascotAlt": "PotatoKit 吉祥物：戴著黃色安全帽、提著紅色工具箱、一臉疲憊的馬鈴薯工人",
      "home.go": "開工",
      "home.more.title": "更多工具",
      "home.more.desc": "馬鈴薯正在慢慢打包下一個工具…",
      "tool.electricity.name": "台電電費計算",
      "tool.electricity.desc": "輸入度數或電表讀數，依住宅累進電價試算夏月／非夏月電費。",
      "tool.split.name": "分帳計算機",
      "tool.split.desc": "聚餐、出遊、合買怎麼分？平均分或各付各的，算出誰該轉給誰，結果直接貼到 LINE。",
      "tool.qrcode.name": "QR Code 產生器",
      "tool.qrcode.desc": "網址、文字、Wi‑Fi、電話做成 QR Code，可換顏色、放 Logo，下載 PNG／SVG。",
      "tool.imagecompress.name": "圖片壓縮",
      "tool.imagecompress.desc": "把照片變小、縮尺寸或轉成 JPEG／WebP，可指定檔案大小。圖片不會上傳。",
      "tool.speedtest.name": "網路速度測試",
      "tool.speedtest.desc": "測量延遲、下載與上傳速度，看看現在的網路能做什麼，並保留最近的紀錄。",
    },
    en: {
      "theme.toLight": "Switch to light mode",
      "theme.toDark": "Switch to dark mode",
      "lang.switch": "切換為繁體中文",
      "brand.subtitle": "The Potato Toolbox",
      "footer.home": "PotatoKit · Results are estimates only",
      "footer.back": "← Back to PotatoKit",
      "app.version": "Version {v}",
      "app.updated": "New version {v} downloaded · ",
      "app.reload": "Reload to apply",
      "nav.home": "Back to PotatoKit home",
      "install.title": "📱 Take the potato home",
      "install.hint": "Add it to your home screen and open it like an app — no browser needed.",
      "install.ios": "In Safari, tap Share → “Add to Home Screen” to open it like an app.",
      "install.btn": "Install app",
      "home.title": "PotatoKit — The Potato Toolbox",
      "home.desc": "PotatoKit: handy everyday tools, like a Taipower bill estimator, a bill splitter, an internet speed test, an image compressor and a QR code generator. Everything runs on your device, installs as an app and works offline.",
      "home.bubble": "Can't be bothered? Hand it to the potato.",
      "home.tools": "Tools",
      "sort.label": "Sort by",
      "sort.freq": "Most used",
      "sort.recent": "Recent",
      "sort.default": "Default",
      "sort.hint.empty": "Use a few tools and your favorites will move to the front.",
      "sort.uses": "Used {n}×",
      "share.open": "📣 Share with friends",
      "share.title": "Share PotatoKit with friends",
      "share.lead": "Have a friend scan this QR code with their phone camera, or send them the link.",
      "share.native": "Share…",
      "share.line": "Send on LINE",
      "share.copy": "Copy link",
      "share.copied": "Copied ✓",
      "share.close": "Close",
      "share.text": "A handy little toolbox: bill estimator, bill splitter, speed test, image compressor and QR codes. No install, nothing uploaded, works offline 🥔",
      "home.intro": "This potato clocks in every day with its toolbox. It looks exhausted, but it always gets the job done. Everything runs on your device — nothing is uploaded, and it works offline.",
      "home.mascotAlt": "PotatoKit mascot: a tired-looking potato worker in a yellow hard hat, carrying a red toolbox",
      "home.go": "Clock in",
      "home.more.title": "More tools",
      "home.more.desc": "The potato is slowly packing the next tool…",
      "tool.electricity.name": "Taipower Bill Calculator",
      "tool.electricity.desc": "Enter kWh or meter readings to estimate your bill under Taipower's tiered residential rates, summer or not.",
      "tool.split.name": "Bill Splitter",
      "tool.split.desc": "Meals, trips, group buys: split evenly or by what each person had, see who pays whom, and paste it into your group chat.",
      "tool.qrcode.name": "QR Code Generator",
      "tool.qrcode.desc": "Turn links, text, Wi‑Fi or phone numbers into QR codes. Pick colors, add a logo, download PNG/SVG.",
      "tool.imagecompress.name": "Image Compressor",
      "tool.imagecompress.desc": "Shrink, resize or convert photos to JPEG/WebP, even to a target file size. Nothing is uploaded.",
      "tool.speedtest.name": "Internet Speed Test",
      "tool.speedtest.desc": "Measure latency, download and upload speed, see what your connection can handle, and keep recent results.",
    },
  });

  // ---------- 使用紀錄（首頁依常用程度排序用，只存在這台裝置） ----------
  const LS_USAGE = "potatokit.usage.v1";
  function usage() {
    try { return JSON.parse(read(LS_USAGE)) || {}; } catch (_) { return {}; }
  }
  (function track() {
    const m = location.pathname.match(/\/tools\/([\w-]+)\//);
    if (!m) return;
    const all = usage();
    const u = all[m[1]] || { count: 0, last: 0 };
    const now = Date.now();
    if (now - u.last > 30 * 60 * 1000) u.count += 1;   // 30 分鐘內重新整理不重複計算
    u.last = now;
    all[m[1]] = u;
    write(LS_USAGE, JSON.stringify(all));
  })();

  window.PotatoKit = {
    t, add, apply, setLang, usage,
    get lang() { return lang; },
    get theme() { return effectiveTheme(); },
    locale: () => (lang === "en" ? "en-US" : "zh-TW"),
  };
})();
