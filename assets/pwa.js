// PotatoKit PWA：註冊 Service Worker，並處理「安裝到手機」按鈕。
(function () {
  // pwa.js 位於 <網站根目錄>/assets/，由此推算 sw.js 的位置（支援 GitHub Pages 子路徑）
  const script = document.currentScript;
  const root = new URL("../", script.src);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register(new URL("sw.js", root), { scope: root.pathname }).then((reg) => {
        // App 常常只是切回前景、沒有重新載入，這時也去檢查一下有沒有新版
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
      }).catch(() => {});
    });
  }

  // ---- 頁尾顯示版本號（問正在運作的 Service Worker，才是手機上真正在跑的版本） ----
  function askVersion(sw) {
    return new Promise((resolve) => {
      if (!sw) return resolve(null);
      const ch = new MessageChannel();
      const timer = setTimeout(() => resolve(null), 1500);
      ch.port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data && e.data.version); };
      try { sw.postMessage({ type: "version" }, [ch.port2]); } catch (_) { clearTimeout(timer); resolve(null); }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const footer = document.querySelector(".site-footer");
    if (!footer || !("serviceWorker" in navigator)) return;
    const t = (k, v) => (window.PotatoKit ? window.PotatoKit.t(k, v) : k);

    const box = document.createElement("p");
    box.className = "app-version";
    box.hidden = true;
    const label = document.createElement("span");
    const reload = document.createElement("button");
    reload.type = "button";
    reload.className = "link-btn";
    reload.hidden = true;
    reload.addEventListener("click", () => location.reload());
    box.append(label, reload);
    footer.appendChild(box);

    let version = null, updated = false;
    const paint = () => {
      if (!version) return;
      box.hidden = false;
      label.textContent = t(updated ? "app.updated" : "app.version", { v: version });
      reload.textContent = t("app.reload");
      reload.hidden = !updated;
    };
    document.addEventListener("potatokit:langchange", paint);

    const hadController = !!navigator.serviceWorker.controller;
    askVersion(navigator.serviceWorker.controller).then((v) => { if (v) { version = v; paint(); } });

    // 背景裝好新版、接手這個頁面時：顯示新版號，提醒重新整理才會套用新畫面
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
      const v = await askVersion(navigator.serviceWorker.controller);
      if (!v) return;
      updated = hadController && v !== version;
      version = v;
      paint();
    });
  });

  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

  // 量頁首高度給 CSS 用（App 模式下頁首會固定，會黏住的預覽要排在它下面）
  document.addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector(".site-header");
    if (!header) return;
    const set = () => document.documentElement.style.setProperty("--header-h", header.offsetHeight + "px");
    set();
    if ("ResizeObserver" in window) new ResizeObserver(set).observe(header);
  });

  document.addEventListener("DOMContentLoaded", () => {
    const box = document.getElementById("install");
    if (!box || standalone) return;

    const btn = box.querySelector("button");
    const hint = box.querySelector(".install-hint");
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Mac") && "ontouchend" in document);

    // iOS Safari 沒有安裝事件，只能提示手動加入主畫面
    if (isIOS) {
      box.hidden = false;
      btn.hidden = true;
      hint.dataset.i18n = "install.ios";   // 換語言時 core.js 會自動更新
      hint.textContent = window.PotatoKit ? window.PotatoKit.t("install.ios") : hint.textContent;
      return;
    }

    let deferred = null;
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferred = e;
      box.hidden = false;
    });
    btn.addEventListener("click", async () => {
      if (!deferred) return;
      deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      box.hidden = true;
    });
    window.addEventListener("appinstalled", () => (box.hidden = true));
  });
})();
