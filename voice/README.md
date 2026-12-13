# Windows AI 主機與舊版相容性

目前版本請先閱讀 [Lite / Lite Boost 安裝與切換指南](../windows/README.md)。兩版使用 windows/lite 下的主機。此目錄的 PyTorch 服務、設定檔及腳本保留給舊版本維護，請勿在 Lite 或 Lite Boost 安裝目錄執行舊版設定與清理腳本。

## 完整移除

請從 [Windows AI 安裝程式](../windows/README.md#完整移除) 點擊「完整移除」。先停止所有分頁的 AI 辨識。

## 開發驗證

本機 Firefox 測試使用 windows/lite/demo.wav。安裝舊主機的測試參數為 --real，隔離的 GUI 測試主機使用 --liteqa。詳見 [測試清單](../docs/TEST_CHECKLIST.md)。

<details>
<summary>歷史文件 · v0.63.0 PyTorch 版本，僅供舊環境參考</summary>

# YouTube 本機 AI 字幕

在 Windows 桌面版 Firefox 的 YouTube 一般觀看頁，使用 Cohere Transcribe 2.0 Nano 辨識影片聲音，並用 PLaMo 3 Translate 0.8B 產生譯文。兩個模型都用 NVIDIA GPU 執行。預設自動辨識語言，輸出跟隨外掛的目標語言，繁體中文對應 zh-hant。

語音辨識接續翻譯的流程與模型選擇參考 [ek0519 的 Transcribe 2.0](https://github.com/ek0519/Transcribe-2.0)。完整來源請見[參考專案與致謝](../README.md#參考專案與致謝)。

## 使用方式

1. 下載 [YTBI-Voice-Setup.exe](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe) 或從外掛「一般 → 快速操作」取得。原始碼 ZIP 內也可直接執行 `windows/YTBI-Voice-Setup.exe`。安裝程式為繁體中文，Windows x64 需有 .NET Framework 4.8、支援 BF16 的 NVIDIA GPU、570 系列或更新的驅動程式及 15 GiB 可用空間。
2. 按「開始安裝」。安裝程式會在 `%LOCALAPPDATA%\YTBI-Voice` 建立專用 Python 3.12 環境，下載 PyTorch、語音與翻譯模型，驗證檔案並試跑英、日語音翻譯。下載列顯示當前檔案進度，安裝或驗證時會顯示步驟及經過時間。完成後關閉視窗，無須開機常駐。已安裝的舊版環境可直接選「啟用與驗證」。
3. 本機測試版可到 Firefox 的 `about:debugging#/runtime/this-firefox` 選「載入暫時的附加元件」，選擇專案的 manifest.json 或 dist 裡的測試 XPI。重新整理先前開啟的 YouTube 分頁。暫時版本在重啟 Firefox 後失效，測試時建議使用獨立設定檔以隔開同 ID 的正式版。
4. 有 CC 時，原雙語開關旁會多一顆 AI 字幕按鈕。沒有 CC 時，直接點淺藍色 AI 字幕圖示。載入時按鈕下方有琥珀色短線，開始收音後短線轉綠。再次點擊回到先前的字幕狀態，不會改變 YouTube 的 CC 設定。換片後須重新點選。
5. 點 AI 才啟動推論程序。冷啟動可能需數十秒，建議先暫停影片，等提示準備完成後再播放。同一 Firefox 設定檔內的分頁共用模型，關閉最後一個辨識工作就結束程序、釋放記憶體與顯存。磁碟上的模型留供下次使用。

| 首次設定外掛 | YouTube 首次點擊 AI |
| :---: | :---: |
| ![選用的下載入口](../docs/assets/voice-welcome.png) | ![無法連接時的安裝引導](../docs/assets/voice-guide.png) |

### 檢查進度與修復

- 安裝程式會向目前使用者的 `HKCU\Software\Mozilla\NativeMessagingHosts\com.ytbbi.voice` 註冊主機。從外掛「一般 → 快速操作」可以開啟安裝資料夾。若尚未連接，先執行安裝程式並重新開啟外掛面板。
- 取消會保留已完成的內容。重新執行可繼續安裝或完整移除。重新下載未完成的單一檔案時會從頭開始。已完成的模型會先核對 SHA-256。
- 顯示「檢查與修復」時可重新核對模型、執行推論測試並更新 Firefox 連接設定。若無法清理，先檢查資料夾中有無其他檔案及連結。
- 只需要既有 CC 的使用者可以關閉提示。安裝程式沒有數位簽章，下載後可比對 [SHA-256](../windows/SHA256.txt)。[建置方式](../windows/README.md)

## CC 只有音樂標記或發生錯誤

即使 CC 已開啟，仍可點播放器的 **AI 字幕圖示**，或在外掛的「一般 → 快速操作」點「使用 AI 語音字幕」。兩種方式都會自動啟動已註冊的本機程式。當畫面字幕只有 `[Music]`、`[音樂]` 或音符等標記時，AI 字幕按鈕會以淺藍色提示。外掛不會自行開始收音。若影片沒有可辨識的人聲，或是歌聲和伴奏重疊，辨識可能空白或出錯。這項功能不提供歌詞搜尋。

## 舊環境完整移除

| 儲存位置 | 清理方式 |
| --- | --- |
| Firefox 擴充功能儲存空間 | 「進階 → 模型儲存與移除 → 刪除兩種瀏覽器模型」可清除 Bergamot 和 Qwen，保留設定及單字本。只刪一種時可在「翻譯」選取該模型後刪除。重新使用可能下載模型。 |
| Windows 的 `%LOCALAPPDATA%\YTBI-Voice` | 停止辨識及手動服務，開啟 [Windows 安裝程式](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe)，按「完整移除」。核對位置及容量後確認，將清除模型、專用環境、快取和 Firefox 主機登錄項目。 |

如果兩種環境都裝過，建議先移除 Windows 語音環境，再移除 Firefox 外掛。Firefox 在預設設定下會清掉該外掛的儲存空間。停用外掛、清空翻譯快取、卸載顯存中的模型都不等於移除磁碟檔案。Windows 環境獨立於 Firefox，移除外掛時不會自動執行清理工具。下載到其他資料夾的安裝程式本身會保留，可供日後重裝。清理工具不會刪除共用 Python、其他專案的模型、全域 pip 快取或原始碼。

## 範圍與限制

- 只抓取目前影片元素的聲音，不會開啟麥克風、擷取其他視窗或切換到雲端辨識。這個版本未延伸到 Shorts、嵌入播放器、手機、Twitch 或 Niconico。
- 在短暫停頓或最長約 5 秒時送出一段音訊，再加上模型運算時間。連續人聲可能在單字中間斷開，推論過慢時會捨棄積壓片段。短句自動辨識可能錯判語言。受保護、跨來源或靜音的媒體可能無法擷取。若顯示未偵測到聲音，請確認影片正在播放且確實有人聲。
- 載入模型或變更語言時可能需要重新啟用。可用的語言以兩個模型的支援清單為準。來源語言不在 Nano 支援範圍時採自動辨識，無法保證支援該語言。目標語言不支援時會提示。
- 自動啟動使用 Firefox 的 `nativeMessaging` 權限，只允許本外掛 ID 使用此主機，透過標準輸入與輸出傳送資料，不開網路連接埠。若主機未回應，會嘗試連接舊版手動服務 `start.cmd`，其 WebSocket 僅限 `127.0.0.1:17863`，無法驗證個別外掛 ID。手動服務最後一頁停止約 30 秒後卸載模型，視窗仍要自行關閉。
- 外掛和模型分開安裝。請查閱 [Cohere Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) 與 [PLaMo 3 Translate](https://huggingface.co/pfnet/plamo-3-translate-0.8b) 的授權和使用條件。PLaMo 會執行指定模型版本所附的 Python 程式。執行時以離線模式讀取本機模型。

## 開發驗證

先跑 `python tools/build-xpi.py`。系統 Python 需另有 Selenium、geckodriver、websockets 及 Firefox。服務關閉時執行 `python tests/voice-firefox.py` 驗證收音及模擬回傳，加入 `--offline` 驗證服務未啟動，或用 `--popup` 測試快捷按鈕。註冊後使用 `--real --popup --multi` 驗證完整模型、多分頁及釋放流程（另需 psutil，測試時請關閉其他 AI 辨識工作）。測試會暫時調整測試 XPI 的網址範圍以載入本機播放器，原始 XPI 不受影響。

</details>
