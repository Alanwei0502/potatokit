// PotatoKit PWA：註冊 Service Worker，並處理「安裝到手機」按鈕。
(function () {
  // pwa.js 位於 <網站根目錄>/assets/，由此推算 sw.js 的位置（支援 GitHub Pages 子路徑）
  const script = document.currentScript;
  const root = new URL("../", script.src);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register(new URL("sw.js", root), { scope: root.pathname }).catch(() => {});
    });
  }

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
