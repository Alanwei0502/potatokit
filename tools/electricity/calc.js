// 電費計算邏輯（純函式，方便測試）
(function (root) {
  const DAY = 24 * 60 * 60 * 1000;

  /**
   * 依單一季節（夏月或非夏月）費率計算累進電費。
   * @param {number} kwh 本期總度數
   * @param {number} months 計費月數（每月抄表 = 1，兩個月抄表 = 2）
   * @param {"summer"|"nonSummer"} season
   * @param {object} rates TAIPOWER_RATES
   * @returns {{total:number, rows:Array}}
   */
  function calcSeason(kwh, months, season, rates) {
    let prev = 0;
    let total = 0;
    const rows = rates.tiers.map((t) => {
      const cap = t.upTo == null ? Infinity : t.upTo * months;
      const used = Math.max(0, Math.min(kwh, cap) - prev);
      const price = t[season];
      const cost = used * price;
      total += cost;
      const row = { label: t.label, from: prev, to: cap, used, price, cost };
      prev = cap;
      return row;
    });
    return { total, rows };
  }

  function isSummerDay(date, rates) {
    const m = date.getUTCMonth() + 1;
    const d = date.getUTCDate();
    const s = rates.summer;
    const afterStart = m > s.startMonth || (m === s.startMonth && d >= s.startDay);
    const beforeEnd = m < s.endMonth || (m === s.endMonth && d <= s.endDay);
    return afterStart && beforeEnd;
  }

  /**
   * 計算計費期間內的夏月／非夏月天數。
   * 期間為 [start, end)：從上次抄表日起算，到本次抄表日前一天。
   */
  function countSeasonDays(startStr, endStr, rates) {
    const start = Date.parse(startStr + "T00:00:00Z");
    const end = Date.parse(endStr + "T00:00:00Z");
    if (!isFinite(start) || !isFinite(end) || end <= start) return null;
    let summer = 0;
    let total = 0;
    for (let t = start; t < end; t += DAY) {
      total++;
      if (isSummerDay(new Date(t), rates)) summer++;
    }
    return { total, summer, nonSummer: total - summer };
  }

  /**
   * 主計算：若跨夏月與非夏月，分別以兩種費率計算後依天數比例分攤。
   * @param {{kwh:number, months:number, summerRatio:number}} input summerRatio 0~1
   */
  function calculate(input, rates) {
    const { kwh, months, summerRatio } = input;
    const s = calcSeason(kwh, months, "summer", rates);
    const n = calcSeason(kwh, months, "nonSummer", rates);
    const exact = s.total * summerRatio + n.total * (1 - summerRatio);
    const total = Math.round(exact);
    return {
      total,
      exact,
      avgPrice: kwh > 0 ? exact / kwh : 0,
      summer: s,
      nonSummer: n,
      summerRatio,
    };
  }

  const api = { calcSeason, countSeasonDays, calculate, isSummerDay };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ElectricityCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
