(function () {
  const PK = window.PotatoKit;
  const E = PK.tools.speedEngine;
  const t = PK.t;
  const $ = (id) => document.getElementById(id);
  const HISTORY_KEY = "potatokit.speedtest.history.v1";
  const HISTORY_MAX = 20;

  // 儀表刻度（非線性，讓低速與高速都看得清楚）
  const STOPS = [0, 5, 10, 25, 50, 100, 250, 500, 1000];
  const CX = 130, CY = 140;

  const card = document.querySelector(".speed-card");
  const go = $("go");
  let running = null;   // 進行中的 AbortController
  let phase = "idle";   // 目前狀態，換語言時重畫用
  let last = null;      // 最近一次完整結果
  let colo = null;
  let usedBytes = 0;   // 最近一次測試用掉的流量

  const fmtSpeed = (v) =>
    v == null ? "—" : v === 0 ? "0" : v.toLocaleString(PK.locale(), { maximumFractionDigits: v < 10 ? 1 : 0, minimumFractionDigits: v < 10 ? 1 : 0 });
  const fmtMs = (v) =>
    v == null ? "—" : v.toLocaleString(PK.locale(), { maximumFractionDigits: v < 10 ? 1 : 0, minimumFractionDigits: v < 10 ? 1 : 0 });

  // ---- 儀表 ----
  function fraction(mbps) {
    if (mbps <= 0) return 0;
    if (mbps >= STOPS[STOPS.length - 1]) return 1;
    let i = 0;
    while (mbps > STOPS[i + 1]) i++;
    const local = (mbps - STOPS[i]) / (STOPS[i + 1] - STOPS[i]);
    return (i + local) / (STOPS.length - 1);
  }

  function drawTicks() {
    const g = $("gauge-ticks");
    const r = 66;
    g.innerHTML = STOPS.map((s, i) => {
      const a = Math.PI - (Math.PI * i) / (STOPS.length - 1);
      const x = CX + r * Math.cos(a), y = CY - r * Math.sin(a);
      return `<text class="gauge-tick" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${s}</text>`;
    }).join("");
  }

  function setGauge(value, unit) {
    const f = unit === "Mbps" ? fraction(value || 0) : 0;
    const fill = $("gauge-fill");
    fill.setAttribute("stroke-dasharray", `${(f * 100).toFixed(2)} 200`);
    fill.style.visibility = f > 0 ? "visible" : "hidden";
    $("gauge-needle").setAttribute("transform", `rotate(${(-90 + 180 * f).toFixed(2)} ${CX} ${CY})`);
    $("gauge-value").textContent = unit === "ms" ? fmtMs(value) : fmtSpeed(value || 0);
    $("gauge-unit").textContent = unit;
  }

  function setProgress(p) { $("progress-bar").style.width = `${Math.round(p * 100)}%`; }

  function setPhase(p) {
    phase = p;
    card.dataset.phase = p;
    $("phase").textContent = t(`speedtest.phase.${p}`);
    ["m-ping", "m-jitter", "m-down", "m-up"].forEach((id) => $(id).classList.remove("active"));
    if (p === "ping") { $("m-ping").classList.add("active"); $("m-jitter").classList.add("active"); }
    if (p === "download") $("m-down").classList.add("active");
    if (p === "upload") $("m-up").classList.add("active");
  }

  function setButton() {
    go.textContent = running ? t("speedtest.stop") : last ? t("speedtest.again") : t("speedtest.start");
    go.classList.toggle("stop", !!running);
  }

  function coloLabel(code) {
    if (!code) return "";
    const key = `colo.${code}`;
    const name = t(key);
    if (name === key) return code;
    return PK.lang === "en" ? `${name} (${code})` : `${name}（${code}）`;
  }

  function renderServer() {
    const parts = [];
    if (colo) parts.push(t("speedtest.server", { colo: coloLabel(colo) }));
    if (usedBytes) parts.push(t("speedtest.used", { mb: Math.max(1, Math.round(usedBytes / 1e6)) }));
    $("server-info").textContent = parts.join(" · ");
  }

  // ---- 結果解讀 ----
  function renderVerdict() {
    if (!last) { $("verdict").hidden = true; return; }
    const { down, up, ping, jitter } = last;
    const items = [
      ["web", down >= 1],
      ["call", down >= 3 && up >= 1.5 && ping <= 150],
      ["hd", down >= 5],
      ["4k", down >= 25],
      ["game", ping <= 50 && jitter <= 20],
      ["stream", up >= 6],
      ["big", down >= 100],
    ];
    $("verdict-list").innerHTML = items
      .map(([k, ok]) => `<li class="${ok ? "ok" : "no"}"><span class="mark">${ok ? "✅" : "➖"}</span><span>${t(`speedtest.v.${k}`)}</span></li>`)
      .join("");
    $("verdict").hidden = false;
  }

  // ---- 紀錄 ----
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (_) { return []; }
  }
  function saveHistory(list) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX))); } catch (_) {}
  }
  function renderHistory() {
    const list = loadHistory();
    const fmtTime = (ts) =>
      new Date(ts).toLocaleString(PK.locale(), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
    $("history").innerHTML = list
      .map((h) => `<tr><td>${fmtTime(h.t)}</td><td>${fmtSpeed(h.down)}</td><td>${fmtSpeed(h.up)}</td><td>${fmtMs(h.ping)}</td></tr>`)
      .join("");
    $("history-empty").hidden = list.length > 0;
    $("clear-history").hidden = list.length === 0;
  }

  function resetMetrics() {
    ["v-down", "v-up", "v-ping", "v-jitter"].forEach((id) => ($(id).textContent = "—"));
    $("error").textContent = "";
    $("server-info").textContent = "";
    setGauge(0, "Mbps");
    setProgress(0);
  }

  // 測試中保持螢幕亮著（手機螢幕關掉會中斷測試）
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && "wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
      else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (_) { wakeLock = null; }
  }

  // 用行動網路時提醒流量
  function checkCellular() {
    const c = navigator.connection;
    $("cell-warn").hidden = !(c && c.type === "cellular");
  }
  if (navigator.connection && navigator.connection.addEventListener) navigator.connection.addEventListener("change", checkCellular);

  // ---- 測試流程 ----
  async function run() {
    if (!navigator.onLine) {
      setPhase("offline");
      $("error").textContent = t("speedtest.offline");
      return;
    }
    const ctrl = new AbortController();
    running = ctrl;
    last = null;
    colo = null;
    usedBytes = 0;
    setButton();
    resetMetrics();
    $("verdict").hidden = true;
    const signal = ctrl.signal;
    keepAwake(true);
    const total = { ping: 0.15, download: 0.45, upload: 0.4 };

    try {
      // 1. 延遲
      setPhase("ping");
      setGauge(0, "ms");
      const lat = await E.measureLatency({
        signal,
        onSample(ms, p) { setGauge(ms, "ms"); setProgress(p * total.ping); },
      });
      colo = lat.colo;
      $("v-ping").textContent = fmtMs(lat.ping);
      $("v-jitter").textContent = fmtMs(lat.jitter);
      renderServer();

      // 2. 下載
      setPhase("download");
      setGauge(0, "Mbps");
      const down = await E.measureDownload({
        signal,
        onProgress(mbps, p) { setGauge(mbps, "Mbps"); $("v-down").textContent = fmtSpeed(mbps); setProgress(total.ping + p * total.download); },
      });
      $("v-down").textContent = fmtSpeed(down.mbps);

      // 3. 上傳
      setPhase("upload");
      setGauge(0, "Mbps");
      const up = await E.measureUpload({
        signal,
        onProgress(mbps, p) { setGauge(mbps, "Mbps"); $("v-up").textContent = fmtSpeed(mbps); setProgress(total.ping + total.download + p * total.upload); },
      });
      $("v-up").textContent = fmtSpeed(up.mbps);

      // 完成
      last = { t: Date.now(), down: down.mbps, up: up.mbps, ping: lat.ping, jitter: lat.jitter, colo };
      saveHistory([last, ...loadHistory()]);
      setProgress(1);
      setGauge(down.mbps, "Mbps");
      setPhase("done");
      usedBytes = down.bytes + up.bytes;
      renderServer();
      renderVerdict();
      renderHistory();
      // 給螢幕報讀器一句完整的結果（測試中的跳動數字不播報）
      $("phase").textContent = `${t("speedtest.phase.done")} ${t("speedtest.announce", { down: fmtSpeed(last.down), up: fmtSpeed(last.up), ping: fmtMs(last.ping) })}`;
    } catch (err) {
      setProgress(0);
      if (err && err.name === "AbortError") {
        setPhase("stopped");
      } else {
        console.error(err);
        setPhase("idle");
        $("error").textContent = t("speedtest.error");
      }
    } finally {
      keepAwake(false);
      running = null;
      setButton();
    }
  }

  go.addEventListener("click", () => {
    if (running) running.abort();
    else run();
  });

  $("clear-history").addEventListener("click", () => {
    if (!confirm(t("speedtest.clearConfirm"))) return;
    try { localStorage.removeItem(HISTORY_KEY); } catch (_) {}
    renderHistory();
  });

  // 換語言：重畫所有由程式產生的文字
  document.addEventListener("potatokit:langchange", () => {
    $("phase").textContent = t(`speedtest.phase.${phase}`);
    setButton();
    if (last) {
      ["down", "up"].forEach((k) => ($(`v-${k}`).textContent = fmtSpeed(last[k])));
      $("v-ping").textContent = fmtMs(last.ping);
      $("v-jitter").textContent = fmtMs(last.jitter);
      setGauge(last.down, "Mbps");
    }
    if (colo) renderServer();
    renderVerdict();
    renderHistory();
  });

  drawTicks();
  checkCellular();
  setGauge(0, "Mbps");
  setPhase("idle");
  setButton();
  renderHistory();
})();
