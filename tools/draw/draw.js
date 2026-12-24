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
  // 看不見的字元（零寬空格、方向標記…），從網頁或 LINE 複製名單時常會夾帶
  const INVISIBLE = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
  /** 認人用的 key：全形半形、看不見的字元不同，仍然是同一個人 */
  const nameKey = (name) => "n:" + name.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();

  /** 一行一個人；只有一行時也接受用頓號、逗號隔開。Excel 貼上的多欄用空格接起來。重複的只算一次 */
  function parseNames(text) {
    let rows = String(text || "").split(/\r\n|\r|\n/).filter((r) => r.trim());
    if (rows.length === 1) rows = rows[0].split(/[、，,;；]/);
    const seen = new Set(), people = [];
    let dup = 0, over = 0;
    for (const row of rows) {
      const name = row.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
      const key = nameKey(name);   // 用完整的名字認人，太長的只在顯示時截短
      if (key === "n:") continue;
      if (seen.has(key)) { dup++; continue; }
      if (people.length >= MAX_PEOPLE) { over++; continue; }
      seen.add(key);
      people.push({ key, label: Array.from(name).slice(0, MAX_NAME).join("") });
    }
    return { people, dup, over };
  }

  /** 舊版存的中獎紀錄用另一種 key（截短、沒有統一全形半形），換成現在的，不然中過的人會又能抽 */
  function upgradeKeys(winners, names) {
    if (!winners.some((w) => w.key.startsWith("n:"))) return;
    const people = parseNames(names).people;
    const current = new Set(people.map((p) => p.key)), byLabel = new Map();
    for (const p of people) if (!byLabel.has("n:" + p.label)) byLabel.set("n:" + p.label, p.key);
    const id = (w, key) => w.prize + "\n" + key;
    const used = new Set(winners.map((w) => id(w, w.key)));
    for (const w of winners) {
      if (!w.key.startsWith("n:") || current.has(w.key)) continue;
      const key = byLabel.get(w.key) || nameKey(w.key.slice(2));
      if (used.has(id(w, key))) continue;   // 以前被當成兩個人、都中了同一個獎：兩筆都留著
      used.add(id(w, key));
      w.key = key;
    }
  }

  /** 「4, 13, 101-110」→ ranges: [[4,4],[13,13],[101,110]]；看不懂的部分放在 bad，不能默默忽略 */
  function parseSkip(text) {
    const ranges = [], bad = [];
    const parts = String(text || "").normalize("NFKC").replace(/\s*[-~–—〜至到]\s*/g, "-").split(/[\s,、;]+/).filter(Boolean);
    for (const part of parts) {
      const m = part.match(/^(\d{1,7})(?:-(\d{1,7}))?$/);
      if (!m) { bad.push(part); continue; }
      const x = Number(m[1]), y = Number(m[2] || m[1]);
      ranges.push(x <= y ? [x, y] : [y, x]);
    }
    return { ranges, bad };
  }

  /** error："empty"（還沒填）、"bad"（填的不是數字）、"big"（號碼太多）或 ""。bad：「不抽的號碼」裡看不懂的部分 */
  function parseNumbers(from, to, skip) {
    let a = parseInteger(from), b = parseInteger(to);
    const { ranges, bad } = parseSkip(skip);
    const none = (error) => ({ people: [], skipped: 0, bad, error });
    if (Number.isNaN(a) || Number.isNaN(b)) {
      const wrong = (v, n) => Number.isNaN(n) && String(v == null ? "" : v).trim() !== "";
      return none(wrong(from, a) || wrong(to, b) ? "bad" : "empty");
    }
    if (a > b) [a, b] = [b, a];
    if (b - a + 1 > MAX_PEOPLE) return none("big");
    const people = [];
    let skipped = 0;
    for (let n = a; n <= b; n++) {
      if (ranges.some(([x, y]) => n >= x && n <= y)) skipped++;
      else people.push({ key: "#:" + n, label: String(n) });
    }
    return { people, skipped, bad, error: "" };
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
    const names = typeof s.names === "string" ? s.names : "";
    upgradeKeys(winners, names);
    return {
      mode: s.mode === "numbers" ? "numbers" : "names",
      names,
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
  /** 沒取名的獎顯示第幾號。用 id 裡的數字，不用排第幾個：順序變了、前面加了新獎，號碼也不會變 */
  const prizeNo = (s, prize) => { const m = prize.id.match(/^p(\d+)$/); return m ? Number(m[1]) : s.prizes.indexOf(prize) + 1; };
  function countOf(prize) {
    const n = parseInteger(prize.count);
    return Number.isNaN(n) ? 0 : Math.min(n, MAX_COUNT);
  }
  /** 名額填得對不對："empty"（沒填）、"bad"（不是數字）、"big"（超過上限）、"zero"（0，不會抽）或 "" */
  function countProblem(prize) {
    if (!prize.count.trim()) return "empty";
    const n = parseInteger(prize.count);
    return Number.isNaN(n) ? "bad" : n > MAX_COUNT ? "big" : n === 0 ? "zero" : "";
  }
  /** 這個獎抽過了沒（取消的也算） */
  const isDrawn = (s, id) => s.winners.some((w) => w.prize === id);
  /** 設成加碼獎或一般獎。抽過之後不能改，否則中過一般獎的人會變成可以再中一次 */
  function setBonus(s, id, on) {
    if (isDrawn(s, id)) return false;
    prizeOf(s, id).all = on;
    return true;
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
  /** 這個人是不是被「不再抽」擋住：取消過好幾次的話，只要有一筆沒放回就算 */
  const isBlocked = (s, key) => s.winners.some((w) => w.key === key && w.void && !w.back);
  /** 沒有中其他獎的人，取消後才能放回名單 */
  const canRejoin = (s, w) => (!w.void || isBlocked(s, w.key)) && !hasWon(s, w.key, w);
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

  /** 每個獎的名額都抽滿了。沒抽滿又沒有下一個獎，就是能抽的人用完了 */
  const allDrawn = (s) => s.prizes.every((p) => remaining(s, p.id) === 0);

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

  // ---------- 存檔 ----------
  /**
   * 同一個瀏覽器可以開好幾個分頁，共用一份存檔。記住自己最後讀到或寫入的內容，
   * 和現在的存檔不同就是別的分頁改過，這時不能拿手上的舊資料蓋過去，得獎結果會不見。
   * getStorage：回傳 localStorage 的函式（有些瀏覽器設定下，光是讀取它就會出錯）
   */
  function createStore(getStorage, key, onSave) {
    const read = () => { try { return getStorage().getItem(key); } catch (_) { return null; } };
    const parse = (raw) => { try { return JSON.parse(raw); } catch (_) { return null; } };
    let seen = read(), timer = 0, pending = null;
    const cancelPending = () => { clearTimeout(timer); pending = null; };
    const store = {
      load: () => parse(seen),
      save(state) {
        cancelPending();
        const raw = JSON.stringify(state);
        let ok = true;
        try { getStorage().setItem(key, raw); seen = raw; } catch (_) { ok = false; }
        if (onSave) onSave(ok);
        return ok;
      },
      /** 打字時用：停下來一下子才存 */
      saveSoon(state) {
        clearTimeout(timer);
        pending = state;
        timer = setTimeout(store.flush, 250);
      },
      /** 把還沒存的存好。沒有要存的就什麼都不做；別的分頁已經改過也不存，以對方的為準 */
      flush() {
        const state = pending;
        cancelPending();
        const now = read();
        if (state && (now === null || now === seen)) store.save(state);
      },
      /** 別的分頁改過就回傳新內容，沒有就回傳 null */
      refresh() {
        const now = read();
        if (now === null || now === seen) return null;
        seen = now;
        cancelPending();
        return parse(now);
      },
    };
    return store;
  }

  const api = {
    MAX_PEOPLE, MAX_NAME, MAX_COUNT, MAX_PRIZES, CELL,
    parseNames, parseSkip, parseNumbers, peopleOf, clampState,
    prizeOf, prizeNo, countOf, countProblem, isDrawn, setBonus, winnersOf, remaining, eligible, nextPrize, allDrawn,
    hasWon, isBlocked, canRejoin, rejoin, cancel, canRestore, restore,
    randomInt, pick, draw, record, layout, createStore,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.draw = api;
})(typeof window !== "undefined" ? window : globalThis);
