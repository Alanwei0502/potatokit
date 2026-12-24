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

  // 儲存 key 統一成 potatokit.<工具資料夾名稱>.vN；舊名稱的資料搬過去，使用者的設定不會不見
  [
    ["toolbox.electricity.v1", "potatokit.electricity.v1"],
    ["potatokit.imagecompress.v1", "potatokit.image-compress.v1"],
  ].forEach(([from, to]) => {
    try {
      const v = localStorage.getItem(from);
      if (v == null) return;
      if (localStorage.getItem(to) == null) localStorage.setItem(to, v);
      localStorage.removeItem(from);
    } catch (_) {}
  });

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

  // PotatoKit 沒有後端：<form> 只是把欄位包在一起，在輸入框按 Enter 不要送出（會重新載入頁面）
  document.addEventListener("submit", (e) => e.preventDefault());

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
      "notfound.title": "找不到這一頁｜PotatoKit 馬鈴薯工具箱",
      "notfound.heading": "這裡什麼都沒有",
      "notfound.lead": "馬鈴薯翻遍了工具箱，還是找不到這一頁。可能是網址打錯，或是這個工具搬家了。",
      "app.version": "版本 {v}",
      "app.updated": "已下載新版 {v}・",
      "app.reload": "重新整理套用",
      "nav.home": "回馬鈴薯工具箱首頁",
      "install.title": "📱 把馬鈴薯帶回家",
      "install.hint": "加到手機主畫面，像 App 一樣一點就開，不用再開瀏覽器。",
      "install.ios": "在 Safari 點下方「分享」按鈕 → 選「加入主畫面」，就能像 App 一樣直接打開。",
      "install.btn": "安裝 App",
      "home.title": "PotatoKit 馬鈴薯工具箱",
      "home.desc": "PotatoKit 馬鈴薯工具箱：電費試算、分帳、番茄鐘、網路測速、圖片壓縮、QR Code、手機舉牌、抽獎、待辦清單等生活實用小工具，全部在你的裝置上處理，可安裝成 App、離線使用。",
      "home.bubble": "懶得弄？交給馬鈴薯。",
      "home.tools": "小工具",
      "sort.hint": "長按卡片拖曳，可以調整順序。",
      "sort.kbd": "按 Alt 加上下方向鍵可以調整順序。",
      "sort.moved": "{name} 移到第 {n} 個",
      "share.open": "📣 分享給朋友",
      "share.title": "把 PotatoKit 分享給朋友",
      "share.lead": "朋友用手機相機掃這個 QR Code，或把連結傳給他。",
      "share.native": "分享…",
      "share.copy": "複製連結",
      "share.copied": "已複製 ✓",
      "share.close": "關閉",
      "share.text": "推薦你一個好用的小工具箱：電費試算、分帳、番茄鐘、網速測試、圖片壓縮、QR Code、手機舉牌、抽獎、待辦清單，免安裝、資料不上傳、離線也能用 🥔",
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
      "tool.image-compress.name": "圖片壓縮",
      "tool.image-compress.desc": "把照片變小、縮尺寸或轉成 JPEG／WebP，可指定檔案大小。圖片不會上傳。",
      "tool.speedtest.name": "網路速度測試",
      "tool.speedtest.desc": "測量延遲、下載與上傳速度，看看現在的網路能做什麼，並保留最近的紀錄。",
      "tool.pomodoro.name": "番茄鐘",
      "tool.pomodoro.desc": "專注、休息輪流來，每段時間和長休息的間隔都能自己設定。結束會響、會通知，順便記下今天完成幾個番茄。",
      "tool.sign.name": "手機舉牌",
      "tool.sign.desc": "把手機變成大字牌或跑馬燈，接機、應援、隔著人群叫人都好用。字自動放到最大，螢幕不會暗掉。",
      "tool.draw.name": "抽獎機",
      "tool.draw.desc": "尾牙、活動用的大螢幕抽獎。貼名單或設號碼範圍，分獎項抽，中過的自動移出，不在場可以重抽。",
      "tool.todo.name": "懶人待辦",
      "tool.todo.desc": "給懶人的待辦清單。放太久會發芽，不知道先做哪件就讓馬鈴薯挑，做完變成收成。整段文字貼上就變清單。",
    },
    en: {
      "theme.toLight": "Switch to light mode",
      "theme.toDark": "Switch to dark mode",
      "lang.switch": "切換為繁體中文",
      "brand.subtitle": "The Potato Toolbox",
      "footer.home": "PotatoKit · Results are estimates only",
      "footer.back": "← Back to PotatoKit",
      "notfound.title": "Page not found | PotatoKit",
      "notfound.heading": "Nothing here",
      "notfound.lead": "The potato dug through the whole toolbox and couldn't find this page. The link may be mistyped, or the tool has moved.",
      "app.version": "Version {v}",
      "app.updated": "New version {v} downloaded · ",
      "app.reload": "Reload to apply",
      "nav.home": "Back to PotatoKit home",
      "install.title": "📱 Take the potato home",
      "install.hint": "Add it to your home screen and open it like an app — no browser needed.",
      "install.ios": "In Safari, tap Share → “Add to Home Screen” to open it like an app.",
      "install.btn": "Install app",
      "home.title": "PotatoKit — The Potato Toolbox",
      "home.desc": "PotatoKit: handy everyday tools, like a Taipower bill estimator, a bill splitter, a Pomodoro timer, an internet speed test, an image compressor, a QR code generator, a phone sign, a prize draw and a to-do list. Everything runs on your device, installs as an app and works offline.",
      "home.bubble": "Can't be bothered? Hand it to the potato.",
      "home.tools": "Tools",
      "sort.hint": "Press and hold a card, then drag to reorder.",
      "sort.kbd": "Press Alt with the up or down arrow to reorder.",
      "sort.moved": "{name} moved to position {n}",
      "share.open": "📣 Share with friends",
      "share.title": "Share PotatoKit with friends",
      "share.lead": "Have a friend scan this QR code with their phone camera, or send them the link.",
      "share.native": "Share…",
      "share.copy": "Copy link",
      "share.copied": "Copied ✓",
      "share.close": "Close",
      "share.text": "A handy little toolbox: bill estimator, bill splitter, Pomodoro timer, speed test, image compressor, QR codes, a phone sign, a prize draw and a to-do list. No install, nothing uploaded, works offline 🥔",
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
      "tool.image-compress.name": "Image Compressor",
      "tool.image-compress.desc": "Shrink, resize or convert photos to JPEG/WebP, even to a target file size. Nothing is uploaded.",
      "tool.speedtest.name": "Internet Speed Test",
      "tool.speedtest.desc": "Measure latency, download and upload speed, see what your connection can handle, and keep recent results.",
      "tool.pomodoro.name": "Pomodoro Timer",
      "tool.pomodoro.desc": "Alternate focus and breaks, and set each length and how often a long break comes. It rings, notifies you, and tallies today's pomodoros.",
      "tool.sign.name": "Phone Sign",
      "tool.sign.desc": "Turn your phone into a big sign or scrolling banner for pickups, concerts and crowds. Text fills the screen, and the screen stays on.",
      "tool.draw.name": "Prize Draw",
      "tool.draw.desc": "A big-screen draw for parties and events. Paste names or set a number range, draw prize by prize, and redraw for no-shows.",
      "tool.todo.name": "Lazy To-Do",
      "tool.todo.desc": "A to-do list for lazy people. Tasks sprout if you leave them, the potato picks one when you can't decide, and finished ones become your harvest. Paste text to make a list.",
    },
  });

  window.PotatoKit = {
    t, add, apply, setLang,
    /** 某個語言已註冊的所有字串 key（給 scripts/check.mjs 檢查翻譯有沒有漏） */
    keys: (l) => Object.keys(dicts[l] || {}),
    /** 各工具的計算核心掛在這裡，例如 PotatoKit.tools.split（見各工具的核心 js） */
    tools: {},
    get lang() { return lang; },
    get theme() { return effectiveTheme(); },
    locale: () => (lang === "en" ? "en-US" : "zh-TW"),
  };
})();
