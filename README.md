![YT Bilingual Translator · YouTube、Twitch Live、Niconico](docs/assets/cover.svg)

<div align="center">

<img src="icons/brand-cc-128.png" width="96" height="96" alt="YT Bilingual Translator">

# YouTube 雙語字幕翻譯器

**原文和譯文上下對照，點一下字幕就能查單字、聽發音、收藏例句。**

[![Firefox Add-ons](https://img.shields.io/badge/Firefox-安裝擴充功能-FF7139?logo=firefoxbrowser&logoColor=white)](https://addons.mozilla.org/zh-TW/firefox/addon/youtube%E9%9B%99%E8%AA%9E%E5%AD%97%E5%B9%95%E7%BF%BB%E8%AD%AF/)
[![原始碼版本](https://img.shields.io/badge/原始碼-v0.76.0-127B65)](CHANGELOG.md)
[![License](https://img.shields.io/badge/License-MIT-38536B)](LICENSE)

[English](docs/languages/README.en.md) · [简体中文](docs/languages/README.zh-CN.md) · [日本語](docs/languages/README.ja.md) · [한국어](docs/languages/README.ko.md) · [Español](docs/languages/README.es.md)

[快速安裝](#安裝) · [雙語字幕](#雙語字幕怎麼看) · [特殊字幕](#特殊字幕實例) · [單字學習](#從字幕學單字) · [翻譯服務](#選擇翻譯服務) · [支援平台](#字幕來源) · [雲端轉錄](#gemini-雲端轉錄) · [Windows AI](#windows-ai-安裝) · [遊戲與歌曲](#ai-字幕-beta) · [致謝](#參考專案與致謝)

</div>

## 雙語字幕怎麼看

**手機字幕精簡模式**　到「字幕」頁選擇一般、迷你雙語（預設）或單行翻譯。手機及窄視窗直向觀看 YouTube 一般影片時，精簡字幕排在影片與標題之間。橫向、網頁全螢幕、Shorts 和嵌入式影片會留在畫面內。單行長譯文可左右滑動，譯文未就緒時可暫看原文。

「整體字級」可設為 50%～125%，「原文相對字級」可設為主字幕的 50%～100%。兩項可以疊加。迷你雙語請同時勾選顯示原文與翻譯。這些設定適用於 Firefox 網頁，尚未在 Android 實機驗證，不適用於 YouTube App。

**首次安裝**會自動開啟設定分頁。先選介面語言，再選字幕翻譯語言，按「開始使用」後會在同一分頁顯示離線圖解指南。想再看一次，請從外掛的「一般 → 快速操作 → 圖解入門指南」開啟。

**播放器的雙語按鈕是灰色？** 點一下查看提示。若總開關已關閉，從瀏覽器工具列打開外掛面板，開啟右上角的總開關，再確認 YouTube 的 CC 已開啟。

先開啟 YouTube 的 **CC**，在齒輪選單挑選自動產生或創作者上傳的字幕。按 CC 旁的雙語按鈕，圖示變綠就完成了。若已是綠色，不必再按。預設翻譯免 API 金鑰，**只需安裝 Firefox 外掛**。

![YouTube 微積分課程實測，英文原文在上，繁體中文譯文在下，可查詢的英文單字帶有虛線](docs/assets/youtube-calculus.png)

<sub>Firefox 外掛 v0.68.0 實測 · YouTube 英文 CC → 繁體中文 · 3Blue1Brown [The essence of calculus · 0:31](https://www.youtube.com/watch?v=WUvTyaaNkzM&t=31s)</sub>

| 功能 | 操作方式 |
| --- | --- |
| **雙語對照** | 在「字幕」同時勾選「顯示原文」和「顯示翻譯」。練聽力時可只留原文，追劇時也能只看譯文。 |
| **同語言只顯示一行** | YouTube 字幕與目標語言相同時，外掛保留手動字幕的原分段，跳過即時翻譯和批次預譯。 |
| **簡繁轉換** | 目標選繁體中文時，簡體字幕會在瀏覽器內轉成繁體。只標示「中文」的字幕也適用，無須 API 金鑰或翻譯模型。 |
| **特殊字幕** | YouTube 手動字幕有特殊位置或動畫時，保留原文特效，標籤與對白分開處理。跨行的同一句話先整句翻譯，再依中文語意分行。譯文跟著原文逐步出現，字色、底色、描邊與光暈也會隨原文變化。空間不足時移到上方或側邊。 |
| **字幕樣式** | 在「字幕 → 字幕外觀」切換黑底白字或白字深褐色細框加柔和陰影。YouTube 與 Twitch 的一般字幕和 AI 字幕共用設定。 |
| **自由拖曳** | 一般字幕可拖曳整張字幕卡，雙擊控制點可重設位置。字級、高度與最大寬度都能調整。 |
| **穩定分段** | 開啟「自動字幕穩定分段」，讓逐字出現的 CC 依時間整理成較完整的句子。 |
| **批次預譯** | 跨語言觀看時，外掛取得字幕時間軸後會分批預譯後續句子。快轉時優先處理新位置附近的內容。 |

<details>
<summary>再看一個實例 · 神經網路課程中的雙語字幕</summary>

![YouTube 神經網路課程實測，英文長句自動換行，繁中譯文在下方](docs/assets/youtube-network.png)

<sub>3Blue1Brown · [But what is a neural network? · 0:15](https://www.youtube.com/watch?v=aircAruvnKk&t=15s)</sub>

</details>

## 從字幕學單字

上面微積分課程的字幕裡有一句 **as broad as calculus**。點一下帶有虛線的英文單字 **broad**，就能在播放器裡查到它在這裡表示「範圍廣泛的」。

![在 YouTube 英文字幕點擊 broad 後，單字卡直接浮現在播放器內](docs/assets/youtube-lookup.png)

<p align="center"><img src="docs/assets/youtube-word-card.png" width="360" alt="broad 單字卡近照，包含音標、詞性、英文定義、繁中解釋、雙語例句、加入單字本與播放發音"></p>

想聽讀音，按 **播放發音**。想留到以後複習，按 **加入單字本**，再到外掛的 **學習** 分頁查看收藏或匯出 JSON。不同單字可取得的釋義、例句和發音會有所不同。

<sub>以上截圖取自 3Blue1Brown 的 YouTube 公開影片，影片著作權歸原作者。字幕使用原生 CC 和外掛的自動免費翻譯。單字卡為實際查詢結果。</sub>

<details>
<summary>查看字幕外觀與單字本設定</summary>

<p align="center">
  <img src="docs/assets/bilingual-subtitle.png" width="408" alt="字幕分頁，可分別勾選原文及翻譯，調整字幕大小、高度和最大寬度">
  <img src="docs/assets/bilingual-learning.png" width="408" alt="學習分頁，單字本中有 horizon、glow 和英文例句">
</p>

<p align="center"><sub>Firefox 外掛面板 · 字幕顯示與外觀設定 / 互動查字與單字本（範例資料）</sub></p>

</details>

## 特殊字幕實例

### 歌詞變色與對話框切換

在 [Eve〈Ghost Avenue〉0:36](https://www.youtube.com/watch?v=PysVvOp0jiU&t=36s)，繁中譯文跟著英文歌詞移進藍色和綠色的對話框。留意「到底是多少」這一句，原文從白字黑底切換成黑字白底時，譯文也同步反轉。

<p align="center">
  <a href="docs/assets/styled-captions/eve-ghost-avenue.gif"><img src="docs/assets/styled-captions/eve-ghost-avenue.gif" width="640" alt="Ghost Avenue 雙語歌詞從畫面上方移入兩個彩色對話框，再跟著原文切換黑白底色"></a>
</p>

<table>
  <tr>
    <th width="33%">動態展示</th>
    <th width="34%">彩色重影</th>
    <th width="33%">金色字幕</th>
  </tr>
  <tr>
    <td align="center"><a href="docs/STYLED_CAPTIONS.md#雙語字幕動態展示"><img width="100%" src="docs/assets/styled-captions/undertale-dialogue.gif" alt="紅色靈魂標籤和對白分開顯示，繁中譯文逐步出現並跟著對話框移動"></a></td>
    <td align="center"><a href="docs/assets/styled-captions/eve-layers.png"><img width="100%" src="docs/assets/styled-captions/eve-layers.png" alt="英文 DESPAIR 帶有彩色重影，綠色和紅色的「絕望」分列左右"></a></td>
    <td align="center"><a href="docs/assets/styled-captions/eve-gold.png"><img width="100%" src="docs/assets/styled-captions/eve-gold.png" alt="淡金色的「某物」位於發光的英文大字上方"></a></td>
  </tr>
  <tr>
    <td valign="top">繁中對白逐步出現，跟著對話框移動。<br><a href="https://www.youtube.com/watch?v=hggX3ujcOBM&t=258s">UNDERTALE · 4:18</a></td>
    <td valign="top">紅、綠兩層「絕望」分列英文左右。<br><a href="https://www.youtube.com/watch?v=8T_1lis5pFo&t=84s">Eve · 1:24</a></td>
    <td valign="top">英文貼近底部時，淡金色譯文移到上方。<br><a href="https://www.youtube.com/watch?v=8T_1lis5pFo&t=93s">Eve · 1:33</a></td>
  </tr>
</table>

[查看完整展示與影片來源 →](docs/STYLED_CAPTIONS.md) · <sub>Firefox 測試版實拍，商店版功能可能不同。</sub>

## 固定 YouTube 原始 CC 語言

在「顯示」勾選「固定 YouTube 原始 CC 語言」並指定語言。預設關閉，開啟時預選英文。雙語字幕和 CC 開啟後，每部影片依序選擇指定語言的人工字幕、自動產生字幕、YouTube 自動翻譯。若無可翻譯字幕則維持現狀。當次手動切換仍會保留，下一部影片重新套用偏好。第二行的翻譯目標可獨立設定。

## YouTube 自動翻譯（實驗性）

在「翻譯方式」選擇「YouTube 自動翻譯」，選定目標語言並開啟一般影片的原始 CC。即使影片只有英文自動字幕，也能嘗試取得繁體中文。外掛會按時間分組，依逐詞時間及標點分配譯文。對照結果可能有空窗、斷句或語意錯位。

一般影片無法取得可用的譯文軌時，開啟免費備援會改用 Google Dictionary 或 MyMemory。關閉備援則保留原文。直播、Shorts、其他平台及一般文字翻譯仍使用免費來源。這個模式不需要 API 金鑰。

## 安裝

**平常看有字幕的影片**　使用 Firefox 140 以上的桌面版，從 [Firefox Add-ons 安裝](https://addons.mozilla.org/zh-TW/firefox/addon/youtube%E9%9B%99%E8%AA%9E%E5%AD%97%E5%B9%95%E7%BF%BB%E8%AD%AF/)。安裝後請依圖解指南開啟 CC 並確認雙語按鈕為綠色。

<details>
<summary>在 Firefox 暫時載入 v0.76.0 原始碼測試版</summary>

商店簽署版可能與這份原始碼不同。請下載並解壓縮整個專案。

1. 在 Firefox 開啟 `about:debugging#/runtime/this-firefox`。
2. 選擇「載入暫時的附加元件」，點選專案根目錄的 [manifest.json](manifest.json)。
3. 重新整理影片分頁。暫時安裝會在 Firefox 重啟後移除，測試時建議使用獨立設定檔。

[v0.69.0 版本說明](docs/releases/v0.69.0.md) · [AI 字幕測試紀錄](docs/VOICE_TEST_0.68.md)

</details>

## 字幕來源

| 平台 | 怎麼看雙語字幕 |
| --- | --- |
| **YouTube** | 開啟 CC，外掛會整理自動字幕的斷句並預先翻譯。只想看原文時，關閉 CC 旁的雙語開關。 |
| **YouTube Shorts** | 讀取現有字幕，預設將雙語字幕放在畫面上方，減少遮擋。 |
| **Twitch Live** | 直播主提供 CC 時，外掛會讀取原生字幕並顯示翻譯。 |
| **Niconico** | 在設定中開啟彈幕翻譯，可分別選取日文區和繁中區。 |

## 選擇翻譯服務

在「一般」選擇字幕目標語言，再到「翻譯」選擇服務。介面語言與字幕語言可分別設定。

| 想做的事 | 建議設定 |
| --- | --- |
| 免金鑰開始使用 | 選「自動免費翻譯」，依序嘗試 Google Dictionary 和 MyMemory。查看[免費翻譯指南](docs/FREE_TRANSLATION_GUIDE.zh-TW.md)。 |
| 字幕留在瀏覽器 | 選 Bergamot 並關閉雲端備援，或在支援 WebGPU 的電腦試用 Qwen 1.5B。首次使用需下載模型。 |
| 使用自己的翻譯服務 | 可設定 Gemini、DeepL、Microsoft Translator、Google Cloud、LibreTranslate 等。[翻譯服務說明](docs/TRANSLATION_PROVIDERS.md) |

[字幕同步、預取與批次設定](docs/USAGE.zh-TW.md) · [常見問題](docs/USAGE.zh-TW.md#常見問題) · [已知限制](docs/USAGE.zh-TW.md#已知限制)

---

使用 Gemini 翻譯時，預設主要模型為 [3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)，備援 ID 為 [3.5 Flash](https://aistudio.google.com/docs/models/gemini-3.5-flash)。Google 已將後者轉送至 3.6 Flash。已有的模型選擇會保留，預設翻譯服務仍免金鑰。

## Netflix 倍速字幕（Beta）

v0.71.0 原始碼測試功能，預設關閉。已在 Firefox 測試影片與模擬字幕軌上驗證，Netflix 會員影片尚待驗證。

1. 在外掛基本設定選擇目標語言，勾選 **Netflix 倍速字幕**，重新整理播放頁。
2. 只想看繁中時，目標選繁體中文即可。需要雙語時，勾選 **顯示第二語言**，選擇本集提供的語言，或選「自動」沿用播放器偏好。外掛優先採用可讀的官方目標語字幕，兩軌各按自身時間軸顯示。
3. 若找不到目標語軌，預設維持原播放器。勾選「沒有官方目標語字幕時才翻譯」會沿用翻譯頁的設定，選免費來源即可使用免費翻譯。若已有目標語軌但檔案讀取失敗，保留原字幕。

例如看英中雙語，將目標設成繁體中文，第二語言選英文，確認設定頁顯示「官方雙語字幕」。主字幕大小依播放器寬度調整，可在 Netflix 區塊調成 80%～140%。上方第二語言預設為主字幕的 50%，可調成 35%～85%，小視窗保留 11 px 下限。播放器右下角的雙行圖示可切換第二語言，紅線代表開啟，與外掛設定同步。中文主字幕會合併句內換行，寬度不足時自動折行，保留以破折號區分的對話。兩軌分開定位，主字幕先結束時保留上方字幕的位置。指定語言缺軌時只顯示主字幕。若顯示「目前由 Netflix 顯示字幕」，代表外掛尚未接管。首次開啟請重新整理播放頁，讓播放器一併請求 WebVTT 文字格式。

超過 1.5 倍速時，短句可利用後方空白延長至約半秒，下一句優先。外掛依影片播放時間逐畫格確認字幕，不改動播放速度或音訊。只處理可讀的文字時間軸，不支援圖片或加密字幕。若影片本身時間碼錯誤或瀏覽器卡頓超過整句長度，仍可能錯位或漏句。

## Gemini 雲端轉錄

影片沒有 CC、只有音樂標記或原字幕聽錯時，可以手動重新辨識。**本機 Windows AI 仍是預設**。雲端模式免安裝 Windows 元件。

1. 在 **AI 字幕** 開啟 YouTube 或 Twitch 按鈕，將語音辨識引擎改成 **Google · Gemini Transcribe**。
2. 貼上 [Google AI Studio 金鑰](https://aistudio.google.com/apikey)，點 **偵測可用模型**，或直接選模型並按 **儲存並選用雲端辨識**。清單只列出相容的分段轉錄模型，無法保證剩餘額度或專案權限。
3. 回到播放器按 **AI**，確認語言與上傳提示。Google 只負責轉錄，文字交給「翻譯」頁指定的服務及備援。若要用 Gemini 翻譯，請另行設定翻譯金鑰。再按 AI 停止。
4. 辨識期間可在 AI 字幕頁查看這次送出的音訊分鐘及估算。切回本機會保留金鑰，也可以選擇清除。

| 分段轉錄 | 每分鐘約 | 10 分鐘約 | 1 小時約 |
|---|---:|---:|---:|
| [Gemini 3.5 Transcribe](https://aistudio.google.com/docs/models/gemini-3.5-transcribe#pricing) | US$0.005 | US$0.05 | US$0.30 |
| [Gemini Transcribe 1](https://aistudio.google.com/docs/models/gemini-transcribe-1#pricing) | US$0.0032 | US$0.032 | US$0.19 |

免費層有配額限制，內容可能用於改善產品。付費按實際輸入及輸出 token 計算，預讀、跳轉與重播可能增加送出量。以上不含翻譯，並非帳單。

#### YouTube 影片如何預讀？

選用 Gemini 3.5 Transcribe 時，能取得 WebM 預讀音訊的影片會先辨識一小段，再合併相鄰音訊，每次最多 20 秒。外掛按 Google 回傳的逐詞時間戳換句，影片跳轉時優先沿用近期快取。無法取得預讀音訊時，仍以播放中的聲音分段辨識。減少請求次數不代表音訊費用等比例降低。

#### 如何選擇 API 配額？

在「AI 字幕」選擇雲端引擎，於 Transcribe API Key 下方找到「YouTube 預讀速度」。查看 [AI Studio 模型配額](https://aistudio.google.com/rate-limit)，選擇金鑰所屬專案，核對轉錄模型的 RPM（每分鐘請求上限）。儲存後，下次啟用辨識時生效。

| 模式 | 適用情境 |
| --- | --- |
| 自動調整（預設） | 不確定配額時選用。從每分鐘 5 次開始，遇到暫時限流降至 2 次，之後每約一分鐘恢復 1 次，最多 5 次。不讀取帳單。 |
| 免費／保守 | 免費專案或希望限制速度，每分鐘最多 5 次。 |
| 付費／加速 | 付費專案且可用配額至少 15 RPM，每分鐘最多 15 次。預付與後付都請先查配額。 |
| 自訂 | 填入 1～120 的整數。其他程式也使用同一專案時，請預留配額。 |

這些數字是外掛的限制，按模型跨分頁共用 60.5 秒的滾動視窗，只控制 YouTube 影片預讀。選擇付費不會升級帳戶，選擇免費也不會免除付費專案的帳單。模型、切段長度、預讀距離與 Live 1 設定均不變。相同用量的單價不變，實際多處理的音訊、重播、重試與翻譯可能增加費用。請以 [AI Studio 帳單](https://aistudio.google.com/billing) 為準。

暫時限流時會顯示等待秒數，預讀最多重試兩次，若辨識出每日配額用完則停止。直播等待時會略過過期音訊，不會暫停影片。

#### 直播想更快看到字幕？

在「AI 字幕」選擇 Gemini 雲端轉錄，填入金鑰，確認已勾選「直播改用 Gemini Transcribe Live 1（Beta）」並儲存。開啟 YouTube 直播或 Twitch，按播放器的 AI 按鈕確認。首次設定雲端直播優先使用 Live 1，已明確關閉者保留原設定。一般影片仍用上方分段模型，取消勾選即可讓直播也回到分段模式。

串流會先顯示辨識中的原文，停頓後更新定稿，再依設定翻譯。新句由下方淡入，同一句修字時維持位置。開啟系統的減少動態效果設定可停用動畫。

[Live 1 費率](https://aistudio.google.com/docs/models/gemini-transcribe-live-1#pricing)另計，付費估算每小時約 US$0.38，包含串流中的靜音，不含翻譯。需有該模型使用權。長時間直播會重連，交界處可能漏字。

### 本機 AI 語意校正（中文 Beta）

在 **AI 字幕** 選擇 **本機 Windows AI（Lite／Lite Boost）** 或 **Google · Gemini Transcribe**，開啟「本機 AI 語意校正」，再按 **準備本機 Qwen 模型**。兩個引擎各自記住開關，預設關閉。本機設定會自動儲存，Gemini 需按下方儲存。下次開始辨識時套用。

- **使用條件**　輸入語言選中文或自動偵測，目標選中文。Qwen 在 Firefox 內執行，需 WebGPU 與 FP16。首次下載約 0.88 GB，與外掛本機翻譯共用，另計於 Windows AI 容量之外。可在「進階」移除共用模型。
- **字幕上下文**　錄播會參考分頁標題、最多六段先前字幕及已預讀的下一段。直播只用標題與前文，不等下一句。跳轉、廣告、切換音軌或停止辨識會重置上下文。無須自訂詞庫。
- **限制**　只對近音或拼寫相近的專名提出替換。鄰近字幕必須有重複證據，Qwen 也必須選中候選詞。可能誤改，或在每次都聽錯時無法還原。模型未就緒、逾時或字幕已顯示時保留原文。啟用會增加 GPU 使用量與延遲。

本機引擎的音訊與校正文字留在裝置。Gemini 仍會收到經你確認的音訊。校正不會增加轉錄請求。

## AI 字幕 Beta

**聽不清實況主，或想看歌曲的原文與翻譯？** 在外掛的 **AI 字幕 → 語音辨識引擎 → 本機 Windows AI** 選擇辨識模式。YouTube 和 Twitch 共用這項設定。已有清楚的 CC 時，直接使用雙語翻譯即可。

| 辨識模式 | 適合內容 | 處理方式 |
| --- | --- | --- |
| 一般對話（預設） | 訪談、教學 | 直接聽原音，無須人聲分離 |
| 遊戲實況 | 實況、遊戲精華 | 交叉辨識原音和分離人聲，參考近期主要語言，過濾異常重複，不用自訂詞庫 |
| 歌曲 | MV、演唱會 | 降低伴奏干擾，略過人聲過弱的片段 |
| 自動判斷 | 混合內容 | 依每段的人聲與原音音量比例選擇處理方式 |

<p align="center"><img src="docs/assets/voice-modes.png" width="362" alt="Firefox 語音辨識引擎下方的遊戲實況模式、人聲分離狀態與安裝連結"></p>

**第一次使用進階模式**

1. 點辨識引擎下方的 [Windows AI 安裝程式](windows/README.md)，執行後選 Lite 或 Lite Boost。已安裝者維持原版本即可。
2. 勾選 **人聲分離**，開始安裝或按 **套用元件變更**。三種進階模式共用一份，額外下載約 92 MB、安裝後約 137 MB，需支援 DirectML 的 GPU。
3. 回到面板按 **重新檢查**，確認已安裝並開啟對應平台的 AI 按鈕。回到影片按 **AI** 開始。變更模式後，停止再開啟即可套用。

遊戲角色的聲音也可能被保留，輕聲歌詞可能被略過。進階模式按段更新，通常比一般對話慢。Gemini 雲端轉錄不使用本機人聲分離。[實測與限制](docs/releases/v0.69.0.md)

## Windows AI 安裝

**選用功能**　影片沒有 CC、字幕只有音樂標記，或原本的字幕不準時，可以改用本機 AI 辨識人聲。AI 模式沿用字幕目標語言，使用自己的語音和翻譯模型。

[![Windows AI](https://img.shields.io/badge/Windows-下載_AI_安裝程式-137A55?logo=windows)](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe)

[播放器操作](#本機-ai-字幕) · [預先緩衝與直播](#預先緩衝與直播) · [切換與移除](#管理-windows-元件) · [模型管理](#模型管理)

<details>
<summary>第一次使用？展開 Windows 安裝步驟、硬體需求與下載容量</summary>

**適用於 Windows x64。** 外掛負責播放器和字幕顯示，另裝的 Windows 元件負責語音辨識和翻譯。只需安裝一次，無須自己安裝 Python 或每次執行 `start.cmd`。

1. **取得安裝程式。** 在 Firefox 工具列點外掛圖示，選 **AI 字幕 → Windows AI 安裝程式**。也可以[從 GitHub main 下載](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe)。使用原始碼壓縮檔時，直接執行同一份資料夾內的 [YTBI-Voice-Setup.exe](windows/YTBI-Voice-Setup.exe)，可[核對 SHA-256](windows/SHA256.txt)。
2. **選擇版本。** 安裝程式會檢查硬體和磁碟空間。接受建議或自行選擇相容版本，按 **開始安裝**。首次安裝需連網下載模型和執行環境。
3. **等候驗證。** 下載進度會顯示在視窗中。安裝程式會用示範音檔測試英文辨識與繁中翻譯。看到安裝成功後即可關閉視窗，回到影片分頁。

| 選擇 | 適合的電腦 | 首次下載 | 安裝後 | 安裝時需預留 |
| --- | --- | ---: | ---: | ---: |
| **Lite** | 使用 CPU，無獨顯也可使用 | 約 1.12 GB | 約 1.22 GB | 2 GiB |
| **Lite Boost** | 使用 NVIDIA GPU 加速翻譯 | 約 1.89 GB | 約 2.61 GB | 4 GiB |

兩版都由 CPU 執行 Cohere Transcribe 2.0 Nano 語音辨識。Lite Boost 以 NVIDIA CUDA 加速 PLaMo 3 Translate 0.8B 翻譯。[硬體門檻、切換與完整移除](windows/README.md)

<p align="center"><img src="docs/assets/windows-setup.png" width="480" alt="Windows AI 安裝程式依硬體預選 Lite Boost"></p>

</details>

## 本機 AI 字幕

**Beta**　語音辨識與斷句仍在測試。若影片有原生 CC，建議優先使用。

1. **顯示按鈕。** 在外掛面板的 **AI 字幕** 分頁，開啟 YouTube 或 Twitch。兩站預設隱藏按鈕，開啟開關不會開始辨識。Twitch 另需啟用 Twitch 雙語功能。
2. **開始辨識。** 在播放中的影片點 **AI**，或從面板按 **使用 AI 語音字幕**。若尚未安裝，依提示下載元件。琥珀色底線表示載入中，綠色表示運作中。
3. **切換字幕。** YouTube 原生 CC 若已開啟，外掛會先關閉它。再點一次 AI 即停止，並還原原本開啟的 CC。若中途自行切換 CC，外掛會尊重你的選擇。

**目標語言選繁體中文時**，辨識為中文的內容只顯示一行繁中，英文、日文等則可對照原文與譯文。混合語言或全漢字的日文短句可能被誤判。純音樂沒有可供辨識的對話。

### YouTube 播放器

| 有 CC | CC 只有音樂標記 | 沒有 CC | AI 已啟動 |
| :---: | :---: | :---: | :---: |
| ![綠色角標的 AI 字幕按鈕](docs/assets/voice-cc.png) | ![淺藍色 AI 圖示提示](docs/assets/voice-music.png) | ![只顯示 AI 入口](docs/assets/voice-no-cc.png) | ![綠色 AI 圖示和底線](docs/assets/voice-active.png) |
| 可手動切換 | 建議改用 AI | 直接點 AI | 再按一次停止 |

<details>
<summary>查看外掛的 AI 字幕設定畫面</summary>

<img src="docs/assets/voice-settings.png" width="350" alt="個別開啟 YouTube 與 Twitch 的 AI 按鈕">

</details>

## 預先緩衝與直播

[三段英文演講對照測試](docs/releases/v0.68.13.md) · 錄播尚未緩衝時，AI 會等較明顯的停頓再翻譯，單段最長 5 秒。直播可選擇辨識語言，預覽會按負載調整，並用虛線標出同一句中修改的地方。詳見[三語直播回測](docs/releases/v0.68.18.md)。

| 播放情境 | 字幕如何出現 |
| --- | --- |
| **YouTube 隨選影片** | 從播放器新收到的 WebM 音訊提前辨識和翻譯，依停頓、標點和長度整理成句，再按影片時間換句。無須等整部影片處理完。 |
| **剛開始或跳轉後** | 已有對應字幕時可直接顯示。尚未收到後續音訊，或格式無法預先解碼時，會先聽完一段再顯示，可能晚幾秒。 |
| **YouTube、Twitch 直播** | 先累積短語，停頓或達到長度上限時再一起顯示原文和譯文。相鄰結果至少間隔約 1.5 秒，減少反覆改字。 |

**v0.68.0 實測結果**　使用 Lite Boost 在獨立 Firefox 設定檔播放三部 YouTube 影片，每部約 5 分 10 秒，均無須手動續播。預備字幕的提前量中位數約 21.5～21.6 秒。這是字幕可用到預定顯示的時間差，實際表現依音軌、網路與硬體而異。[完整測試紀錄](docs/VOICE_TEST_0.68.md)

若音軌中斷，外掛會嘗試重新連接。同一影片發生可恢復的播放錯誤時，會從最近位置重試。短時間內反覆失敗時可按「從中斷處繼續」。受保護或無法擷取的音軌可能無法辨識。

辨識只使用目前影片的聲音，不存取麥克風。音訊片段和預備字幕暫存在記憶體，停止後釋放。[隱私政策](PRIVACY.md)

### 管理 Windows 元件

**日後切換版本**　先停止所有辨識，再執行同一安裝程式，選另一版並確認「切換版本」。已驗證的相同模型會沿用。新版通過實際辨識與翻譯測試後才替換舊環境。從舊 PyTorch 版升級需重新下載不同格式的模型。

[查看安裝、切換版本及字幕實測圖集](windows/README.md#操作圖集)

**停止與移除**　最後一個分頁停止辨識後會釋放模型程序。硬碟上的模型仍會保留，可從「AI 字幕 → 開啟安裝資料夾」查看。[完整移除步驟](windows/README.md#完整移除)

## 模型管理

| 想清除的資料 | 位置與操作 |
| --- | --- |
| 翻譯過的文字 | 「一般 → 快速操作 → 清除翻譯快取」。模型會保留。 |
| Bergamot、Qwen | 「進階 → 模型儲存與移除」可一次清除兩種模型，保留設定與單字本。也能在「翻譯」頁分別刪除。 |
| Windows 語音模型與執行環境 | 停止所有 AI 辨識，重新執行 [Windows 安裝程式](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe)，按「完整移除」並確認。 |

**移除 Firefox 外掛後，Windows 語音環境仍會保留。** Firefox 預設會清除外掛自己的儲存空間。若兩者都要移除，請先完成 [Windows 清理步驟](windows/README.md#完整移除)，再移除外掛。

<details>
<summary>查看模型管理介面</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/removal-dark.png">
  <img src="docs/assets/removal-light.png" width="340" alt="進階頁的模型儲存與移除">
</picture>

</details>

## 參考專案與致謝

感謝以下作者分享設計與實作。外掛「進階」頁也提供主要參考連結。

人聲分離使用 [UVR-MDX-NET Voc FT](https://github.com/TRvlvr/model_repo/releases/tag/all_public_uvr_models) 與 [ONNX Runtime DirectML](https://github.com/microsoft/onnxruntime)。由安裝程式按需下載並核對 SHA-256，模型權重未隨外掛或安裝程式散布。

中文專名比對使用 [pypinyin 0.55.0](https://github.com/mozillazg/python-pinyin) 的單字讀音資料，已附 [MIT 授權](vendor/mandarin/LICENSE.txt)。

### 功能設計參考

**本機語音字幕**的設計參考 [ek0519 的 Transcribe 2.0](https://github.com/ek0519/Transcribe-2.0)。我們沿用語音辨識接續翻譯的流程與模型選擇，在 Firefox 擷取影片音訊，透過 Windows 本機服務執行推論。這部分由本專案自行實作。

早期的字幕讀取、預取、翻譯備援與互動學習設計也參考了下列專案。表中列出各專案值得了解的功能。

| 專案與作者 | 功能 |
| --- | --- |
| [Read Frog · mengxi-ream](https://github.com/mengxi-ream/read-frog) | 網頁翻譯、語言學習與單字卡 |
| [BilingualTube · rxliuli](https://github.com/rxliuli/bilingualtube) | 在 YouTube 對照雙語字幕學習 |
| [YouTube Subtitle Translator · orange2ai](https://github.com/orange2ai/youtube-subtitle-translator) | 即時字幕翻譯與雙語顯示 |
| [multi-subs-yt · garywill](https://github.com/garywill/multi-subs-yt) | 同時顯示多條字幕軌 |
| [youtube-live-translate · wangruofeng](https://github.com/wangruofeng/youtube-live-translate) | 即時翻譯與可拖曳的字幕介面 |
| yt-dual-sub · [reza-nzri 的 GitHub](https://github.com/reza-nzri) | YouTube 雙字幕。原址 `https://github.com/reza-nzri/yt-dual-sub` 於 2026-12-13 查核時無法開啟。 |

### 隨 Firefox 套件提供的元件

| 上游來源 | 本專案使用的檔案與授權紀錄 |
| --- | --- |
| [opencc-js](https://github.com/nk2028/opencc-js) | 1.4.2 用於 YouTube 字幕的本機簡繁轉換。[來源](vendor/opencc/README.md) · [MIT](vendor/opencc/LICENSE) · [字典授權](vendor/opencc/THIRD_PARTY_LICENSES.md) |
| [Bergamot Translator](https://github.com/browsermt/bergamot-translator) | 0.4.9 的 Worker 和 WASM 用於瀏覽器內翻譯。[來源與校驗值](vendor/bergamot/README.md) · [MPL 2.0](vendor/bergamot/LICENSE) |
| [WebLLM](https://github.com/mlc-ai/web-llm) 與 [MLC 預編譯模型程式庫](https://github.com/mlc-ai/binary-mlc-llm-libs) | WebLLM 0.2.73 和 WebGPU WASM 用於 Qwen 推論。[檔案與版本](vendor/qwen/README.md) · [WebLLM 授權](vendor/qwen/LICENSE-WebLLM.txt) |

### 另行下載的模型與執行環境

- **瀏覽器翻譯**使用 [Firefox Translations 模型](vendor/bergamot/README.md)（[Mozilla 的 Bergamot 技術說明](https://github.com/mozilla-firefox/firefox/blob/main/toolkit/components/translations/docs/resources/03_bergamot.md)）或 [Qwen2.5 1.5B](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) 的 [MLC 量化版](https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f16_1-MLC)。
- **本機語音及翻譯**使用 [Cohere Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) 的 [melser ONNX 量化版](https://huggingface.co/melser/cohere-transcribe-2.0-nano-onnx)、[PLaMo 0.8B GGUF](https://huggingface.co/pfnet/plamo-3-translate-0.8b-GGUF)、[ONNX Runtime](https://github.com/microsoft/onnxruntime) 和 [llama.cpp](https://github.com/ggml-org/llama.cpp)。[下載來源與版本雜湊](windows/packages.json)

## 隱私與權限

選用線上翻譯、字典或圖片查詢時，文字可能傳至對應服務。本機 AI 僅在電腦上處理聲音。選用 Gemini 雲端轉錄並確認後，播放器音訊會送至 Google。兩者都不使用麥克風。詳見[隱私政策](PRIVACY.md)和[權限清單](manifest.json)。

## 開發與測試

[遊戲與歌曲測試紀錄](docs/releases/v0.69.0.md) · [更新紀錄](CHANGELOG.md) · [Twitch 修正](CHANGELOG.md#v06214---2026-12-12)

```bash
node tests/translation-regression.cjs
node tests/niconico-regression.cjs
node tests/voice-recovery.cjs
```

```bash
python tools/build-xpi.py
```

`build-xpi.py` 將執行檔案及第三方授權說明打包到 `dist/`。`dist/` 和 `.xpi` 由 Git 忽略。測試 XPI 可在 Firefox 暫時載入，公開下載檔可另外附在 GitHub Release。 [Bergamot 來源](vendor/bergamot/README.md) · [Qwen 執行檔來源](vendor/qwen/README.md)

[架構](docs/ARCHITECTURE.zh-TW.md) · [程式結構](docs/PROJECT_STRUCTURE.zh-TW.md) · [測試清單](docs/TEST_CHECKLIST.md) · [語音測試](voice/README.md#開發驗證) · [貢獻指南](CONTRIBUTING.md)

## 問題回報

請在 [GitHub Issues](https://github.com/ErttyOuO/YT-bilingual-translator/issues) 附上 Firefox、作業系統與外掛版本、網站、字幕來源（人工 CC、自動 CC、AI 或彈幕）、翻譯服務、目標語言、播放速度及重現步驟。若有錯誤訊息，請先移除 API 金鑰、Cookie、驗證權杖和個人資訊。

## 授權

本專案自有程式碼採用 [MIT 授權](LICENSE)。第三方元件與模型各自適用上游條款。上方的設計參考連結只用於標示來源，請以各專案明示的授權為準。

本專案由社群獨立開發，與所列平台、服務商及參考專案沒有官方隸屬關係。
