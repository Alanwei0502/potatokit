# PotatoKit 馬鈴薯工具箱 品牌指南

## 名稱與標語

- **品牌名稱：** PotatoKit（中文：馬鈴薯工具箱）
  - 英文字標寫成 `Potato` + 黃色的 `Kit`
- **標語：** 懶得弄？交給馬鈴薯。（英文：Can't be bothered? Hand it to the potato.）
- **一句話介紹：** 這顆馬鈴薯每天提著工具箱上工，看起來很累，但交代的事都會做好。
- **範圍：** 不限計算機，也包含檔案轉換、圖片壓縮等日常小工具；文案避免只講「算」。
- **語氣：** 厭世但可靠。口語、帶點冷幽默，像一個嘴上抱怨、手上把事情做好的同事。數字與說明本身要清楚、正經，幽默只放在標題、按鈕、空白狀態這些地方。

## 語言

- 支援繁體中文（預設）與英文，頁首右上角切換。
- 英文版沿用同樣的厭世幽默：品牌名不翻譯，副標「The Potato Toolbox」，標語「Can't be bothered? Hand it to the potato.」
- 金額英文寫 `NT$`，用電單位寫 `kWh`；中文寫「元」「度」。

## 深淺色模式

- 預設跟隨系統，頁首右上角可手動切換，選擇會記住。
- 頁首在兩種模式都是炭灰底；深色模式整頁改用炭灰，卡片改深棕灰。

## Logo／吉祥物

![logo](assets/potatokit.png)

戴黃色安全帽、提著紅色工具箱、一臉疲憊的馬鈴薯工人。Logo 與吉祥物是同一個角色。

| 檔案 | 用途 |
|---|---|
| 去背原檔（593×851） | 所有圖示都由它產生。不放在網站上，需要時從 Git 紀錄取出：`git show 132eb3c:assets/potatokit-original.png > logo-original.png` |
| `assets/potatokit.avif`、`.png` | 網頁主視覺（約 360px 寬，2 倍解析度）。AVIF 約 22KB 給新瀏覽器，PNG 給舊瀏覽器 |
| `assets/badge.avif`、`.png` | 圓形頭像，米色底：頁首 logo |
| `assets/og.jpg` | 社群分享預覽圖（1200×630），由 `scripts/make-og.swift` 產生 |
| `assets/icons/favicon-64.png` | 瀏覽器分頁圖示 |
| `assets/icons/icon-*.png`、`apple-touch-icon.png` | 手機 App 圖示（米色底、頭部特寫） |
| `assets/icons/icon-maskable-512.png` | Android 自適應圖示（頭部縮小留安全區） |

- 小尺寸（64px 以下）一律用頭部特寫，不用全身。
- 角色是黑色描邊、沒有白色貼紙邊：放在深色背景上時要加淡色光暈或墊米色底，否則輪廓會消失。
- 不要拉伸變形、改顏色或裁掉安全帽。
- 主視覺可以略為傾斜（-4°）並加實心偏移陰影，像一張貼上去的貼紙。

重新產生圖示：

```bash
swift scripts/trim.swift 去背.png /tmp/out/logo-full.png            # 裁掉透明空白
swift scripts/make-icons.swift /tmp/out/logo-full.png /tmp/out 240 fdf3dc   # 頭部中心 x、圖示底色
swift scripts/make-og.swift logo-original.png assets/og.jpg                # 分享預覽圖
for f in icon-512 icon-maskable-512 icon-192 apple-touch-icon; do               # 壓成 256 色（約少 2/3）
  swift scripts/quantize.swift /tmp/out/$f.png assets/icons/$f.png
done
```

## 色彩

取自 logo 貼圖：

| 名稱 | 色碼 | 用途 |
|---|---|---|
| 安全帽黃 | `#F6C23E` | 選取狀態、標籤、工具圖示底、Kit 字樣 |
| 安全帽深黃 | `#E0A51C` | 淺色底上的黃色文字 |
| 工具箱紅 | `#D9432F` | 主要按鈕（白字）、夏月標示 |
| 工具箱深紅 | `#B8351F` | 連結、錯誤訊息文字 |
| 薯皮棕 | `#C08A50` | 點綴 |
| 炭灰 | `#2F2C2A` | 頁首、深色模式背景 |
| 描邊墨色 | `#241C17` | 所有粗描邊、實心陰影、主要文字 |
| 牛皮紙米 | `#FDF3DC` | 淺色模式背景（加淡色圓點紋理）、App 圖示與頭像底色 |

- 黃色底上只放墨色字，不放白字。
- CSS 變數都定義在 `assets/style.css` 開頭；深色模式另有一組。

## 風格：貼紙卡通

跟 logo 一樣的手繪貼紙感：

- **粗描邊：** 卡片、按鈕、輸入框都有 2.5–3px 墨色描邊
- **實心偏移陰影：** `5px 5px 0` 墨色，不用模糊陰影；按下時往陰影方向移動，像按下一張貼紙
- **圓角：** 卡片 18px，按鈕與切換鈕用膠囊形
- **字型：** 標題與數字用圓體粗字（`ui-rounded` / SF Pro Rounded / Arial Rounded，中文 PingFang TC），內文用系統字型；不載入網路字型，離線也一樣快
- **對話框：** 吉祥物說話時用漫畫對話框（`.bubble`）

## 每個工具頁的固定元素

- 頁首：炭灰底，圓形頭像 + `PotatoKit`，旁邊顯示工具名稱
- 標題前放工具圖示（`.tool-icon`：黃底、墨色描邊的圓角方塊 + emoji）
- 結果卡片用淡黃底（`.result-card`）
- 頁尾：「← 回馬鈴薯工具箱」
- 結果必須附註「僅供參考」與資料來源
