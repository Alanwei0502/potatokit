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
    if (!settings.notify || !canNotify || Notification.permission !== "granted" || !document.hidden) return;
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
  let note = "";   // 剛結束一段時的說明

  function phaseName(p) { return t("pomo." + p); }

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
    document.title = timer.status === "idle" ? t("pomo.title") : t("pomo.doc", { time: text, phase: phaseName(timer.phase) });
  }

  function render() {
    shownSec = -1;
    card.dataset.phase = timer.phase;
    const radio = document.querySelector(`input[name="phase"][value="${timer.phase}"]`);
    if (radio) radio.checked = true;

    const running = timer.status === "running";
    $("toggle").textContent = t(running ? "pomo.pause" : timer.status === "paused" ? "pomo.resume" : "pomo.start");
    $("reset").disabled = timer.status === "idle";
    $("status").textContent = note && timer.status === "idle" ? note
      : running ? t(timer.phase === "focus" ? "pomo.status.focus" : "pomo.status.break")
      : timer.status === "paused" ? t("pomo.status.paused") : t("pomo.status.idle");
    card.classList.toggle("is-running", running);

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
    $("clear-today").hidden = stats.count === 0;

    // 設定
    ["focus", "short", "long", "every"].forEach((k) => {
      const input = $("set-" + k);
      if (document.activeElement !== input) input.value = settings[k];
      const [lo, hi] = Pomo.limits[k];
      const btns = input.parentElement.querySelectorAll(".step-btn");
      btns[0].disabled = settings[k] <= lo;
      btns[1].disabled = settings[k] >= hi;
    });
    $("opt-auto").checked = settings.auto;
    $("opt-sound").checked = settings.sound;
    $("opt-vibrate").checked = settings.vibrate;
    $("opt-notify").checked = settings.notify && canNotify && Notification.permission === "granted";
    $("opt-wake").checked = settings.wake;
    const d = Pomo.defaults;
    $("set-default").hidden = ["focus", "short", "long", "every"].every((k) => settings[k] === d[k]);
    if (timer.status === "idle") $("set-note").textContent = "";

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
        note = t("pomo.done." + ev.was);
        $("live").textContent = note;
        save();
        alertUser(ev);
      }
      render();
      return;
    }
    renderTime();
  }

  function act(fn) {
    note = "";
    fn();
    save();
    render();
  }

  // ---------- 操作 ----------
  function toggle() {
    unlockAudio();
    act(() => {
      if (timer.status === "running") Pomo.pause(timer, Date.now());
      else Pomo.start(timer, Date.now());
    });
    $("live").textContent = $("status").textContent;
  }
  $("toggle").addEventListener("click", toggle);
  $("reset").addEventListener("click", () => act(() => Pomo.reset(timer, settings)));
  $("skip").addEventListener("click", () => {
    unlockAudio();
    act(() => Pomo.advance(timer, settings, Date.now()));
    $("live").textContent = phaseName(timer.phase) + " — " + $("status").textContent;
  });

  // 空白鍵：開始／暫停（在按鈕、輸入框上時照原本的行為）
  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest("input, textarea, select, button, a, label, [contenteditable]")) return;
    e.preventDefault();
    toggle();
  });

  // 手動切換階段
  document.querySelectorAll('input[name="phase"]').forEach((r) => r.addEventListener("change", () => {
    const now = Date.now();
    const spent = timer.total - Pomo.remaining(timer, now);
    if (timer.phase === "focus" && timer.status !== "idle" && spent > Pomo.MIN && !confirm(t("pomo.confirm.switch"))) {
      render();
      return;
    }
    act(() => Pomo.setPhase(timer, settings, r.value));
  }));

  // 時間設定
  function setValue(key, v) {
    const [lo, hi] = Pomo.limits[key];
    const n = Math.min(hi, Math.max(lo, Math.round(v)));
    if (!Number.isFinite(n)) return;
    settings[key] = n;
    const applied = key === "every" || Pomo.applySettings(timer, settings);
    $("set-note").textContent = applied ? "" : t("pomo.set.next");
    save();
    const keepNote = $("set-note").textContent;
    render();
    $("set-note").textContent = keepNote;
  }
  document.querySelectorAll(".stepper").forEach((st) => {
    const input = st.querySelector("input");
    const key = input.dataset.key;
    st.querySelectorAll(".step-btn").forEach((b) => b.addEventListener("click", () => setValue(key, settings[key] + Number(b.dataset.step))));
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
  $("set-default").addEventListener("click", () => {
    ["focus", "short", "long", "every"].forEach((k) => { settings[k] = Pomo.defaults[k]; });
    const applied = Pomo.applySettings(timer, settings);
    save();
    render();
    $("set-note").textContent = applied ? "" : t("pomo.set.next");
  });

  // 開關
  $("row-vibrate").hidden = !canVibrate;
  $("row-notify").hidden = !canNotify;
  $("row-wake").hidden = !canWake;
  $("opt-auto").addEventListener("change", (e) => { settings.auto = e.target.checked; save(); });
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
    if (!confirm(t("pomo.today.confirm"))) return;
    stats = Pomo.today(null, Date.now());
    save();
    render();
  });

  // 回到這個分頁、其他分頁改了狀態、換語言時，重新整理畫面
  document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); render(); });
  window.addEventListener("storage", (e) => { if (e.key === KEY) { load(); render(); } });
  document.addEventListener("potatokit:langchange", render);
  // 過了午夜，「今天」要歸零
  setInterval(() => { if (!document.hidden && timer.status !== "running") render(); }, 60000);

  // ---------- 開始 ----------
  update();
  render();
})();
