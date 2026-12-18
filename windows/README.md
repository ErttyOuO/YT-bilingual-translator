# Windows AI｜Lite 與 Lite Boost

[下載 YTBI-Voice-Setup.exe](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe) · [核對 SHA-256](SHA256.txt) · [回到外掛](../README.md)

適用 Windows x64 與桌面版 Firefox。一般 CC 翻譯不需要安裝。請使用含「AI 字幕」頁面的外掛版本。下載連結指向 GitHub main，測試尚未上傳的版本時，使用本目錄隨附的 EXE。

**版本對照**　Firefox 外掛 v0.69.0 搭配 Windows AI 安裝程式 v0.69.0。已安裝舊版的使用者可執行新版安裝程式的「套用元件變更」或「檢查與修復」。新版會在 YouTube 錄播已取得相鄰兩段音訊時，嘗試先辨識再合句翻譯。兩句各自完整時，翻成中文可參照相鄰句，並保留各自的時間。舊版本機服務仍可使用原有逐段翻譯，直播會在本機服務空閒時提前顯示暫定字幕。

![選擇版本](../docs/assets/windows-setup.png)

## 怎麼選

| | Lite | Lite Boost |
|---|---|---|
| 語音辨識 | Cohere Nano Q4，CPU | 同左 |
| 翻譯 | PLaMo 0.8B Q4_K_M，CPU | PLaMo 0.8B Q4_K_M，NVIDIA CUDA |
| 首次下載約 | 1.12 GB | 1.89 GB |
| 安裝後約 | 1.22 GB | 2.61 GB |
| 安裝或切換另需 | 2 GiB | 4 GiB |

首次安裝時會透過 nvidia-smi 讀取第一張 NVIDIA GPU。運算能力至少 8.0、顯存至少 2 GiB、驅動主版本至少 570 時推薦 Boost。這是本專案採用的保守門檻。其他裝置或無法讀取資訊時預選 Lite，仍可檢視 Boost 的需求。符合條件也能手動選 Lite。Windows 需有內建 curl.exe。安裝程式內附模型清單與檔案 SHA-256，不依賴系統 Python 或 PyTorch。

## 安裝與使用

1. 執行安裝程式，選擇版本，按「開始安裝」。下載來源為 Python.org、PyPI、GitHub Releases 和 Hugging Face。進度顯示目前檔案的傳輸量，驗證和解壓縮時會顯示進行中。
2. 安裝程式會用內附示範音檔做英語辨識和繁體中文翻譯。Boost 還必須成功啟用 CUDA。通過後才會將 Firefox 主機登錄在目前的 Windows 帳戶。
3. 關閉安裝視窗。在 Firefox 外掛的「AI 字幕」頁開啟 YouTube 或 Twitch。兩個開關預設關閉。Twitch 需同時開啟 Twitch 雙語翻譯，支援直播頻道。
4. 播放影片後點 AI，選擇語音的語言或「自動偵測」，按「確認並開始」。下次會預選上次確認的語言。再點一次會停止，最後一個辨識分頁停止後釋放模型程序。透過「AI 字幕 → 開啟安裝資料夾」查看執行環境。

## 遊戲實況與歌曲共用人聲分離

在外掛 **AI 字幕 → 本機 Windows AI** 下方開啟安裝程式。維持現有版本、勾選「人聲分離」並套用，會沿用現有語音與翻譯模型。需支援 DirectML 的 GPU，安裝時會做實際推論檢查。額外下載約 92 MB，安裝後約 137 MB。更新時需暫存一份引擎，請依視窗提示預留空間。

回到外掛按「重新檢查」，選擇遊戲實況、歌曲或自動判斷，再啟動 AI。若只需一般對話，停止辨識後重新執行安裝程式，取消勾選人聲分離、套用變更即可移除這個元件。舊的獨立測試工具不再需要，舊資料夾由使用者自行管理。

## 切換與修復

先停止所有 AI 分頁及舊手動服務，再次執行同一個 EXE。程式會選取現有版本。選另一版按「切換版本」，或按「檢查與修復」重建目前版本。兩版的語音及翻譯權重相同，通過 SHA-256 驗證的檔案會從原目錄複製，不需重新下載。安裝期間需另外預留上表所列容量。舊 PyTorch 模型格式不同，升級時需重新下載。

安裝在同一磁碟的暫存目錄進行。正常取消或下載、驗證失敗會清理暫存並保留先前安裝。切換成功會移除舊環境。執行階段遇到 CUDA 啟動失敗時會嘗試 CPU，若常發生可改裝 Lite。

## 完整移除

關閉所有 AI 工作後，重開安裝程式 →「完整移除」→ 確認。會移除 `%LOCALAPPDATA%\YTBI-Voice` 內的執行環境、模型與專用檔案，以及目前使用者的 `HKCU\Software\Mozilla\NativeMessagingHosts\com.ytbbi.voice`。若有外來頂層檔案、重新導向連結或不屬於本安裝的登錄設定，程式會拒絕操作。請勿自行放入私人檔案。

解除安裝 Firefox 外掛不會刪除此元件。另行下載的安裝 EXE、瀏覽器設定、單字本、Qwen、Bergamot 及 Windows 或驅動程式管理的共用快取均不在清理範圍。若曾強制結束安裝程式或斷電，請檢查安裝位置旁的 YTBI-Voice.stage-*，勿直接刪除可能含舊版本的 .old 備份。

## 操作圖集

點圖查看原尺寸。安裝畫面取自獨立的 Windows 測試環境。Firefox 在受控頁面播放合成英文音訊，字幕由本機模型即時產生。設定頁使用模擬的偏好設定與實際主機回報的版本。

| 首次點選 AI，模擬連線失敗 | 手動取消切換，保留現有版本 |
|:--|:--|
| ![引導下載](../docs/assets/voice-guide.png) | ![取消切換](../docs/assets/windows-cancel.png) |
| **下載進度** | **用示範音訊驗證引擎** |
| ![檔案下載進度](../docs/assets/windows-download.png) | ![測試辨識和翻譯](../docs/assets/windows-verify.png) |
| **Lite 已安裝** | **從 Lite 改選 Lite Boost** |
| ![CPU 版](../docs/assets/windows-installed-Lite.png) | ![選擇 GPU 版](../docs/assets/windows-switch-Lite.png) |
| **Lite Boost 已安裝** | **從 Lite Boost 切回 Lite** |
| ![CUDA 版](../docs/assets/windows-installed-Boost.png) | ![選擇 CPU 版](../docs/assets/windows-switch-Boost.png) |
| **Firefox 分站開關** | **完整移除後** |
| ![AI 字幕設定](../docs/assets/voice-settings.png) | ![移除結果](../docs/assets/windows-removed.png) |

### 播放器中的辨識結果

![測試音訊的英文辨識和繁體中文翻譯](../docs/assets/voice-player.png)

## 建置與驗證

使用 Windows PowerShell 或 PowerShell 7 執行 `./windows/build.ps1`，輸出在 dist。以 `-QA` 建置的測試程式使用不同的目錄與主機名稱。基本下載項目和雜湊在 [packages.json](packages.json)，選用元件則在 [vocal_setup.py](lite/vocal_setup.py)。模型及第三方引擎的使用依各自授權，包括 [PLaMo Community License](https://huggingface.co/pfnet/plamo-3-translate-0.8b-GGUF/blob/main/LICENSE/en)。安裝程式不包含模型權重，不應將安裝後的資料夾放入外掛或 GitHub。

內附的 demo.wav 是由 Windows Microsoft Zira 合成的英文測試句。參見 [完整測試清單](../docs/TEST_CHECKLIST.md)。
