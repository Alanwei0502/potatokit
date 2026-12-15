// 首頁工具卡片：點卡片任何地方都是展開／收合，只有「開工」按鈕會進入工具。
(function () {
  const grid = document.getElementById("tool-grid");
  if (!grid) return;
  const KEY = "potatokit.home.open";   // 這次開著的卡片（從工具按返回時維持原樣）

  let opened = [];
  try { opened = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch (_) {}

  function set(card, open) {
    card.classList.toggle("open", open);
    card.querySelector(".tool-head").setAttribute("aria-expanded", String(open));
    card.querySelector(".tool-more").inert = !open;   // 收起來時裡面的按鈕不能被 Tab 到
  }
  function remember() {
    const ids = [...grid.querySelectorAll(".tool-card.open")].map((c) => c.dataset.tool);
    try { sessionStorage.setItem(KEY, JSON.stringify(ids)); } catch (_) {}
  }

  grid.querySelectorAll(".tool-card").forEach((card) => {
    // 「開工」的報讀名稱帶上工具名，例如「開工，圖片壓縮」
    const name = card.querySelector(".tool-name");
    const go = card.querySelector(".tag");
    if (name && go) {
      name.id = `name-${card.dataset.tool}`;
      go.setAttribute("aria-describedby", name.id);
    }
    set(card, opened.includes(card.dataset.tool));
  });

  grid.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;            // 開工：照常進入工具
    const card = e.target.closest(".tool-card");
    if (!card) return;
    if (window.getSelection && String(window.getSelection()).length && !e.target.closest("button")) return; // 正在選取說明文字
    set(card, !card.classList.contains("open"));
    remember();
  });
})();
