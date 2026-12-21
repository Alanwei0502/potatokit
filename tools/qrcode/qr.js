// QR Code 編碼器（ISO/IEC 18004）：位元組模式（UTF-8）、版本 1–40、容錯等級 L/M/Q/H。
// 純 JavaScript、不依賴外部套件，離線也能用。
(function (root) {
  // 容錯等級：順序 L, M, Q, H；formatBits 是寫進格式資訊的值
  const ECL = {
    L: { ord: 0, formatBits: 1 },
    M: { ord: 1, formatBits: 0 },
    Q: { ord: 2, formatBits: 3 },
    H: { ord: 3, formatBits: 2 },
  };
  const ECL_ORDER = ["L", "M", "Q", "H"];

  // 每個區塊的錯誤更正碼字數［等級］［版本］
  const ECC_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  // 錯誤更正區塊數［等級］［版本］
  const NUM_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];

  const getBit = (x, i) => ((x >>> i) & 1) !== 0;

  // 扣掉功能圖樣後，可放資料的模組數
  function numRawDataModules(ver) {
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }

  function numDataCodewords(ver, ecl) {
    const e = ECL[ecl].ord;
    return Math.floor(numRawDataModules(ver) / 8) - ECC_PER_BLOCK[e][ver] * NUM_BLOCKS[e][ver];
  }

  // 位元組模式：模式指示 4 bits + 字數 8 或 16 bits + 資料
  const byteModeBits = (ver, len) => 4 + (ver <= 9 ? 8 : 16) + len * 8;

  // ---- Reed–Solomon（GF(256)，多項式 0x11D）----
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
  }
  function rsDivisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let r = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < result.length; j++) {
        result[j] = gfMul(result[j], r);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      r = gfMul(r, 0x02);
    }
    return result;
  }
  function rsRemainder(data, divisor) {
    const result = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
    }
    return result;
  }

  /**
   * 把文字編成 QR Code。
   * @param {string} text
   * @param {"L"|"M"|"Q"|"H"} ecl 最低容錯等級；同版本放得下時會自動提高
   * @returns {{ size, version, ecl, modules: boolean[][], isFunction: boolean[][] }}
   */
  function encode(text, ecl = "M") {
    const bytes = Array.from(new TextEncoder().encode(text));

    // 1. 找出放得下的最小版本
    let ver = 1;
    for (; ver <= 40; ver++) if (byteModeBits(ver, bytes.length) <= numDataCodewords(ver, ecl) * 8) break;
    if (ver > 40) {
      const err = new Error("data too long");
      err.code = "TOO_LONG";
      err.maxBytes = Math.floor((numDataCodewords(40, ecl) * 8 - byteModeBits(40, 0)) / 8);
      throw err;
    }
    // 同一個版本放得下的話，免費提高容錯等級
    for (const e of ECL_ORDER.slice(ECL[ecl].ord + 1)) {
      if (byteModeBits(ver, bytes.length) <= numDataCodewords(ver, e) * 8) ecl = e;
    }

    // 2. 組資料位元
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(0b0100, 4);
    push(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach((b) => push(b, 8));
    const capacity = numDataCodewords(ver, ecl) * 8;
    push(0, Math.min(4, capacity - bits.length));          // 結束符
    push(0, (8 - (bits.length % 8)) % 8);                   // 補滿一個位元組
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

    // 3. 分區塊、加錯誤更正碼、交錯排列
    const e = ECL[ecl].ord;
    const numBlocks = NUM_BLOCKS[e][ver];
    const eccLen = ECC_PER_BLOCK[e][ver];
    const rawCodewords = Math.floor(numRawDataModules(ver) / 8);
    const numShort = numBlocks - (rawCodewords % numBlocks);
    const shortLen = Math.floor(rawCodewords / numBlocks);
    const divisor = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < numBlocks; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, divisor);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const codewords = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((block, j) => {
        if (i !== shortLen - eccLen || j >= numShort) codewords.push(block[i]);
      });
    }

    // 4. 畫功能圖樣
    const size = ver * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFn = (x, y, dark) => { modules[y][x] = dark; isFunction[y][x] = true; };

    for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); } // 時序圖樣

    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);

    const alignPos = alignmentPositions(ver, size);
    const n = alignPos.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        setFn(alignPos[i] + dx, alignPos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }

    const drawFormat = (mask) => {
      const d = (ECL[ecl].formatBits << 3) | mask;
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((d << 10) | rem) ^ 0x5412;
      for (let i = 0; i <= 5; i++) setFn(8, i, getBit(b, i));
      setFn(8, 7, getBit(b, 6));
      setFn(8, 8, getBit(b, 7));
      setFn(7, 8, getBit(b, 8));
      for (let i = 9; i < 15; i++) setFn(14 - i, 8, getBit(b, i));
      for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, getBit(b, i));
      for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, getBit(b, i));
      setFn(8, size - 8, true); // 固定的暗模組
    };
    drawFormat(0); // 先佔位，避免資料寫進去

    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const b = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = getBit(b, i);
        const a = size - 11 + (i % 3), c = Math.floor(i / 3);
        setFn(a, c, bit);
        setFn(c, a, bit);
      }
    }

    // 5. 由右下往上蛇行寫入資料
    let bi = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!isFunction[y][x] && bi < codewords.length * 8) {
            modules[y][x] = getBit(codewords[bi >>> 3], 7 - (bi & 7));
            bi++;
          }
        }
      }
    }

    // 6. 試 8 種遮罩，挑扣分最少的
    let best = 0, bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(modules, isFunction, m);
      drawFormat(m);
      const score = penalty(modules);
      if (score < bestScore) { best = m; bestScore = score; }
      applyMask(modules, isFunction, m); // 還原（XOR 兩次）
    }
    applyMask(modules, isFunction, best);
    drawFormat(best);

    return { size, version: ver, ecl, mask: best, modules, isFunction };
  }

  function alignmentPositions(ver, size) {
    if (ver === 1) return [];
    const numAlign = Math.floor(ver / 7) + 2;
    const step = Math.floor((ver * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
    const result = [6];
    for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
  }

  function applyMask(modules, isFunction, mask) {
    const size = modules.length;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (isFunction[y][x]) continue;
      let invert;
      switch (mask) {
        case 0: invert = (x + y) % 2 === 0; break;
        case 1: invert = y % 2 === 0; break;
        case 2: invert = x % 3 === 0; break;
        case 3: invert = (x + y) % 3 === 0; break;
        case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
        case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break;
        case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        case 7: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
      }
      if (invert) modules[y][x] = !modules[y][x];
    }
  }

  // 遮罩評分（N1 連續同色、N2 2×2 方塊、N3 類尋像圖樣、N4 黑白比例）
  function penalty(m) {
    const size = m.length;
    let score = 0;
    const line = (get) => {
      let s = 0, run = 1;
      for (let i = 1; i <= size; i++) {
        if (i < size && get(i) === get(i - 1)) run++;
        else { if (run >= 5) s += 3 + (run - 5); run = 1; }
      }
      for (let i = 0; i + 10 < size; i++) {
        const p = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
        let a = true, b = true;
        for (let k = 0; k < 11; k++) {
          const v = get(i + k) ? 1 : 0;
          if (v !== p[k]) a = false;
          if (v !== p[10 - k]) b = false;
        }
        if (a) s += 40;
        if (b) s += 40;
      }
      return s;
    };
    for (let y = 0; y < size; y++) score += line((i) => m[y][i]);
    for (let x = 0; x < size; x++) score += line((i) => m[i][x]);
    let dark = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x < size - 1 && y < size - 1) {
        const c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
      }
    }
    const total = size * size;
    score += Math.max(0, Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return score;
  }

  const api = { encode, numDataCodewords, byteModeBits };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.qr = api;
})(typeof window !== "undefined" ? window : globalThis);
