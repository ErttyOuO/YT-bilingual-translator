# 免費字幕翻譯的實作與跨專案取用指南

免費端點與備援順序更新至 `v0.62.5`。章末保留早期測試紀錄。

擴充功能安裝後預設使用「自動免費」，由使用者裝置上的 Firefox 背景腳本，把字幕送到免 API Key 的第三方翻譯來源。使用者無須申請帳號、輸入金鑰或架設翻譯伺服器。播放時能及早看到譯文，主要靠字幕預取、批次合併和快取來把翻譯工作移到字幕出現之前。另有可選的 Bergamot 本機翻譯，模型準備完成後由裝置執行推論。[背景翻譯流程](../background.js) · [本機引擎](../bergamot-engine.js)

## 1. 裝置安裝後怎麼直接取得譯文

1. **首次安裝即有可用設定。** `background.js` 會把尚未設定的欄位寫入 `storage.local`。預設開啟擴充功能、同時顯示原文和譯文，目標語言為繁體中文 `zh-TW`，翻譯來源為 `auto-free`。即使關掉首次設定畫面，這些預設仍可使用。介面語言與字幕目標語言可各自調整。
2. **頁面腳本取得原始字幕。** YouTube 優先透過 `page-bridge.js` 取得字幕軌，讀取 timedtext JSON3 的時序資料，再依停頓、標點和長度整理成較完整的句子。取得時間軸失敗時，才退回讀取播放器可見字幕。Twitch 則讀取並合併直播原生 CC，字幕到達後再送翻譯。這兩條流程都以平台提供的字幕為輸入。
3. **背景腳本查快取或向翻譯來源取回結果。** 頁面腳本透過 `runtime.sendMessage()` 傳入文字、來源語言與目標語言。背景腳本依 `manifest.json` 宣告的主機權限發出跨來源請求，再把譯文回傳給頁面腳本疊顯。預設雲端來源的主機權限已在 Firefox MV2 manifest 宣告，運作仍取決於使用者授予權限、網路及第三方服務。
4. **已取得的譯文留在裝置。** 頁面可直接讀取顯示快取。背景快取在同一瀏覽器設定檔內可供此擴充功能的不同分頁重用，並把近期結果存入本機 `storage.local`。新裝置會依同一套預設流程取得譯文，各自建立快取。

此 checkout 的 manifest 宣告桌面 Firefox 最低版本為 140，Firefox for Android 最低版本為 142。這些是封包宣告的版本門檻，實際能否安裝仍須確認商店版本與裝置環境。

[Firefox manifest](../manifest.json) · [YouTube 字幕](../content.js) · [Twitch 字幕](../twitch-content.js) · [MDN 背景腳本與跨來源權限](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Background_scripts)

## 2. 免 Key 翻譯來源與備援順序

| 順序 | 來源 | 本專案如何呼叫 | 使用條件 |
| --- | --- | --- | --- |
| 1 | Google Dictionary（`google-dict`） | GET `https://clients5.google.com/translate_a/t`，帶 `client=dict-chrome-ex`、`sl`、`tl`、`q` | 非官方 Google 端點，可用性及限流由服務決定。 |
| 2 | MyMemory（`mymemory`） | GET `https://api.mymemory.translated.net/get`，帶 `q` 和 `langpair=來源語言\|目標語言` | 有公開 API 規格與匿名用量限制。需要明確語言對，擴充功能在收到 `auto` 時會推測來源語言。 |

兩個來源都由使用者端直接呼叫，查詢參數用 `URLSearchParams` 編碼，請求設定 `credentials: 'omit'`。雲端來源會收到待翻譯文字。MyMemory 有時會以 HTTP 200 回傳限額訊息，因此程式還會檢查 JSON 內的 `responseStatus` 與 `translatedText`，避免把警告顯示成字幕或寫入快取。

目前預設清單由 `AUTO_FREE_ORDER` 決定。舊 Google GTX 多輪測試回傳 429，已移除。Popup「翻譯」會顯示固定英譯繁中範例的最近檢查結果，可手動重測。Lingva、LibreTranslate、DeepL 與 Azure 可另外選擇。也可填入自己專案的 Google Cloud Basic v2 金鑰使用官方每月額度。 [Cloud Translation 設定](CLOUD_TRANSLATION_SETUP.md)

[翻譯來源與回應解析](../background.js) · [v0.62.11 更新](releases/v0.62.11.md) · [MyMemory API 規格](https://mymemory.translated.net/doc/spec.php) · [MyMemory 用量限制](https://mymemory.translated.net/doc/usagelimits.php) · [隱私政策](../PRIVACY.md)

## 3. 字幕為什麼能跟上播放

| 做法 | 目前的實作 |
| --- | --- |
| 先斷句再翻譯 | 自動字幕常反覆增補同一句。YouTube 先依 token 時序、停頓和標點合併片段，讓翻譯取得完整語境，減少重複請求。同語言字幕可直接顯示原文，繁簡中文則依實際語碼判斷。 |
| 先翻接下來的句子 | YouTube 有完整字幕時間軸時，先翻還沒開始的第 5～7 句，再回補離出場至少有 1.5 秒實際播放時間的字幕。後續視窗約為 90～150 秒影片時間，依播放速度調整。 |
| 有條件批次 | 預設每批 8 句。免費端點用起訖標記把多句包成一次請求，再驗證回應能否拆回各句。標記損壞時改逐句處理，暫停該來源的標記批次 10 分鐘。 |
| 同一句只做一次 | 快取鍵包含翻譯設定範圍、來源語言、目標語言和正規化文字。同一個 YouTube 播放分頁與字幕排程中的相同待處理請求可以共用結果。不同分頁可共用已完成的譯文快取。背景記憶體最多 3,000 句，近期最多 2,500 句延遲寫入 `storage.local`，背景頁重新啟動時可以讀回。 |
| 畫面字幕優先 | 只有畫面字幕時，當前字幕可用前景排程。完整時間軸模式先準備後面的字幕。各來源有自己的請求間隔、並行上限和逾時。 |
| 關閉 YouTube CC | 取消目前分頁排隊中的字幕翻譯，停止失敗請求的後續重試與備援。重新開啟 CC 後從當下位置恢復預譯。 |
| 失敗時換來源 | 目前字幕對同一來源只試一次，失敗就換下一個。預取遇到可重試錯誤時可多試一次。限流或暫時錯誤會啟動冷卻，另有可用來源時先跳過冷卻中的來源。 |

觀看 Twitch 直播或 YouTube 退回可見字幕時，仍可利用快取、去重與前景排程，但要等平台送出文字後才能翻譯。預取和快取改善的是譯文出現的時間，第一次遇到未預取的文字仍會受網路與來源延遲影響。

[YouTube 預取與字幕顯示](../content.js) · [背景排程、批次與快取](../background.js) · [語言代碼對照](../lang-codes.js)

## 4. 可選的 Bergamot 本機翻譯

- **使用方式**　到設定的「翻譯」選擇「本機翻譯 Bergamot」並允許模型下載。播放字幕時，擴充功能依已知的來源與目標語言準備所需模型。
- **引擎與模型**　擴充功能內附 `@browsermt/bergamot-translator` 0.4.9 的 Worker 與 WASM。模型按需從 Mozilla Remote Settings 的 `translations-models` 集合下載，經 SHA-256 驗證後存入 IndexedDB。找不到直譯模型時，可在兩段模型都存在的情況下經英文中轉。
- **運作條件**　本機引擎需要來源語言。YouTube 優先採用目前字幕軌的語言，Niconico 的日文區直接使用日文。缺少字幕軌語言時，會嘗試在裝置上辨識文字。太短或語言不明的字幕可能無法可靠辨識。首次下載有流量與等待時間，本機推論也會占用裝置的 CPU 與記憶體。模型檔可重用，背景重啟且模型清單快取過期時仍可能需要連線更新清單。
- **字幕資料流**　翻譯推論在使用者裝置內完成。模型下載請求只用來取清單與檔案。只有另外開啟「本機翻譯失敗時改用免費雲端翻譯」，失敗的句子才會交給免 Key 雲端來源。

[本機模型與 Worker 實作](../bergamot-engine.js) · [第三方引擎版本及授權](../vendor/bergamot/README.md) · [Mozilla 的 Bergamot 技術說明](https://github.com/mozilla-firefox/firefox/blob/main/toolkit/components/translations/docs/resources/03_bergamot.md)

## 5. 其他專案要怎麼取用

### 另一個瀏覽器擴充功能

1. 在自己的專案整合 `lang-codes.js` 的語碼映射，以及 `background.js` 中需要的翻譯來源、回應解析、快取和排程。若沿用整份背景腳本，須一起處理它依賴的 WebExtension API 與其他功能。Firefox MV2 的現有載入順序是 `lang-codes.js`、`bergamot-engine.js`、`background.js`。
2. 在自己的 manifest 宣告翻譯來源的主機權限，以及持久快取所需的 `storage`，由背景腳本發送跨來源請求。Chrome／Edge MV3 可參考模板，依實際平台測試。現有 MV3 service worker 模板無法直接啟動 Bergamot 所需的 dedicated Worker。
3. 自己的擴充功能若沿用本專案的背景訊息處理器，可從 content script 呼叫下列介面。這是擴充功能內部訊息，原專案目前只有 `runtime.onMessage` 處理器，沒有供其他網站、App 或擴充功能直接呼叫的公開服務。

```js
const response = await browser.runtime.sendMessage({
  type: 'YTBBI_TRANSLATE_TEXT',
  text: 'Are you coming to the meeting?',
  sourceLang: 'auto',
  targetLang: 'zh-TW',
});

if (!response?.ok) {
  throw new Error(response?.error || '翻譯失敗');
}

const translatedText = response.translatedText;
```

一次送多句可用 `YTBBI_TRANSLATE_BATCH` 傳 `texts`。提前準備未來文字則用 `YTBBI_PREFETCH_TRANSLATIONS`，可一併傳 `contextId` 區分播放情境。批次結果要分別讀取 `results` 與 `errors`，以各項的 `text` 對回輸入，因為文字會去重、各項也可能在不同時間完成。選用 Bergamot 時，單句和預取可帶 `sourceHint`，直接呼叫批次介面則要明確傳入 `sourceLang`。

[實際訊息處理器](../background.js#L2264) · [Chrome MV3 歷史範本](../archive/chrome-mv3-template/README.md) · [MDN runtime.sendMessage](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/runtime/sendMessage)

### 一般網站、桌面 App 或後端

| 專案情境 | 取用方式 |
| --- | --- |
| 一般網站或桌面 App，要在使用者裝置上處理文字 | 採 Bergamot WASM，把引擎放在自己的 Worker，用 IndexedDB 或 App 本機儲存模型。參照 `bergamot-engine.js` 的模型選擇、雜湊驗證和載入流程，將 `runtime.getURL`、權限與儲存操作改接新環境。由呼叫端提供已知來源語言。 |
| 一般網站需要線上翻譯 | 頁面能直接呼叫具備可用 CORS 政策的翻譯 API。也可以用自己的後端呼叫所選服務，讓頁面只存取自家 API；例如採用有公開規格的 MyMemory，依匿名額度設速率上限。後端會有主機與流量成本，且多位使用者的請求會集中到同一服務出口。 |
| 桌面 App 或後端需要免 Key 線上翻譯 | 重用 `translateViaGoogleDict` 與 `translateViaMyMemory` 的參數與回應解析，替換瀏覽器專用的儲存與訊息介面。試作可用相同備援順序。正式服務要以有公開規格、符合用量及使用條件的來源作規劃，並處理限流及來源全部失敗的情況。 |

最小的獨立取用範例可以用 MyMemory 的公開查詢。以下指令可在 Windows PowerShell 執行：

```powershell
curl.exe --get "https://api.mymemory.translated.net/get" --data-urlencode "q=Are you coming to the meeting?" --data-urlencode "langpair=en|zh-TW"
```

回應中的 `responseData.translatedText` 是譯文。接到正式程式時，先檢查 HTTP 狀態，再驗證 `responseStatus` 和警告文字，成功結果才存入快取。

跨專案搬移時，先讓上層只傳文字、來源語言與目標語言，由翻譯模組負責語碼轉換、快取和來源切換。字幕的時間軸預取可以換成新專案看得到的下一批文字，例如下一頁文章或尚未顯示的段落。複用本專案程式碼須依 MIT 保留授權聲明。分發 Bergamot 引擎或模型時，分別檢查引擎的 MPL 2.0 和所選模型的授權條款。

[專案 MIT 授權](../LICENSE) · [Bergamot 授權與來源](../vendor/bergamot/README.md) · [Bergamot WASM 使用範例](https://github.com/browsermt/bergamot-translator/blob/main/wasm/README.md)

## 6. 如何驗證

在專案根目錄執行以下指令。

```powershell
node tests/translation-regression.cjs
node tests/live-provider-smoke.cjs
```

- **本機回歸測試**　2026-11-28 通過 38／38 項。使用模擬時間、合成資料與替代網路回應，驗證前景優先、快取隔離、繁簡語碼、標記損壞退回逐句等行為。
- **真實端點測試**　同日以測試文字從本機 Node.js 執行。Google Free 單句與批次均回傳 429。Google Dictionary 回傳繁中與簡中，且 6 句批次保留標記。MyMemory 回傳繁中與簡中。另測的 Lingva 回傳 403。結果反映當次網路環境，瀏覽器中的擴充功能流程、實機支援與 Bergamot 模型推論未在這次測試中驗證。

[回歸測試](../tests/translation-regression.cjs) · [真實端點測試腳本](../tests/live-provider-smoke.cjs)
