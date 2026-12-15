# <img src="../../icons/brand-cc-128.png" width="48" height="48" align="middle" alt="YT Bilingual Translator"> YT バイリンガル字幕翻訳ツール

YouTube の字幕を「原文字幕 + 選択した目標言語への翻訳 + 単語学習」に変える、Firefox 向けのオープンソース拡張機能です。

[繁體中文](../../README.md) · [English](./README.en.md) · [한국어](./README.ko.md) · [Español](./README.es.md) · [简体中文](./README.zh-CN.md)

[参考プロジェクトとサードパーティ製コンポーネント](../../README.md#參考專案與致謝)

![インターフェースプレビュー](../assets/cover.svg)

## 主な機能

- YouTube の原文字幕と選択した目標言語への翻訳を同時表示
- timedtext / json3 を優先する transcript-first 字幕エンジン
- 自動生成字幕の細かい断片を読みやすい字幕に統合
- 次の字幕を事前にまとめて翻訳
- 無料翻訳プロバイダーの自動フォールバック
- 英英・英中のインタラクティブ単語カード
- ローカル単語帳と JSON エクスポート
- 動画ごとに字幕位置をドラッグ保存

![YouTube · English CC + 繁體中文](../assets/youtube-calculus.png)

[3Blue1Brown · The essence of calculus · 0:31](https://www.youtube.com/watch?v=WUvTyaaNkzM&t=31s) · [broad · 🔎](../assets/youtube-lookup.png) · [broad · 📖](../assets/youtube-word-card.png)

[特殊字幕の表示例 · テスト版のスクリーンショット5枚](../STYLED_CAPTIONS.md) · [8秒のGIFを見る](../STYLED_CAPTIONS.md#雙語字幕動態展示)

## CC の使い方

- YouTube の CC をオフにすると、そのタブの翻訳待ちを取り消します。送信済みのリクエストが失敗しても、再試行や別サービスへの切り替えは行いません。CC をオンに戻すと、現在位置から先読みを再開します。
- 字幕のタイムラインを取得できる場合は、これから表示される字幕の 5～7 番目を先に翻訳し、表示に間に合う字幕を補います。
- 無料モードでは Google Dictionary、次に MyMemory を使用します。デスクトップ版 Firefox では Bergamot と実験的な Qwen 1.5B も選べます。YouTube、Twitch Live、Niconico は個別に切り替えられます。

[更新内容](../releases/v0.68.18.md) · [テスト結果](../TEST_CHECKLIST.md)

**v0.68.18** · AI ライブ字幕のプレビューを負荷に応じて調整し、修正箇所ごとに破線を表示します。

**v0.68.12** · インストール直後にガイドを表示します。縁取り字幕の字間と影を調整し、AI 字幕に Beta と表示します。

**v0.68.11** · 字幕を柔らかなこげ茶色の縁取りに変更し、プレーヤーの重複チェックを削減しました。

**v0.68.10** · 初期設定後にオフラインの図解ガイドを表示。YouTube と Twitch の不要な処理を削減しました。

**v0.68.9** · YouTube と Twitch で黒背景と、縁取りと影のある白文字を切り替えられます。

**v0.68.5** · 複数行にまたがる文はまとめて翻訳し、中国語の訳文は句読点や単語の区切りで改行して順次表示します。

**v0.68.2** · YouTube の特殊字幕は元の位置とアニメーションを保ち、各テキストのそばに訳文を表示します。

**v0.68.1** · YouTube の字幕と翻訳先の言語が同じ場合は、手動字幕の区切りを保ち、字幕を1行だけ表示します。「中国語」とだけ表示される字幕でも、簡体字と繁体字の変換はブラウザー内で OpenCC が行います。翻訳サービスには送信しません。

## v0.68.0 · AI 字幕

AI を開始すると YouTube の字幕が一時的にオフになり、停止すると元に戻ります。通常の動画では読み込み済みの音声から字幕を先に生成し、ライブ配信では発話に合わせて更新します。

「AI 字幕」で YouTube または Twitch ライブを有効にし、プレーヤーの AI を押します。両方のボタンは初期状態で非表示です。

[Windows · YTBI-Voice-Setup.exe](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe) · [Windows AI](../../windows/README.md)

Windows x64 では Lite（CPU、空き 2 GiB）または Lite Boost（NVIDIA、空き 4 GiB）を選択します。切り替えや削除にはインストーラーを再実行してください。拡張機能の削除後もモデルは残ります。

## Firefox でのテスト方法

1. このリポジトリをダウンロードまたは clone します。
2. Firefox で `about:debugging#/runtime/this-firefox` を開きます。
3. **Load Temporary Add-on** をクリックします。
4. ルートフォルダの `manifest.json` を選択します。
5. YouTube を開き、字幕を有効にします。

## 処理の流れ

```text
YouTube ページ
→ content script が字幕 UI を作成
→ page bridge が player response と captionTracks を取得
→ timedtext json3 を取得・解析
→ 自動字幕の断片を統合
→ 次の字幕をバッチで事前翻訳
→ background script がキャッシュとフォールバック付きで翻訳
→ ページ上に二言語字幕と単語カードを表示
```
