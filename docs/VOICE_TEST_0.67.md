# Firefox 0.67.0｜YouTube 字幕切換與播放恢復

2026-12-14，在隔離 Firefox 搭配本機 Lite Boost，使用 [Learn Python](https://www.youtube.com/watch?v=rfscVS0vtbw) 測試。未更新日常 Firefox。

## 原生 CC

點擊 AI 後檢查原生 CC。若為開啟狀態，先按下原生開關並等待關閉，確認後才連接本機辨識。停止或啟動失敗時，嘗試還原同一影片的 CC。使用者直接操作 CC 按鈕或 C 快捷鍵時不代為切回。

公開頁面實測初始 aria-pressed=true，辨識期間 6 次取樣均為 false，停止後為 true。播放器上有翻譯文字，且有提前完成的字幕。受控測試另外驗證音樂 CC、HTTP 503、Popup 啟動、離線失敗還原。

## 播放器錯誤

同一支隨選影片播放中失去音軌時，外掛先嘗試重接。若 YouTube 明確顯示播放錯誤且回報 OK，才請原播放器從最近位置重試一次。若再次失敗，可以點「從中斷處繼續」重新開啟該頁面。此步驟可能重新顯示廣告。原分頁的影片 ID 和秒數透過 Firefox 工作階段儲存區傳遞，授權有效 90 秒，讀取後或關閉分頁時清除。

公開頁面實測約 43 秒報錯後自動接回，約 60 秒再次中斷。點選續播後網址帶有 t=60s，AI 自動啟動，測到 92.64 秒仍有新字幕。此測試在加入 CC 切換前進行，CC 另用同一部公開影片驗證。無法保證 YouTube 不再報錯或連續長時間無中斷。

## 回歸

- node tests/voice-recovery.cjs
- python tests/voice-firefox.py --real --popup
- python tests/voice-firefox.py --offline
- node tests/translation-regression.cjs

