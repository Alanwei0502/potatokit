// 台電「表燈非時間電價－住宅用」累進費率（元／度，以「每月」級距計）
// 電價有調整時，只需更新這個檔案。
// 來源：台灣電力公司電價表；2025-10-01 起適用，2026 年 4 月、10 月審議會皆決議凍漲。
(function (root) {
  const api = {
    name: "表燈非時間電價（住宅用）",
    effectiveFrom: "2025-10-01",
    // 夏月：每年 6/1 ~ 9/30
    summer: { startMonth: 6, startDay: 1, endMonth: 9, endDay: 30 },
    tiers: [
      // upTo：每月級距上限度數（null = 以上）
      { upTo: 120,  summer: 1.78, nonSummer: 1.78 },
      { upTo: 330,  summer: 2.55, nonSummer: 2.26 },
      { upTo: 500,  summer: 3.80, nonSummer: 3.13 },
      { upTo: 700,  summer: 5.14, nonSummer: 4.24 },
      { upTo: 1000, summer: 6.44, nonSummer: 5.27 },
      { upTo: null, summer: 8.86, nonSummer: 7.03 },
    ],
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PotatoKit.tools.taipowerRates = api;
})(typeof window !== "undefined" ? window : globalThis);
