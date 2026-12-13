![YT Bilingual Translator · YouTube、Twitch Live、Niconico](docs/assets/cover.svg)

<div align="center">

# YouTube 雙語字幕翻譯器

**看影片、對照雙語字幕，點一下把生字收進單字本。**

[![Firefox Add-ons](https://img.shields.io/badge/Firefox-安裝擴充功能-FF7139?logo=firefoxbrowser&logoColor=white)](https://addons.mozilla.org/zh-TW/firefox/addon/youtube%E9%9B%99%E8%AA%9E%E5%AD%97%E5%B9%95%E7%BF%BB%E8%AD%AF/)
[![Windows AI](https://img.shields.io/badge/Windows-下載_AI_安裝程式-137A55?logo=windows)](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe)
[![原始碼版本](https://img.shields.io/badge/原始碼-v0.64.0-127B65)](docs/releases/v0.64.0.md)
[![License](https://img.shields.io/badge/License-MIT-38536B)](LICENSE)

[English](docs/languages/README.en.md) · [简体中文](docs/languages/README.zh-CN.md) · [日本語](docs/languages/README.ja.md) · [한국어](docs/languages/README.ko.md) · [Español](docs/languages/README.es.md)

[快速安裝](#安裝) · [字幕來源](#字幕來源) · [本機 AI 字幕](#本機-ai-字幕) · [模型管理](#模型管理) · [參考專案與致謝](#參考專案與致謝)

</div>

> **v0.64.0 測試版**　YouTube 與 Twitch 直播可選用本機 AI 語音字幕。兩站的 AI 按鈕預設隱藏，從外掛「AI 字幕」個別開啟。[本版測試與限制](docs/releases/v0.64.0.md)

## 安裝

**平常看有字幕的影片**　使用 Firefox 140 以上的桌面版，從 [Firefox Add-ons 安裝](https://addons.mozilla.org/zh-TW/firefox/addon/youtube%E9%9B%99%E8%AA%9E%E5%AD%97%E5%B9%95%E7%BF%BB%E8%AD%AF/)。首次開啟時，分別選擇介面語言與字幕目標語言。到 YouTube 播放影片，打開 **CC** 就能使用預設的免金鑰翻譯。

**想試用這份原始碼**　商店版和 GitHub 版的功能可能不同。要測試這一版，請下載並解壓縮整個專案。

1. 在 Firefox 開啟 `about:debugging#/runtime/this-firefox`。
2. 選擇「載入暫時的附加元件」，點選專案根目錄的 [manifest.json](manifest.json)。
3. 重新整理影片分頁。暫時安裝會在 Firefox 重啟後移除，測試時建議使用獨立設定檔。

## 字幕來源

| 平台 | 怎麼看雙語字幕 |
| --- | --- |
| **YouTube** | 開啟 CC，外掛會整理自動字幕的斷句並預先翻譯。只想看原文時，關閉 CC 旁的雙語開關。 |
| **YouTube Shorts** | 讀取現有字幕，預設將雙語字幕放在畫面上方，減少遮擋。 |
| **Twitch Live** | 直播主提供 CC 時，外掛會讀取原生字幕並顯示翻譯。 |
| **Niconico** | 在設定中開啟彈幕翻譯，可分別選取日文區和繁中區。 |

## 本機 AI 字幕

**一般 CC 翻譯只需安裝 Firefox 外掛。** 若沒有 CC、只有音樂標記、語言偵測失敗或想重新辨識，Windows x64 使用者可加裝 AI 元件。兩版都在本機執行，無需另裝 Python。

| 選擇 | 適合的電腦 | 首次下載 | 安裝後 | 另需可用空間 |
| --- | --- | ---: | ---: | ---: |
| **Lite** | 使用 CPU，無獨顯也可使用 | 約 1.12 GB | 約 1.22 GB | 2 GiB |
| **Lite Boost** | 使用 NVIDIA GPU 加速翻譯 | 約 1.89 GB | 約 2.61 GB | 4 GiB |

安裝程式會根據裝置推薦版本。符合 Boost 條件時也可手動選 Lite。[硬體門檻、切換與完整移除](windows/README.md)

### YouTube 播放器

| 有 CC | CC 只有音樂標記 | 沒有 CC | AI 已啟動 |
| :---: | :---: | :---: | :---: |
| ![綠色角標的 AI 字幕按鈕](docs/assets/voice-cc.png) | ![淺藍色 AI 圖示提示](docs/assets/voice-music.png) | ![只顯示 AI 入口](docs/assets/voice-no-cc.png) | ![綠色 AI 圖示和底線](docs/assets/voice-active.png) |
| 可手動切換 | 建議改用 AI | 直接點 AI | 再按一次停止 |

### 第一次使用

1. [下載 Windows AI 安裝程式](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe)，執行後選擇版本，按「開始安裝」。[核對 SHA-256](windows/SHA256.txt)
2. 開啟外掛 **AI 字幕** 頁，勾選 YouTube 或 Twitch。Twitch 直播需同時啟用 Twitch 雙語功能。只開啟開關不會收音。
3. 點播放器的 **AI** 開始辨識，或在外掛的 AI 字幕頁啟動。載入中顯示琥珀色底線，運作中為綠色。再按一次停止。

<p align="center"><img src="docs/assets/windows-setup.png" width="480" alt="Windows AI 安裝程式，依硬體預選 Lite Boost"><br><img src="docs/assets/voice-settings.png" width="350" alt="AI 字幕頁可分別顯示 YouTube 和 Twitch 的 AI 按鈕"></p>

**日後切換版本**　先停止所有辨識，再執行同一安裝程式，選另一版並確認「切換版本」。已驗證的相同模型會沿用。新版通過實際辨識與翻譯測試後才替換舊環境。從舊 PyTorch 版升級需重新下載不同格式的模型。

[查看安裝、切換版本及字幕實測圖集](windows/README.md#操作圖集)

**停止與移除**　最後一個分頁停止辨識後會釋放模型程序。硬碟上的模型仍會保留，可從「AI 字幕 → 開啟安裝資料夾」查看。[完整移除步驟](windows/README.md#完整移除)

Cohere Transcribe 2.0 Nano 將影片中的人聲辨識為文字，PLaMo 3 Translate 0.8B 再翻成目標語言。每段音訊最長約 5 秒，顯示時間還要加上推論耗時。純音樂沒有可供轉錄的對話，混音、歌聲或受保護的影片也可能影響結果。

## 翻譯與查字

已有文字字幕時，在外掛的「翻譯」頁選擇服務。AI 語音模式使用自己的辨識與翻譯模型，只共用目標語言設定。

| 想做的事 | 建議設定 |
| --- | --- |
| 免金鑰開始使用 | 選「自動免費翻譯」，依序嘗試 Google Dictionary 和 MyMemory。查看[免費翻譯指南](docs/FREE_TRANSLATION_GUIDE.zh-TW.md)。 |
| 字幕留在瀏覽器 | 選 Bergamot 並關閉雲端備援，或在支援 WebGPU 的電腦試用 Qwen 1.5B。首次使用需下載模型。 |
| 使用自己的翻譯服務 | 可設定 Gemini、DeepL、Microsoft Translator、Google Cloud、LibreTranslate 等。[翻譯服務說明](docs/TRANSLATION_PROVIDERS.md) |
| 邊看邊學 | 拖曳字幕調整位置，點選原文單字查字典、聽發音或加入單字本。 |

[字幕同步、預取與批次設定](docs/USAGE.zh-TW.md) · [常見問題](docs/USAGE.zh-TW.md#常見問題) · [已知限制](docs/USAGE.zh-TW.md#已知限制)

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
| [Bergamot Translator](https://github.com/browsermt/bergamot-translator) | 0.4.9 的 Worker 和 WASM 用於瀏覽器內翻譯。[來源與校驗值](vendor/bergamot/README.md) · [MPL 2.0](vendor/bergamot/LICENSE) |
| [WebLLM](https://github.com/mlc-ai/web-llm) 與 [MLC 預編譯模型程式庫](https://github.com/mlc-ai/binary-mlc-llm-libs) | WebLLM 0.2.73 和 WebGPU WASM 用於 Qwen 推論。[檔案與版本](vendor/qwen/README.md) · [WebLLM 授權](vendor/qwen/LICENSE-WebLLM.txt) |

### 另行下載的模型與執行環境

- **瀏覽器翻譯**使用 [Firefox Translations 模型](vendor/bergamot/README.md)（[Mozilla 的 Bergamot 技術說明](https://github.com/mozilla-firefox/firefox/blob/main/toolkit/components/translations/docs/resources/03_bergamot.md)）或 [Qwen2.5 1.5B](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) 的 [MLC 量化版](https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f16_1-MLC)。
- **本機語音及翻譯**使用 [Cohere Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) 的 [melser ONNX 量化版](https://huggingface.co/melser/cohere-transcribe-2.0-nano-onnx)、[PLaMo 0.8B GGUF](https://huggingface.co/pfnet/plamo-3-translate-0.8b-GGUF)、[ONNX Runtime](https://github.com/microsoft/onnxruntime) 和 [llama.cpp](https://github.com/ggml-org/llama.cpp)。[下載來源與版本雜湊](windows/packages.json)

## 隱私與權限

選用線上翻譯、字典或圖片查詢時，文字可能傳至對應服務。AI 語音模式只將音訊送至這台電腦的本機服務，不使用麥克風，也不保存錄音或逐字稿。詳見[隱私政策](PRIVACY.md)和[權限清單](manifest.json)。

## 開發與測試

[本版測試紀錄](docs/releases/v0.64.0.md) · [更新紀錄](CHANGELOG.md) · [上版 Twitch 修正](CHANGELOG.md#v06214---2026-12-12)

```bash
node tests/translation-regression.cjs
node tests/niconico-regression.cjs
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
