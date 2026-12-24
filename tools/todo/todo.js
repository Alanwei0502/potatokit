// 懶人待辦核心：發芽、挑一件、收成、把一段文字拆成待辦。不碰畫面。
(function (root) {
  const MAX_TEXT = 300;     // 一件事最多幾個字
  const MAX_OPEN = 500;     // 還沒做的最多幾件
  const SPROUT_DAYS = [3, 7, 14];   // 放幾天會長到第 1、2、3 階段
  const ASK_AGAIN_DAYS = 7;         // 回答過「再說」之後，隔幾天再問一次
  const SIZES = [5, 15, 30, 60, 120, 180, 240, 300, 360, 720, 1440];   // 要花多久（分鐘），最後兩個是半天、一天；0 是沒填
  const WEIGHTS = [1, 2, 4, 8];     // 各階段被挑中的機會，放越久越容易中
  const DAY = 86400000, MINUTE = 60000;

  const isObj = (o) => !!o && typeof o === "object";
  const isTime = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
  const isId = (n) => Number.isSafeInteger(n) && n > 0;

  // ---------- 日期：一律用當地的日曆天，半夜加的事隔天就算放了 1 天 ----------
  /** 當地日期換成連續的天數。用 UTC 算，日光節約時間那幾天才不會差一天 */
  function dayNumber(ts) {
    const d = new Date(ts);
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
  }
  const daysBetween = (from, to) => Math.max(0, dayNumber(to) - dayNumber(from));
  /** 那一週（星期一開始）的起點；offset -1 是上一週 */
  function weekStart(ts, offset) {
    const d = new Date(ts);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) + 7 * (offset || 0)).getTime();
  }

  // ---------- 發芽 ----------
  /** 放了幾天。做完的事停在做完那天 */
  const ageOf = (item, now) => daysBetween(item.created, item.done || now);
  /** 0 沒發芽、1 小芽、2 一叢、3 長滿了 */
  const stageOf = (item, now) => SPROUT_DAYS.filter((d) => ageOf(item, now) >= d).length;

  // ---------- 狀態 ----------
  // item：{ id, text, size, created, asked, done }；created、asked、done 是時間，asked、done 為 0 代表還沒
  // pick：{ id, minutes, until, again }；again 是換過一次了
  const cleanText = (text) => Array.from(String(text == null ? "" : text).replace(/\s+/g, " ").trim()).slice(0, MAX_TEXT).join("");

  /** 讀回來的資料不一定完整，缺的補預設，壞掉的丟掉 */
  function clampState(raw, now) {
    raw = isObj(raw) ? raw : {};
    const ids = new Set(), items = [];
    for (const it of Array.isArray(raw.items) ? raw.items : []) {
      if (!isObj(it) || !isId(it.id) || ids.has(it.id) || typeof it.text !== "string") continue;
      const text = cleanText(it.text);
      if (!text) continue;
      ids.add(it.id);
      items.push({
        id: it.id, text,
        size: SIZES.includes(it.size) ? it.size : 0,
        created: isTime(it.created) ? it.created : now,
        asked: isTime(it.asked) ? it.asked : 0,
        done: isTime(it.done) ? it.done : 0,
      });
    }
    const p = raw.pick;
    return {
      items,
      next: Math.max(isId(raw.next) ? raw.next : 1, ...items.map((it) => it.id + 1)),
      old: Number.isSafeInteger(raw.old) && raw.old > 0 ? raw.old : 0,   // 已經清掉的舊收成有幾顆
      pick: isObj(p) && ids.has(p.id) && SIZES.includes(p.minutes) && isTime(p.until)
        ? { id: p.id, minutes: p.minutes, until: p.until, again: p.again === true } : null,
    };
  }

  const find = (s, id) => s.items.find((it) => it.id === id) || null;
  const openItems = (s) => s.items.filter((it) => !it.done);
  const room = (s) => Math.max(0, MAX_OPEN - openItems(s).length);

  // ---------- 新增、修改 ----------
  /** 加在第 at 個位置（預設最上面），texts 的順序不變。回傳新加的；清單滿了就只加得下的 */
  function add(s, texts, now, at) {
    const fresh = texts.map(cleanText).filter(Boolean).slice(0, room(s))
      .map((text) => ({ id: s.next++, text, size: 0, created: now, asked: 0, done: 0 }));
    s.items.splice(at || 0, 0, ...fresh);
    return fresh;
  }
  /** 解除鎖定，不做挑中的那件了（事情還在清單上）。給了 id 就只在挑中的是它時才解除 */
  function unpick(s, id) {
    if (s.pick && (id === undefined || s.pick.id === id)) s.pick = null;
  }
  /** 刪掉一件，回傳 { item, index } 給復原用。挑中的是它就一起解除，復原後不會接著鎖 */
  function remove(s, id) {
    const index = s.items.findIndex((it) => it.id === id);
    if (index < 0) return null;
    unpick(s, id);
    return { item: s.items.splice(index, 1)[0], index };
  }
  function putBack(s, removed) {
    if (!find(s, removed.item.id)) s.items.splice(Math.min(removed.index, s.items.length), 0, removed.item);
  }
  /** 拆成幾件小的，放在原本的位置，重新開始算天數。回傳 { removed, fresh }；沒有內容就不拆 */
  function split(s, id, texts, now) {
    if (!texts.some((x) => cleanText(x))) return null;
    const removed = remove(s, id);
    if (!removed) return null;
    return { removed, fresh: add(s, texts, now, removed.index) };
  }
  function unsplit(s, result) {
    result.fresh.forEach((it) => remove(s, it.id));
    putBack(s, result.removed);
  }
  function complete(s, id, now) {
    const it = find(s, id);
    if (!it || it.done) return null;
    it.done = Math.max(now, 1);
    unpick(s, id);   // 復原後不會接著鎖
    return it;
  }
  function undone(s, id) {
    const it = find(s, id);
    if (it) it.done = 0;
  }

  // ---------- 放太久的，問要怎麼辦 ----------
  /** 長滿芽、最近沒問過的，放最久的排前面 */
  function toAsk(s, now) {
    return openItems(s)
      .filter((it) => stageOf(it, now) === 3 && (!it.asked || daysBetween(it.asked, now) >= ASK_AGAIN_DAYS))
      .sort((a, b) => a.created - b.created);
  }

  // ---------- 幫我挑一件 ----------
  function cryptoRandom() {
    return root.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  }
  /** 這段時間做得完的。沒填要多久的也算，不然就得先一件一件填 */
  const fits = (s, minutes) => openItems(s).filter((it) => it.size <= minutes);
  function weighted(list, now, rand) {
    const weights = list.map((it) => WEIGHTS[stageOf(it, now)]);
    let r = (rand || cryptoRandom)() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) if ((r -= weights[i]) < 0) return list[i];
    return list[list.length - 1];
  }
  /** 還算數的那一件。做完、刪掉、時間到都不算了；時間被往回調，也不會卡住 */
  function currentPick(s, now) {
    const p = s.pick, it = p && find(s, p.id);
    if (!it || it.done || now >= p.until || p.until - now > p.minutes * MINUTE) return null;
    return it;
  }
  /** 挑一件。說好的時間內再挑，還是同一件。沒有做得完的回傳 null */
  function pick(s, minutes, now, rand) {
    const current = currentPick(s, now);
    if (current) return current;
    const list = fits(s, minutes);
    if (!list.length) return null;
    const it = weighted(list, now, rand);
    s.pick = { id: it.id, minutes, until: now + minutes * MINUTE, again: false };
    return it;
  }
  const others = (s) => fits(s, s.pick.minutes).filter((it) => it.id !== s.pick.id);
  const canRepick = (s, now) => !!currentPick(s, now) && !s.pick.again && others(s).length > 0;
  /** 換一件，只有一次機會，而且不會又是同一件 */
  function repick(s, now, rand) {
    if (!canRepick(s, now)) return null;
    const it = weighted(others(s), now, rand);
    s.pick.id = it.id;
    s.pick.again = true;
    return it;
  }

  // ---------- 收成 ----------
  /** 那一週做完的，先做完的在前。offset 0 是這週，-1 是上週 */
  function harvest(s, now, offset) {
    const from = weekStart(now, offset), to = weekStart(now, (offset || 0) + 1);
    return s.items.filter((it) => it.done >= from && it.done < to).sort((a, b) => a.done - b.done);
  }
  /** 總共收成幾顆，包含已經清掉內容的 */
  const total = (s) => s.old + s.items.filter((it) => it.done).length;
  /** 上週以前做完的只留數量，存檔才不會越來越大 */
  function prune(s, now) {
    const from = weekStart(now, -1);
    const keep = s.items.filter((it) => !it.done || it.done >= from);
    const n = s.items.length - keep.length;
    s.items = keep;
    s.old += n;
    return n;
  }

  // ---------- 貼上一段文字，變成待辦 ----------
  const INVISIBLE = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
  const CHECKED = /^(?:[-*+]\s*)?(?:\[[xX]\]|[☑✓✔]\ufe0f?)\s*/;
  // 開頭的項目符號、編號。「-5 度」「3.5 吋」「7-11」「1:1 會議」都不是，要留著
  const MARKS = [
    /^(?:[-*+]\s*)?\[\s?\]\s*/,
    /^[•・·‧●○◆◇■□☐▪▫►▶→✅]\ufe0f?\s*/,
    /^[-*+–—>](?=\s)\s*/,
    /^[-–—](?=[^\s\d-])/,
    /^[(（]\s*(?:\d{1,3}|[一二三四五六七八九十]{1,3})\s*[)）]\s*/,
    /^\d{1,3}\s*(?:[.．](?!\d)|[、)）])\s*/,
    /^[一二三四五六七八九十]{1,3}、\s*/,
    /^[①-⑳]\s*/,
  ];
  // LINE 匯出的聊天記錄：「時間⇥名字⇥訊息」
  const CHAT = /^(?:(?:上午|下午|[AP]M)\s*)?\d{1,2}:\d{2}(?:\s*[AP]M)?\t[^\t]+\t/i;
  const DATE_ONLY = /^\d{4}[./-]\d{1,2}[./-]\d{1,2}\s*(?:[(（][^)）]{1,4}[)）]|星期.|週.)?$/;

  function stripMarks(line) {
    for (;;) {
      const mark = MARKS.find((re) => re.test(line));
      if (!mark) return line;
      line = line.replace(mark, "");
    }
  }
  /** 全部擠在一行的：「1. 買牛奶 2. 繳電費」。編號要從 1 連續下去才拆，免得拆到內文的數字 */
  function splitNumbered(line) {
    const cuts = [];
    for (const m of line.matchAll(/(^|\s)(\d{1,2})(?:[.．](?!\d)|[、)）])/g)) {
      if (Number(m[2]) === cuts.length + 1) cuts.push(m.index + m[1].length);
    }
    if (cuts.length < 2) return [line];
    return [line.slice(0, cuts[0]), ...cuts.map((at, i) => line.slice(at, cuts[i + 1]))];
  }
  /**
   * 一行一件，去掉符號和編號，重複的只留一件。只有一行時，也用頓號、分號、編號拆。
   * note 是要提醒的事，on 是建議要不要加：
   *   "done" 已經打勾、"title" 看起來是標題、"dup" 清單裡已經有了 → 建議不加；"long" 太長截短了 → 照加
   */
  function parseText(text, existing) {
    let rows = String(text || "").replace(INVISIBLE, "").replace(/(?=[①-⑳])/g, "\n").split(/\r\n|\r|\n/).filter((r) => r.trim());
    if (rows.length === 1) {
      const parts = splitNumbered(rows[0]);
      rows = parts.length > 1 ? parts : rows[0].replace(/^(\s*\d{1,3})、/, "$1.").split(/[、;；]/);
    }
    const have = new Set((existing || []).map((x) => x.toLowerCase()));
    const seen = new Set(), out = [];
    for (const row of rows) {
      let line = row.trim().replace(CHAT, "").trim();
      if (DATE_ONLY.test(line)) continue;
      const done = CHECKED.test(line);
      line = stripMarks(done ? line.replace(CHECKED, "") : line).replace(/\s+/g, " ").trim();
      if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(line)) continue;   // 只有分隔線、標點
      const clean = cleanText(line), key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const note = done ? "done" : /[:：]$/.test(clean) ? "title" : have.has(key) ? "dup" : clean !== line ? "long" : "";
      out.push({ text: clean, on: !note || note === "long", note });
    }
    return out;
  }

  const api = {
    MAX_TEXT, MAX_OPEN, SPROUT_DAYS, ASK_AGAIN_DAYS, SIZES,
    daysBetween, weekStart, ageOf, stageOf, clampState, find, openItems, room,
    add, remove, putBack, split, unsplit, complete, undone, toAsk,
    fits, currentPick, pick, unpick, canRepick, repick, harvest, total, prune, cleanText, parseText,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.todo = api;
})(typeof window !== "undefined" ? window : globalThis);
