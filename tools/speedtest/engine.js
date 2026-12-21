// 網路速度測試引擎：使用 Cloudflare 公開的測速端點（speed.cloudflare.com）。
// 只傳送測試用的隨機資料，不會傳送任何個人資料。
(function (root) {
  const BASE = "https://speed.cloudflare.com";
  const now = () => performance.now();
  const rand = () => Math.random().toString(36).slice(2);
  const toMbps = (bytes, ms) => (ms > 0 ? (bytes * 8) / (ms / 1000) / 1e6 : 0);

  function abortError() {
    const e = new Error("aborted");
    e.name = "AbortError";
    return e;
  }

  // Server-Timing 裡的伺服器處理時間（毫秒），從延遲中扣掉
  function serverTime(header) {
    if (!header) return 0;
    let max = 0;
    header.split(",").forEach((part) => {
      const m = /dur=([\d.]+)/.exec(part);
      if (m) max = Math.max(max, parseFloat(m[1]));
    });
    return max;
  }

  /** 測速機房代碼（例如 TPE），取自 Cloudflare 的 /cdn-cgi/trace */
  async function fetchColo(signal) {
    try {
      const res = await fetch(`${BASE}/cdn-cgi/trace?r=${rand()}`, { cache: "no-store", signal });
      const m = /^colo=(\w+)/m.exec(await res.text());
      return m ? m[1] : null;
    } catch (_) {
      return null;
    }
  }

  /** 延遲與抖動：連續發送空請求，取中位數；抖動為相鄰兩次差值的平均 */
  async function measureLatency({ count = 20, signal, onSample } = {}) {
    if (performance.setResourceTimingBufferSize) performance.setResourceTimingBufferSize(500);
    const samples = [];
    const coloP = fetchColo(signal);
    for (let i = 0; i < count + 1; i++) {
      if (signal && signal.aborted) throw abortError();
      const url = `${BASE}/__down?bytes=0&r=${rand()}`;
      const t0 = now();
      const res = await fetch(url, { cache: "no-store", signal });
      await res.arrayBuffer();
      const t1 = now();
      let ms = t1 - t0;
      const entry = performance.getEntriesByName(url).pop();
      if (entry && entry.requestStart > 0 && entry.responseStart > entry.requestStart) {
        ms = entry.responseStart - entry.requestStart;
      }
      ms = Math.max(0.1, ms - serverTime(res.headers.get("server-timing")));
      if (i === 0) continue; // 第一次包含 DNS／TLS 連線建立，不計入
      samples.push(ms);
      if (onSample) onSample(ms, i / count);
    }
    if (performance.clearResourceTimings) performance.clearResourceTimings();
    const sorted = [...samples].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const ping = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    let jitter = 0;
    for (let i = 1; i < samples.length; i++) jitter += Math.abs(samples[i] - samples[i - 1]);
    jitter = samples.length > 1 ? jitter / (samples.length - 1) : 0;
    return { ping, jitter, colo: await coloP, samples };
  }

  /**
   * 吞吐量測量的共用骨架：每 200ms 取樣一次累計位元組，
   * 即時速度 = 最近 1 秒的平均；最終速度 = 扣掉前段爬升期（TCP 慢啟動）後的平均。
   */
  function runThroughput({ duration, maxBytes, signal, onProgress, start }) {
    return new Promise((resolve, reject) => {
      const t0 = now();
      const points = [[0, 0]];
      let total = 0;
      let finished = false;
      const add = (n) => { total += n; };
      const stopFns = [];
      const onStop = (fn) => stopFns.push(fn);

      function finish(err) {
        if (finished) return;
        finished = true;
        clearInterval(timer);
        stopFns.forEach((fn) => { try { fn(); } catch (_) {} });
        if (err) return reject(err);
        const end = points[points.length - 1];
        // 扣掉前 30% 的時間（最少 1 秒）當作爬升期
        const rampT = Math.min(Math.max(end[0] * 0.3, 1000), end[0] * 0.6);
        const ramp = points.find((p) => p[0] >= rampT) || points[0];
        const speed = toMbps(end[1] - ramp[1], end[0] - ramp[0]) || toMbps(end[1], end[0]);
        resolve({ mbps: speed, bytes: total, ms: end[0] });
      }

      const timer = setInterval(() => {
        const t = now() - t0;
        points.push([t, total]);
        const ref = [...points].reverse().find((p) => t - p[0] >= 1000) || points[0];
        const live = toMbps(total - ref[1], t - ref[0]);
        if (onProgress) onProgress(live, Math.min(1, t / duration), total);
        if (t >= duration || total >= maxBytes) finish();
      }, 200);

      if (signal) {
        if (signal.aborted) return finish(abortError());
        signal.addEventListener("abort", () => finish(abortError()), { once: true });
      }
      start({ add, onStop, isDone: () => finished, fail: finish });
    });
  }

  /** 下載：多條連線同時下載大檔，邊收邊計算 */
  function measureDownload({ duration = 8000, maxBytes = 150e6, streams = 4, chunk = 25e6, signal, onProgress } = {}) {
    const ctrl = new AbortController();
    return runThroughput({
      duration, maxBytes, signal, onProgress,
      start({ add, onStop, isDone, fail }) {
        onStop(() => ctrl.abort());
        let ok = 0;
        const worker = async () => {
          while (!isDone()) {
            const res = await fetch(`${BASE}/__down?bytes=${chunk}&r=${rand()}`, { cache: "no-store", signal: ctrl.signal });
            const reader = res.body.getReader();
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              add(value.byteLength);
              ok++;
            }
          }
        };
        for (let i = 0; i < streams; i++) {
          worker().catch((e) => { if (!isDone() && e.name !== "AbortError" && ok === 0) fail(e); });
        }
      },
    });
  }

  /** 上傳：多條連線同時上傳隨機資料，用 XHR 的進度事件即時計算 */
  function measureUpload({ duration = 8000, maxBytes = 50e6, streams = 4, chunk = 2e6, signal, onProgress } = {}) {
    const data = new Uint8Array(chunk);
    for (let i = 0; i < chunk; i += 65536) crypto.getRandomValues(data.subarray(i, Math.min(i + 65536, chunk)));
    const blob = new Blob([data]);
    const xhrs = new Set();
    return runThroughput({
      duration, maxBytes, signal, onProgress,
      start({ add, onStop, isDone, fail }) {
        onStop(() => xhrs.forEach((x) => x.abort()));
        let ok = 0;
        const send = () => {
          if (isDone()) return;
          const xhr = new XMLHttpRequest();
          let sent = 0;
          xhrs.add(xhr);
          xhr.upload.onprogress = (e) => { add(e.loaded - sent); sent = e.loaded; ok++; };
          xhr.onload = () => { xhrs.delete(xhr); add(chunk - sent); send(); };
          xhr.onerror = () => { xhrs.delete(xhr); if (!isDone() && ok === 0) fail(new Error("upload failed")); else send(); };
          xhr.open("POST", `${BASE}/__up?r=${rand()}`);
          xhr.send(blob);
        };
        for (let i = 0; i < streams; i++) send();
      },
    });
  }

  const api = { measureLatency, measureDownload, measureUpload, toMbps };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.speedEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
