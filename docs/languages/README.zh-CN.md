# <img src="../../icons/brand-cc-128.png" width="48" height="48" align="middle" alt="YT Bilingual Translator"> YT 双语字幕翻译器

Firefox-first 的开源 YouTube 双语字幕学习扩展。目标是把 YouTube 字幕变成「原文字幕 + 可选目标语言翻译 + 单词学习」的轻量工具。

[繁體中文](../../README.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md) · [Español](./README.es.md)

[参考项目与第三方组件](../../README.md#參考專案與致謝)

![界面预览](../assets/cover.svg)

## 主要功能

- 同时显示 YouTube 原文字幕与所选目标语言翻译。
- 优先使用 timedtext / json3 的 transcript-first 字幕引擎。
- 合并自动生成字幕的零碎片段，让字幕更容易阅读。
- 批量预取后续字幕翻译，减少等待时间。
- 免费翻译来源失败或限流时自动切换备用来源。
- 英文单词卡支持英英、英中、例句和发音。
- 本地单词本与 JSON 导出。
- 每个视频可保存拖拽后的字幕位置。

![YouTube · English CC + 繁體中文](../assets/youtube-calculus.png)

[3Blue1Brown · The essence of calculus · 0:31](https://www.youtube.com/watch?v=WUvTyaaNkzM&t=31s) · [broad · 🔎](../assets/youtube-lookup.png) · [broad · 📖](../assets/youtube-word-card.png)

[特殊字幕实拍 · 测试版 5 张截图](../STYLED_CAPTIONS.md) · [观看 8 秒动图](../STYLED_CAPTIONS.md#雙語字幕動態展示)

## 使用 CC 字幕

- 关闭 YouTube CC 会取消当前标签页排队的字幕翻译。已经发送的请求失败后停止重试与备用翻译。重新打开 CC 会从当前进度恢复预译。
- 有完整字幕时间轴时，所有 YouTube 翻译来源都先翻还没开始的第 5～7 句，再补上来得及显示的字幕。
- 自动免费依次使用 Google Dictionary 和 MyMemory。桌面 Firefox 也提供 Bergamot 和实验性的本地 Qwen 1.5B。YouTube、Twitch Live 和 Niconico 各自有独立开关。

[版本说明](../releases/v0.68.18.md) · [测试记录](../TEST_CHECKLIST.md)

**v0.68.18** · AI 直播字幕根据负载调整预览，并用虚线分别标出修改的文字。附 Twitch 和 YouTube 三语直播测试结果。

**v0.68.12** · 安装后立即打开指南，增加字幕间距和阴影范围，AI 字幕标注 Beta。

**v0.68.11** · 字幕改用柔和的深棕色细框，减少重复的播放器检查。

**v0.68.10** · 首次设置后显示离线图解指南，减少 YouTube 和 Twitch 不必要的播放器检查。

**v0.68.9** · YouTube 和 Twitch 字幕可切换黑底白字或带细框和阴影的白字。

**v0.68.5** · 特殊字幕中跨行的同一句话先整句翻译，再按中文标点和词语重新分行，跟随原文逐步显示。

**v0.68.2** · 保留 YouTube 特殊字幕的原始位置和动画，译文跟随各个文字区块。

**v0.68.1** · YouTube 字幕与目标语言相同时，只显示一行，保留手动字幕的原始分段。即使字幕只标为“中文”，OpenCC 也会在浏览器内完成简繁转换，无需调用翻译服务。

## v0.68.0 · AI 字幕

开启 AI 时会暂时关闭 YouTube 原生 CC，停止后恢复。点播视频可利用已缓冲的音频提前生成字幕，直播则随说话内容实时更新。

在“AI 字幕”页分别启用 YouTube 或 Twitch 直播，点击播放器 AI 才开始识别。两个按钮默认隐藏。

[Windows · YTBI-Voice-Setup.exe](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe) · [Windows AI](../../windows/README.md)

Windows x64 可选 Lite（CPU，预留 2 GiB）或 Lite Boost（NVIDIA，预留 4 GiB）。重新运行安装程序可切换版本或完整移除。卸载扩展不会删除本机模型。

## Firefox 测试安装

1. 下载或 clone 本仓库。
2. 打开 Firefox，进入 `about:debugging#/runtime/this-firefox`。
3. 点击 **Load Temporary Add-on**。
4. 选择项目根目录中的 `manifest.json`。
5. 打开 YouTube 并开启字幕。

## 运作流程

```text
YouTube 页面
→ content script 建立字幕 UI
→ page bridge 读取 player response 与 captionTracks
→ 取得并解析 timedtext json3
→ 合并自动字幕片段
→ 批量预翻译后续字幕
→ background script 使用缓存与 failover 翻译
→ 页面显示双语字幕与单词卡
```
