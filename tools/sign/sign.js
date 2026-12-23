// 手機舉牌核心：設定檢查、斷行、找出塞得下的最大字級、跑馬燈速度。不碰畫面。
(function (root) {
  const LINE = 1.15;       // 行高（字級的倍數）
  const MAX_TEXT = 100;

  // 每組是 [底色, 字色]，對比都要夠，遠遠看才清楚
  const COLORS = {
    night: ["#000000", "#ffd21f"],
    white: ["#000000", "#ffffff"],
    paper: ["#ffffff", "#000000"],
    hat: ["#ffd21f", "#000000"],
    red: ["#c81e1e", "#ffffff"],
    green: ["#000000", "#3dff6e"],
    pink: ["#000000", "#ff8ad0"],
    blue: ["#0b3fb5", "#ffffff"],
  };
  // 每秒跑過幾個畫面寬
  const SPEEDS = { slow: 0.25, normal: 0.45, fast: 0.75 };
  const defaults = { text: "", mode: "still", hold: "landscape", color: "night", speed: "normal", flash: false };

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function clampSettings(s) {
    s = s && typeof s === "object" ? s : {};
    return {
      text: typeof s.text === "string" ? s.text.slice(0, MAX_TEXT) : defaults.text,
      mode: s.mode === "scroll" ? "scroll" : "still",
      hold: s.hold === "portrait" ? "portrait" : "landscape",
      color: has(COLORS, s.color) ? s.color : defaults.color,
      speed: has(SPEEDS, s.speed) ? s.speed : defaults.speed,
      flash: s.flash === true,
    };
  }

  // ---------- 斷行 ----------
  const segmenter = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("zh-Hant", { granularity: "grapheme" }) : null;
  const graphemes = (s) => (segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s));

  const SPACE = /^\s+$/;
  const WORD = /^[\u0021-\u024f]/;                          // 英文、數字：整個字不拆開
  const NO_START = /^[，。、！？：；）」』》〉】…～!?,.:;)\]}%]/;   // 不能放在行首的標點
  const NO_END = /[（「『《〈【([{]$/;                          // 不能放在行尾的標點

  /** 把一行字切成「不能再拆」的小塊：中文、emoji 一字一塊，英文一個單字一塊，標點黏著旁邊的字 */
  function tokenize(line) {
    const out = [];
    let prevWord = false;
    for (const g of graphemes(line)) {
      const last = out.length - 1;
      const word = WORD.test(g);
      const joinable = last >= 0 && !SPACE.test(out[last]);
      if (!SPACE.test(g) && joinable && ((word && prevWord) || NO_START.test(g) || NO_END.test(out[last]))) out[last] += g;
      else out.push(g);
      prevWord = word;
    }
    return out;
  }

  /** tokens：[{ text, w }]，w 是字級為 1 時的寬度。有一塊比 max 還寬就回傳 null */
  function wrap(tokens, max) {
    const lines = [];
    let cur = [], w = 0;
    const flush = () => {
      while (cur.length && SPACE.test(cur[cur.length - 1].text)) cur.pop();
      lines.push(cur.map((x) => x.text).join(""));
      cur = []; w = 0;
    };
    for (const tk of tokens) {
      const space = SPACE.test(tk.text);
      if (space && !cur.length) continue;
      if (!space) {
        if (tk.w > max + 1e-9) return null;
        if (cur.length && w + tk.w > max + 1e-9) flush();
      }
      cur.push(tk);
      w += tk.w;
    }
    flush();
    return lines;
  }

  // 行數不變的前提下讓每行差不多長，避免最後一行只剩一個字
  function balance(tokens, max) {
    const n = wrap(tokens, max).length;
    if (n === 1) return wrap(tokens, max);
    let lo = 0, hi = max;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      const lines = wrap(tokens, mid);
      if (lines && lines.length <= n) hi = mid; else lo = mid;
    }
    return wrap(tokens, hi);
  }

  /** 在 width × height 裡找最大的字級，回傳 { size, lines }。measure(字串) 回傳字級為 1 時的寬度 */
  function fit(text, width, height, measure) {
    const paras = text.trim().split(/\r?\n/).map((p) => tokenize(p).map((s) => ({ text: s, w: measure(s) })));
    const fits = (size) => {
      let n = 0;
      for (const p of paras) {
        const lines = wrap(p, width / size);
        if (!lines) return false;
        n += lines.length;
      }
      return n * LINE * size <= height;
    };
    let lo = 0, hi = height / LINE;
    if (fits(hi)) lo = hi;
    else for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid; else hi = mid;
    }
    return { size: lo, lines: lo > 0 ? paras.flatMap((p) => balance(p, width / lo)) : [] };
  }

  /** 跑馬燈：換行改成空格接成一行 */
  const oneLine = (text) => text.trim().split(/\s*\r?\n\s*/).join("　");

  /** 跑馬燈字級，以及從右邊完全進來到左邊完全出去要幾毫秒 */
  function marquee(textWidth, width, height, speed) {
    const size = Math.min(height * 0.72, width * 0.8);
    const run = textWidth * size;
    return { size, run, duration: ((width + run) / (width * SPEEDS[speed])) * 1000 };
  }

  const api = { LINE, MAX_TEXT, COLORS, SPEEDS, defaults, clampSettings, tokenize, wrap, fit, oneLine, marquee };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.sign = api;
})(typeof window !== "undefined" ? window : globalThis);
