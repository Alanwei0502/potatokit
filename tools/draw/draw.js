// 抽獎機核心：解析名單與號碼、誰還能抽、公平抽出、大螢幕排版。不碰畫面。
(function (root) {
  const MAX_PEOPLE = 10000;
  const MAX_NAME = 40;     // 一個名字最多幾個字，太長大螢幕會看不清楚
  const MAX_COUNT = 500;   // 一個獎項最多幾名
  const MAX_PRIZES = 50;

  const isObj = (o) => !!o && typeof o === "object";
  const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  /** 全形數字也看得懂；不是非負整數就回傳 NaN */
  function parseInteger(s) {
    const v = String(s == null ? "" : s).normalize("NFKC").trim();
    return /^\d{1,7}$/.test(v) ? Number(v) : NaN;
  }

  // ---------- 參加者：{ key, label }，key 用來認人，名單中途增減也不會對錯人 ----------
  /** 一行一個人；只有一行時也接受用頓號、逗號隔開。Excel 貼上的多欄用空格接起來。重複的只算一次 */
  function parseNames(text) {
    let rows = String(text || "").split(/\r\n|\r|\n/).filter((r) => r.trim());
    if (rows.length === 1) rows = rows[0].split(/[、，,;；]/);
    const seen = new Set(), people = [];
    let dup = 0, over = 0;
    for (const row of rows) {
      const label = Array.from(row.replace(/\s+/g, " ").trim()).slice(0, MAX_NAME).join("");
      if (!label) continue;
      const key = "n:" + label;
      if (seen.has(key)) { dup++; continue; }
      if (people.length >= MAX_PEOPLE) { over++; continue; }
      seen.add(key);
      people.push({ key, label });
    }
    return { people, dup, over };
  }

  /** 「4, 13, 101-110」→ [[4,4],[13,13],[101,110]] */
  function parseRanges(text) {
    return String(text || "").normalize("NFKC")
      .replace(/\s*[-~–—〜至到]\s*/g, "-")
      .split(/[\s,、;]+/)
      .map((p) => p.match(/^(\d{1,7})(?:-(\d{1,7}))?$/))
      .filter(Boolean)
      .map((m) => { const a = Number(m[1]), b = Number(m[2] || m[1]); return a <= b ? [a, b] : [b, a]; });
  }

  /** error："empty"（還沒填好）、"big"（號碼太多）或 "" */
  function parseNumbers(from, to, skip) {
    let a = parseInteger(from), b = parseInteger(to);
    if (Number.isNaN(a) || Number.isNaN(b)) return { people: [], skipped: 0, error: "empty" };
    if (a > b) [a, b] = [b, a];
    if (b - a + 1 > MAX_PEOPLE) return { people: [], skipped: 0, error: "big" };
    const ranges = parseRanges(skip);
    const people = [];
    let skipped = 0;
    for (let n = a; n <= b; n++) {
      if (ranges.some(([x, y]) => n >= x && n <= y)) skipped++;
      else people.push({ key: "#:" + n, label: String(n) });
    }
    return { people, skipped, error: "" };
  }

  const peopleOf = (s) => (s.mode === "numbers" ? parseNumbers(s.from, s.to, s.skip) : parseNames(s.names)).people;

  // ---------- 設定檢查 ----------
  /** 讀回來的資料不一定完整，缺的補預設。中獎紀錄：{ prize, key, label, void, back }，void 是取消得獎，back 是取消後放回名單 */
  function clampState(s) {
    s = isObj(s) ? s : {};
    const ids = new Set(), prizes = [];
    for (const p of Array.isArray(s.prizes) ? s.prizes : []) {
      if (!isObj(p) || typeof p.id !== "string" || !p.id || ids.has(p.id) || prizes.length >= MAX_PRIZES) continue;
      ids.add(p.id);
      prizes.push({ id: p.id, name: str(p.name, MAX_NAME), count: str(p.count, 7), all: p.all === true });
    }
    const seen = new Set(), winners = [];
    for (const w of Array.isArray(s.winners) ? s.winners : []) {
      if (!isObj(w) || !ids.has(w.prize) || typeof w.key !== "string" || typeof w.label !== "string") continue;
      const id = w.prize + "\n" + w.key;
      if (seen.has(id)) continue;
      seen.add(id);
      winners.push({ prize: w.prize, key: w.key, label: w.label, void: w.void === true, back: w.void === true && w.back === true });
    }
    return {
      mode: s.mode === "numbers" ? "numbers" : "names",
      names: typeof s.names === "string" ? s.names : "",
      from: typeof s.from === "string" ? s.from : "1",
      to: typeof s.to === "string" ? s.to : "100",
      skip: typeof s.skip === "string" ? s.skip : "",
      prizes,
      winners,
      current: ids.has(s.current) ? s.current : prizes.length ? prizes[0].id : "",
      batch: Number.isInteger(s.batch) && s.batch > 0 ? s.batch : "all",
    };
  }

  // ---------- 名額與資格 ----------
  const prizeOf = (s, id) => s.prizes.find((p) => p.id === id);
  function countOf(prize) {
    const n = parseInteger(prize.count);
    return Number.isNaN(n) ? 0 : Math.min(n, MAX_COUNT);
  }
  /** 這個獎有效的得獎者（不含取消的） */
  const winnersOf = (s, id) => s.winners.filter((w) => w.prize === id && !w.void);
  const remaining = (s, id) => Math.max(0, countOf(prizeOf(s, id)) - winnersOf(s, id).length);

  /**
   * 還能抽這個獎的人。
   * 取消得獎的人所有獎都不再抽，除非放回名單；一般獎中過就不能再中一般獎；
   * 加碼獎（all）所有人都能抽，抽中也不影響其他獎，但同一個加碼獎不會重複中。
   */
  function eligible(s, id, people) {
    const prize = prizeOf(s, id);
    const out = new Set();
    for (const w of s.winners) {
      if (w.void ? !w.back : w.prize === id || (!prize.all && !prizeOf(s, w.prize).all)) out.add(w.key);
    }
    return (people || peopleOf(s)).filter((p) => !out.has(p.key));
  }

  // ---------- 取消得獎、放回名單、恢復 ----------
  /** 除了 except 這筆以外，這個人有沒有中一般獎（加碼獎不算） */
  const hasWon = (s, key, except) => s.winners.some((w) => w !== except && w.key === key && !w.void && !prizeOf(s, w.prize).all);
  /** 沒有中其他獎的人，取消後才能放回名單 */
  const canRejoin = (s, w) => !w.back && !hasWon(s, w.key, w);
  /** 放回名單：這個人之前取消的紀錄都不再擋他 */
  function rejoin(s, w) {
    for (const x of s.winners) if (x.key === w.key && x.void) x.back = true;
  }
  /** 取消得獎，名額空出來。back：放回名單，之後還能抽到；否則不再抽他 */
  function cancel(s, w, back) {
    const ok = back && canRejoin(s, w);
    w.void = true;
    w.back = false;
    if (ok) rejoin(s, w);
  }
  /** 能不能恢復得獎：名額還沒被補滿，而且放回名單後沒有又中了別的一般獎 */
  const canRestore = (s, w) => w.void && remaining(s, w.prize) > 0 && (prizeOf(s, w.prize).all || !hasWon(s, w.key, w));
  function restore(w) {
    w.void = false;
    w.back = false;
  }

  /** 從這個獎往後找（找完再從頭），下一個還能抽的獎 */
  function nextPrize(s, id) {
    const people = peopleOf(s);
    const i = s.prizes.findIndex((p) => p.id === id);
    const order = [...s.prizes.slice(i + 1), ...s.prizes.slice(0, Math.max(i, 0))];
    return order.find((p) => remaining(s, p.id) > 0 && eligible(s, p.id, people).length > 0) || null;
  }

  // ---------- 抽 ----------
  function cryptoRandom() {
    return root.crypto.getRandomValues(new Uint32Array(1))[0];
  }
  /** 0 到 n-1 的隨機整數。直接取餘數會讓前面的人機率略高，所以超出整數倍的值丟掉重抽 */
  function randomInt(n, rand32) {
    const limit = Math.floor(4294967296 / n) * n;
    let v;
    do v = rand32(); while (v >= limit);
    return v % n;
  }
  /** 從 list 隨機取 k 個，不重複（Fisher–Yates 只洗前 k 個），不改動原本的陣列 */
  function pick(list, k, rand32) {
    const a = list.slice();
    k = Math.min(k, a.length);
    for (let i = 0; i < k; i++) {
      const j = i + randomInt(a.length - i, rand32);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, k);
  }
  /** 抽出這個獎的 k 位（不會超過剩下的名額和人數），回傳新的中獎紀錄，由呼叫的人存起來 */
  function draw(s, id, k, rand32) {
    const n = Math.min(k === "all" ? Infinity : k, remaining(s, id));
    return pick(eligible(s, id), n, rand32 || cryptoRandom)
      .map((p) => ({ prize: id, key: p.key, label: p.label, void: false, back: false }));
  }
  /** 存進中獎紀錄。放回名單的人又抽中同一個獎時，換掉原本取消的那筆，一個人在一個獎只會有一筆 */
  function record(s, fresh) {
    s.winners = s.winners.filter((w) => !fresh.some((f) => f.prize === w.prize && f.key === w.key)).concat(fresh);
  }

  // ---------- 大螢幕排版：以字級為單位，數字要和 draw.css 的 .cell 一致 ----------
  const CELL = { padX: 1.2, height: 1.7, gap: 0.25 };
  /** n 個格子放進 width × height，textWidth 是最寬的字（字級為 1 時）。回傳字最大的 { cols, size } */
  function layout(n, textWidth, width, height) {
    let best = { cols: 1, size: 0 };
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const size = Math.min(
        width / (cols * (textWidth + CELL.padX) + (cols - 1) * CELL.gap),
        height / (rows * CELL.height + (rows - 1) * CELL.gap),
        height * 0.4
      );
      if (size > best.size + 1e-9) best = { cols, size };
    }
    return best;
  }

  const api = {
    MAX_PEOPLE, MAX_NAME, MAX_COUNT, MAX_PRIZES, CELL,
    parseNames, parseRanges, parseNumbers, peopleOf, clampState,
    prizeOf, countOf, winnersOf, remaining, eligible, nextPrize,
    hasWon, canRejoin, rejoin, cancel, canRestore, restore,
    randomInt, pick, draw, record, layout,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.draw = api;
})(typeof window !== "undefined" ? window : globalThis);
