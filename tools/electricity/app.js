(function () {
  const PK = window.PotatoKit;
  const rates = PK.tools.taipowerRates;
  const { calculate, countSeasonDays } = PK.tools.electricityCalc;
  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = "potatokit.electricity.v1";
  const t = PK.t;
  const TIER_COLORS = ["#fbe39a", "#f6c23e", "#f0a23a", "#e9762f", "#d9432f", "#9e2a1c"];

  const fmt = (n, d = 0) =>
    n.toLocaleString(PK.locale(), { minimumFractionDigits: d, maximumFractionDigits: d });

  // 級距名稱：第一級「N 度以下」、中間「a–b 度」、最後「N 度以上」
  function rangeLabel(i, from, to, last) {
    if (last) return t("electricity.range.last", { from: fmt(from + 1) });
    if (i === 0) return t("electricity.range.first", { to: fmt(to) });
    return t("electricity.range.mid", { from: fmt(from + 1), to: fmt(to) });
  }

  const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
  const setRadio = (name, value) => {
    const el = document.querySelector(`input[name="${name}"][value="${value}"]`);
    if (el) el.checked = true;
  };

  function isoDate(d) {
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function defaultDates(months) {
    const end = new Date();
    const start = new Date(end);
    start.setMonth(start.getMonth() - months);
    return { start: isoDate(start), end: isoDate(end) };
  }

  // ---- 靜態內容（換語言時重畫） ----
  function renderStatic() {
    $("rate-version").textContent = t("electricity.rateVersion", { date: rates.effectiveFrom });
    let prev = 0;
    $("rate-table").innerHTML = rates.tiers
      .map((tier, i) => {
        const last = tier.upTo == null;
        const label = rangeLabel(i, prev, tier.upTo, last);
        prev = tier.upTo;
        return `<tr><td>${label}</td><td>${tier.nonSummer.toFixed(2)}</td><td>${tier.summer.toFixed(2)}</td></tr>`;
      })
      .join("");
  }

  // ---- 還原上次輸入 ----
  function restore() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (_) {}
    if (saved.months) setRadio("months", saved.months);
    if (saved.inputMode) setRadio("input-mode", saved.inputMode);
    if (saved.season) setRadio("season", saved.season);
    if (saved.kwh != null) $("kwh").value = saved.kwh;
    if (saved.prev != null) $("prev-reading").value = saved.prev;
    if (saved.curr != null) $("curr-reading").value = saved.curr;
    const def = defaultDates(Number(radio("months")));
    $("start-date").value = saved.start || def.start;
    $("end-date").value = saved.end || def.end;
  }

  function save() {
    const data = {
      months: radio("months"),
      inputMode: radio("input-mode"),
      season: radio("season"),
      kwh: $("kwh").value,
      prev: $("prev-reading").value,
      curr: $("curr-reading").value,
      start: $("start-date").value,
      end: $("end-date").value,
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (_) {}
  }

  // ---- 讀取輸入 ----
  function readKwh() {
    if (radio("input-mode") === "kwh") {
      const v = $("kwh").value.trim();
      if (v === "") return { error: t("electricity.err.kwhEmpty") };
      const n = Number(v);
      if (!isFinite(n) || n < 0) return { error: t("electricity.err.kwhInvalid") };
      return { kwh: n };
    }
    const p = $("prev-reading").value.trim();
    const c = $("curr-reading").value.trim();
    if (p === "" || c === "") return { error: t("electricity.err.meterEmpty") };
    const diff = Number(c) - Number(p);
    if (!isFinite(diff)) return { error: t("electricity.err.meterInvalid") };
    if (diff < 0) return { error: t("electricity.err.meterReversed") };
    return { kwh: diff };
  }

  function readSeason() {
    const mode = radio("season");
    if (mode === "summer") return { ratio: 1 };
    if (mode === "nonSummer") return { ratio: 0 };
    const days = countSeasonDays($("start-date").value, $("end-date").value, rates);
    if (!days) return { error: t("electricity.err.dates") };
    return { ratio: days.summer / days.total, days };
  }

  // ---- 輸出 ----
  function render() {
    const auto = radio("season") === "auto";
    $("kwh-group").classList.toggle("hidden", radio("input-mode") !== "kwh");
    $("meter-group").classList.toggle("hidden", radio("input-mode") !== "meter");
    $("date-group").classList.toggle("hidden", !auto);
    $("days-info").classList.toggle("hidden", !auto);

    const k = readKwh();
    const s = readSeason();
    const error = k.error || s.error;
    $("error").textContent = error || "";

    if (s.days) {
      const d = s.days;
      $("days-info").textContent = t("electricity.days", { total: d.total, summer: d.summer, non: d.nonSummer });
    } else {
      $("days-info").textContent = "";
    }

    if (error) {
      ["total", "stat-kwh", "stat-avg", "stat-monthly"].forEach((id) => ($(id).textContent = "—"));
      $("season-badge").textContent = "";
      $("breakdown").innerHTML = "";
      $("tier-bar").innerHTML = "";
      $("foot-kwh").textContent = $("foot-cost").textContent = "";
      $("mix-note").textContent = "";
      save();
      return;
    }

    const months = Number(radio("months"));
    const r = calculate({ kwh: k.kwh, months, summerRatio: s.ratio }, rates);

    $("total").textContent = fmt(r.total);
    $("stat-kwh").textContent = fmt(k.kwh);
    $("stat-avg").textContent = fmt(r.avgPrice, 2);
    $("stat-monthly").textContent = fmt(r.exact / months);
    $("stat-monthly-wrap").classList.toggle("hidden", months === 1);

    const badge = $("season-badge");
    badge.className = "badge";
    if (s.ratio === 1) { badge.textContent = t("electricity.badge.summer"); badge.classList.add("summer"); }
    else if (s.ratio === 0) { badge.textContent = t("electricity.badge.non"); }
    else {
      badge.textContent = t("electricity.badge.mixed", { s: Math.round(s.ratio * 100), n: Math.round((1 - s.ratio) * 100) });
      badge.classList.add("summer");
    }

    // 明細：純夏月或純非夏月顯示單價；混合時顯示加權後單價
    const mixed = s.ratio > 0 && s.ratio < 1;
    $("th-price").textContent = t(mixed ? "electricity.th.priceMixed" : "electricity.th.price");
    const rows = r.summer.rows.map((sr, i) => {
      const nr = r.nonSummer.rows[i];
      const price = sr.price * s.ratio + nr.price * (1 - s.ratio);
      const cost = sr.cost * s.ratio + nr.cost * (1 - s.ratio);
      const range = rangeLabel(i, sr.from, sr.to, sr.to === Infinity);
      return { range, used: sr.used, price, cost };
    });

    $("breakdown").innerHTML = rows
      .map((row, i) => `
        <tr class="${row.used > 0 ? "" : "inactive"}">
          <td><span class="swatch" style="background:${TIER_COLORS[i]}"></span>${row.range}</td>
          <td>${fmt(row.used)}</td>
          <td>${fmt(row.price, 2)}</td>
          <td>${fmt(row.cost, 1)}</td>
        </tr>`)
      .join("");
    $("foot-kwh").textContent = fmt(k.kwh);
    $("foot-cost").textContent = fmt(r.exact, 1);

    $("tier-bar").innerHTML = k.kwh > 0
      ? rows
          .filter((row) => row.cost > 0)
          .map((row) => {
            const i = rows.indexOf(row);
            return `<span title="${t("electricity.bar", { range: row.range, cost: fmt(row.cost) })}" style="width:${(row.cost / r.exact) * 100}%;background:${TIER_COLORS[i]}"></span>`;
          })
          .join("")
      : "";

    $("mix-note").textContent = mixed
      ? t("electricity.note.mixed", {
          s: fmt(r.summer.total), sp: fmt(s.ratio * 100, 1),
          n: fmt(r.nonSummer.total), np: fmt((1 - s.ratio) * 100, 1),
        })
      : (months === 2 ? t("electricity.note.bimonthly") : "");

    save();
  }

  // ---- 事件 ----
  renderStatic();
  restore();
  document.addEventListener("potatokit:langchange", () => { renderStatic(); render(); });
  $("form").addEventListener("input", render);

  // 點數字欄位就全選，直接打新數字取代；按 Enter 收起鍵盤
  document.querySelectorAll('#form input[type="number"]').forEach((el) => {
    el.addEventListener("focus", () => setTimeout(() => el.select(), 0));
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") el.blur(); });
  });

  // 結果卡片在畫面下方看不到時，底部固定顯示金額
  const sticky = $("sticky-total");
  const syncSticky = () => ($("sticky-amount").textContent = $("total").textContent);
  new MutationObserver(syncSticky).observe($("total"), { childList: true, characterData: true, subtree: true });
  syncSticky();
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      const hide = entry.isIntersecting || entry.boundingClientRect.top < 0;
      sticky.hidden = hide;
      sticky.inert = hide;   // 隱藏時不能被 Tab 或報讀器碰到
    }).observe($("result"));
  }
  sticky.addEventListener("click", () => $("result").scrollIntoView({ behavior: "smooth", block: "start" }));
  $("form").addEventListener("change", (e) => {
    // 切換抄表週期時，日期重設為對應長度的預設期間
    if (e.target.name === "months") {
      const def = defaultDates(Number(radio("months")));
      $("start-date").value = def.start;
      $("end-date").value = def.end;
    }
    render();
  });
  render();
})();
