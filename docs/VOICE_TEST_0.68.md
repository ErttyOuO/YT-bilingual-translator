# YouTube 連續播放回歸 · Firefox 0.68.0

2026-12-14 · Windows · 已安裝的 Lite Boost · Firefox 獨立暫存設定檔

## 公開影片

每部從片頭開始，先確認原生 CC 開啟，再呼叫與 AI 按鈕相同的切換函式。新版在 AI 啟動後不代按播放、不重整、不跳轉。實測每部正片約 310 秒，廣告時間不計入。三次均未觸發播放器錯誤、手動續播或外掛自動重試。停止 AI 後 CC 都回到開啟。

| 影片 | 正片秒數 | 翻譯更新 | 預備段數 0.67 → 0.68 | 預備字幕已顯示 | 末分鐘新增 / 顯示 | 提前秒數中位數 | CC 關閉取樣數 |
|---|---:|---:|---:|---:|---:|---:|---:|
| [Python 入門](https://www.youtube.com/watch?v=rfscVS0vtbw) | 310.38 | 144 | 54 → 128 | 117 | 30 / 30 | 21.53 | 154 |
| [神經網路](https://www.youtube.com/watch?v=aircAruvnKk) | 310.07 | 147 | 55 → 132 | 124 | 26 / 29 | 21.58 | 154 |
| [CS50 第 0 講](https://www.youtube.com/watch?v=3LPJfIKxwWc) | 310.13 | 100 | 18 → 84 | 73 | 27 / 25 | 21.62 | 154 |

每兩秒取樣。翻譯更新計入即時修訂。提前量取每次預備計數增加時最新一段的預定起點減去辨識完成時的播放位置。預備總數包括測試結束時尚未播放到的段落。末分鐘以第 250 秒前最近一次取樣為基準。這些指標不衡量譯文準確率或字幕逐字同步誤差。

## 中斷與預緩衝為何要分開檢查

- **播放器報錯**。同一部 Python 課程在 Selenium 控制的 Firefox 中，沒有載入本外掛也在正片 45.47 秒後出現 YouTube 播放錯誤，影片時間歸零，先前已緩衝到 60 秒。改用 web-ext 和僅記錄播放狀態的測試副本，通過 100 秒。舊版與新版外掛在 web-ext 下均跨過 5 分鐘。這能排除 AI 是該錯誤的必要條件，無法據此判定 YouTube 伺服器內部原因或個人設定檔的行為。
- **要求手動續播**。舊版在整次 AI 工作階段只重試一次。新版在約 25 秒有效播放進度後恢復一次自動重試機會。只處理同一支可播放的隨選影片。短時間內再次失敗仍保留手動選項，避免無限重載。連續播放測試沒有自然觸發重試，重試分支以模擬播放器驗證。
- **預緩衝停止**。舊版只保留前方 90 秒、最多 36 段音訊。此次觀察到 YouTube 在播放位置前約 120 秒就送達音訊，舊版末分鐘三片各新增 0 段，只剩即時辨識。新版允許前方 360 秒、最多 192 段，待處理 PCM 最多約 18 MiB。仍只在接近播放位置 22 秒內送辨識。影片格式、首次開啟時已送達的資料與網路緩衝量都會影響實際提前量。

## 重現

使用 Windows、Firefox、Python、Node.js、全域 web-ext 和可用的本機 AI 元件。測試工具在暫存副本加入統計，僅透過本機回傳計數與播放器狀態。原始安裝檔不含統計程式。舊版比較輪允許在暫停時嘗試播放，只取其預緩衝數量作比較。

```powershell
python tools/build-xpi.py
python tests/youtube-playback.py rfscVS0vtbw --headless
python tests/youtube-playback.py aircAruvnKk --headless
python tests/youtube-playback.py 3LPJfIKxwWc --headless
node tests/voice-recovery.cjs
python tests/voice-firefox.py --popup
python tests/voice-firefox.py --offline
node tests/translation-regression.cjs
node tests/niconico-regression.cjs
```

額外回歸涵蓋重試後再次失敗、穩定恢復、停格、暫停、跳轉、音樂 CC、字幕 HTTP 503、Popup、離線失敗還原、79 項翻譯測試與 Niconico。公開影片透過程式啟動 AI，按鈕點擊另在本機 Firefox 測試頁驗證。未變更日常 Firefox、重新安裝模型或發布版本。
