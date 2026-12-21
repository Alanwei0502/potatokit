// 番茄鐘核心：只管狀態，不碰畫面。
// 計時用「結束時間」(endAt) 推算剩餘時間，分頁被節流、重新整理、關掉再開都不會跑掉。
(function (root) {
  const MIN = 60000;
  const defaults = { focus: 25, short: 5, long: 15, every: 4, autoBreak: true, autoFocus: false, sound: true, vibrate: true, notify: false, wake: false };
  // 常用組合（專注／短休息）
  const presets = [{ focus: 25, short: 5 }, { focus: 50, short: 10 }];
  const limits = { focus: [1, 90], short: [1, 30], long: [1, 60], every: [2, 8] };

  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const duration = (s, phase) => s[phase] * MIN;

  function clampSettings(s) {
    const out = Object.assign({}, defaults);
    if (s && typeof s === "object") {
      Object.keys(limits).forEach((k) => {
        const v = Math.round(Number(s[k]));
        if (Number.isFinite(v)) out[k] = Math.min(limits[k][1], Math.max(limits[k][0], v));
      });
      // 舊版只有一個「自動開始」：沿用到兩個開關
      if (typeof s.auto === "boolean" && typeof s.autoBreak !== "boolean") { out.autoBreak = s.auto; out.autoFocus = s.auto; }
      ["autoBreak", "autoFocus", "sound", "vibrate", "notify", "wake"].forEach((k) => { if (typeof s[k] === "boolean") out[k] = s[k]; });
    }
    return out;
  }

  // timer：phase 目前階段、round 這一輪完成幾個專注、status idle／running／paused、
  // total 這一段的總長（毫秒）、left 暫停或還沒開始時剩多少、endAt 計時中會在幾點結束
  function fresh(s) {
    const total = duration(s, "focus");
    return { phase: "focus", round: 0, status: "idle", total, left: total, endAt: 0 };
  }
  function validTimer(x) {
    return x && ["focus", "short", "long"].includes(x.phase) && ["idle", "running", "paused"].includes(x.status) &&
      [x.round, x.total, x.left, x.endAt].every(Number.isFinite) && x.total > 0;
  }

  const remaining = (tm, now) => (tm.status === "running" ? Math.max(0, tm.endAt - now) : tm.left);

  function start(tm, now) {
    if (tm.status === "running") return;
    if (tm.left <= 0) tm.left = tm.total;
    tm.endAt = now + tm.left;
    tm.status = "running";
  }
  function pause(tm, now) {
    if (tm.status !== "running") return;
    tm.left = Math.max(0, tm.endAt - now);
    tm.status = "paused";
    tm.endAt = 0;
  }
  function setPhase(tm, s, phase) {
    tm.phase = phase;
    tm.total = tm.left = duration(s, phase);
    tm.status = "idle";
    tm.endAt = 0;
  }
  const reset = (tm, s) => setPhase(tm, s, tm.phase);

  // 這一段結束，換到下一段；有開「自動開始」就從 at 接著跑。
  // natural：時間到自然結束才算完成一個番茄；提早跳過的不算，也不推進這一輪
  function advance(tm, s, at, natural) {
    const was = tm.phase, total = tm.total;
    let next;
    if (was === "focus") {
      if (natural) tm.round += 1;
      next = tm.round >= s.every ? "long" : "short";
    } else {
      if (was === "long") tm.round = 0;
      next = "focus";
    }
    setPhase(tm, s, next);
    if (next === "focus" ? s.autoFocus : s.autoBreak) start(tm, at);
    return { was, total, next, at, natural: !!natural, spent: total };
  }

  // 手動跳到下一段：記下實際做了多久（今天的專注分鐘照實算）
  function skip(tm, s, now) {
    const spent = tm.total - remaining(tm, now);
    const ev = advance(tm, s, now, false);
    ev.spent = spent;
    return ev;
  }

  // 時間到了就結束這一段。離開很久回來時，最多只結算原本在跑的那一段，
  // 下一段如果也早就「跑完」了，就停在下一段的開頭，不憑空多算番茄。
  function tick(tm, s, now) {
    if (tm.status !== "running" || now < tm.endAt) return null;
    const ev = advance(tm, s, tm.endAt, true);
    if (tm.status === "running" && now >= tm.endAt) reset(tm, s);
    ev.late = now - ev.at;
    return ev;
  }

  // 改了設定：還沒開始的這一段直接套用；計時中或暫停中的，從下一段開始算
  function applySettings(tm, s) {
    if (tm.status === "idle") { reset(tm, s); return true; }
    return false;
  }

  // 今天的紀錄
  function freshStats(now) { return { day: dayKey(now), count: 0, ms: 0 }; }
  function today(stats, now) { return stats && stats.day === dayKey(now) ? stats : freshStats(now); }
  function record(stats, ev, now) {
    const st = today(stats, now);
    if (ev.was === "focus" && dayKey(ev.at) === st.day) {
      if (ev.natural) st.count += 1;
      st.ms += Math.max(0, ev.spent);
    }
    return st;
  }

  function mmss(ms) {
    const sec = Math.ceil(ms / 1000);
    return `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
  }

  const api = { MIN, defaults, presets, limits, clampSettings, fresh, validTimer, remaining, start, pause, setPhase, reset, advance, skip, tick, applySettings, today, record, dayKey, mmss };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.pomodoro = api;
})(typeof window !== "undefined" ? window : globalThis);
