# 更新紀錄

## v0.76.0 · Firefox 原始碼測試版

- 新增「固定 YouTube 原始 CC 語言」，預設關閉。依序選擇指定語言的人工字幕、自動產生字幕、YouTube 自動翻譯。
- 原始 CC 和第二行翻譯各自設定。兩行都需要 YouTube 翻譯時，分別使用影片的原始字幕作為來源。

## v0.75.0 · Firefox 原始碼測試版

- 新增選用的 YouTube 自動翻譯。獨立讀取第二條字幕，依時間和標點分組切句。無法取得翻譯軌時可使用免費備援。
- 一般影片開場若沿用舊的自動翻譯，嘗試恢復對應原始 CC，保留後續手動選擇。
- 新增字幕切換、繁中請求、備援與跨影片取消測試。

## v0.74.0 · 2026-12-18（Firefox 原始碼測試版）

- Transcribe 金鑰下新增 YouTube 預讀速度選單，支援自動調整、免費保守、付費加速與自訂 RPM。
- 加入配額與帳單連結，分別顯示影片及直播的估算費用。
- 本機預讀上限不影響 Live 1、翻譯或 Google 帳戶的計費方式。

## v0.73.0 · 本機測試版

- Gemini 3.5 Transcribe 可合併 YouTube 預讀音訊，單次最多 20 秒，依逐詞時間戳顯示字幕。
- 選用雲端時，直播優先使用 Live 1。既有分段偏好仍保留。
- 預讀跨分頁控管請求，暫時限流自動等待，辨識到每日額度耗盡則停止。分段模式可查看送出次數。

## v0.72.0 · 本機測試版

- YouTube 和 Twitch 直播可選 Gemini Transcribe Live 1，先顯示暫時文字，定稿後再翻譯。預設維持分段辨識。
- 新句滑入淡顯，同句更新不重播動畫。Twitch 同語系中文也會依設定轉換繁簡。

## v0.71.0 · 本機測試版

- 新增 YouTube 手機精簡字幕、單行滑讀與兩種字級比例。直向在影片下方顯示，橫向及網頁全螢幕回到播放器內。
- 加入 Firefox 模擬手機、窄視窗、捲動和切換全螢幕的回歸測試。

## v0.70.7 · 2026-12-18（Firefox 原始碼測試版）

- Android 與行動版 YouTube 依播放器寬度調整字幕字級，縮小內距與行距。已測 Firefox 模擬手機直向、橫向及網頁全螢幕，尚待 Android 實機驗證。
- Netflix 倍速字幕 Beta 支援官方雙語軌、第二語言選單與播放器開關，改善短句、換行和字幕跳動。
- AI 字幕 Beta 增加選用的本機中文語意校正。改善遊戲實況辨識及 Twitch 音軌恢復。

## v0.69.0 · 2026-12-18（Firefox 原始碼測試版）

- AI 字幕 Beta 整合遊戲實況、歌曲、自動判斷，取代獨立的 GameLab 下載。一般對話仍是預設。
- Windows AI 可加裝或單獨移除共用人聲分離元件。在辨識引擎下方查看狀態、安裝及重新檢查。
- 可選 Gemini 雲端轉錄，獨立設定金鑰、偵測模型及顯示估算用量。[測試紀錄與限制](docs/releases/v0.69.0.md)

## v0.68.18 · 2026-12-15（Firefox 原始碼測試版）

- 減少 Twitch AI 字幕擷取與畫面更新的負擔。三語直播短測中，Twitch 掉幀率由 7.30% 降到 2.43%，整體 CPU 增加 1.60 個百分點。中文台仍有退步，詳見[完整測試條件與結果](docs/releases/v0.68.18.md)。
- 依處理速度調整預覽，用虛線分別標出同一句的多處修正，降低短暫弱音造成的斷詞風險。
- 先前版本的變更包括 [中文辨識](docs/releases/v0.68.14.md)、[錄播上下文與 Windows AI v0.66.0](docs/releases/v0.68.15.md) 和 [辨識語言選擇](docs/releases/v0.68.17.md)。

## v0.68.13 · 2026-12-15（Firefox 本機測試版）

- AI 錄播字幕尚未緩衝時，減少短暫停頓造成的碎句。連續語音最長多等 0.8 秒，直播與已緩衝的切段方式維持不變。
- [三段 TED 英語演講的辨識、分段和翻譯對照](docs/releases/v0.68.13.md)。模型及 Windows 安裝程式不變。

## v0.68.12 · 2026-12-15（Firefox 本機測試版）

- 安裝後直接開啟離線指南，第一次手動打開面板時再選擇語言。指南以開啟 CC、選擇字幕來源、確認雙語按鈕為主，影片範例改為圖片下的小連結。
- YouTube 和 Twitch 細框樣式加寬字距、行距與深褐色描邊，增加第三層柔影。黑底和 YouTube 特殊字幕保留原有外觀。
- AI 字幕加上 Beta 標示與辨識限制說明。本版未更換語音模型或調整斷句演算法。

## v0.68.11 · 2026-12-15（Firefox 本機測試版）

- YouTube、Twitch 及樣式預覽改用較淡的深褐色細框與暖色陰影。黑底樣式和影片自訂的特殊字幕不變。
- YouTube 缺少字幕軌時限制重複查詢，CC 關閉時減少按鈕與播放器檢查。Twitch 隱藏字幕卡時不再重算位置。
- [實際播放效能測試與限制](docs/releases/v0.68.11.md)

## v0.68.10 · 2026-12-15（原始碼測試版）

- 首次設定完成後開啟六語離線圖解指南，包含字幕樣式預覽、查字、常見問題、作者及參考專案。
- YouTube 只傳送字幕所需的播放器資料，略過不相關的控制項變動，離開影片後停止重複取消預譯。
- Twitch 跳過聊天室更新，合併播放器變動並移除重複輪詢。[Firefox 測試紀錄](docs/releases/v0.68.10.md)

## v0.68.9 · 2026-12-15（原始碼測試版）

- 「字幕 → 字幕外觀 → 字幕樣式」可切換「黑底白字」或「白字細框＋陰影」。預設保留黑底白字。
- YouTube 與 Twitch 共用設定，適用於一般字幕與 AI 字幕。切換時不重啟辨識，YouTube 特殊字幕保留原有特效。

## v0.68.8 · 2026-12-15（原始碼測試版）

- YouTube 隨選影片預先辨識可解碼的音訊，沿用自動 CC 的標點和長度規則合併相鄰片段。每段原文與譯文一起顯示。
- YouTube、Twitch 直播和影片暖機期間停止顯示辨識暫稿。直播保留較短的分段時間，避免短時間內連續覆蓋譯文。
- [測試與限制](docs/releases/v0.68.8.md)

## v0.68.7 · 2026-12-15（原始碼測試版）

- 特殊字幕的譯文跟隨原文切換字色、底色、描邊、光暈與偏移陰影。黑字白底會保留白底。
- 辨識同色字元組成的背景與重疊的彩色文字，減少散字動畫造成的殘句誤譯。
- 同一影片更新網址參數時保留字幕軌，避免反覆載入。

## v0.68.6 · 2026-12-15（原始碼測試版）

- 特殊字幕的局部字色跟隨 YouTube 原文變化。連續的全大寫英文歌詞先組成片語再翻成中文，減少英文殘留與重影。
- 跨行標題合併翻譯，清除多餘的空白行。

## v0.68.5 · 2026-12-15（原始碼測試版）

- 同一區塊中跨行的特殊字幕先整句翻譯，再依中文標點、詞界和語意分行。保留標籤、問答及不同說話者的分隔。

## v0.68.4 · 2026-12-15（原始碼測試版）

- YouTube 特殊字幕分開翻譯標籤與各行對白，保留作者的換行。圖示和箭頭不再重複顯示。
- 依播放器已顯示的原文字詞逐步顯示譯文。原文還沒出現第二行時，譯文也會等待。

## v0.68.3 · 2026-12-15（原始碼測試版）

- 總開關關閉時，點 YouTube 播放器的雙語字幕按鈕會顯示開啟方式，不會更動全站設定。

## v0.68.2 · 2026-12-15（原始碼測試版）

- YouTube 特殊手動字幕沿用播放器原文，譯文跟隨文字區塊的位置、字級、主要顏色及透明度。
- 合併相同位置的描邊與淡入影格，分開處理相隔多行的提示與對白。譯文優先放在下方，空間不足時改放上方或兩側。

## v0.68.1 · 2026-12-15（原始碼測試版）

- YouTube 同語言手動字幕保留原分段，只顯示一行。中文簡繁使用本機 OpenCC 轉換，不呼叫翻譯服務。
- 跨語言手動字幕合併時，沒有句尾標點的片段保留原分段。

## v0.68.0 · 2026-12-14（原始碼測試版）

- YouTube 隨選影片提前辨識並依時間顯示字幕，改善持續緩衝、音軌重接與跳轉後的字幕更新。
- YouTube 啟動 AI 時先關閉原生 CC，停止後還原。穩定播放後再次允許自動重試。
- 直播逐段修訂字幕。中文對中文時只顯示目標字體的一行字幕。
- [版本說明](docs/releases/v0.68.0.md) · [三部影片實測](docs/VOICE_TEST_0.68.md)

## v0.64.0（原始碼測試版）

- Windows AI 圖形安裝程式新增 Lite、Lite Boost、硬體推薦、切換前驗證及完整移除。
- 新增「AI 字幕」分頁，YouTube 與 Twitch 直播可各自顯示按鈕，預設關閉。
- [操作、測試及限制](docs/releases/v0.64.0.md)

## v0.63.0 - 2026-12-13（原始碼測試版）

[功能圖解與驗證範圍](docs/releases/v0.63.0.md)

- 播放器與快速操作共用 AI 字幕圖示，載入與收音狀態分別用琥珀色和綠色底線表示。
- YouTube 一般觀看頁新增手動 AI 字幕來源。無 CC 時改顯示 AI 字幕圖示，已有 CC 時可手動切換。
- 新增 [Windows AI 圖形安裝程式](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe)，提供硬體及空間檢查、下載進度、推論驗證與完整移除。播放器提供首次安裝引導，外掛可直接開啟安裝資料夾。
- Windows 首次安裝後，點 AI 即可啟動本機推論，最後一個分頁停用後自動退出。既有安裝可執行 `voice/enable.cmd` 註冊。
- 新增 Windows 本機服務，使用 Cohere Nano 辨識影片音訊，透過 PLaMo 0.8B 翻譯。切換影片或中斷時回復原本的字幕模式。
- 重新整理 README 與進階頁的參考專案，分列設計來源、隨附元件與另行下載的模型。詳細設定移至[字幕與翻譯使用指南](docs/USAGE.zh-TW.md)。
- CC 只有音樂標記時提示手動切換，在一般頁新增 AI 語音辨識按鈕，並在辨識期間保持背景連線。
- 進階頁可一次清除 Bergamot 與 Qwen，Windows 語音環境另附移除工具。

## v0.62.14 - 2026-12-12

- 修正 Twitch 字幕等待期間切換語言或重新啟用後漏顯字幕的問題，改善窄面板。

## v0.62.13 - 2026-12-05

- YouTube 英文字幕選擇繁體中文時，會辨識句內的日文和西班牙文片段，依該片段的語言補譯。
- 已辨識的品牌名稱、網址和 GFW、API 等大寫縮寫會在翻譯後還原。補譯失敗時保留原片段及已取得的整句譯文。
- 用 Firefox 與真實自動免費來源以 1.5× 播放驗證。 [測試紀錄](docs/TEST_CHECKLIST.md)

## v0.62.12 - 2026-12-05

- YouTube 簡體中文字幕翻成繁中時，同步處理一般英文詞語和片語。常用瀏覽器術語採用繁中譯名，並保留可辨識的品牌名稱、網址與電子郵件地址。
- 支援逐句翻譯與批次預譯。補譯無法完成時，保留已取得的字幕。

## v0.62.11 - 2026-12-05

- YouTube CC 關閉時，停止該分頁的字幕資料讀取與排隊翻譯。已送出的批次失敗時停止重試、模型備援和逐句補送。
- 重開 CC 後依目前進度自動恢復預譯，保留雙語字幕開關。其他播放分頁可繼續翻譯。
- 75 項翻譯回歸、Niconico 專項與 Firefox 封包檢查通過。 [版本說明](docs/releases/v0.62.11.md) · [測試紀錄](docs/TEST_CHECKLIST.md)

## v0.62.10 - 2026-11-30

- 所有 YouTube 翻譯來源共用播放中排程。有完整時間軸時，先翻還沒開始的第 5～7 句，再回補離出場至少有 1.5 秒實際播放時間的字幕。
- 來源切換沿用目前影片的字幕時間軸。Qwen 的可選開播等候保持最多 10 秒，逾時優先翻影片時間 15 秒後的字幕。

## v0.62.8–v0.62.9 - 2026-11-30

- Bergamot 依目前字幕與目標語言自動準備模型，設定頁移除手動選擇模型語言。修正已授權後仍可能無法切回本機翻譯的問題。
- Bergamot 率先採用第 5～7 句的預譯排程。模型載入超過第一批字幕的播放時間時，依當下進度重新排程。

## v0.62.6–v0.62.7 - 2026-11-30

- 在同一個 Firefox 套件提供 YouTube、Twitch Live 與 Niconico 各自的開關。Niconico 可同時顯示日文區譯文和繁中區原文彈幕。
- 修正 Niconico 彈幕暫時失敗後的重試，以及切換影片或目標語言時的過期回覆。背景可並行處理不同語言組的預取。

## v0.62.5 - 2026-11-30

- 移除反覆回傳 HTTP 429 的 Google GTX 端點。自動免費依序使用 Google Dictionary 和 MyMemory。
- Popup 顯示免費端點狀態、上次檢查時間與手動重測按鈕。Google Cloud Basic v2 可另外使用個人專案的 API Key。 [免費翻譯與跨專案取用指南](docs/FREE_TRANSLATION_GUIDE.zh-TW.md)

## v0.62.0–v0.62.4 - 2026-11-29 至 2026-11-30

- 新增實驗性的本機 Qwen2.5 1.5B，以 WebGPU 在桌面 Firefox 推論。設定頁可準備模型、查看狀態與清除快取。
- 新增 Qwen 的可選開播等候、直接播放和逾時後優先翻後方字幕。改善切換英文、日文字幕軌的資料隔離。
- 只顯示原文時停送翻譯工作。修正字幕恢復顯示以及本機模型準備期間誤操作刪除的問題。

## v0.61.0 - 2026-10-12

### 新增翻譯來源
- **DeepL API（自備 Key）**：使用 `/v2/translate` 原生批次；免費方案金鑰（結尾 `:fx`）自動使用 `api-free.deepl.com`。繁體送 `ZH-HANT`、簡體送 `ZH-HANS`。額度用完（HTTP 456）會顯示提示並冷卻。
- **Microsoft Translator（Azure，自備 Key + 區域）**：取代已失效的免費 Edge 端點，使用官方 `api.cognitive.microsofttranslator.com`。
- **本機翻譯 Bergamot**：在擴充功能自己的 Worker 中執行 WebAssembly 翻譯引擎，字幕不會送到任何伺服器。
  - 引擎：`@browsermt/bergamot-translator` 0.4.9 的 worker 檔案，原封不動收在 `vendor/bergamot/`（MPL-2.0）。
  - 模型：Firefox Translations 使用的模型（Mozilla Remote Settings `translations-models`），第一次使用時下載（每個方向約 50 MB），以 SHA-256 驗證後存在擴充功能的 IndexedDB。
  - 已確認有 en→zh-Hant（繁體）與 en→zh-Hans（簡體）模型；其他語言若沒有直接模型，會經英文轉換（例如 ja→en→zh-Hant）。
  - 來源語言取自 YouTube 字幕軌標示，不自動猜測；不知道語言時明確顯示錯誤。
  - 預設**不會**在失敗時改用雲端翻譯；需在設定中勾選「本機翻譯失敗時改用免費雲端翻譯」才會。
  - 設定頁可「準備本機模型」、查看下載／載入狀態、刪除已下載的模型。
  - 中文輸出的半形標點（`嗎?`、`收看,下週見!`）會轉成全形。

### 變更
- 免 Key 模式改為 Google Free → Google Dictionary → MyMemory；移除失效的 Microsoft Edge 免費端點與其權限。原本選 Microsoft Edge 的使用者會自動改用免 Key 模式。
- DeepL、Azure 與模型下載需要的網站權限改為**選用權限**，只在選擇該翻譯來源時詢問；其他使用者更新時不會看到權限提示。
- manifest 宣告 `content_security_policy: script-src 'self' 'wasm-unsafe-eval'`（MDN 建議使用 WebAssembly 的擴充功能明確宣告）。

### 驗證
- 回歸測試 38 項全數通過（新增 DeepL、Azure、免 Key 順序、Bergamot 來源語言與模型挑選）。
- 在 Firefox 157（無頭模式、全新設定檔）實際安裝並經由背景頁執行：模型下載 49.5 MB 並驗證、約 7–10 秒就緒，每句翻譯 0.35–0.7 秒；重新啟動後從快取載入模型約 0.45 秒。

## v0.60.0 - 2026-10-12

翻譯核心重寫版。外觀、拖曳、播放器按鈕與 Popup 沿用，問題集中的翻譯引擎與斷句重新整理。

### 中英翻譯正確性
- 修正繁簡中文混用：新增共用語言代碼表 `lang-codes.js`。Microsoft 先前把簡體目標也送成 `zh-Hant`；Lingva／LibreTranslate 把繁體目標送成簡體 `zh`；MyMemory 一律送 `zh-TW`。現在各來源都依目標語言送出正確的繁體或簡體代碼（LibreTranslate 依版本嘗試 `zh-Hant`／`zt`）。
- 修正 Google Dictionary 端點的譯文尾端被接上偵測語言代碼（例如「…討論它。en」）。
- 修正 MyMemory 額度用盡時，警告文字「MYMEMORY WARNING…」被當成譯文顯示並寫入快取。
- MyMemory 來源語言改依主要文字系統判斷，不再因為句中有一個英文字母就判定為英文。
- Microsoft 改用純文字模式，`<3`、`&` 等字元不再被當成 HTML；token 被拒（401／403）時會重新取得一次。
- 單字卡翻譯固定以英文為來源，避免 die、gift、chef 被誤判成德文或法文；字典、圖片與三段翻譯改為並行，並加上字典逾時。

### 斷句與時間軸
- 手動字幕也會合併成完整句子再翻譯（可在 Popup 關閉「手動字幕合併成完整句子再翻譯」）。
- `Mr.`、`Dr.`、`U.S.`、`etc.` 等縮寫不再被當成句尾。
- 日文、中文自動字幕的 token 不再被插入空格。
- 修正字幕在長時間靜音或配樂時一直殘留到下一句；超過 1.5 秒的空檔後，上一句會在 0.7 秒內消失。
- 字幕軌語言與目標語言相同（例如英文影片、目標英文）時只顯示原文，不送出翻譯請求。

### 排程與效能
- 每個翻譯來源改用優先佇列：最多 1～4 個並行請求、請求間距沿用原設定，畫面上的字幕會插隊到等待中的預取前面。先前同一來源完全串行，當前字幕可能卡在預取批次後面。
- 當前字幕在同一來源不重試，直接換下一個來源；預取最多重試一次，且 403 不再重試。
- 預取最多佔 1 個工作名額，當前字幕另有 3 個名額，不再互搶。
- 免費端點的標記批次失敗時只花 1 個請求，之後該來源 10 分鐘內不再嘗試標記批次，直接改逐句；不再拆半重試、也不會連續嘗試多個來源的批次（先前最壞情況約 30 個請求）。
- 自動免費模式順序改為 Google Free → Microsoft Edge → Google Dictionary → Lingva → LibreTranslate → MyMemory。2026 年 10 月實測 Microsoft 免費授權端點回傳 404；回傳 404 的來源會冷卻 30 分鐘。
- 修正暫時性錯誤判斷誤把含 "generate"、"separate" 的錯誤訊息當成限流。
- 翻譯快取保存在本機 storage（最多 2,500 句），背景頁被卸載後不必重翻；Popup 新增「清除翻譯快取」。
- 切換播放器上的雙語按鈕、字體大小等純顯示設定時，不再重新下載字幕與清空譯文。

### 開發
- 回歸測試由 24 項增為 34 項；測試若卡住未完成會判定失敗，不再無聲通過。
- 新增 `tests/live-provider-smoke.cjs`，可手動對真實免費端點檢查繁簡輸出。
- 新增 `tools/build-xpi.py`，產生 AMO 上架用 `.xpi`（路徑使用 `/`、只含執行檔案）。
- Chrome MV3 範本新增 `background-sw.js`，以 `importScripts` 載入 `lang-codes.js` 與 `background.js`。

## v0.53.0 - 2026-10-05

- 修正翻譯請求排隊時提前逾時，網路 timeout 現在從連線開始計算，並涵蓋回應本文。
- 當前字幕優先於遠處預取；保留預取處理與當前字幕處理的容量，避免預取占滿工作名額。
- 預取所有句子先登記去重；批次失敗轉逐句時，每句完成便立即交回等待者。
- 同一句暫時翻譯失敗後最多重試兩次；預取補回成功譯文時立即更新畫面。
- 跳轉／換片時取消尚未開始且無其他消費者的舊預取，防止空白字幕區間或跳轉後出現舊譯文。
- 快取保留大小寫、標點與數字格式；更換翻譯來源、模型或目標語言後重新取得譯文。
- 高頻字幕／timeupdate 事件改用固定節流，避免事件持續重設等待時間而讓字幕讀取或預取無法開始。
- DOM 字幕備援的最長組句等待由 6 秒降至 2.5 秒，並依播放速度縮短；仍保留標點與穩定文字判斷。
- 加入完整字幕下載 timeout／失敗冷卻，修正同語言不同字幕軌切換時沿用舊資料。
- 保留 Gemini 原生 `x-goog-api-key` 呼叫方式，接受完整 `AQ.` 金鑰；同步 Chrome 範本 Gemini 權限。
- 加入可在 Node 執行的翻譯回歸測試，並接入 CI；真實 YouTube／API 的使用效果仍需實際播放確認。

## v0.29.0

- 將播放器內切換按鈕改為 inline SVG，不再使用圖片檔嵌入播放器控制列。
- 移除圓形玻璃底與狀態點，改成更接近 YouTube 原生控制列的簡潔線條 icon。
- 開啟狀態顯示青綠色；關閉狀態顯示灰白色，避免不同語言使用者依賴文字判斷。

## v0.28.0

- 優化播放器內雙語字幕切換按鈕外觀。
- 將原本較生硬的方形視覺調整為較圓潤的玻璃感圓形按鈕。
- 保留本專案 icon，並以彩色 / 黑白切換狀態呈現。
- 新增小狀態點與較自然的 hover / focus 視覺。

## v0.27.0

- 修正單字卡圖片在 YouTube 頁面可能無法顯示的問題：背景腳本會先抓取縮圖並轉成 data URL，再交給 content script 顯示。
- 新增 `upload.wikimedia.org` 權限，用於 Wikimedia / Wikipedia 圖片縮圖讀取。
- 放寬 Commons SVG 圖片支援，但仍過濾 logo、flag、map、diagram 等低相關圖片。
- 修正影片暫停後字幕仍可能繼續切到後續片段的問題：暫停狀態會凍結字幕推進，只有播放或使用者 seek 後才更新。

## v0.26.0

- 移除硬編碼的 Google API Key。
- 移除內建 Google Web Translate provider 與 `removed Google Web API endpoint` 權限。
- 自動免費翻譯順序調整為 Microsoft Edge Translate → Google Free → Google Dictionary → Lingva → LibreTranslate → MyMemory。
- 若舊版設定仍選到 `google-html`，會自動回退到 `auto-free`。

## v0.25.0

- 將播放器內雙語字幕開關由文字 `雙 / OFF` 改為使用本專案 icon 顯示狀態。
- 開啟時顯示彩色 icon；關閉時顯示黑白／灰階 icon。
- 讓不同語言使用者不需依賴文字即可理解開關狀態。

## 0.24.0 - 2026-06-25

### Fixed
- Reduced YouTube player freezes caused by the v0.23 in-player toggle.
- Removed a mutation feedback loop where the extension repeatedly moved the bilingual toggle button inside YouTube controls.
- Throttled player-toggle reinsertion and limited caption re-reading to actual caption mutations.

### Changed
- The in-player toggle is now inserted only when missing or detached, instead of being repositioned on every YouTube UI mutation.


## 0.23.0 - In-player toggle and native-caption sync

- 在 YouTube 播放器的 CC 字幕按鈕旁新增「雙 / OFF」快速切換鍵。
- 開啟本外掛雙語字幕時會自動隱藏 YouTube 原字幕，避免原版字幕與外掛字幕重疊。
- 關閉本外掛雙語字幕時會恢復 YouTube 原字幕顯示，保留原本的 YouTube CC 使用方式。
- Popup 的「隱藏 YouTube 原字幕」改為跟隨雙語字幕開關的自動行為。
- 既有字幕翻譯、批次預取、翻譯備援、單字卡與單字本功能不變。

## 0.22.0 - GitHub Link Update

- 更新 Popup 進階分類中的本專案 GitHub 連結：`https://github.com/ErttyOuO/YT-bilingual-translator`。
- 更新 `manifest.json` 的 `homepage_url`，讓 Firefox 商店與專案資訊指向正式 GitHub repository。
- 功能邏輯不變，延續 v0.21 的 Popup 動畫、字幕翻譯、單字卡、批次預取與翻譯備援。


## v0.21.0

- 優化 Popup 分類切換體驗，新增淡入、滑動與卡片漸進動畫。
- 分類切換時會依照前進 / 返回方向套用不同滑動方向，讓設定頁切換更自然。
- 保留使用者系統的「減少動態效果」偏好；若啟用 reduced motion，動畫會自動停用。
- 功能邏輯不變，保留 v0.20 的專案連結、參考專案連結、初次導引、可選目標語言與字幕學習功能。


## 0.20.0

- 在 Popup 進階頁新增「專案資訊」區塊。
- 加入本專案 GitHub 與 ErttyOuO 協助製作連結。
- 加入參考與學習的開源專案連結：Read Frog、yt-dual-sub、BilingualTube、YouTube Subtitle Translator、multi-subs-yt、youtube-live-translate。
- 更新 README 內的參考來源與授權說明。


## v0.19.0

- 修正初次使用導引中第 1 步與第 2 步同時顯示的問題。
- 初次使用第 1 步改為中英雙語說明，讓不同語言使用者知道目前正在選擇介面語言。
- 選擇介面語言後會立即切換 Popup 介面語言；按「下一步 / Next」後才進入字幕翻譯目標語言設定。
- 保留 v0.18 的 Popup 分類、可選字幕翻譯目標語言、Transcript-first 引擎、批次預取、翻譯備援、互動單字卡與單字圖片功能。


## 0.19.0

- Reorganized popup settings into clear categories: General, Translation, Subtitles, Learning, and Advanced.
- Added first-run onboarding: choose extension UI language first, then choose subtitle translation target language.
- Added configurable subtitle target language instead of forcing Traditional Chinese.
- Updated subtitle translation, batch prefetch, display cache, and word-card translation flow to respect the selected target language.
- Kept transcript-first engine, no-flicker rendering, draggable subtitles, word images, vocabulary list, failover, and batch prefetch behavior.
- Updated README / architecture / project-structure documentation for future development reference.


## 0.16.0

- Reworked the repository into a GitHub-ready open-source package.
- Rewrote `README.md` in Traditional Chinese as the default entry point.
- Added multilingual README links: English, Japanese, Korean, Spanish, Simplified Chinese.
- Added README images under `docs/assets/`.
- Added architecture and project structure documentation for future development.
- Clarified Firefox-first usage, current feature purpose, technical flow, and extension design.
- Kept v0.15 functionality unchanged.

## 0.15.0

- Prepared a GitHub-friendly open-source release package.
- Added selectable extension UI language.
- Added UI localization for popup settings and in-video word card labels.
- Supported UI languages: Traditional Chinese, English, Japanese, Korean, Spanish, Simplified Chinese.
- Kept subtitle translation target fixed to Traditional Chinese for stability.
- Kept all v0.14 features unchanged: transcript-first subtitles, drag position, word images, batch prefetch, translation failover, word cards, vocabulary export.

## 0.14.0

- Added draggable subtitle position per video.
- Added word image lookup through Wikipedia / Wikimedia Commons.

## 0.13.0

- Improved transcript time-window matching to reduce missing subtitle segments.

## 0.12.0

- Reduced subtitle flicker by syncing display cache and avoiding duplicate renders.
