(function () {
  const PK = window.PotatoKit;
  const Sign = PK.tools.sign;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const KEY = "potatokit.sign.v1";

  // ---------- 設定 ----------
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (_) {}
  s = Sign.clampSettings(s);
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {}
  }

  // ---------- 量字寬：用看不見的元素量，字型和實際顯示的一樣 ----------
  const ruler = document.createElement("span");
  ruler.className = "sign-measure";
  ruler.setAttribute("aria-hidden", "true");
  document.body.appendChild(ruler);
  const widths = new Map();
  function measure(str) {
    if (!widths.has(str)) {
      ruler.textContent = str;
      widths.set(str, ruler.getBoundingClientRect().width / 100);
      ruler.textContent = "";
    }
    return widths.get(str);
  }

  // ---------- 畫牌子（預覽和全螢幕共用） ----------
  function setColors(el, color) {
    const [bg, fg] = Sign.COLORS[color];
    el.style.setProperty("--sign-bg", bg);
    el.style.setProperty("--sign-fg", fg);
  }
  /** board：上色的外框；box：可以用的範圍（文字放在裡面的 .sign-stage） */
  function paint(board, box, text) {
    setColors(board, s.color);
    board.classList.toggle("is-flash", s.flash);
    const stage = box.querySelector(".sign-stage");
    stage.textContent = "";
    let w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    // 要橫拿但畫面是直的（鎖定直向，或安裝成 App）：自己轉 90 度
    const rotate = s.hold === "landscape" && h > w;
    if (rotate) [w, h] = [h, w];
    stage.classList.toggle("is-rotated", rotate);
    stage.style.width = w + "px";
    stage.style.height = h + "px";

    if (s.mode === "scroll") {
      const line = Sign.oneLine(text);
      const m = Sign.marquee(measure(line), w, h, s.speed);
      const run = document.createElement("div");
      run.className = "sign-run";
      run.style.fontSize = m.size + "px";
      run.textContent = line;
      stage.appendChild(run);
      run.animate([{ transform: `translateX(${w}px)` }, { transform: `translateX(${-m.run}px)` }], { duration: m.duration, iterations: Infinity });
      return;
    }
    const { size, lines } = Sign.fit(text, w * 0.94, h * 0.94, measure);
    for (const l of lines) {
      const div = document.createElement("div");
      div.className = "sign-line";
      div.style.fontSize = size + "px";
      div.textContent = l;
      stage.appendChild(div);
    }
  }

  // ---------- 編輯畫面 ----------
  const preview = $("preview");
  function render() {
    const empty = !s.text.trim();
    $("text-count").textContent = t("sign.text.count", { n: s.text.length, max: Sign.MAX_TEXT });
    $("show").disabled = empty;
    $("field-speed").hidden = s.mode !== "scroll";
    preview.dataset.hold = s.hold;
    preview.classList.toggle("is-empty", empty);
    paint(preview, preview, empty ? t("sign.preview.empty") : s.text);
  }
  function change(patch) {
    Object.assign(s, patch);
    save();
    render();
  }

  $("text").value = s.text;
  $("flash").checked = s.flash;
  ["mode", "speed", "hold", "color"].forEach((name) => {
    document.querySelectorAll(`input[name="${name}"]`).forEach((r) => {
      r.checked = r.value === s[name];
      r.addEventListener("change", () => change({ [name]: r.value }));
    });
  });
  document.querySelectorAll(".swatch-face").forEach((el) => setColors(el, el.dataset.color));
  $("text").addEventListener("input", (e) => change({ text: e.target.value }));
  $("flash").addEventListener("change", (e) => change({ flash: e.target.checked }));
  $("chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    $("text").value = chip.textContent;
    change({ text: chip.textContent });
  });

  // ---------- 舉牌 ----------
  const full = $("full"), frame = $("frame");
  const behind = document.querySelectorAll("body > header, body > main, body > footer");
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const pageColor = themeColor.content;
  let open = false, uiTimer = 0;

  // 螢幕不要暗掉：切到別的 App 時系統會自動放掉，回來要重新申請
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
  function showUi() {
    full.classList.add("show-ui");
    clearTimeout(uiTimer);
    uiTimer = setTimeout(() => full.classList.remove("show-ui"), 3000);
  }

  function openSign() {
    if (open || !s.text.trim()) return;
    open = true;
    $("full-text").textContent = s.text;
    full.hidden = false;
    document.documentElement.classList.add("sign-open");
    behind.forEach((el) => { el.inert = true; });
    themeColor.content = Sign.COLORS[s.color][0];
    paint(full, frame, s.text);
    full.focus({ preventScroll: true });   // 不直接聚焦按鈕，否則鍵盤操作時按鈕會一直擋在字上
    showUi();
    keepAwake();
    // 有些瀏覽器不支援網頁全螢幕：牌子本來就蓋滿視窗，進不去也能用
    const el = document.documentElement;
    if (el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: "hide" }).then(() => { if (!open) exitFullscreen(); }).catch(() => {});
    }
  }
  function closeSign() {
    if (!open) return;
    open = false;
    clearTimeout(uiTimer);
    full.hidden = true;
    full.classList.remove("show-ui");
    frame.querySelector(".sign-stage").textContent = "";
    document.documentElement.classList.remove("sign-open");
    behind.forEach((el) => { el.inert = false; });
    themeColor.content = pageColor;
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    exitFullscreen();
    $("show").focus({ preventScroll: true });
  }

  $("show").addEventListener("click", openSign);
  $("close").addEventListener("click", (e) => { e.stopPropagation(); closeSign(); });
  full.addEventListener("click", showUi);
  document.addEventListener("keydown", (e) => { if (open && e.key === "Escape") closeSign(); });
  // 用系統的方式離開全螢幕（Esc、Android 返回鍵）也算收起來
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) closeSign(); });
  document.addEventListener("visibilitychange", keepAwake);

  // 轉向、進出全螢幕、視窗大小改變時重新排版
  new ResizeObserver(() => { if (open) paint(full, frame, s.text); }).observe(frame);
  new ResizeObserver(render).observe(preview);
  document.addEventListener("potatokit:langchange", render);
  render();
})();
