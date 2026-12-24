// 畫馬鈴薯：清單上的、收成堆、分享圖都從這裡來，回傳 SVG 字串。不碰畫面。
(function (root) {
  const INK = "#241c17", GREEN = "#7cb342";
  const SKIN = ["#c98f52", "#c08a50", "#b3834e", "#a07a4a"];   // 放越久，顏色越暗沉
  const LUMPY = [0.035, 0.06, 0.09, 0.14];                      // 放越久，形狀越歪
  const SCALE = [1, 1.15, 1.35, 1.6];                           // 收成時，放越久的越大顆
  const f = (n) => Number(n.toFixed(1));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /** 用編號當種子的亂數：同一件事的馬鈴薯，每次畫都長一樣 */
  function seeded(seed) {
    let a = Math.imul(seed, 0x9e3779b1) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 通過所有點的圓滑封閉曲線（Catmull–Rom 轉貝茲） */
  function blob(points) {
    const n = points.length, p = (i) => points[(i + n) % n];
    let d = `M${f(p(0)[0])} ${f(p(0)[1])}`;
    for (let i = 0; i < n; i++) {
      const [a, b, c, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
      d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
    }
    return d + "Z";
  }

  /** 一根芽：從 (x, y) 往上長，lean 是往旁邊歪多少 */
  function sprout(x, y, height, lean) {
    const tx = x + lean, ty = y - height;
    const stem = `M${f(x)} ${f(y)}Q${f(x)} ${f(y - height * 0.6)} ${f(tx)} ${f(ty)}`;
    const leaf = (side) => `<ellipse cx="${f(tx + side * 6)}" cy="${f(ty - 2)}" rx="7" ry="4" transform="rotate(${side * -28} ${f(tx + side * 6)} ${f(ty - 2)})" fill="${GREEN}" stroke="${INK}" stroke-width="2.5"/>`;
    return `<path d="${stem}" fill="none" stroke="${INK}" stroke-width="7.5" stroke-linecap="round"/><path d="${stem}" fill="none" stroke="${GREEN}" stroke-width="3" stroke-linecap="round"/>${leaf(-1)}${leaf(1)}`;
  }
  // 各階段的芽：[從中心偏多少, 高度, 往哪歪]
  const SPROUTS = [
    [],
    [[2, 15, 3]],
    [[-15, 17, -5], [15, 16, 6], [0, 24, 1]],
    [[-26, 20, -8], [26, 19, 8], [-14, 31, -6], [14, 30, 7], [0, 38, 0]],
  ];

  /** 一顆馬鈴薯，畫在 100×100 的範圍裡 */
  function shape(seed, stage) {
    const rand = seeded(seed), points = [];
    const rx = 34 + rand() * 5, ry = 26 + rand() * 4, tilt = (rand() - 0.5) * 0.35, n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = 1 + (rand() * 2 - 1) * LUMPY[stage];
      const x = Math.cos(a) * rx * r, y = Math.sin(a) * ry * r;
      points.push([50 + x * Math.cos(tilt) - y * Math.sin(tilt), 66 + x * Math.sin(tilt) + y * Math.cos(tilt)]);
    }
    const buds = SPROUTS[stage].map(([dx, h, lean]) => sprout(50 + dx, 48 + Math.abs(dx) * 0.25, h + rand() * 3, lean + (rand() - 0.5) * 4)).join("");
    const spots = Array.from({ length: 3 + stage }, () => {
      const a = rand() * Math.PI * 2, r = 0.62 + rand() * 0.18;
      return `<ellipse cx="${f(50 + Math.cos(a) * rx * r)}" cy="${f(66 + Math.sin(a) * ry * r)}" rx="2.2" ry="1.4" fill="${INK}" opacity="0.35"/>`;
    }).join("");
    // 臉：半闔的眼睛，跟吉祥物一樣累
    const ex = 10 + rand() * 2, ey = 62;
    const eye = (x) => `<circle cx="${f(x)}" cy="${ey}" r="6" fill="#fff" stroke="${INK}" stroke-width="2.5"/><circle cx="${f(x)}" cy="${ey + 2}" r="2.4" fill="${INK}"/>`
      + `<path d="M${f(x - 6)} ${ey}A6 6 0 0 1 ${f(x + 6)} ${ey}Z" fill="${SKIN[stage]}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
    const mouth = `M${f(45 + rand() * 2)} ${f(76 + rand() * 2)}Q50 ${f(74 + rand() * 3)} ${f(54 + rand() * 2)} ${f(76 + rand() * 2)}`;
    return `${buds}<path d="${blob(points)}" fill="${SKIN[stage]}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>${spots}${eye(50 - ex)}${eye(50 + ex)}<path d="${mouth}" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`;
  }
  const potato = (seed, stage) => `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">${shape(seed, stage)}</svg>`;

  /** 把每顆排進 width × height，靠底部往上堆；太多就一起縮小。回傳每顆的 { x, y, size } */
  function pile(stages, width, height) {
    if (!stages.length) return [];
    const rowsAt = (unit) => {
      const rows = [];
      let row = null;
      for (const stage of stages) {
        const size = unit * SCALE[stage];
        if (!row || row.width + size > width) rows.push(row = { width: 0, height: 0, sizes: [] });
        row.sizes.push(size);
        row.width += size;
        row.height = Math.max(row.height, size);
      }
      return rows;
    };
    const tall = (rows) => rows.reduce((n, r) => n + r.height, 0);
    let unit = Math.min(width, height) / SCALE[3] * 0.7, rows = rowsAt(unit);
    while (tall(rows) > height) rows = rowsAt(unit *= 0.95);
    const out = [];
    let bottom = height;
    for (const row of rows) {
      let x = (width - row.width) / 2;
      for (const size of row.sizes) { out.push({ x, y: bottom - size, size }); x += size; }
      bottom -= row.height;
    }
    return out;
  }
  /** potatoes：[{ seed, stage }] */
  function pileShapes(potatoes, x, y, width, height) {
    return pile(potatoes.map((p) => p.stage), width, height)
      .map((s, i) => `<svg x="${f(x + s.x)}" y="${f(y + s.y)}" width="${f(s.size)}" height="${f(s.size)}" viewBox="0 0 100 100">${shape(potatoes[i].seed, potatoes[i].stage)}</svg>`).join("");
  }
  /** 頁面上的收成堆。只有幾顆的時候，上面不留一大塊空白 */
  function basket(potatoes) {
    const w = 800, h = 340, top = Math.floor(Math.min(h, ...pile(potatoes.map((p) => p.stage), w, h).map((s) => s.y)));
    return `<svg viewBox="0 ${top} ${w} ${h - top}" aria-hidden="true" focusable="false">${pileShapes(potatoes, 0, 0, w, h)}</svg>`;
  }

  // ---------- 分享圖 ----------
  const CARD = { width: 1080, height: 1350 };
  const FONT = "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'PingFang TC', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif";
  /** text：{ title, range, big, unit, lines: [], foot }，都已經翻譯好。不放待辦的內容，分享出去才不會洩漏 */
  function card(potatoes, text) {
    const w = CARD.width, h = CARD.height, mid = w / 2;
    const say = (y, size, s, color, weight) => (s ? `<text x="${mid}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="${weight || 900}" fill="${color || INK}">${esc(s)}</text>` : "");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}">`
      + `<defs><pattern id="dots" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="18" cy="18" r="2.6" fill="#f3e2bf"/></pattern></defs>`
      + `<rect width="${w}" height="${h}" fill="#fdf3dc"/><rect width="${w}" height="${h}" fill="url(#dots)"/>`
      + `<rect x="72" y="72" width="${w - 132}" height="${h - 202}" rx="44" fill="${INK}"/><rect x="60" y="60" width="${w - 132}" height="${h - 202}" rx="44" fill="#fff" stroke="${INK}" stroke-width="8"/>`
      + `<g transform="translate(-6 0)">${say(160, 60, text.title)}${say(212, 34, text.range, "#6f5d4e", 700)}`
      + `<text x="${mid}" y="372" text-anchor="middle" font-size="150" font-weight="900" fill="#d4402c">${esc(text.big)}<tspan font-size="50" dx="16" fill="${INK}">${esc(text.unit)}</tspan></text>`
      + `${text.lines.map((s, i) => say(440 + i * 52, 36, s, "#6f5d4e", 700)).join("")}</g>`
      + pileShapes(potatoes, 110, 530, w - 232, 630)
      + `<line x1="110" y1="1164" x2="${w - 122}" y2="1164" stroke="${INK}" stroke-width="8" stroke-linecap="round"/>`
      + `${say(1290, 38, text.foot, "#8a5a2b")}</svg>`;
  }

  const api = { CARD, potato, pile, basket, card };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.potato = api;
})(typeof window !== "undefined" ? window : globalThis);
