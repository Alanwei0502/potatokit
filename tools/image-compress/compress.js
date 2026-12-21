// 圖片壓縮引擎：全部在瀏覽器裡完成（解碼 → 縮放 → 重新編碼），圖片不會離開裝置。
(function (root) {
  // iOS Safari 的 canvas 最多 16,777,216 像素（約 1677 萬），超過會畫不出來
  const MAX_PIXELS = 16777216;
  const LOSSY = new Set(["image/jpeg", "image/webp", "image/avif"]);
  const EXT = { "image/jpeg": "jpg", "image/webp": "webp", "image/avif": "avif", "image/png": "png" };

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  function freeCanvas(c) { if (c && c.width) { c.width = 0; c.height = 0; } } // 手機上盡快釋放記憶體

  /** 解碼：優先用 createImageBitmap（會依 EXIF 自動轉正方向），不行再用 <img> */
  async function decode(file) {
    if ("createImageBitmap" in window) {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
        return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close && bmp.close() };
      } catch (_) { /* 改用 <img> */ }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, close() {} };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /** 是否有透明像素（縮小到 256px 取樣，夠快也夠準） */
  function hasAlpha(img) {
    const s = Math.min(1, 256 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * s));
    const h = Math.max(1, Math.round(img.height * s));
    const c = makeCanvas(w, h);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img.source, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    freeCanvas(c);
    for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
    return false;
  }

  /** 計算輸出尺寸：最長邊限制 + 像素上限 */
  function fitSize(w, h, maxEdge) {
    let s = 1;
    if (maxEdge && Math.max(w, h) > maxEdge) s = maxEdge / Math.max(w, h);
    let capped = false;
    if (w * h * s * s > MAX_PIXELS) { s = Math.sqrt(MAX_PIXELS / (w * h)); capped = true; }
    return { width: Math.max(1, Math.floor(w * s)), height: Math.max(1, Math.floor(h * s)), capped };
  }

  /** 縮放：每次最多縮一半（逐步縮小比一次縮很多更清晰、不會鋸齒） */
  function render(img, width, height, background) {
    let src = img.source, sw = img.width, sh = img.height, tmp = null;
    while (sw / 2 >= width && sh / 2 >= height) {
      const c = makeCanvas(Math.round(sw / 2), Math.round(sh / 2));
      const ctx = c.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(src, 0, 0, c.width, c.height);
      freeCanvas(tmp);
      src = tmp = c;
      sw = c.width;
      sh = c.height;
    }
    const out = makeCanvas(width, height);
    const ctx = out.getContext("2d");
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height); }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, width, height);
    freeCanvas(tmp);
    return out;
  }

  /** 用瀏覽器內建的編碼器輸出（重新編碼會順便去掉 EXIF：拍攝地點、相機型號等） */
  function encode(canvas, type, quality) {
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), type, LOSSY.has(type) ? quality : undefined)
    );
  }

  /** 偵測瀏覽器能輸出哪些格式（不支援的格式會默默變成 PNG） */
  async function detectFormats() {
    const c = makeCanvas(2, 2);
    c.getContext("2d").fillRect(0, 0, 2, 2);
    const res = { "image/jpeg": true, "image/png": true, "image/webp": false, "image/avif": false };
    for (const type of ["image/webp", "image/avif"]) {
      try { res[type] = (await encode(c, type, 0.8)).type === type; } catch (_) { res[type] = false; }
    }
    return res;
  }

  /**
   * 指定大小：先在「還能看」的畫質範圍（40–95%）二分搜尋；
   * 最低畫質還是太大，就依超出的比例縮小尺寸再試（檔案大小約與像素數成正比）。
   * 縮到很小還不夠，最後才放寬到更低畫質。
   */
  async function fitToTarget(img, type, bg, size, target) {
    let { width, height } = size;
    let smallest = null;
    const ROUNDS = 6;
    for (let round = 0; round < ROUNDS; round++) {
      const last = round === ROUNDS - 1;
      const canvas = render(img, width, height, bg);
      let floorSize = Infinity;
      try {
        if (LOSSY.has(type)) {
          let lo = last ? 0.05 : 0.4, hi = 0.95, best = null;
          // 先試最低畫質：連它都太大，就不用搜尋了
          const floor = await encode(canvas, type, lo);
          floorSize = floor.size;
          if (!smallest || floor.size < smallest.blob.size) smallest = { blob: floor, width, height, quality: lo };
          if (floor.size <= target) {
            best = { blob: floor, width, height, quality: lo };
            for (let i = 0; i < 6; i++) {
              const q = (lo + hi) / 2;
              const blob = await encode(canvas, type, q);
              if (blob.size <= target) { best = { blob, width, height, quality: q }; lo = q; } else hi = q;
            }
            return { ...best, met: true };
          }
        } else {
          const blob = await encode(canvas, type);
          floorSize = blob.size;
          if (!smallest || blob.size < smallest.blob.size) smallest = { blob, width, height, quality: null };
          if (blob.size <= target) return { blob, width, height, quality: null, met: true };
        }
      } finally {
        freeCanvas(canvas);
      }
      if (width <= 16 || height <= 16) break;
      // 依超出比例縮小（再多縮 8% 留餘裕），每輪至少縮 10%、最多縮一半
      const scale = Math.min(0.9, Math.max(0.5, Math.sqrt(target / floorSize) * 0.92));
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }
    return { ...smallest, met: false };
  }

  /**
   * 壓縮一張圖片。
   * opts: { format: "auto" | MIME, mode: "quality" | "size", quality: 0–1, targetBytes, maxEdge, supported }
   */
  async function compress(file, opts) {
    const img = await decode(file);
    try {
      const alpha = file.type === "image/jpeg" ? false : hasAlpha(img);
      let type = opts.format;
      if (type === "auto") type = alpha ? (opts.supported["image/webp"] ? "image/webp" : "image/png") : "image/jpeg";
      if (!opts.supported[type]) type = "image/jpeg";
      // JPEG 不支援透明，透明處補白色，不然會變黑
      const bg = type === "image/jpeg" ? "#ffffff" : null;
      const size = fitSize(img.width, img.height, opts.maxEdge);
      const base = { type, alpha, origWidth: img.width, origHeight: img.height, capped: size.capped };

      if (opts.mode === "size" && opts.targetBytes > 0) {
        const r = await fitToTarget(img, type, bg, size, opts.targetBytes);
        return { ...base, ...r };
      }
      const canvas = render(img, size.width, size.height, bg);
      try {
        const blob = await encode(canvas, type, opts.quality);
        return { ...base, blob, width: size.width, height: size.height, quality: LOSSY.has(type) ? opts.quality : null, met: true };
      } finally {
        freeCanvas(canvas);
      }
    } finally {
      img.close();
    }
  }

  const api = { compress, detectFormats, LOSSY, EXT, MAX_PIXELS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.imageCompress = api;
})(typeof window !== "undefined" ? window : globalThis);
