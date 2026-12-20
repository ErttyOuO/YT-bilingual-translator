# 隱私政策

YT 雙語字幕翻譯器是一個在瀏覽器本機執行的擴充功能，支援 YouTube、Netflix、Twitch Live 原生字幕及 Niconico 彈幕。它不需要建立帳號，不主動追蹤使用者，也不販售資料。

## YouTube 自動翻譯（選用）

選用此模式時，外掛會在 YouTube 同站請求影片的原始及目標語言字幕，瀏覽器可隨請求帶上現有登入狀態。雙語時間軸保留在分頁記憶體。一般影片無法取得可用的翻譯軌且啟用免費備援時，字幕文字會送至 Google Dictionary 或 MyMemory。直播、Shorts 和其他平台在此模式下使用免費翻譯。

## Netflix 倍速字幕（選用）

Netflix 頁面腳本在分頁記憶體中暫存最多四部影片的字幕軌描述與位置。啟用後，外掛會在播放器的字幕格式清單加入 WebVTT，讀取影片時間與字幕語言，使用瀏覽器可讀的字幕軌，或透過頁面向 Netflix 的內容伺服器請求文字字幕。官方雙語字幕無須第三方翻譯。只有另外勾選缺軌翻譯且找不到目標語軌時，才會將近期與預讀的字幕文字交給設定的翻譯服務，可能產生費用。此功能不擷取影音或讀取登入憑證。

## 本機 AI 語意校正（選用）

Windows AI 和 Gemini Transcribe 可分別開啟校正。外掛會在記憶體中使用目前分頁標題及相鄰中文辨識文字，交由 Firefox 內的 Qwen 比對專名。錄播可使用已預讀的下一段，直播只參考先前的內容。校正不會將這些資料傳送給雲端，也不會建立持久詞庫。Qwen 與本機翻譯共用模型，可在進階設定移除。Gemini 的音訊傳送及翻譯服務仍適用下節說明。

## Google Gemini 雲端轉錄（選用）

預設不會將音訊送至 Google。選用雲端引擎並在播放器確認後，外掛將 YouTube 或 Twitch 的播放音訊分段送至 Google Gemini API（含最長 20 秒的預讀片段及可能的限流重試），不使用麥克風。雲端直播優先使用 Live 1，可在設定取消。啟用時，直播改透過加密 WebSocket 持續傳送播放音訊（包含靜音），接收暫時文字及定稿。逐字稿依翻譯設定送至選定的翻譯及備援服務。停止、切換影片或離開頁面會停止送出新音訊，已送出的資料仍適用 [Google 條款](https://ai.google.dev/gemini-api/terms)。免費服務的輸入及輸出可能用於改善產品。請勿傳送敏感內容。

轉錄金鑰與翻譯金鑰分開存於 Firefox 擴充功能本機儲存空間。偵測模型只會向 Google 查詢清單，不會送出音訊。切回本機可保留金鑰，按「清除轉錄金鑰並改回本機」可移除。當次音訊時長估算只在記憶體保留，不查詢帳單。

## YouTube 與 Twitch 直播本機 AI 語音字幕（選用）

YouTube 頁面會在記憶體保留 WebM 音訊格式標頭。啟用 AI 後，若播放器提供可解碼的後續音訊片段，外掛會在記憶體中預先辨識，依播放時間顯示，結束工作階段即捨棄。直播和不支援的格式使用即時分段辨識。

點選 AI 字幕按鈕後，外掛會向本機服務傳送語言設定，連線成功後擷取目前影片的聲音，透過 Firefox 的 `nativeMessaging` 權限與本機程式分段傳送音訊。最後一個分頁結束辨識時自動退出。若未連上專用程式，會嘗試連接手動啟動的舊版本機服務（127.0.0.1:17863）。Lite 與 Lite Boost 的翻譯引擎僅監聽本機隨機連接埠，使用每次啟動產生的存取金鑰。服務在本機辨識與翻譯，不保存音檔或逐字稿。再次點擊、切換影片或離開頁面會停止傳送。這項功能不存取麥克風。外掛的單字查詢等其他功能仍依下列設定運作。

開啟外掛面板會向本機程式查詢安裝狀態，不載入模型或擷取聲音。點選「開啟安裝資料夾」只會開啟固定的本機目錄。安裝程式由 GitHub 提供，啟動時讀取 NVIDIA 裝置、驅動版本與磁碟容量，僅顯示於本機。按下安裝後會向 Python.org、PyPI、GitHub Releases、Hugging Face 下載 Python、套件和模型。外掛不會自動安裝服務或下載語音模型。

## 本機儲存的資料

擴充功能可能會在瀏覽器 extension storage 中保存：

- 擴充功能設定
- 每支影片的字幕位置
- 你加入的單字本資料
- 翻譯快取：已翻譯的字幕或彈幕文字與譯文（最多約 2,500 筆），只存在本機 extension storage，用來避免重複翻譯；可在 Popup「清除翻譯快取」一鍵刪除

### 模型與翻譯快取

Bergamot 的模型檔案使用外掛的 IndexedDB，模型清單保存在 storage.local。Qwen 的 WebLLM 資料使用 IndexedDB，下載完成標記使用 Cache Storage。可從「進階 → 模型儲存與移除」刪除兩種瀏覽器模型。清除翻譯快取只清除譯文。

選用人聲分離時，安裝程式從 PyPI 下載 DirectML 執行環境，從 GitHub 或備援 Hugging Face 下載模型。遊戲與歌曲共用本機模型，分離過程不會上傳音訊。

Windows 的語音模型、專屬執行環境和快取位於 `%LOCALAPPDATA%\YTBI-Voice`。移除 Firefox 外掛時此目錄和目前使用者的 Native Messaging 登錄項目仍會保留。請參閱[完整移除說明](windows/README.md#完整移除)。

## 可能送出的外部請求

依照你啟用的功能，擴充功能可能會把字幕文字或單字送到外部服務，用於翻譯、字典查詢或圖片查詢。

可能使用的服務包含：

- Google Dictionary（免金鑰端點）
- DeepL API，如果你自行設定 DeepL API Key
- Microsoft Translator（Azure），如果你自行設定金鑰
- Google Cloud Translation，如果你自行設定
- Google Gemini API，如果你自行設定 Gemini API Key 與模型
- LibreTranslate，如果你自行設定
- Lingva
- MyMemory
- Free Dictionary API
- Wikipedia / Wikimedia Commons / Wikimedia image endpoints

Popup 的免費端點檢查只會送出固定的英文測試句，並在本機保留檢查結果與時間。

## Niconico 彈幕

Niconico 彈幕翻譯預設關閉。啟用後，擴充功能會向 Niconico 取得所選語言區的公開留言，依原本的播放時間顯示。繁中區原生留言直接顯示。使用雲端翻譯時，需要翻譯的日文留言文字會送給所選翻譯服務。送去翻譯的文字不會附上留言者 ID、帳號資料或播放時間。

## 本機翻譯（Bergamot）

選擇「本機翻譯 Bergamot」時，字幕預設只在你的瀏覽器內翻譯。點選字幕單字時，單字卡提供本機譯義。

擴充功能會向 Mozilla 下載翻譯模型（`firefox.settings.services.mozilla.com` 與 `firefox-settings-attachments.cdn.mozilla.net`）。下載請求不包含字幕內容，只有模型檔案名稱。模型存在擴充功能的 IndexedDB，可在設定頁刪除。

只有在你勾選「本機翻譯失敗時改用免費雲端翻譯」時，翻譯失敗的字幕或單字才會改送到免費翻譯服務。

## 本機翻譯（Qwen 1.5B，實驗）

使用者按「準備本機模型」並授予下載權限後，擴充功能從 Hugging Face 及其模型 CDN 取得固定版本的模型檔案，存入瀏覽器的本機快取。下載請求只包含模型資源路徑。模型可從翻譯設定刪除。

選用本機 Qwen 時，字幕及單字翻譯由瀏覽器使用 WebGPU 完成。單字卡此時只提供本機譯義。Qwen 失敗時會顯示錯誤，擴充功能不會將該請求轉交雲端翻譯。

## 選用權限

DeepL、Microsoft Translator（Azure）與本機模型下載所需的網站權限是選用權限，只有在你選擇該翻譯來源時才會詢問，可隨時在 Firefox 附加元件管理頁撤銷。

## API Key

如果你在設定中輸入 Google Cloud、Gemini 或 LibreTranslate API Key，資料會儲存在你自己的瀏覽器 extension storage 中。Gemini API Key 只會在呼叫 `generativelanguage.googleapis.com` 時用於驗證，並不會寫入擴充功能原始碼或傳送到本專案自建伺服器。請不要把 API Key 放在 GitHub issue、截圖或公開影片中。

Gemini 翻譯啟用時，字幕文字會依使用者選擇的主要／備援 Gemini 模型送至 Google Gemini API。若主要模型因限流、過載、暫時服務錯誤或模型不可用而失敗，且使用者啟用了模型備援，外掛可能把同一段字幕送到使用者指定的備援 Gemini 模型。

## 第三方服務


### Twitch Live Closed Captions

未開啟 AI 辨識時，在 Twitch Live 頁面中，擴充功能只處理 Twitch 本身已提供的 Closed Captions，不擷取直播音訊，也不自行進行語音辨識。為產生雙語字幕，原生 CC 文字會依使用者選擇的翻譯來源送至相同的外部翻譯服務。Twitch 的字幕位置與暫存狀態保存在瀏覽器本機，不會上傳到本專案自建伺服器。
v0.48 新增的 Twitch 播放器開關與字幕來源穩定化只在瀏覽器本機運作，不新增資料種類、外部服務或資料收集。

本專案不是 YouTube、Twitch、Google、Microsoft、Wikipedia、Wikimedia 或 LibreTranslate 的官方產品。外部服務的可用性、限流與隱私政策由各服務自行決定。


## v0.19 補充：可自訂翻譯目標語言

使用者可以在第一次使用導引或 popup「一般」分頁中選擇字幕翻譯目標語言。擴充功能仍只會在需要翻譯時，把目前字幕文字與目標語言設定送到使用者選擇或自動備援的翻譯服務。介面語言、字幕目標語言、單字本與字幕位置設定會儲存在瀏覽器本機 extension storage。
