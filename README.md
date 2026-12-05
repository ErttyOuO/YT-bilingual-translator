<div align="center">

<img src="./icons/brand-cc-128.png" alt="YouTube雙語字幕翻譯" width="128">

# YouTube雙語字幕翻譯

**Firefox-first 的開源雙語字幕學習擴充功能**

在 YouTube 上將原文字幕與翻譯字幕同步顯示，支援智慧斷句、提前預取、Gemini API、多種翻譯來源、單字查詢、字幕拖曳，以及 Twitch Live 原生 CC 雙語字幕和 Niconico 日文彈幕翻譯。

[![Firefox Add-ons](https://img.shields.io/badge/Firefox-Add--ons-FF7139?logo=firefoxbrowser&logoColor=white)](https://addons.mozilla.org/zh-TW/firefox/addon/youtube%E9%9B%99%E8%AA%9E%E5%AD%97%E5%B9%95%E7%BF%BB%E8%AD%AF/)
![Firefox](https://img.shields.io/badge/Firefox-First-orange?logo=firefoxbrowser)
![License](https://img.shields.io/badge/License-MIT-green)
![WebExtension](https://img.shields.io/badge/WebExtension-Firefox-blue)

**[前往 Firefox Add-ons 安裝](https://addons.mozilla.org/zh-TW/firefox/addon/youtube%E9%9B%99%E8%AA%9E%E5%AD%97%E5%B9%95%E7%BF%BB%E8%AD%AF/)**

[English](docs/languages/README.en.md) · [简体中文](docs/languages/README.zh-CN.md) · [日本語](docs/languages/README.ja.md) · [한국어](docs/languages/README.ko.md) · [Español](docs/languages/README.es.md)

</div>

## v0.62.13 原始碼更新

- **英文字幕夾帶的日文和西班牙文可補翻成繁中**。保留已辨識的品牌、網址，以及 GFW、API 等大寫縮寫。
- **簡體中文字幕裡的英文可一起翻成繁中**。保留 Chrome、Firefox、Brave 等已辨識的品牌名稱，翻譯一般英文詞語與片語。
- **YouTube CC 關閉時停止翻譯**。取消目前分頁排隊中的字幕翻譯。已送出的批次失敗時，停止重試、備援模型與逐句補送。重新開啟 CC 會自動恢復。
- **所有 YouTube 翻譯來源共用預譯排程**。有完整字幕時間軸時，先翻還沒開始的第 5～7 句，再回補來得及顯示的字幕。
- **自動免費翻譯免金鑰**。依序使用 Google Dictionary 和 MyMemory，設定頁可查看端點最後一次檢查的結果。
- **本機翻譯與三站支援**。桌面 Firefox 可選 Bergamot 或實驗性的 Qwen 1.5B。YouTube、Twitch Live、Niconico 各有自己的開關。

[v0.62.11 更新摘要](docs/releases/v0.62.11.md) · [完整變更紀錄](CHANGELOG.md) · [免費翻譯與跨專案取用指南](docs/FREE_TRANSLATION_GUIDE.zh-TW.md) · [測試紀錄](docs/TEST_CHECKLIST.md#v06211-關閉-youtube-cc-時停止翻譯2026-12-05)

---

## 專案簡介

「YouTube雙語字幕翻譯」是一個以 Firefox 為主要開發與測試目標的 WebExtension。

它不是單純把 YouTube 畫面上的 CC 逐行送去翻譯，而是盡可能先取得 YouTube timed-text 字幕時間軸，將自動產生字幕重新整理成較自然的句子，再提前翻譯並依影片時間顯示。

目標是讓雙語字幕更適合：

- 看英文 YouTube 影片
- 語言學習
- 比對原文與翻譯
- 快速查單字
- 長影片與高速播放
- YouTube Shorts
- 有原生 CC 的 Twitch Live
- 有原生彈幕的 Niconico 影片

---

## 主要功能

### YouTube 雙語字幕

- 顯示「原文 + 翻譯」雙語字幕
- 可只顯示原文或只顯示翻譯
- 支援一般 YouTube 影片與 Shorts
- 原文與翻譯文字置中
- 字幕卡可整張拖曳
- 可以拖出影片範圍
- 拖曳後可跟著頁面捲動位置移動
- 字幕完全離開 viewport 時自動隱藏，捲回來後恢復
- 雙擊字幕控制點可重設位置
- Shorts 預設將字幕放在較上方，降低遮擋

### YouTube 的兩個字幕開關

日常收起字幕時，按 YouTube 的 **CC** 即可。雙語字幕設定會保留，重新開啟 CC 時會依當前位置恢復字幕。若只關閉旁邊的外掛雙語字幕按鈕，已開啟的 YouTube 原始字幕會重新顯示。

若已取消勾選「只在 YouTube CC 字幕啟用時顯示外掛字幕」，影片一開始沒有開 CC 時，外掛仍可使用讀得到的字幕時間軸。對同一部影片主動將 CC 由開切到關，外掛會暫停到重新開啟 CC。

### Timed Sentence Sync

針對 YouTube 自動產生 CC 常見的「逐字增加」形式：

```text
I
I think
I think this
I think this is
I think this is useful.
```

擴充功能會優先使用 timed-text 與 token 時間資料整理句子，而不是每增加一個單字就重新翻譯。

例如：

```text
I mean,
I kinda get it
because they've been working on
that game for so long.
```

會盡量整理為較完整的語句，再依真實字幕時間軸顯示，降低短片語快速跳動、翻譯追不上影片的情況。

### 自適應字幕預取

有完整字幕時間軸時，YouTube 的各種翻譯來源共用同一套排程。播放中切換來源或跳到另一個位置時，先翻還沒開始的第 5～7 句。第一批備妥後，只回補離開始至少有 1.5 秒實際播放時間的字幕，並繼續向後預取。

| 播放速度 | 預取範圍 |
| --- | ---: |
| 1.0× | 約 90 秒 |
| 1.25× | 約 105 秒 |
| 1.5× | 約 120 秒 |
| 2.0× | 約 150 秒 |
| 2.0× 以上 | 最多約 150 秒 |

預取視窗會依播放速度調整，並使用翻譯快取避免重複請求。只讀得到畫面字幕時，會在字幕出現後逐句翻譯。

---

## 翻譯來源

擴充功能支援多種翻譯來源，可以依需求在 Popup 的「翻譯」頁切換。

### 字幕來源與翻譯方式

YouTube timed-text 用來取得原文字幕與時間軸，譯文則由 Popup 所選的翻譯來源產生。目前版本沒有獨立的「YouTube 原生自動翻譯」Provider。

v0.60.0 重寫了翻譯核心：

- **繁簡中文不再混用**：所有翻譯來源共用一張語言代碼表（`lang-codes.js`），`zh-TW` 一律對應各家的繁體代碼（Microsoft `zh-Hant`、Lingva `zh_HANT`、LibreTranslate `zh-Hant`／`zt`），`zh-CN` 一律對應簡體代碼。
- **畫面字幕優先**：逐句翻譯時，當前字幕可優先排入翻譯來源的佇列。使用時間軸同步播放時，則優先準備後面的字幕。
- **整句翻譯**：手動字幕也會合併成完整句子再翻譯；`Mr.`、`U.S.`、`etc.` 不再被當成句尾；日文／中文自動字幕不再被插入空格。
- **字幕不會在靜音段落殘留**：超過 1.5 秒的空檔後，上一句會在 0.7 秒內消失。
- **同語言不翻譯**：字幕軌語言與目標語言相同時只顯示原文，不送出任何翻譯請求。
- **翻譯快取保存在本機**：背景頁被瀏覽器卸載後，已翻好的句子不必重翻；可在 Popup 一鍵清除。

播放加速仍受到翻譯服務延遲與額度限制影響。

### Gemini API

可以填入自己的 Gemini API Key，並：

- 測試 API Key
- 自動取得目前可用模型
- 選擇「主要模型」
- 選擇「備援模型」
- 主要模型出現 429、過載、5xx、timeout 等錯誤時自動切換備援模型
- 不需要把 API Key 寫進原始碼

Google AI Studio 的完整 `AQ.` 授權型金鑰可直接填入；外掛使用 Gemini 原生端點及 `x-goog-api-key`，不會依前綴自動切換到 Vertex AI。金鑰、模型與額度仍須使用設定頁中的測試確認。

Gemini 批次翻譯使用結構化 ID 配對，降低多句翻譯回傳順序改變造成字幕錯配的機率。

### 其他翻譯來源

依目前版本設定，可使用或保留的 Provider 包含：

- 自動免費翻譯（免金鑰，順序為 Google Dictionary → MyMemory）
- **DeepL API**（自備 Key；免費方案每月 50 萬字元）
- **Microsoft Translator**（Azure，自備 Key 與區域；F0 免費層每月 200 萬字元）
- **本機翻譯 Bergamot**（預設在瀏覽器內翻譯）
- **本機 Qwen 1.5B**（實驗功能，使用 WebGPU）
- Google Dictionary（非官方，免金鑰）
- Google Cloud Translation Basic v2（使用自己的 Google Cloud 專案與 API 金鑰）
- Cloud Translation v3 Proxy
- LibreTranslate
- Lingva
- MyMemory

第三方服務的可用性、速率限制與政策由各服務自行決定。可在 Popup 的「翻譯」查看免費端點狀態和上次檢查時間。

v0.61.0 移除了 Microsoft Edge 免費端點（2026 年 10 月實測回傳 404）。

### 本機翻譯（Bergamot）

Bergamot 在擴充功能的 Web Worker 中執行，預設只在瀏覽器內翻譯字幕。 [Bergamot 專案](https://browser.mt/)

| 項目 | 說明 |
|---|---|
| 引擎 | `@browsermt/bergamot-translator` 0.4.9，未修改，隨擴充功能打包（`vendor/bergamot/`，約 5 MB） |
| 模型 | Firefox Translations 使用的模型，第一次使用時從 Mozilla 下載，每個方向約 50 MB，SHA-256 驗證後存在本機 |
| 中文 | en→zh-Hant（繁體）、en→zh-Hans（簡體）皆有模型 |
| 其他語言 | 沒有直接模型時經英文轉換（例如 ja→en→zh-Hant） |
| 記憶體 | 翻譯時約 300–600 MB |
| 來源語言 | 採用字幕軌或彈幕的語言資訊。缺少標示時，會嘗試在裝置上辨識文字 |
| 雲端備援 | 只有啟用「本機翻譯失敗時改用免費雲端翻譯」，才會在本機翻譯失敗後把文字送往免費翻譯服務 |

在設定的「翻譯」選擇「本機翻譯 Bergamot」。首次使用時允許模型下載。若未出現瀏覽器權限提示，按「允許下載模型」再接受提示。擴充功能依當前字幕與目標語言自動準備模型。

目前的套件與本機模型測試以桌面 Firefox 為準。 [Chrome MV3 歷史範本](archive/chrome-mv3-template/README.md)

---

### 本機 Qwen 1.5B（實驗）

在桌面 Firefox 的「翻譯」設定中，選擇「本機 Qwen 1.5B（實驗）」，按「準備本機模型」並允許下載。請保持設定頁開啟直到模型就緒。模型約 0.88 GB，需使用支援 WebGPU 與 `shader-f16` 的顯示晶片。狀態顯示就緒後，可按「目前翻譯來源測試」確認能取得譯文。模型保留在這個瀏覽器設定檔，也可從同一頁刪除。

Qwen 在擴充功能的 Worker 執行。字幕預取沿用現有佇列與譯文快取，每次最多生成三句。字幕文字和單字譯義只在裝置上推論。模型失敗時會顯示翻譯錯誤。首次下載與載入會等待，實際翻譯速度依裝置、字幕內容及播放速度而異。

可在本機 Qwen 設定勾選「先準備字幕，再開始播放」。有時間碼的 YouTube 錄播會先從目前位置準備約 6 秒播放時間的譯文，播放時持續補上後面的句子。倍速播放時按實際播放時間計算，開播最多等 10 秒，也可按「直接播放」。開播等候逾時，影片會繼續播放，優先翻譯目前影片時間 15 秒後的字幕。已快取的譯文照常顯示。

## 批次翻譯

可以設定每次預取翻譯的句數：

| 每批句數 | 建議 |
| --- | --- |
| 3 句 | 最高穩定 |
| 5 句 | 保守 |
| **8 句** | **推薦** |
| 12 句 | 高效率 |
| 16 句 | Gemini／原生 Batch API 較適合 |

批次設定只影響「翻譯請求」，**不會決定字幕畫面如何切句**。

不同 Provider 會使用不同策略：

- Gemini：結構化 JSON + 固定 ID
- Microsoft / Google Cloud：原生多筆 Batch API
- 沒有正式 Batch API 的免費來源：自動限制每個實際請求的句數，並使用成對 ID frame 驗證
- 大批次解析失敗時，可縮小批次重新嘗試，再視需要退回逐句翻譯

---

## 單字學習

字幕不只是翻譯，也可以作為語言學習介面。

目前包含：

- 點擊英文單字查詢
- Click-only 單字卡，不使用 hover 自動跳出
- 字典解釋
- 單字圖片
- 發音
- 單字收藏／單字本
- 原文與翻譯對照

整張字幕卡可以拖曳，但保留點字行為；只有實際拖曳超過門檻時才會抑制點擊查字。

---

## Niconico 彈幕

在 Popup 的「一般」開啟「Niconico 日文彈幕翻譯」，並在 Niconico 播放器開啟彈幕。可分別選擇日文區與繁中區。日文彈幕依共用的目標語言翻譯，繁中區保留原文。開啟「顯示原文」時，日文原文會以較小字體顯示在譯文下方。

Popup 的「一般」可分別開關 YouTube、Twitch 和 Niconico。右上角的總開關適用於全部網站。翻譯來源與目標語言共用，因此同時播放時會使用同一個翻譯服務的額度或同一個本機模型。

## Twitch Live 支援

除了 YouTube，本專案也包含獨立的 Twitch Live Caption Adapter。

目前 Twitch 功能：

- 僅處理 Twitch **Live**
- 需要直播本身提供原生 Closed Captions
- **不進行語音辨識**
- **不擷取直播音訊**
- TextTrack 優先
- Twitch 字幕 DOM fallback
- 自動嘗試啟用 Twitch CC
- 擴充功能啟用時可隱藏 Twitch 原字幕顯示
- 在 Twitch 原生 CC 旁提供雙語字幕開關
- Popup 也提供 Twitch Live 雙語字幕開關
- Twitch 字幕位置與 YouTube 分開保存

Twitch Live Caption 使用短時間穩定與合併機制，減少即時 CC 逐字更新造成的字幕閃爍。

> 如果 Twitch 直播本身沒有提供原生 CC，目前擴充功能不會啟動語音辨識。

---

## 三個網站的字幕來源

YouTube、Twitch Live 和 Niconico 各自由自己的腳本讀取原文並顯示字幕或彈幕。

```text
YouTube
├─ content.js
├─ content.css
├─ timed-text / transcript
├─ Timed Sentence Sync
└─ Adaptive Prefetch

Twitch Live
├─ twitch-content.js
├─ twitch-content.css
├─ HTML5 TextTrack
└─ Native CC DOM fallback

Niconico
├─ niconico-content.js / niconico-content.css
├─ niconico-page-bridge.js
└─ 日文區與繁中區彈幕

共用
├─ background.js
│  ├─ Translation Providers
│  ├─ Gemini
│  ├─ Cache
│  └─ Batch Translation
├─ i18n.js
├─ Popup
└─ Dictionary / Wordbook
```

Twitch 功能不會直接使用 YouTube 的 timed-text 或 Adaptive Prefetch。

---

## 安裝

### 方法一：Firefox Add-ons

最推薦一般使用者使用官方 Firefox Add-ons 安裝：

**[安裝 YouTube雙語字幕翻譯](https://addons.mozilla.org/zh-TW/firefox/addon/youtube%E9%9B%99%E8%AA%9E%E5%AD%97%E5%B9%95%E7%BF%BB%E8%AD%AF/)**

這份原始碼的版本為 v0.62.13。Firefox Add-ons 顯示該商店目前提供的版本。桌面版 Firefox 的最低版本要求由套件的 manifest 指定，目前為 140。 [Firefox manifest](manifest.json)

### 方法二：Firefox 暫時載入原始碼

開發或測試最新原始碼時：

1. 下載或 Clone 此 Repository。
2. 在 Firefox 開啟：

   ```text
   about:debugging#/runtime/this-firefox
   ```

3. 點擊「載入暫時附加元件」。
4. 選擇專案根目錄中的：

   ```text
   manifest.json
   ```

5. 開啟 YouTube 影片測試。

Firefox 關閉後，暫時載入的擴充功能會被移除。

---

## 專案結構

```text
.
├─ manifest.json
├─ lang-codes.js          # 共用語言代碼表（各翻譯來源的繁簡中文代碼）
├─ bergamot-engine.js     # 本機翻譯：Worker、模型下載與快取、狀態
├─ vendor/bergamot/       # Bergamot WASM 引擎
├─ qwen-engine.js         # Qwen 模型準備、狀態與翻譯
├─ qwen-worker.mjs        # WebGPU 推論
├─ vendor/qwen/           # WebLLM 執行檔、WASM 與來源說明
├─ background.js
├─ content.js
├─ content.css
├─ page-bridge.js
├─ i18n.js
│
├─ twitch-content.js
├─ twitch-content.css
├─ niconico-content.js
├─ niconico-content.css
├─ niconico-page-bridge.js
│
├─ popup/
│  ├─ popup.html
│  ├─ popup.css
│  └─ popup.js
│
├─ icons/
│  ├─ brand-cc-48.png
│  ├─ brand-cc-96.png
│  └─ brand-cc-128.png
│
├─ tests/
│  ├─ translation-regression.cjs   # CI 翻譯回歸測試
│  ├─ niconico-regression.cjs      # CI 彈幕回歸測試
│  └─ live-provider-smoke.cjs      # 手動執行：實際呼叫免費翻譯端點
│
├─ tools/
│  └─ build-xpi.py         # 產生上架用 .xpi
│
├─ README.md
├─ CHANGELOG.md
├─ PRIVACY.md
└─ LICENSE
```

### 開發與打包

```bash
node tests/translation-regression.cjs
node tests/niconico-regression.cjs
```

```bash
python tools/build-xpi.py
```

`build-xpi.py` 將執行檔案及第三方授權說明打包到 `dist/`。`dist/` 和 `.xpi` 由 Git 忽略。測試 XPI 可在 Firefox 暫時載入，公開下載檔可另外附在 GitHub Release。 [Bergamot 來源](vendor/bergamot/README.md) · [Qwen 執行檔來源](vendor/qwen/README.md)

---

## 設定與本機資料

擴充功能可能在 Firefox extension storage 中保存：

- 擴充功能設定
- 介面語言
- 字幕目標語言
- YouTube／Twitch 字幕位置
- 單字本資料
- 翻譯快取
- API Provider 設定
- 使用者自行輸入的 API Key

API Key 不會硬編碼在擴充功能原始碼中。

如果使用 Gemini、Google Cloud、LibreTranslate 或其他需要 Key 的服務，請勿將自己的 Key 放入：

- GitHub Issue
- GitHub Commit
- 公開截圖
- 錄影
- README
- 公開 Release 設定檔

---

## 隱私

本專案不要求建立帳號，也不以廣告追蹤使用者。

依照使用者選擇的翻譯／查字功能，字幕文字、單字或查詢內容可能會傳送到所選的第三方服務。

詳細內容請閱讀：

**[PRIVACY.md](./PRIVACY.md)**

外部服務可能包含 Google、Microsoft、Gemini、LibreTranslate、Lingva、MyMemory、Dictionary API、Wikipedia / Wikimedia 等。

Twitch Live 功能目前只處理 Twitch 已提供的 Closed Captions，不擷取直播音訊，也不自行做語音辨識。

---

## 權限說明

擴充功能需要存取 YouTube、Twitch 與 Niconico 頁面，才能讀取對應的字幕或彈幕，並加入播放器控制。

部分 Host Permission 則用於使用者選擇的翻譯、字典與圖片服務。

實際權限請以 [`manifest.json`](./manifest.json) 為準。

---

## 常見問題

### 為什麼字幕有原文，譯文還沒出現？

播放中切換翻譯來源或跳到新位置時，外掛會先準備後面的字幕，當前句可能先顯示原文。如果 YouTube 未提供完整時間軸，外掛會等畫面出現字幕後組句再翻譯。端點限流、網路延遲和本機模型準備時間也會影響出字速度。

若持續失敗，請檢查目前翻譯來源的錯誤訊息；Gemini 可在設定頁測試金鑰與模型。切換來源後會依新的翻譯設定取得譯文。

### 為什麼 YouTube 的字幕不是照官方 CC 每一小段顯示？

這是刻意設計。

YouTube 自動 CC 常會逐字更新或因版面換行產生很短的 fragment。本擴充功能會盡量使用 timed-text token 與時間資訊重新整理成較完整句子，讓字幕更適合閱讀與翻譯。

### 為什麼 Twitch 沒有字幕？

目前 Twitch 模式只翻譯直播本身已提供的原生 CC。

如果直播沒有 Closed Captions，本擴充功能目前不會使用語音辨識補字幕。

### Gemini API Key 儲存在哪裡？

儲存在 Firefox 的 extension local storage，不會寫入 GitHub 原始碼。

仍建議使用者妥善管理自己的 API Key，並依服務供應商的安全政策設定限制。

### 8、12、16 句會影響畫面字幕切句嗎？

不會。

這些數字只影響翻譯 Batch 大小；字幕分句與時間軸由 Caption / Sentence 層獨立處理。

---

## 已知限制

- 三個網站皆可能調整播放器或字幕資料格式。YouTube 完整字幕資料若暫時無法取得，外掛會改用畫面字幕。
- 免費翻譯端點可能調整速率限制或回傳格式。
- Gemini / Google Cloud 等服務的配額、價格與模型清單由服務供應商決定。
- Twitch 第一階段僅支援 Live 原生 CC，不支援以語音辨識產生字幕。
- Firefox Add-ons 商店版本可能比 GitHub 最新開發版本晚。

---

## 開發原則

這個專案在修改功能時優先遵守：

- Firefox-first
- 穩定性優先
- YouTube、Twitch、Niconico 分別處理各自的字幕或彈幕來源
- 不使用遠端 JavaScript
- 不硬編碼 API Key
- 不要求不必要的網站權限
- 不讓首頁 hover preview 誤啟動字幕 Overlay
- 翻譯失敗不應破壞原文字幕
- 優先利用字幕時間軸，而不是以畫面 DOM 文字猜測句子
- 優先做可回歸驗證的小範圍修改

---

## 版本紀錄

[v0.62.13 更新](CHANGELOG.md#v06213---2026-12-05) · [v0.62.11 更新摘要](docs/releases/v0.62.11.md) · [完整版本紀錄](CHANGELOG.md)

---

## 問題回報

如果遇到字幕不同步、翻譯來源錯誤、YouTube／Twitch 改版等問題，建議在 GitHub Issue 中附上：

```text
Firefox 版本：
擴充功能版本：
作業系統：
影片網址：
影片類型：一般 YouTube / Shorts / Twitch Live
字幕來源：人工 CC / 自動產生 CC
翻譯 Provider：
目標語言：
播放速度：
問題發生步驟：
Console 中 [YT Bilingual Translator] 的錯誤訊息：
```

請先移除：

- API Key
- 個人帳號資訊
- Cookie
- Authorization Token
- 不必要的私人資料

再公開貼出 Log。

---

## License

本專案使用 **MIT License**。

詳見：

**[LICENSE](./LICENSE)**

---

## 免責聲明

本專案為獨立開源專案，並非 YouTube、Google、Gemini、Twitch、Microsoft、Mozilla、Wikipedia、Wikimedia、LibreTranslate 或其他第三方服務的官方產品。

YouTube、Twitch 與各翻譯服務的名稱、商標、API 與服務內容均屬各自權利人所有。

---

<div align="center">

### 喜歡這個專案？

可以從 Firefox Add-ons 安裝並持續關注 GitHub 更新。

**[Firefox Add-ons｜YouTube雙語字幕翻譯](https://addons.mozilla.org/zh-TW/firefox/addon/youtube%E9%9B%99%E8%AA%9E%E5%AD%97%E5%B9%95%E7%BF%BB%E8%AD%AF/)**

</div>
