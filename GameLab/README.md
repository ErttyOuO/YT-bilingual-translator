# GameLab 0.1.0 · 遊戲實況字幕測試版

**Windows x64　／　國語實況　／　本機檔案 → 繁中 SRT**

在實況主的說話聲與遊戲音效混在一起時，同時辨識原音和分離人聲。可以檢查兩路原文，再決定是否採用字幕。這是獨立離線工具，Firefox 的 AI 按鈕和 Windows AI 安裝程式維持原狀。

[下載測試版 ZIP](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/GameLab/GameLab-0.1.0.zip) · [Windows AI](https://github.com/ErttyOuO/YT-bilingual-translator#windows-ai-安裝) · [FFmpeg](https://ffmpeg.org/download.html)

## 第一次使用

1. 在 Windows 安裝本專案的 Lite Boost，確認有可使用 DirectML 的 GPU，以及能在命令列執行的 ffmpeg。已裝好 Lite Boost 的使用者可以沿用。
2. 解壓縮到可寫入的資料夾，執行 **Setup.cmd**。只需下載一次，約 93 MB，解壓後約 141 MB。下載會核對 SHA-256。若失敗，確認網路後再執行。第三方元件另有各自的使用條款。
3. 把有權使用的本機短片拖到 **Start.cmd**，或雙擊選檔。第一次建議先用兩分鐘左右的片段。POE2 可選 Y 啟用範例詞庫，其他遊戲請選 N。
4. 到 **results** 下的時間資料夾取出 **GameLab.srt**。同一層的 **review.json** 可查看原音 mix、分離人聲 vocal、重複警示 repeat、選出的文字 selected、詞庫修改 changes、最終文字 text 及處理時間。

辨識時不需要 API 金鑰。音訊在本機處理，字幕和比對紀錄可能含私人內容。短片整段解碼到記憶體，暫存兩份立體聲 WAV 每分鐘約 21 MB，結束時回收。沒有直播輸入、即時翻譯或常駐服務。移除前先備份需要的 results，關閉工具後移除解壓資料夾即可。原有 Lite Boost、FFmpeg 會保留。

## 如何校正遊戲用語

編輯 **poe2.txt** 後選 Y，或另存 UTF-8 詞庫並用下方 PowerShell 指令指定。每行放一個 2 至 16 字的中文詞，井字開頭為註解。含相同拼音的詞會優先採用詞庫寫法，忽略聲調。這能把「獵手」改成「獵首」，但也可能誤改一般用法，建議每個遊戲各用一份詞庫。

~~~powershell
$python = "$env:LOCALAPPDATA\YTBI-Voice\engine\python\python.exe"
& $python -I -B -X utf8 .\game.py .\clip.mp4 --terms .\my-game.txt
& $python -I -B -X utf8 .\test_game.py
~~~

## 同一段實況，哪裡有改善？

測試片為[一日喵希夫 · POE2](https://www.youtube.com/watch?v=yk-3zbbEE50)，長約 118 秒。在 RTX 4060 Laptop GPU 電腦，以同一份離線音訊重測。原版沿用播放器斷句函式，GameLab 先找人聲停頓，再在相同切點辨識原音及分離人聲。兩路固定以中文為主要語言，比較文字系統、詞庫和異常重複。若同音句尾在片中反覆出現，另一條音軌也有依據，才採用常見語助詞。

| 方式 | 詞庫相關 11 處 | 其他 25 處 | 合計 | 分離＋辨識耗時 |
| --- | ---: | ---: | ---: | ---: |
| Lite Boost 自動 | 2 | 14 | 16 / 36 | 7.85 秒 |
| Lite Boost 指定中文 | 2 | 14 | 16 / 36 | 7.91 秒 |
| 前版分離人聲＋對話切句 | 3 | 16 | 19 / 36 | 16.98 秒 |
| GameLab 關閉詞庫 | 3 | 17 | 20 / 36 | 共用下列兩路結果 |
| **GameLab 開啟 POE2 詞庫** | **9** | **17** | **26 / 36** | **22.54 秒** |

抽查 36 個畫面短語，取畫面時間前後兩秒有交集的字幕拼接，比對完整短語，忽略標點、大小寫和部分數字、你／妳差異。前版時間沿用同機前次測量。新版與原版列出單輪分離和辨識時間，不含初始化和檔案解碼。詞庫開關使用同一輪候選重算。樣本用於調整程式和選擇詞庫，未經跨影片驗證，數字不代表全片字準確率或直播延遲。

- 「獵首」「喵希夫」「蛋姬」「揪團」有改善。「流亡黯道」的字形已校正，但尾數 2 仍漏掉。
- 約 14 秒的短喊觸發重複檢測。沒有可信替代時留白，仍屬漏字。短促的正常重複會保留。
- 「魔血」仍可能被聽成「模型」。音效分離也會保留部分遊戲角色台詞，尚不能只保留實況主。

## 元件與授權

程式沿用本專案 MIT 授權，ZIP 附 LICENSE。第三方權重、執行環境、測試媒體與逐字稿不隨包散布。Setup.cmd 使用 Lite Boost 內附的 Python 3.12，在本工具的 runtime 目錄安裝下列元件，不替換 Windows AI 套件。

- [UVR MDX-NET Voc FT](https://github.com/TRvlvr/model_repo/releases/tag/all_public_uvr_models) · [備援鏡像](https://huggingface.co/aaatmy/uvr-mdx-net-onnx/blob/main/UVR-MDX-NET-Voc_FT.onnx) · [參數](https://github.com/TRvlvr/application_data/blob/main/mdx_model_data/model_data.json)。權重再散布授權尚未確認。
- [ONNX Runtime DirectML 1.24.4](https://pypi.org/project/onnxruntime-directml/1.24.4/) 用獨立程序分離人聲。
- [pypinyin 0.55.0](https://pypi.org/project/pypinyin/0.55.0/) 提供詞庫比對。下載網址和檔案雜湊見 setup.py。
