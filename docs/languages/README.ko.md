# <img src="../../icons/brand-cc-128.png" width="48" height="48" align="middle" alt="YT Bilingual Translator"> YT 이중 자막 번역기

YouTube 자막을 원문 자막, 선택한 대상 언어 번역, 단어 학습 레이어로 보여주는 Firefox-first 오픈소스 확장 기능입니다.

[繁體中文](../../README.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [Español](./README.es.md) · [简体中文](./README.zh-CN.md)

[참고 프로젝트 및 외부 구성 요소](../../README.md#參考專案與致謝)

![인터페이스 미리보기](../assets/cover.svg)

## 주요 기능

- YouTube 원문 자막과 선택한 대상 언어 번역 동시 표시
- timedtext / json3 기반 transcript-first 자막 엔진
- 자동 생성 자막 조각을 읽기 쉬운 문장 단위로 병합
- 다음 자막을 미리 배치 번역
- 무료 번역 제공자가 실패하면 자동으로 다른 제공자로 전환
- 영어 단어 카드: 영영 / 영중 설명, 예문, 발음
- 로컬 단어장 및 JSON 내보내기
- 영상별 자막 위치 드래그 저장

![YouTube · English CC + 繁體中文](../assets/youtube-calculus.png)

[3Blue1Brown · The essence of calculus · 0:31](https://www.youtube.com/watch?v=WUvTyaaNkzM&t=31s) · [broad · 🔎](../assets/youtube-lookup.png) · [broad · 📖](../assets/youtube-word-card.png)

[특수 자막 예시 · 테스트 버전 스크린샷 5장](../STYLED_CAPTIONS.md) · [8초 GIF 보기](../STYLED_CAPTIONS.md#雙語字幕動態展示)

## CC 사용 방법

- YouTube CC를 끄면 해당 탭의 대기 중인 자막 번역을 취소합니다. 이미 보낸 요청이 실패하면 재시도나 대체 번역을 중단합니다. CC를 다시 켜면 현재 위치부터 미리 번역합니다.
- 전체 자막 타임라인을 가져올 수 있으면 앞으로 나올 자막 중 5~7번째를 먼저 번역한 뒤, 표시할 시간이 남은 자막을 보충합니다.
- 자동 무료 모드는 Google Dictionary와 MyMemory를 순서대로 사용합니다. 데스크톱 Firefox에서는 Bergamot과 실험 기능인 Qwen 1.5B도 선택할 수 있습니다. YouTube, Twitch Live, Niconico는 각각 켜고 끌 수 있습니다.

[릴리스 정보](../releases/v0.68.18.md) · [테스트 결과](../TEST_CHECKLIST.md)

**v0.68.18** · 실시간 AI 자막이 처리 부하에 따라 미리보기를 조절하고 수정된 부분마다 점선을 표시합니다.

**v0.68.12** · 설치 직후 가이드가 열립니다. 자막 자간과 그림자를 조정하고 AI 자막에 Beta 표시를 추가했습니다.

**v0.68.11** · 자막 테두리를 부드러운 짙은 갈색으로 바꾸고 중복된 플레이어 확인을 줄였습니다.

**v0.68.10** · 설정 후 오프라인 그림 가이드가 열립니다. YouTube와 Twitch의 불필요한 확인 작업을 줄였습니다.

**v0.68.9** · YouTube와 Twitch에서 검은 배경 또는 테두리와 그림자가 있는 흰 글자를 선택할 수 있습니다.

**v0.68.5** · 여러 줄에 걸친 문장을 한 번에 번역합니다. 중국어 번역은 문장 부호와 단어 경계에 따라 줄을 나눠 순차적으로 표시합니다.

**v0.68.2** · YouTube 특수 자막의 위치와 애니메이션을 유지하고 각 문구 옆에 번역을 표시합니다.

**v0.68.1** · YouTube 자막과 대상 언어가 같으면 수동 자막의 구간을 유지하고 한 줄만 표시합니다. 중국어로만 표시된 자막도 브라우저에서 OpenCC로 간체와 번체를 변환하며 번역 서비스에 요청을 보내지 않습니다.

## v0.68.0 · AI 자막

AI를 켜면 YouTube 기본 자막이 잠시 꺼지고, 중지하면 원래 상태로 돌아갑니다. 일반 영상에서는 버퍼에 저장된 오디오로 자막을 미리 생성하고, 라이브 방송에서는 말하는 내용에 따라 갱신합니다.

AI 자막 탭에서 YouTube 또는 Twitch 라이브를 켜고 플레이어의 AI를 누르세요. 두 버튼은 기본적으로 숨겨집니다.

[Windows · YTBI-Voice-Setup.exe](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe) · [Windows AI](../../windows/README.md)

Windows x64에서는 Lite(CPU, 여유 공간 2 GiB) 또는 Lite Boost(NVIDIA, 4 GiB)를 선택하세요. 전환 또는 삭제하려면 설치 프로그램을 다시 실행하세요. 확장 기능을 삭제해도 모델은 남습니다.

## Firefox 테스트 설치

1. 저장소를 다운로드하거나 clone 합니다.
2. Firefox에서 `about:debugging#/runtime/this-firefox` 를 엽니다.
3. **Load Temporary Add-on** 을 클릭합니다.
4. 프로젝트 루트의 `manifest.json` 을 선택합니다.
5. YouTube에서 자막을 켭니다.

## 동작 흐름

```text
YouTube 페이지
→ content script가 자막 UI 생성
→ page bridge가 player response와 captionTracks 읽기
→ timedtext json3 가져오기 및 파싱
→ 자동 자막 조각 병합
→ 다음 자막을 배치로 미리 번역
→ background script가 캐시와 failover로 번역
→ 이중 자막과 단어 카드를 페이지에 표시
```
