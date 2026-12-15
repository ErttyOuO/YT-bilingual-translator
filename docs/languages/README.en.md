# <img src="../../icons/brand-cc-128.png" width="48" height="48" align="middle" alt="YT Bilingual Translator"> YT Bilingual Subtitle Translator

A Firefox-first open-source browser extension for YouTube bilingual subtitles and language learning.

[繁體中文](../../README.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md) · [Español](./README.es.md) · [简体中文](./README.zh-CN.md)

[Project credits and third-party components](../../README.md#參考專案與致謝)

![Interface preview](../assets/cover.svg)

## What it does

- Shows original YouTube captions and a user-selected target-language translation together.
- Uses a transcript-first subtitle engine when timedtext / json3 data is available.
- Merges auto-generated caption fragments into more readable segments.
- Prefetches upcoming subtitles and translates them in batches.
- Automatically falls back across free translation providers when one fails or is rate-limited.
- Provides interactive English word cards with EN-EN and EN-ZH explanations.
- Saves vocabulary locally and exports it as JSON.
- Supports draggable subtitle position per video.

![YouTube · English CC + 繁體中文](../assets/youtube-calculus.png)

[3Blue1Brown · The essence of calculus · 0:31](https://www.youtube.com/watch?v=WUvTyaaNkzM&t=31s) · [broad · 🔎](../assets/youtube-lookup.png) · [broad · 📖](../assets/youtube-word-card.png)

[Special captions in action · 5 screenshots from the test build](../STYLED_CAPTIONS.md) · [Watch the 8-second GIF](../STYLED_CAPTIONS.md#雙語字幕動態展示)

## Using CC

- Turning YouTube CC off cancels queued subtitle translations for that tab. A failed request already sent stops without retries or fallbacks. Turning CC on resumes prefetch from the current position.
- With a full transcript, all YouTube translation providers prepare upcoming captions 5–7 first, then fill in earlier captions that can still be shown.
- Auto Free uses Google Dictionary, then MyMemory. Desktop Firefox also offers Bergamot and experimental local Qwen 1.5B. YouTube, Twitch Live, and Niconico have separate switches.

[Release notes](../releases/v0.68.18.md) · [Test results](../TEST_CHECKLIST.md)

**v0.68.18** · Live AI captions adapt previews to workload and underline separate edits. See the Twitch and YouTube benchmarks.

**v0.68.12** · The guide opens on install. Wider letter spacing and softer shadows improve outlined captions. AI captions are marked Beta.

**v0.68.11** · Softer brown caption outlines and fewer redundant player checks.

**v0.68.10** · An offline illustrated guide opens after setup. YouTube and Twitch skip unnecessary player checks.

**v0.68.9** · Switch between a dark background and outlined white text with a shadow on YouTube and Twitch.

**v0.68.5** · Wrapped dialogue is translated as a sentence. Chinese subtitles are then split at punctuation or word boundaries and revealed progressively.

**v0.68.2** · Positioned YouTube captions keep their original animation. Translations appear next to each text block.

**v0.68.1** · When YouTube captions match your target language, the extension shows one line and keeps the original timing of manual captions. OpenCC converts Simplified and Traditional Chinese locally, even on tracks labeled only “Chinese”. No translation requests are sent.

## v0.68.0 · AI captions

YouTube turns off native CC while AI is active and restores it when you stop. On-demand videos can use buffered audio to prepare captions ahead of playback. Live streams update as people speak.

In the AI captions tab, enable YouTube or Twitch Live, then click AI in the player. Both buttons are hidden by default.

[Windows · YTBI-Voice-Setup.exe](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe) · [Windows AI](../../windows/README.md)

On Windows x64, choose CPU Lite (2 GiB free) or NVIDIA Lite Boost (4 GiB free). Reopen the installer to switch editions or remove the Windows files. Removing the extension leaves them on disk.

## Firefox installation for testing

1. Clone or download this repository.
2. Open Firefox and visit `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on**.
4. Select `manifest.json` from the project root.
5. Open YouTube and enable captions.

## How it works

```text
YouTube page
→ content script creates subtitle UI
→ page bridge reads player response and caption tracks
→ timedtext json3 is fetched and parsed
→ auto-caption fragments are merged
→ upcoming subtitles are batch-prefetched
→ background script translates with cache and failover
→ dual subtitles and word cards are rendered on the page
```

This repository is not affiliated with YouTube, Google, Microsoft, Wikipedia, Wikimedia, or LibreTranslate.
