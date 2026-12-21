// QR Code 繪製：同一份圖形描述，輸出成 SVG（預覽、向量下載）或 Canvas（PNG）。
(function (root) {
  const MARGIN = 4; // 規格要求的四格白邊（安靜區），太窄會掃不到

  const inFinder = (x, y, n) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);

  /** 中間圖片佔的格數（約 22% 寬，取奇數置中），以及要留白的範圍 */
  function logoBox(n) {
    let s = Math.round(n * 0.22);
    if (s % 2 === 0) s += 1;
    const start = (n - s) / 2;
    return { x: start, y: start, size: s };
  }

  /** 產生要畫的形狀清單（座標以「格」為單位，已含白邊） */
  function shapes(q, { style = "square", logo = null } = {}) {
    const n = q.size, out = [];
    const lb = logo ? logoBox(n) : null;
    const covered = (x, y) => lb && x >= lb.x - 0.5 && x < lb.x + lb.size + 0.5 && y >= lb.y - 0.5 && y < lb.y + lb.size + 0.5;
    const round = style === "dots";

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!q.modules[y][x] || covered(x, y)) continue;
        if (round && inFinder(x, y, n)) continue;
        if (round) { out.push({ t: "dot", x: x + MARGIN + 0.5, y: y + MARGIN + 0.5, r: 0.46 }); continue; }
        // 方塊：同一列連續的合併成一個長方形，檔案小、沒有接縫
        let w = 1;
        while (x + w < n && q.modules[y][x + w] && !covered(x + w, y)) w++;
        out.push({ t: "rect", x: x + MARGIN, y: y + MARGIN, w, h: 1 });
        x += w - 1;
      }
    }
    if (round) {
      [[0, 0], [n - 7, 0], [0, n - 7]].forEach(([fx, fy]) =>
        out.push({ t: "finder", x: fx + MARGIN, y: fy + MARGIN }));
    }
    if (lb) out.push({ t: "logo", x: lb.x + MARGIN, y: lb.y + MARGIN, size: lb.size });
    return { total: n + MARGIN * 2, list: out };
  }

  // ---- SVG ----
  const f = (v) => +v.toFixed(3);
  function rrPath(x, y, w, h, r) {
    return `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${f(h - 2 * r)}a${r} ${r} 0 0 1 -${r} ${r}h${f(-(w - 2 * r))}a${r} ${r} 0 0 1 -${r} -${r}v${f(-(h - 2 * r))}a${r} ${r} 0 0 1 ${r} -${r}z`;
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function toSVG(q, opts) {
    const { fg = "#000000", bg = "#ffffff", transparent = false, logo = null, title = "" } = opts;
    const { total, list } = shapes(q, opts);
    let d = "", extra = "";
    for (const s of list) {
      if (s.t === "rect") d += `M${s.x} ${s.y}h${s.w}v1h-${s.w}z`;
      else if (s.t === "dot") d += `M${f(s.x - s.r)} ${s.y}a${s.r} ${s.r} 0 1 0 ${f(2 * s.r)} 0a${s.r} ${s.r} 0 1 0 ${f(-2 * s.r)} 0z`;
      else if (s.t === "finder") {
        // 外框（挖空）＋中心，用 evenodd 讓中間透明
        extra += `<path fill-rule="evenodd" d="${rrPath(s.x, s.y, 7, 7, 1.9)}${rrPath(s.x + 1, s.y + 1, 5, 5, 1.2)}"/>`;
        extra += `<path d="${rrPath(s.x + 2, s.y + 2, 3, 3, 0.9)}"/>`;
      } else if (s.t === "logo") {
        const pad = 0.5;
        extra += `<rect x="${s.x - pad}" y="${s.y - pad}" width="${s.size + pad * 2}" height="${s.size + pad * 2}" rx="1.2" fill="${transparent ? "#ffffff" : esc(bg)}"/>`;
        extra += `<image href="${logo.src}" x="${s.x}" y="${s.y}" width="${s.size}" height="${s.size}" preserveAspectRatio="xMidYMid meet"/>`;
      }
    }
    const crisp = list.some((s) => s.t === "dot") ? "" : ' shape-rendering="crispEdges"';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" role="img"${title ? ` aria-label="${esc(title)}"` : ""}>` +
      (transparent ? "" : `<rect width="${total}" height="${total}" fill="${esc(bg)}"/>`) +
      `<g fill="${esc(fg)}"><path${crisp} d="${d}"/>${extra}</g></svg>`;
  }

  // ---- Canvas（PNG）----
  function rrCanvas(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** 畫到 canvas：每格用整數像素，邊緣才銳利、不會有細縫 */
  function toCanvas(q, opts, targetPx = 1024) {
    const { fg = "#000000", bg = "#ffffff", transparent = false, logo = null } = opts;
    const { total, list } = shapes(q, opts);
    const m = Math.max(1, Math.round(targetPx / total));
    const c = document.createElement("canvas");
    c.width = c.height = total * m;
    const ctx = c.getContext("2d");
    if (!transparent) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.fillStyle = fg;
    for (const s of list) {
      if (s.t === "rect") ctx.fillRect(s.x * m, s.y * m, s.w * m, s.h * m);
      else if (s.t === "dot") { ctx.beginPath(); ctx.arc(s.x * m, s.y * m, s.r * m, 0, Math.PI * 2); ctx.fill(); }
      else if (s.t === "finder") {
        ctx.beginPath();
        rrCanvas(ctx, s.x * m, s.y * m, 7 * m, 7 * m, 1.9 * m);
        rrCanvas(ctx, (s.x + 1) * m, (s.y + 1) * m, 5 * m, 5 * m, 1.2 * m);
        ctx.fill("evenodd");
        ctx.beginPath();
        rrCanvas(ctx, (s.x + 2) * m, (s.y + 2) * m, 3 * m, 3 * m, 0.9 * m);
        ctx.fill();
      } else if (s.t === "logo" && logo && logo.img) {
        const pad = 0.5;
        ctx.save();
        ctx.fillStyle = transparent ? "#ffffff" : bg;
        ctx.beginPath();
        rrCanvas(ctx, (s.x - pad) * m, (s.y - pad) * m, (s.size + pad * 2) * m, (s.size + pad * 2) * m, 1.2 * m);
        ctx.fill();
        // 保持比例置中
        const iw = logo.img.naturalWidth || logo.img.width, ih = logo.img.naturalHeight || logo.img.height;
        const k = Math.min(s.size / iw, s.size / ih);
        const w = iw * k, h = ih * k;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(logo.img, (s.x + (s.size - w) / 2) * m, (s.y + (s.size - h) / 2) * m, w * m, h * m);
        ctx.restore();
      }
    }
    return c;
  }

  const api = { toSVG, toCanvas, MARGIN };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.qrRender = api;
})(typeof window !== "undefined" ? window : globalThis);
