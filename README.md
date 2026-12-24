# PotatoKit 馬鈴薯工具箱

<img src="assets/potatokit.png" alt="PotatoKit" width="160">

> 懶得弄？交給馬鈴薯。

實用小工具集合，純前端靜態網站，部署在 GitHub Pages。可以安裝到手機主畫面當 App 用（PWA），離線也能開。所有計算都在裝置上完成，不會上傳資料。

品牌、配色、吉祥物的使用方式見 [BRAND.md](BRAND.md)。

## 工具列表

| 工具 | 路徑 | 說明 |
|---|---|---|
| ⚡ 台電電費計算 | `tools/electricity/` | 依住宅累進電價試算電費，支援兩個月抄表、電表讀數、跨夏月按天數分攤 |
| 🧾 分帳計算機 | `tools/split/` | 一張帳單平分（服務費、進位）或多筆花費結算（平均分／各付各的），用最少次數轉帳結清；結果可複製貼到 LINE；資料只存在本機 |
| 🍅 番茄鐘 | `tools/pomodoro/` | 專注／短休息／長休息循環，時間可調（25／5、50／10 一鍵套用，＋／−可按住連續調）；自動開始休息／專注分開設定；提示音、震動、系統通知、螢幕保持亮著；以結束時間計時，重新整理不跑掉；記錄今天完成幾個番茄 |
| 🔳 QR Code 產生器 | `tools/qrcode/` | 網址／文字、Wi‑Fi、電話、Email 轉 QR Code；容錯等級、方塊／圓點、顏色、中間 Logo；PNG／SVG 下載、複製、列印；自寫編碼器，離線可用 |
| 🖼️ 圖片壓縮 | `tools/image-compress/` | 在瀏覽器內壓縮、縮小、轉檔（JPEG／WebP／AVIF／PNG），可指定檔案大小、批次下載 ZIP、前後比較，圖片不上傳 |
| 📶 網路速度測試 | `tools/speedtest/` | 測量延遲、抖動、下載與上傳速度（連到 Cloudflare 公開測速伺服器），保留最近 20 筆紀錄 |
| 📢 手機舉牌 | `tools/sign/` | 全螢幕大字或跑馬燈，字自動放到最大並平均斷行；橫拿時由網頁自己轉向（不受直向鎖定影響）；8 種配色、閃爍、舉牌時螢幕保持亮著 |
| 🎁 抽獎機 | `tools/draw/` | 尾牙、活動用的大螢幕抽獎：貼名單或設號碼範圍，分獎項抽、一次可抽多名；中過的自動移出、加碼獎所有人都能抽、不在場可取消重抽，也能放回名單；倒數 5 秒開獎，結果先存檔再揭曉，重新整理不會不見 |
| 🌱 懶人待辦 | `tools/todo/` | 事情放 3／7／14 天會越長越多芽，長滿了會問你要現在做、拆小還是算了；說有多少時間，馬鈴薯幫你挑一件（只能換一次，不想做可以反悔）；做完變成馬鈴薯，每週收成可做成圖片；整段文字貼上自動拆成清單；資料只存在本機 |

## 目錄結構

```
index.html                 首頁（工具清單、安裝 App 提示）
404.html                   找不到頁面（GitHub Pages 自動使用）
sitemap.xml                給搜尋引擎的網址清單
manifest.webmanifest       PWA 設定（App 名稱、圖示、顏色）
sw.js                      Service Worker（離線快取）
assets/
  style.css                共用樣式與品牌色（貼紙卡通風格，自動支援深色模式）
  home.css                 首頁專用樣式（主視覺、工具卡片、分享）
  core.js                  深淺色主題、多語系（繁中／英文）、頁首切換按鈕
  pwa.js                   註冊 Service Worker、安裝按鈕
  home.js                  首頁：卡片展開／收合、長按拖曳排序、分享給朋友
  potatokit.avif / .png    首頁主視覺（AVIF 給新瀏覽器，PNG 給舊瀏覽器）
  badge.avif / .png        頁首圓形頭像
  og.jpg                   分享到 LINE／Facebook 時的預覽圖（1200×630）
  icons/                   favicon 與 App 圖示
scripts/
  check.mjs                一致性檢查（快取清單、版本號、翻譯 key、canonical、sitemap）
  *.swift                  去背與產生圖示的 Swift 腳本（macOS）
tests/                     計算核心的單元測試（node --test）
.githooks/pre-commit       commit 前自動跑測試與檢查（需啟用，見下方）
.github/workflows/         推上 GitHub 時自動跑測試與檢查
tools/
  electricity/
    index.html             電費計算頁
    electricity.css        級距色塊、季節標籤
    rates.js               電價費率（電價調整時只要改這個檔）
    calc.js                計算邏輯
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動
  split/
    index.html             分帳計算機頁
    split.css              版面樣式
    split.js               分帳計算核心（以「分」為單位、最少轉帳次數）
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動、存檔、複製結果
  pomodoro/
    index.html             番茄鐘頁
    pomodoro.css           圓環計時、設定樣式
    pomodoro.js            計時狀態機（以結束時間計時、結算今天的番茄）
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動、提示音、通知、螢幕保持亮著
  qrcode/
    index.html             QR Code 產生器頁
    qrcode.css             版面、預覽、列印樣式
    qr.js                  QR Code 編碼器（版本 1–40、L/M/Q/H，位元組模式 UTF-8）
    render.js              繪製成 SVG／Canvas（方塊、圓點、Logo）
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動
  sign/
    index.html             手機舉牌頁
    sign.css               預覽、全螢幕牌子、顏色選項樣式
    sign.js                斷行、找最大字級、跑馬燈速度
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動、全螢幕、螢幕保持亮著
  draw/
    index.html             抽獎機頁
    draw.css               獎項、結果、大螢幕樣式
    draw.js                解析名單與號碼、中獎資格、公平抽出、大螢幕排版
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動、獎項拖曳排序、大螢幕、取消重抽、螢幕保持亮著
  todo/
    index.html             懶人待辦頁
    todo.css               清單、收成、全螢幕只看一件的樣式
    todo.js                發芽天數、挑一件、收成、把文字拆成待辦
    potato.js              畫馬鈴薯：清單、收成堆、分享圖（SVG）
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動、存檔、復原、產生圖片
  image-compress/
    index.html             圖片壓縮頁
    image.css              拖放區、清單、前後比較樣式
    compress.js            壓縮引擎（解碼、縮放、編碼、指定大小）
    zip.js                 批次下載用的極簡 ZIP 打包
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動
  speedtest/
    index.html             網路測速頁
    speedtest.css          儀表板樣式
    engine.js              測速邏輯（延遲、下載、上傳），連到 speed.cloudflare.com
    i18n.js                這個工具的繁中／英文字串
    app.js                 畫面互動與測速紀錄
```

## 本機預覽

```bash
python3 -m http.server 8000
```

然後打開 http://localhost:8000 （Service Worker 只在 `localhost` 或 HTTPS 下運作）

## 部署到 GitHub Pages

1. 在 GitHub 建立新的 repository（例如 `potatokit`）
2. 推上去：
   ```bash
   git add .
   git commit -m "Initial commit: PotatoKit 馬鈴薯工具箱 + 台電電費計算"
   git remote add origin https://github.com/<你的帳號>/potatokit.git
   git push -u origin main
   ```
3. 到 repository 的 **Settings → Pages**，Source 選 **Deploy from a branch**，Branch 選 `main` / `/ (root)`，儲存
4. 約一分鐘後網址為 `https://<你的帳號>.github.io/potatokit/`

## 安裝到手機

- **iPhone（Safari）：** 打開網址 → 點「分享」→「加入主畫面」
- **Android（Chrome）：** 打開網址 → 點首頁的「安裝 App」按鈕，或選單裡的「安裝應用程式」

## 測試與檢查

不需要安裝任何套件，只要有 Node.js 18 以上：

```bash
node --test
```

```bash
node scripts/check.mjs
```

- `node --test`：跑 `tests/` 裡的單元測試（電費、分帳、番茄鐘、手機舉牌、抽獎機、懶人待辦的計算核心）
- `node scripts/check.mjs`：檢查 `sw.js` 的快取清單有沒有漏檔、網站檔案改了 `VERSION` 有沒有加、繁中與英文翻譯 key 是否一致、HTML／JS 用到的 key 是否都有定義、每頁的 canonical 與 sitemap
- 啟用 commit 前自動檢查（只要一次）：

```bash
git config core.hooksPath .githooks
```

## 更新網站時要注意

App 會先顯示快取的舊版，再在背景下載新版。**每次修改內容後，把 `sw.js` 裡的 `VERSION` 加 1**（例如 `v2` → `v3`），手機上的 App 下次打開時才會換成新版。忘了也沒關係：`node scripts/check.mjs` 會發現，加上 `--fix` 會自動加 1。

## 深淺色與多語系

- 頁首右上角有兩個按鈕：`EN／中` 切換語言、☀️／🌙 切換深淺色。選擇會記在瀏覽器裡。
- 第一次開啟時，主題跟隨系統設定；語言依瀏覽器語言判斷（中文 → 繁中，英文 → English）。
- 翻譯方式：
  - 靜態文字：在元素加上 `data-i18n="key"`；屬性用 `data-i18n-attr="placeholder: key; alt: key2"`
  - 程式產生的文字：`PotatoKit.t("key", { 變數 })`，字串裡用 `{變數}`
  - 換語言時會觸發 `potatokit:langchange` 事件，工具可以藉此重畫畫面
  - 共用字串在 `assets/core.js`，各工具的字串放在自己資料夾的 `i18n.js`（用 `PotatoKit.add({...})` 註冊）
  - 工具字串的 key 以工具資料夾名稱開頭，例如 `image-compress.format`、`tool.image-compress.name`
- 深色模式的樣式寫在 `:root[data-theme="dark"]`，不要用 `prefers-color-scheme`。

## 程式寫法慣例

- **計算核心**（不碰畫面的純邏輯，例如 `calc.js`、`split.js`）用同一種寫法，瀏覽器裡掛在 `PotatoKit.tools.<名稱>`，在 Node 裡用 `require` 載入給測試用：

  ```js
  (function (root) {
    // …
    const api = { … };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.PotatoKit.tools.myTool = api;
  })(typeof window !== "undefined" ? window : globalThis);
  ```

- **儲存 key**：`localStorage` 一律用 `potatokit.<工具資料夾名稱>.vN`；資料格式不相容時把 `vN` 加 1。改名時在 `assets/core.js` 的搬移清單加一筆，舊資料才不會不見。
- **HTML**：一組單選（`.segmented`）有文字標題時用 `<fieldset class="field">` 加 `<legend class="label">`；可左右捲動的表格包在 `<div class="table-wrap" tabindex="0" role="region" aria-labelledby="…">`；裝飾用的 emoji 加 `aria-hidden="true"`。
- **表單**：網站沒有後端，`assets/core.js` 會擋掉所有 `<form>` 的送出，不用再寫 `onsubmit`。
- **樣式**：只有某個頁面用到的樣式放在那個頁面自己的 css，`assets/style.css` 只放共用的。

## 新增一個工具

1. 建立資料夾 `tools/<工具名稱>/`，複製 `tools/electricity/index.html` 的 `<head>` 與頁首、頁尾（`core.js` 要在 `<head>` 同步載入），改好 canonical 與 og:url
2. 在首頁 `index.html` 的 `.tool-grid` 加一張 `.tool-card` 卡片
3. 新增 `tools/<工具名稱>/i18n.js` 放繁中與英文字串（key 以 `<工具名稱>.` 開頭），並在首頁卡片與 `assets/core.js` 加上工具名稱的翻譯（`tool.<工具名稱>.name`）
4. 把新工具的檔案加進 `sw.js` 的 `PRECACHE` 清單，並在 `sitemap.xml` 加一筆
5. 計算核心寫測試放在 `tests/<工具名稱>.test.js`
6. （選用）在 `manifest.webmanifest` 的 `shortcuts` 加一筆，長按 App 圖示就能直接跳到這個工具
7. 執行 `node --test` 和 `node scripts/check.mjs --fix`，有漏的會列出來，`VERSION` 會自動加 1

## 電價資料

- 適用：表燈非時間電價－住宅用（2025-10-01 起，2026 年 4 月、10 月皆凍漲）
- 夏月：6/1–9/30
- 跨夏月與非夏月的計費期間：分別以夏月、非夏月費率計算，再依天數比例加權
- 試算不含公共設施分攤、節電獎勵等帳單其他項目，實際金額以台電帳單為準
