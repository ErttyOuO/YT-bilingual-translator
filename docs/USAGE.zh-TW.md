# 字幕與翻譯使用指南

[回專案首頁](../README.md) · [Windows 本機 AI 字幕](../windows/README.md) · [隱私政策](../PRIVACY.md)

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

### YouTube 的字幕開關

以下說明適用於原生 CC 模式。在 Windows 桌面版的一般觀看頁，還可以按 AI 字幕按鈕切換至[語音辨識](../windows/README.md)。AI 模式直接使用 PLaMo 翻譯，沿用外掛的目標語言。再次按 AI 可回復原本的字幕模式。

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

使用 CC 字幕時，外掛會依下列方式處理文字。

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
- **DeepL API**（自備金鑰）
- **Microsoft Translator**（Azure，自備金鑰與區域）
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

目前的套件與本機模型測試以桌面 Firefox 為準。 [Chrome MV3 歷史範本](../archive/chrome-mv3-template/README.md)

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
