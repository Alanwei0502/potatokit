(function () {
  const PK = window.PotatoKit;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const KEY = "potatokit.pomodoro.v1";
  const LATE_ALERT = 30 * 60000;   // 超過 30 分鐘才發現結束（例如隔很久才打開），就不再響

  // ---------- 狀態 ----------
  let settings, timer, stats;
  function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (_) {}
    settings = Pomo.clampSettings(saved && saved.settings);
    timer = saved && Pomo.validTimer(saved.timer) ? saved.timer : Pomo.fresh(settings);
    stats = Pomo.today(saved && saved.stats, Date.now());
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ settings, timer, stats })); } catch (_) {}
  }
  load();

  // ---------- 提示：聲音、震動、通知 ----------
  let audio = null;
  function unlockAudio() {   // 一定要在使用者點擊時建立／喚醒，手機才會出聲
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
    } catch (_) { audio = null; }
  }
  function chime(times) {
    if (!audio) return;
    const notes = [784, 988, 1175];   // G5、B5、D6
    let at = audio.currentTime + 0.05;
    for (let r = 0; r < times; r++) {
      notes.forEach((freq, i) => {
        const osc = audio.createOscillator(), gain = audio.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const t0 = at + i * 0.16;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.28, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
        osc.connect(gain).connect(audio.destination);
        osc.start(t0);
        osc.stop(t0 + 0.95);
      });
      at += 0.9;
    }
  }
  const canVibrate = typeof navigator.vibrate === "function";
  const canNotify = "Notification" in window;
  const canWake = "wakeLock" in navigator;

  function notify(ev) {
    // 切到別的分頁、別的 App，或視窗在背景時才發通知；正在看這頁時，聲音就夠了
    const away = document.hidden || !document.hasFocus();
    if (!settings.notify || !canNotify || Notification.permission !== "granted" || !away) return;
    const title = t(ev.was === "focus" ? "pomo.notify.focus" : "pomo.notify.break");
    const opts = { body: t("pomo.done." + ev.was), tag: "potatokit-pomodoro", renotify: true, icon: "../../assets/icons/icon-192.png", lang: PK.lang === "en" ? "en" : "zh-Hant" };
    // Android 的 Chrome 只能透過 Service Worker 發通知
    const fallback = () => { try { new Notification(title, opts); } catch (_) {} };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, opts)).catch(fallback);
    } else fallback();
  }
  function alertUser(ev) {
    if (ev.late > LATE_ALERT) return;
    if (settings.sound) chime(ev.was === "focus" ? 2 : 1);
    // 使用者還沒點過頁面時，瀏覽器不准震動（例如重新整理後才發現已經結束）
    const touched = !navigator.userActivation || navigator.userActivation.hasBeenActive;
    if (settings.vibrate && canVibrate && touched) navigator.vibrate([200, 100, 200, 100, 300]);
    notify(ev);
  }

  // ---------- 螢幕不要暗掉 ----------
  let wakeLock = null;
  async function syncWake() {
    const want = settings.wake && canWake && timer.status === "running" && !document.hidden;
    if (want && !wakeLock) {
      try {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
      } catch (_) {
        wakeLock = null;
        $("opt-note").textContent = t("pomo.wake.fail");
      }
    } else if (!want && wakeLock) {
      const w = wakeLock; wakeLock = null;
      try { await w.release(); } catch (_) {}
    }
  }

  // ---------- 畫面 ----------
  const card = $("timer-card");
  const bar = $("dial-bar");
  let shownSec = -1;
  let done = "";              // 剛結束的是哪一段（focus／short／long），還沒按下一步前顯示「該休息了」等
  let settingsPending = false; // 計時中改了時間：從下一段才生效

  const phaseName = (p) => t("pomo." + p);
  const doneText = () => t(done === "focus" ? "pomo.status.doneFocus" : "pomo.status.doneBreak");

  function renderTime() {
    const now = Date.now();
    const left = Pomo.remaining(timer, now);
    const sec = Math.ceil(left / 1000);
    const frac = timer.total ? Math.min(1, left / timer.total) : 0;
    bar.style.strokeDashoffset = String(1000 * (1 - frac));
    bar.style.opacity = frac > 0 ? "1" : "0";
    if (sec === shownSec) return;
    shownSec = sec;
    const text = Pomo.mmss(left);
    $("time").textContent = text;
    const vars = { time: text, phase: phaseName(timer.phase) };
    document.title = timer.status === "running" ? t("pomo.doc", vars)
      : timer.status === "paused" ? t("pomo.doc.paused", vars)
      : done ? t("pomo.doc.done", { msg: doneText() }) : t("pomo.title");
  }

  function render() {
    shownSec = -1;
    const running = timer.status === "running", paused = timer.status === "paused", idle = timer.status === "idle";
    if (!idle) done = "";
    card.dataset.phase = timer.phase;
    card.classList.toggle("is-running", running);
    card.classList.toggle("is-paused", paused);
    const radio = document.querySelector(`input[name="phase"][value="${timer.phase}"]`);
    if (radio) radio.checked = true;

    // 按鈕：主按鈕說清楚要開始的是什麼；「跳到…」說清楚會去哪
    $("toggle").textContent = running ? t("pomo.pause") : paused ? t("pomo.resume")
      : t(timer.phase === "focus" ? "pomo.start.focus" : "pomo.start.break");
    $("toggle").classList.toggle("btn-ghost", running);
    $("reset").disabled = idle;
    $("skip-label").textContent = t(timer.phase === "focus" ? "pomo.skip.toBreak" : "pomo.skip.toFocus");
    $("status").textContent = done ? doneText()
      : running ? t(timer.phase === "focus" ? "pomo.status.focus" : "pomo.status.break")
      : paused ? t("pomo.status.paused") : t("pomo.status.idle");

    // 這一輪的番茄
    const rounds = $("rounds");
    rounds.textContent = "";
    const dots = document.createElement("span");
    dots.className = "dots";
    dots.setAttribute("aria-hidden", "true");
    const filled = Math.min(timer.round, settings.every);
    for (let i = 0; i < settings.every; i++) {
      const d = document.createElement("span");
      d.className = "dot" + (i < filled ? " on" : "");
      dots.appendChild(d);
    }
    const label = document.createElement("span");
    label.textContent = t("pomo.rounds", { n: filled, every: settings.every });
    rounds.append(dots, label);

    // 今天
    stats = Pomo.today(stats, Date.now());
    $("today-count").textContent = stats.count.toLocaleString(PK.locale());
    $("today-min").textContent = Math.round(stats.ms / Pomo.MIN).toLocaleString(PK.locale());
    $("tomatoes").textContent = "🍅".repeat(Math.min(stats.count, 24)) + (stats.count > 24 ? " …" : "");
    $("clear-today").hidden = stats.count === 0 && stats.ms === 0;

    // 設定
    ["focus", "short", "long", "every"].forEach((k) => {
      const input = $("set-" + k);
      if (document.activeElement !== input) input.value = settings[k];
      const [lo, hi] = Pomo.limits[k];
      const btns = input.parentElement.querySelectorAll(".step-btn");
      btns[0].disabled = settings[k] <= lo;
      btns[1].disabled = settings[k] >= hi;
    });
    document.querySelectorAll(".preset").forEach((b) => {
      const v = { focus: Number(b.dataset.focus), short: Number(b.dataset.short) };
      b.textContent = t("pomo.preset", v);
      b.setAttribute("aria-label", t("pomo.preset.aria", v));
      b.setAttribute("aria-pressed", String(settings.focus === v.focus && settings.short === v.short));
    });
    if (idle) settingsPending = false;
    $("set-note").textContent = settingsPending ? t("pomo.set.next") : "";
    $("opt-auto-break").checked = settings.autoBreak;
    $("opt-auto-focus").checked = settings.autoFocus;
    $("opt-sound").checked = settings.sound;
    $("opt-vibrate").checked = settings.vibrate;
    $("opt-notify").checked = settings.notify && canNotify && Notification.permission === "granted";
    $("opt-wake").checked = settings.wake;

    renderTime();
    schedule();
    syncWake();
  }

  // ---------- 計時 ----------
  let ticker = 0, finisher = 0;
  function schedule() {
    clearInterval(ticker);
    clearTimeout(finisher);
    if (timer.status !== "running") return;
    if (!document.hidden) ticker = setInterval(update, 250);
    // 另外排一個「時間到」的計時器：分頁在背景時 setInterval 會被大幅節流，單次的 setTimeout 比較準
    finisher = setTimeout(update, Math.max(0, timer.endAt - Date.now()) + 30);
  }

  function update() {
    const now = Date.now();
    if (timer.status === "running" && now >= timer.endAt) {
      // 同時開了兩個分頁時，先讀一下別的分頁是不是已經結算過，避免重複算番茄
      load();
      const ev = Pomo.tick(timer, settings, now);
      if (ev) {
        stats = Pomo.record(stats, ev, now);
        save();
        hideToast();
        render();
        done = timer.status === "idle" ? ev.was : "";
        render();
        $("live").textContent = t("pomo.done." + ev.was);
        if (ev.late <= LATE_ALERT) { flash(); alertUser(ev); }
        return;
      }
      render();
      return;
    }
    renderTime();
  }

  function flash() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    card.classList.remove("just-done");
    void card.offsetWidth;
    card.classList.add("just-done");
  }
  card.addEventListener("animationend", () => card.classList.remove("just-done"));

  // ---------- 誤按可以復原（取代確認框） ----------
  let undoSnap = null, toastTimer = 0;
  function hideToast() {
    clearTimeout(toastTimer);
    $("toast").hidden = true;
    undoSnap = null;
  }
  // 先記下目前狀態 → 執行 → 跳出「已…・復原」
  function withUndo(fn, message) {
    const snap = JSON.stringify({ timer, stats });
    done = "";
    fn();
    save();
    render();
    undoSnap = snap;
    $("toast-text").textContent = message();
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 8000);
  }
  $("toast-undo").addEventListener("click", () => {
    if (!undoSnap) return;
    const snap = JSON.parse(undoSnap);
    timer = snap.timer;
    stats = snap.stats;
    hideToast();
    save();
    update();
    render();
    $("toggle").focus();
  });

  // ---------- 操作 ----------
  function act(fn) {
    done = "";
    fn();
    save();
    render();
  }
  function toggle() {
    unlockAudio();
    hideToast();
    act(() => {
      if (timer.status === "running") Pomo.pause(timer, Date.now());
      else Pomo.start(timer, Date.now());
    });
    $("live").textContent = $("status").textContent;
  }
  function restart() {
    if (timer.status === "idle") return;
    withUndo(() => Pomo.reset(timer, settings), () => t("pomo.toast.reset"));
  }
  function skip() {
    unlockAudio();
    withUndo(() => {
      const now = Date.now();
      stats = Pomo.record(stats, Pomo.skip(timer, settings, now), now);
    }, () => t("pomo.toast.skip", { phase: phaseName(timer.phase) }));
  }
  $("toggle").addEventListener("click", toggle);
  $("reset").addEventListener("click", restart);
  $("skip").addEventListener("click", skip);

  // 鍵盤：空白鍵開始／暫停，N 下一段，R 重來（在輸入框裡打字時不算）
  document.addEventListener("keydown", (e) => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (e.code === "Space") {
      if (e.target.closest("button, a, label")) return;
      e.preventDefault();
      toggle();
    } else if (e.key === "n" || e.key === "N") skip();
    else if (e.key === "r" || e.key === "R") restart();
  });

  // 手動切換階段：還沒開始就直接換；計時中或暫停中換掉，可以復原
  document.querySelectorAll('input[name="phase"]').forEach((r) => r.addEventListener("change", () => {
    if (r.value === timer.phase) return;
    if (timer.status === "idle") { hideToast(); act(() => Pomo.setPhase(timer, settings, r.value)); return; }
    withUndo(() => Pomo.setPhase(timer, settings, r.value), () => t("pomo.toast.switch", { phase: phaseName(timer.phase) }));
  }));

  // ---------- 時間設定 ----------
  function changeSettings(fn) {
    fn();
    if (!Pomo.applySettings(timer, settings)) settingsPending = true;
    save();
    render();
  }
  function setValue(key, v) {
    const [lo, hi] = Pomo.limits[key];
    const n = Math.min(hi, Math.max(lo, Math.round(v)));
    if (!Number.isFinite(n) || n === settings[key]) return;
    changeSettings(() => { settings[key] = n; });
  }
  // ＋／−：點一下加減 1，按住會越跑越快
  function holdRepeat(btn, step) {
    let loop = 0;
    const stop = () => { clearTimeout(loop); loop = 0; };
    btn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      stop();
      step();
      let delay = 420;
      const next = () => {
        if (btn.disabled) return stop();
        step();
        delay = Math.max(55, delay * 0.78);
        loop = setTimeout(next, delay);
      };
      loop = setTimeout(next, delay);
    });
    ["pointerup", "pointerleave", "pointercancel", "blur"].forEach((ev) => btn.addEventListener(ev, stop));
    btn.addEventListener("click", (e) => { if (e.detail === 0) step(); });   // 鍵盤（Enter／空白鍵）
    btn.addEventListener("contextmenu", (e) => e.preventDefault());       // 長按不要跳出選單
  }
  document.querySelectorAll(".stepper").forEach((st) => {
    const input = st.querySelector("input");
    const key = input.dataset.key;
    st.querySelectorAll(".step-btn").forEach((b) => holdRepeat(b, () => setValue(key, settings[key] + Number(b.dataset.step))));
    const commit = () => {
      const raw = input.value.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, "");
      if (raw) setValue(key, Number(raw));
      input.value = settings[key];
    };
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
    input.addEventListener("focus", () => setTimeout(() => input.select(), 0));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") input.blur();
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        setValue(key, settings[key] + (e.key === "ArrowUp" ? 1 : -1));
        input.value = settings[key];
      }
    });
  });
  document.querySelectorAll(".preset").forEach((b) => b.addEventListener("click", () => {
    changeSettings(() => { settings.focus = Number(b.dataset.focus); settings.short = Number(b.dataset.short); });
  }));

  // ---------- 開關 ----------
  $("row-vibrate").hidden = !canVibrate;
  $("row-notify").hidden = !canNotify;
  $("row-wake").hidden = !canWake;
  $("opt-auto-break").addEventListener("change", (e) => { settings.autoBreak = e.target.checked; save(); });
  $("opt-auto-focus").addEventListener("change", (e) => { settings.autoFocus = e.target.checked; save(); });
  $("opt-vibrate").addEventListener("change", (e) => { settings.vibrate = e.target.checked; save(); if (e.target.checked && canVibrate) navigator.vibrate(120); });
  $("opt-sound").addEventListener("change", (e) => {
    settings.sound = e.target.checked;
    save();
    if (settings.sound) { unlockAudio(); chime(1); }   // 打開時順便試聽
  });
  $("opt-notify").addEventListener("change", async (e) => {
    $("opt-note").textContent = "";
    if (!e.target.checked) { settings.notify = false; save(); return; }
    let perm = Notification.permission;
    if (perm === "default") { try { perm = await Notification.requestPermission(); } catch (_) { perm = "denied"; } }
    settings.notify = perm === "granted";
    if (!settings.notify) { e.target.checked = false; $("opt-note").textContent = t("pomo.notify.denied"); }
    save();
  });
  $("opt-wake").addEventListener("change", (e) => {
    $("opt-note").textContent = "";
    settings.wake = e.target.checked;
    save();
    syncWake();
  });

  // 今天的紀錄
  $("clear-today").addEventListener("click", () => {
    withUndo(() => { stats = Pomo.today(null, Date.now()); }, () => t("pomo.toast.clear"));
  });

  // 回到這個分頁、其他分頁改了狀態、換語言時，重新整理畫面
  document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); render(); });
  window.addEventListener("storage", (e) => { if (e.key === KEY) { load(); render(); } });
  document.addEventListener("potatokit:langchange", () => {
    render();
    if (!$("toast").hidden) hideToast();
  });
  // 過了午夜，「今天」要歸零
  setInterval(() => { if (!document.hidden && timer.status !== "running") render(); }, 60000);

  // ---------- 開始 ----------
  update();
  render();
})();
