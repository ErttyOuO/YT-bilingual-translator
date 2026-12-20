(() => {
  'use strict';

  const IS_BROWSER_PROMISE_API = typeof browser !== 'undefined';
  const EXT = IS_BROWSER_PROMISE_API ? browser : chrome;
  const EXT_NAME = 'YT Bilingual Translator';

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    youtubeEnabled: true, youtubeVoice: false,
    uiLanguage: 'zh-TW',
    targetLang: 'zh-TW',
    mobileMode:'mini', mobileScale:100, mobileRatio:75,
    showOriginal: true,
    showTranslation: true,
    hideNativeCaptions: true,
    requireNativeCaptions: true,
    autoEnableNativeCaptions: false,
    fixedCcEnabled: false,
    fixedCcLanguage: 'en',
    captionStyle: 'box',
    fontSize: 18,
    bottomPercent: 12,
    maxWidthPercent: 92,
    sourceLang: 'auto',
    debug: false,
    translationProvider: 'auto-free',
    qwenWaitForSubtitles: false,
    googleCloudApiKey: '',
    cloudV3ProxyUrl: '',
    libreTranslateUrl: 'https://libretranslate.com',
    libreTranslateApiKey: '',
    lingvaInstanceUrl: 'https://lingva.ml',
    interactiveLookup: true,
    dictionaryMode: 'both',
    showWordUnderline: true,
    learningMode: 'en-to-zh',
    stableAutoCaptions: true,
    mergeManualCaptions: true,
    autoFailover: true,
    batchTranslationEnabled: true,
    batchSize: 8,
    transcriptFirstMode: true,
    recalculateOnScroll: true,
    recalculateOnViewportResize: true,
    observePlayerResize: true
  });

  const CAPTION_SOURCE_LANG = 'auto';
  const LANG = globalThis.YTBBI_LANG;
  // Manual captions often split one sentence over several cues. Merge them so
  // the translator sees whole sentences (word order differs between languages).
  const MANUAL_MERGE_MAX_GAP_MS = 1500;
  const MANUAL_MERGE_MAX_DURATION_MS = 10000;
  const MANUAL_MERGE_MAX_WORDS = 32;
  const MANUAL_MERGE_MAX_CJK_CHARS = 60;
  const MANUAL_MERGE_MAX_CHARS = 220;
  // A cue stays on screen until the next one only across short gaps; during
  // long silences or music it disappears shortly after it was spoken.
  const CUE_BRIDGE_MAX_GAP_MS = 1500;
  const CUE_LINGER_MS = 700;
  const PREFETCH_AHEAD_BASE_MS = 90000;
  const PREFETCH_AHEAD_MAX_MS = 150000;
  const PREFETCH_RATE_EXTRA_PER_1X_MS = 60000;
  const PREFETCH_DEBOUNCE_MS = 80;
  const PREFETCH_FIRST_FUTURE_CUE = 5;
  const PREFETCH_LEAD_BATCH_SIZE = 3;
  const PREFETCH_BACKFILL_LEAD_MS = 1500;
  const SUBTITLE_WAIT_AHEAD_SECONDS = 6;
  const SUBTITLE_CATCH_UP_MS = 15000;
  const SUBTITLE_TRACK_TIMEOUT_MS = 8000;
  const SUBTITLE_WAIT_TIMEOUT_MS = 10000;
  const PREFETCH_RETRY_DELAYS_MS = Object.freeze([2000, 5000, 15000]);
  const DISPLAY_RETRY_DELAYS_MS = Object.freeze([1500, 4000]);
  const TRANSCRIPT_TIMEOUT_MS = 8000;
  // v0.52: Visible-DOM captions are emergency fallback only. Do not commit
  // short ASR fragments just because the DOM stopped changing for ~1 second.
  // YouTube VOD timed-text is assembled ahead of playback and remains the
  // authoritative timeline whenever it is available.
  const VISIBLE_STABLE_DELAY_MS = 900;
  const VISIBLE_MIN_WORDS_FOR_SOFT_BOUNDARY = 6;
  const VISIBLE_MAX_WAIT_MS = 2500;
  const VISIBLE_MAX_CHARS = 170;
  const VISIBLE_MAX_WORDS = 24;
  const VISIBLE_STRONG_BOUNDARY_CHARS = new Set(['.', '。', '!', '！', '?', '？']);
  const VISIBLE_SOFT_BOUNDARY_CHARS = new Set([',', '，', '、']);
  const VISIBLE_RECENT_COMMITTED_LIMIT = 8;
  const OVERLAY_DRAG_START_DISTANCE_PX = 6;
  const OVERLAY_VIEWPORT_MARGIN_PX = 8;

  const SELECTORS = [
    '.ytp-caption-segment',
    '.ytp-caption-window-container .caption-visual-line',
    '.caption-window .captions-text',
    '.caption-window span'
  ];

  const NATIVE_CAPTION_NO_TRANSLATE_SELECTOR = [
    '.ytp-caption-window-container',
    '.caption-window',
    '.ytp-caption-segment',
    '.caption-visual-line',
    '.captions-text'
  ].join(', ');

  const markNoTranslate = (element) => {
    if (!(element instanceof HTMLElement)) return;
    if (element.getAttribute('translate') !== 'no') element.setAttribute('translate', 'no');
    if (!element.classList.contains('notranslate')) element.classList.add('notranslate');
    if (element.dataset.ytbbiNoTranslate !== 'true') element.dataset.ytbbiNoTranslate = 'true';
  };

  const protectNativeCaptionNodes = (root = document) => {
    const start = root?.nodeType === Node.TEXT_NODE ? root.parentElement : root;
    if (!start) return;

    if (start instanceof Element) {
      const closestCaption = start.closest(NATIVE_CAPTION_NO_TRANSLATE_SELECTOR);
      if (closestCaption) markNoTranslate(closestCaption);
      if (start.matches(NATIVE_CAPTION_NO_TRANSLATE_SELECTOR)) markNoTranslate(start);
    }

    start.querySelectorAll?.(NATIVE_CAPTION_NO_TRANSLATE_SELECTOR).forEach(markNoTranslate);
  };

  const protectCaptionMutation = (mutation) => {
    protectNativeCaptionNodes(mutation.target);
    for (const node of mutation.addedNodes || []) {
      if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) {
        protectNativeCaptionNodes(node);
      }
    }
  };

  const state = {
    settings: { ...DEFAULT_SETTINGS },
    observer: null,
    routeTimer: null,
    textTimer: null,
    lastUrl: location.href,
    lastCaptionText: '',
    lastTranslatedText: '',
    requestSeq: 0,
    overlay: null,
    overlayCard: null,
    dragHandle: null,
    playerToggleButton: null,
    overlayDragPositions: new Map(),
    dragState: null,
    dragDocumentCleanup: null,
    suppressLookupClickUntil: 0,
    dragHandlersInstalled: false,
    overlayInteractionActive: false,
    overlayInteractionTimer: 0,
    overlayInteractionHandlersInstalled: false,
    overlayGeometryHandlersInstalled: false,
    overlayGeometryRaf: 0,
    overlayResizeObserver: null,
    overlayObservedPlayer: null,
    originalEl: null,
    translationEl: null,
    statusEl: null,
    lookupPopover: null,
    lookupAbortSeq: 0,
    lastLookupEntry: null,
    transcriptKey: '',
    youtubeTrack: '',
    transcriptLoadingKey: '',
    transcriptLoadStartedAt: 0,
    transcriptRetryAfter: 0,
    trackProbeAfter: 0,
    transcriptFetchController: null,
    transcriptSeq: 0,
    transcriptCues: [],
    transcriptRawCues: [],
    transcriptVideoId: '',
    transcriptTrackLang: '',
    transcriptIsAuto: false,
    styledTrack: false,
    currentStableCaptionKey: '',
    transcriptPrefetchingKeys: new Set(),
    transcriptPrefetchRetryAfter: new Map(),
    transcriptPrefetchRetryAttempts: new Map(),
    prefetchTimer: null,
    prefetchGeneration: 0,
    prefetchLeadStart: null,
    prefetchLeadReady: false,
    prefetchError: '',
    subtitleWait: null,
    subtitleWaitResuming: null,
    subtitlePlaybackStartedId: null,
    subtitleSkipUntilMs: 0,
    playbackTimer: null,
    playerToggleTimer: null,
    visibleBufferText: '',
    visibleBufferStartedAt: 0,
    visibleBufferUpdatedAt: 0,
    visibleBufferTimer: null,
    visibleBufferCommittedText: '',
    visibleRecentCommittedSegments: [],
    lastVisibleRawText: '',
    visibleProgressiveScore: 0,
    visibleProgressiveMode: false,
    emptyCaptionTimer: null,
    pagePlayerResponse: null,
    pageVideoId: '',
    pageSelectedTrack: null,
    pageAudioTrack: null,
    observedTimedtextUrls: [],
    bridgeInstalled: false,
    bridgeRequestSeq: 0,
    bridgeRequests: new Map(),
    lastTranscriptIndex: -1,
    displayTranslationCache: new Map(),
    displayTranslationInflight: new Map(),
    lastOverlaySignature: '',
    lastHandledVideoTimeMs: -1,
    videoEventTarget: null,
    lastRenderedOriginal: '',
    lastRenderedTranslation: '',
    lastRenderedStatus: '',
    translationStatusTimer: 0,
    translationRetryTimer: 0,
    translationRetryAfter: 0,
    translationRetryAttempts: 0,
    initialized: false,
    activeVideoId: '',
    activePlayerElement: null,
    lastNativeCaptionClickAt: 0,
    lastBridgeRefreshAt: 0,
    nativeCaptionAutoEnableVideoId: '',
    nativeCaptionUserDisabledVideoId: '',
    nativeCaptionStateVideoId: '',
    lastKnownNativeCaptionActive: false,
    shortsToggleHost: null
  };



  const I18N = globalThis.YTBBI_I18N;
  const getUiLanguage = () => state.settings?.uiLanguage || DEFAULT_SETTINGS.uiLanguage || 'zh-TW';
  const t = (key, vars) => I18N?.t(getUiLanguage(), key, vars) || key;
  const getCaptionTargetLang = () => state.settings?.targetLang || DEFAULT_SETTINGS.targetLang || 'zh-TW';

  const log = (...args) => {
    if (state.settings.debug) console.log(`[${EXT_NAME}]`, ...args);
  };

  const normalizeText = (text) => String(text || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const normalizeTerm = (text) => normalizeText(text)
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')
    .trim();

  const normalizeTranslationKeyText = (text) => {
    return normalizeText(text);
  };

  const makeDisplayTranslationKey = (text) => JSON.stringify([
    getCaptionSourceLanguage() || CAPTION_SOURCE_LANG, getCaptionTargetLang(), normalizeTranslationKeyText(text)
  ]);

  const cacheDisplayTranslation = (text, translatedText, key = makeDisplayTranslationKey(text)) => {
    const original = normalizeText(text);
    const translated = normalizeText(translatedText);
    if (!original || !translated) return;
    state.displayTranslationCache.set(key, translated);
    if (state.displayTranslationCache.size > 900) {
      const first = state.displayTranslationCache.keys().next().value;
      state.displayTranslationCache.delete(first);
    }
  };

  const getDisplayCachedTranslation = (text) => {
    const key = makeDisplayTranslationKey(text);
    if (state.displayTranslationCache.has(key)) return state.displayTranslationCache.get(key);
    return '';
  };

  const callMaybePromise = (fn, ctx, ...args) => {
    if (IS_BROWSER_PROMISE_API) return fn.apply(ctx, args);
    return new Promise((resolve, reject) => {
      try {
        fn.call(ctx, ...args, (value) => {
          const lastError = EXT.runtime && EXT.runtime.lastError;
          if (lastError) reject(new Error(lastError.message));
          else resolve(value);
        });
      } catch (error) {
        reject(error);
      }
    });
  };

  const storageGet = async () => {
    try {
      const result = await callMaybePromise(EXT.storage.local.get, EXT.storage.local, DEFAULT_SETTINGS);
      return { ...DEFAULT_SETTINGS, ...result };
    } catch (error) {
      console.warn(`[${EXT_NAME}] Failed to read settings.`, error);
      return { ...DEFAULT_SETTINGS };
    }
  };

  const storageSet = async (value) => {
    try {
      await callMaybePromise(EXT.storage.local.set, EXT.storage.local, value);
    } catch (error) {
      console.warn(`[${EXT_NAME}] Failed to save settings.`, error);
    }
  };

  const sendMessage = (message) => callMaybePromise(EXT.runtime.sendMessage, EXT.runtime, message);

  const isShortsPage = () => /^\/shorts(?:\/|$)/.test(location.pathname);
  const livePathId = () => location.pathname.match(/^\/live\/([\w-]{11})\/?$/)?.[1];
  const isWatchPage = () => {
    try {
      return !!livePathId() || (location.pathname === '/watch' && new URL(location.href).searchParams.has('v'));
    } catch (_error) {
      return false;
    }
  };
  const isEmbedPage = () => /^\/embed\//.test(location.pathname);
  const isSupportedVideoPage = () => isWatchPage() || isShortsPage() || isEmbedPage();

  const getVisibleElementScore = (element) => {
    if (!element?.getBoundingClientRect) return 0;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 16 || rect.height <= 16) return 0;
    if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= window.innerHeight || rect.left >= window.innerWidth) return 0;

    const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
    const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
    const visibleArea = visibleWidth * visibleHeight;
    const area = Math.max(1, rect.width * rect.height);
    const visibleRatio = visibleArea / area;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const distanceFromCenter = Math.hypot(centerX - window.innerWidth / 2, centerY - window.innerHeight / 2);
    const centerBonus = Math.max(0, 1 - distanceFromCenter / Math.max(window.innerWidth, window.innerHeight));
    return visibleArea + visibleRatio * 120000 + centerBonus * 20000;
  };

  const selectActiveVideoElement = () => {
    const videos = Array.from(document.querySelectorAll('video'));
    if (!videos.length) return null;
    if (videos.length === 1) return videos[0];

    const candidates = videos
      .map((video) => {
        let score = getVisibleElementScore(video);
        const player = video.closest?.('.html5-video-player');
        if (player?.id === 'shorts-player') score += 60000;
        if (video.closest?.('ytd-reel-video-renderer, ytd-shorts')) score += 40000;
        if (!video.paused && !video.ended) score += 30000;
        return { video, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    return candidates[0]?.video || videos.find((video) => !video.paused && !video.ended) || videos[0];
  };

  const findPlayer = () => {
    const activeVideo = selectActiveVideoElement();
    const playerFromVideo = activeVideo?.closest?.('.html5-video-player');
    if (playerFromVideo) return playerFromVideo;

    if (isShortsPage()) {
      const shortsPlayer = document.getElementById('shorts-player');
      if (shortsPlayer) return shortsPlayer;
      const reelPlayer = document.querySelector('ytd-reel-video-renderer .html5-video-player, ytd-shorts .html5-video-player');
      if (reelPlayer) return reelPlayer;
    }

    return (
      document.querySelector('#movie_player.html5-video-player') ||
      document.querySelector('.html5-video-player') ||
      document.querySelector('ytd-player') ||
      activeVideo?.parentElement ||
      document.body
    );
  };

  const getActiveReelRoot = () => {
    const activeVideo = selectActiveVideoElement();
    return (
      activeVideo?.closest?.('ytd-reel-video-renderer, ytd-shorts') ||
      document.querySelector('ytd-reel-video-renderer[is-active], ytd-reel-video-renderer[active], ytd-reel-video-renderer, ytd-shorts')
    );
  };

  const responseMatchesCurrentVideo = (response) => {
    const currentVideoId = getVideoId();
    const responseVideoId = normalizeText(response?.videoDetails?.videoId || '');
    return !currentVideoId || !responseVideoId || currentVideoId === responseVideoId;
  };

  const pageBridgeMatchesCurrentVideo = () => {
    const currentVideoId = getVideoId();
    return !currentVideoId || !state.pageVideoId || currentVideoId === state.pageVideoId;
  };

  const getTrackParams = (track) => {
    try {
      return track?.baseUrl ? new URL(track.baseUrl).searchParams : null;
    } catch (_error) {
      return null;
    }
  };

  const getTrackTranslationLanguage = (track) => {
    const language = track?.translationLanguage;
    return (typeof language === 'string' ? language : language?.languageCode) || getTrackParams(track)?.get('tlang') || '';
  };

  const getTrackSelectionKey = (track) => {
    const params = getTrackParams(track);
    if (!track?.languageCode && !track?.vssId && !track?.vss_id && !track?.id && !params) return '';
    return JSON.stringify([
      track.vssId || track.vss_id || track.id || '', track.languageCode || params?.get('lang') || '',
      track.kind || params?.get('kind') || '', params?.get('name') || '', getTrackTranslationLanguage(track)
    ]);
  };

  const hasPageSelectedTrackForCurrentVideo = () => {
    const track = state.pageSelectedTrack;
    return !!((track?.languageCode || track?.vssId || track?.vss_id || track?.id || track?.baseUrl) && pageBridgeMatchesCurrentVideo());
  };

  const getCaptionSourceLanguage = () => {
    if (state.transcriptTrackLang) return state.transcriptTrackLang;
    if (!hasPageSelectedTrackForCurrentVideo()) return '';
    const track = state.pageSelectedTrack;
    return getTrackTranslationLanguage(track) || track.languageCode || getTrackParams(track)?.get('lang') || '';
  };

  const refreshPagePlayerDataSoon = () => {
    if (!isSupportedVideoPage()) return;
    const now = Date.now();
    if (now - state.lastBridgeRefreshAt < 900) return;
    state.lastBridgeRefreshAt = now;
    requestPagePlayerData().then(() => scheduleCaptionRead()).catch((error) => log('bridge refresh failed', error));
  };

  const isYouTubeBilingualEnabled = () => !!state.settings.enabled && state.settings.youtubeEnabled !== false;

  // Take ownership only of a CC switch we actually turned off.
  async function prepareVoiceCaptions(session) {
    const player = findPlayer();
    const getCC = () => player?.querySelector('.ytp-subtitles-button') || getNativeCaptionButton();
    const cc = getCC();
    if (!cc || cc.disabled || cc.getAttribute('aria-disabled') === 'true' ||
        player?.classList.contains('ad-showing')) return true;
    const enabled = button => button?.getAttribute('aria-pressed') === 'true' ||
      (!button?.hasAttribute('aria-pressed') && button?.classList.contains('ytp-button-active'));
    if (!enabled(cc)) return true;
    const control = new AbortController();
    const options = {capture:true, signal:control.signal};
    let owned = true;
    document.addEventListener('click', event => {
      if (event.isTrusted && getCC()?.contains(event.target)) owned = false;
    }, options);
    document.addEventListener('keydown', event => {
      if (event.isTrusted && event.code === 'KeyC' && !event.ctrlKey && !event.metaKey &&
          !event.altKey && !event.target?.closest?.('input, textarea, [contenteditable]')) owned = false;
    }, options);
    session.restoreCaptions = () => {
      control.abort();
      if (!owned || getVideoId() !== session.id || player !== findPlayer()) return;
      const current = getCC();
      if (current && !current.disabled && current.getAttribute('aria-pressed') === 'false') current.click();
    };
    cc.click();
    for (let i=0; i<30 && !control.signal.aborted; i++) {
      if (!owned || !enabled(getCC())) return true;
      await new Promise(resolve => setTimeout(resolve,50));
    }
    return false;
  }

  // Track only recently playing main content. YouTube clears duration and
  // currentTime on some transient failures, before the error panel appears.
  function recoverVoicePlayback(session, video) {
    const player = findPlayer();
    if (!player || !isWatchPage() || player.classList.contains('ad-showing') ||
        player.classList.contains('ytp-live') || state.pagePlayerResponse?.videoDetails?.isLive) {
      session.resume = null;
      return;
    }
    const now = performance.now();
    if (player.querySelector('.ytp-error')?.innerText?.trim()) {
      if (!session.resume && session.retryStarted && now-session.retryStarted>5500) {
        session.retryStarted = 0;
        return session.retryPosition;
      }
      const saved = session.resume;
      if (!saved || now - saved.at > 8000 || saved.time < 1) return;
      if (session.retryLocked) {
        session.resume = null;
        return saved.time;
      }
      session.resume = null;
      session.retries = (session.retries || 0) + 1;
      session.retryStarted = now;
      session.retryLocked = true;
      session.healthyMs = 0;
      session.retryPosition = saved.time;
      window.postMessage({type:'YTBBI_RETRY_PLAYBACK', videoId:session.id,
        seconds:saved.time, rate:saved.rate}, location.origin);
      return;
    }
    if (!video || !Number.isFinite(video.duration) || video.readyState < 1) return;
    const previous = session.resume;
    session.resume = video.paused || video.ended || video.seeking || video.currentTime >= video.duration-1
      ? null : {time:video.currentTime, at:now, rate:video.playbackRate};
    if (!session.resume || !session.retryLocked) return;
    // Re-arm only after sustained playback. Reloading, seeking or waiting
    // on a stalled frame must never unlock a tight retry loop.
    const dt = previous ? now - previous.at : 0;
    const advance = previous ? video.currentTime - previous.time : 0;
    if (dt > 0 && dt < 2500 && advance > 0 && advance <= dt * previous.rate / 1000 + 0.25) {
      session.retryStarted = 0;
      session.healthyMs += Math.min(dt, advance * 1000 / previous.rate);
      if (session.healthyMs >= 25000) session.retryLocked = false;
    } else if (!previous || dt >= 2500 || advance < 0 || advance > dt * previous.rate / 1000 + 0.25) {
      session.healthyMs = 0;
    }
  }

  const voice = globalThis.createYtbbiVoice?.({
    recover: recoverVoicePlayback,
    // ASR detects its own input script independently of the selected CC track.
    convertSingle: text => LANG.chineseScript(state.settings.targetLang)
      ? localCaptionText(text, 'auto', state.settings.targetLang) : null,
    joinVoice: (a,b) => {
      const parts = buildStableSegmentsFromTokens([a,b].map(c => ({
        startMs: c.start*1000, endMs: c.end*1000, text: c.msg.original
      })));
      if (parts.length !== 1) return null;
      return { ...a.msg, original: parts[0].text,
        translation: joinTimedCaptionText(a.msg.translation,b.msg.translation) };
    },
    prepareCaptions: prepareVoiceCaptions,
    live: () => !!state.pagePlayerResponse?.videoDetails?.isLive || !!findPlayer()?.classList.contains('ytp-live'),
    player: () => findPlayer(), video: () => getVideoElement(), id: () => getVideoId(), t,
    available: () => state.settings.youtubeVoice && state.settings.enabled && isWatchPage() && !/Android/i.test(navigator.userAgent),
    showTranslation: () => state.settings.showTranslation,
    fields: () => [state.originalEl,state.translationEl],
    target: () => state.settings.targetLang,
    missing: () => {
      const response = state.pagePlayerResponse;
      const cc = findPlayer()?.querySelector('.ytp-subtitles-button');
      if (response?.videoDetails?.videoId === getVideoId()) {
        if (response.captions?.playerCaptionsTracklistRenderer?.captionTracks?.length) return false;
        return response.playabilityStatus?.status === 'OK' || !cc || cc.disabled || cc.getAttribute('aria-disabled') === 'true' || cc.hidden || cc.style.display === 'none';
      }
      return !!cc && (cc.disabled || cc.getAttribute('aria-disabled') === 'true');
    },
    reset: () => {
      finishSubtitleWait(true);
      applySettingsToDom();
      updatePlayerToggleState();
      if (voice.active) resetTranscriptState({ stopActive: true });
      else {
        clearCaptionDisplayState(true);
        scheduleCaptionRead();
      }
    },
    clear: () => clearCaptionDisplayState(true),
    render: ({ original, translation }) => showOverlay({ original, translation, fromVoice: true })
  });

  let switchNotice = null;
  let switchNoticeTimer;
  const clearSwitchNotice = () => {
    clearTimeout(switchNoticeTimer);
    switchNotice?.remove();
    switchNotice = null;
  };

  const showSwitchNotice = () => {
    const player = findPlayer();
    if (!player) return;
    clearSwitchNotice();
    switchNotice = document.createElement('div');
    switchNotice.className = 'ytbbi-switch-notice';
    switchNotice.setAttribute('role', 'status');
    switchNotice.textContent = t('globalSwitchOff');
    player.append(switchNotice);
    switchNoticeTimer = setTimeout(clearSwitchNotice, 4500);
  };

  const updatePlayerToggleState = () => {
    if (state.settings.enabled && switchNotice) clearSwitchNotice();
    const button = state.playerToggleButton;
    if (!button || !button.isConnected) return;
    const enabled = !voice?.active && !!isYouTubeBilingualEnabled();
    button.classList.toggle('ytbbi-player-toggle-on', enabled);
    button.classList.toggle('ytbbi-player-toggle-off', !enabled);
    button.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    // Keep the button interactive so it can explain why translation is off.
    button.title = !state.settings.enabled ? t('globalSwitchOff') : voice?.active ? t('voiceStop') : t(enabled ? 'playerToggleOnTitle' : 'playerToggleOffTitle');
    button.setAttribute('aria-label', button.title);
  };

  const CAPTION_BUTTON_SELECTORS = [
    '.ytp-subtitles-button',
    'button[aria-label*="字幕"]',
    'button[title*="字幕"]',
    'button[aria-label*="Captions" i]',
    'button[title*="Captions" i]',
    'button[aria-label*="Subtitles" i]',
    'button[title*="Subtitles" i]',
    'button[aria-label*="CC"]',
    'button[title*="CC"]'
  ];

  const CAPTION_BUTTON_SELECTOR = CAPTION_BUTTON_SELECTORS.join(', ');
  const PLAYER_CONTROL_CONTAINER_SELECTOR = [
    '.ytp-right-controls',
    '.ytp-chrome-controls',
    'ytd-shorts-player-controls',
    'ytd-shorts-player-controls #top-controls',
    '.player-controls-top-right',
    '.player-controls'
  ].join(', ');

  const EXTENSION_UI_SELECTOR = [
    '.ytbbi-overlay',
    '.ytbbi-popover',
    '.ytbbi-player-toggle',
    '.ytbbi-voice',
    '.ytbbi-shorts-toggle-host'
  ].join(', ');

  const isVisibleInteractiveElement = (node) => {
    if (!node?.getBoundingClientRect) return false;
    const rect = node.getBoundingClientRect();
    if (rect.width <= 8 || rect.height <= 8) return false;
    if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= window.innerHeight || rect.left >= window.innerWidth) return false;
    const style = getComputedStyle(node);
    return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity || 1) > 0.05;
  };

  const getNativeCaptionButton = () => {
    const activePlayer = findPlayer();
    const activeReel = getActiveReelRoot();
    const roots = [activePlayer, activeReel, document].filter(Boolean);
    const seenRoots = new Set();

    for (const root of roots) {
      if (seenRoots.has(root)) continue;
      seenRoots.add(root);

      for (const selector of CAPTION_BUTTON_SELECTORS) {
        let nodes = [];
        try { nodes = Array.from(root.querySelectorAll?.(selector) || []); } catch (_error) { nodes = []; }

        const visible = nodes.find((node) => {
          if (!isVisibleInteractiveElement(node)) return false;

          // Never treat this extension's own drag handle, lookup card or toggle
          // as YouTube's native CC button. Their translated labels may also
          // contain words such as "字幕", "Captions" or "Subtitles".
          if (node.closest?.(EXTENSION_UI_SELECTOR)) return false;

          // Avoid picking caption menu rows while the settings menu is open.
          if (node.closest?.('.ytp-panel, ytd-popup-container, tp-yt-paper-dialog, yt-sheet-view-model')) return false;

          // A native CC button must live inside a recognized YouTube player
          // control container. This prevents matching unrelated page buttons.
          if (!node.closest?.(PLAYER_CONTROL_CONTAINER_SELECTOR)) return false;

          const nodePlayer = node.closest?.('.html5-video-player');
          if (activePlayer?.matches?.('.html5-video-player') && nodePlayer && nodePlayer !== activePlayer) return false;

          if (isShortsPage() && activeReel) {
            const nodeReel = node.closest?.('ytd-reel-video-renderer, ytd-shorts');
            if (nodeReel && nodeReel !== activeReel) return false;
          }

          return true;
        });

        if (visible) return visible;
      }
    }

    return null;
  };

  const isNativeCaptionActive = (button = getNativeCaptionButton()) => {
    if (button) {
      const ariaPressed = String(button.getAttribute('aria-pressed') || '').toLowerCase();
      if (ariaPressed === 'true') return true;
      if (ariaPressed === 'false') return false;
      if (button.classList.contains('ytp-button-active')) return true;
      const label = `${button.getAttribute('aria-label') || ''} ${button.title || ''}`.toLowerCase();
      if (/captions?\s+on|subtitles?\s+on|字幕\/?cc 已開啟|字幕已開啟/.test(label)) return true;
      if (/captions?\s+off|subtitles?\s+off|字幕\/?cc 已關閉|字幕已關閉/.test(label)) return false;
    }

    if (hasPageSelectedTrackForCurrentVideo()) return true;

    const activeVideo = selectActiveVideoElement();
    try {
      const tracks = Array.from(activeVideo?.textTracks || []);
      if (tracks.some((track) => track.mode === 'showing' || (track.mode === 'hidden' && track.activeCues && track.activeCues.length))) return true;
    } catch (_error) {
      // Some browsers restrict TextTrack access. Ignore and continue.
    }

    return false;
  };

  const getNativeCaptionVideoKey = () => {
    if (!isSupportedVideoPage()) return '';
    return getVideoId() || state.pageVideoId || state.activeVideoId || location.href;
  };

  const observeNativeCaptionState = (active) => {
    const key = getNativeCaptionVideoKey();
    if (key && state.nativeCaptionStateVideoId && state.nativeCaptionStateVideoId !== key) {
      state.lastKnownNativeCaptionActive = false;
      state.nativeCaptionUserDisabledVideoId = '';
    }
    if (key) state.nativeCaptionStateVideoId = key;

    // If captions were active and then become inactive on the same video, treat
    // that as a user choice. Do not keep forcing CC back on until a new video is
    // loaded.
    const wasActive = state.lastKnownNativeCaptionActive;
    state.lastKnownNativeCaptionActive = !!active;
    if (!active && wasActive && key) {
      state.nativeCaptionUserDisabledVideoId = key;
      resetTranscriptState({ stopActive: true });
      state.displayTranslationInflight.clear();
    } else if (active && key && state.nativeCaptionUserDisabledVideoId === key) {
      state.nativeCaptionUserDisabledVideoId = '';
      scheduleCaptionRead();
      scheduleUpcomingPrefetch('', { immediate: true });
    }
  };

  const maybeAutoEnableNativeCaptions = () => {
    if (voice?.active) return false;
    if (!isSupportedVideoPage()) return false;
    if (!state.settings.autoEnableNativeCaptions) return false;

    const key = getNativeCaptionVideoKey();
    if (key && state.nativeCaptionUserDisabledVideoId === key) return false;
    if (key && state.nativeCaptionAutoEnableVideoId === key) return false;

    const button = getNativeCaptionButton();
    if (!button) return false;

    const active = isNativeCaptionActive(button);
    observeNativeCaptionState(active);
    if (active) return false;

    const now = Date.now();
    if (now - state.lastNativeCaptionClickAt < 1800) return false;
    state.lastNativeCaptionClickAt = now;
    if (key) state.nativeCaptionAutoEnableVideoId = key;
    button.click();
    refreshPagePlayerDataSoon();
    return true;
  };

  const shouldBlockOverlayBecauseNativeCaptionsOff = () => {
    if (voice?.active) return true;
    if (!isSupportedVideoPage()) return true;
    const active = isNativeCaptionActive();
    observeNativeCaptionState(active);
    if (active) return false;
    const key = getNativeCaptionVideoKey();
    if (key && state.nativeCaptionUserDisabledVideoId === key) return true;
    if (!state.settings.requireNativeCaptions) return false;

    // The bridge already polls for track changes. A disabled CC button does
    // not need a fresh player response and a second DOM scan on every tick.
    if (!state.pagePlayerResponse || !pageBridgeMatchesCurrentVideo()) refreshPagePlayerDataSoon();
    if (!maybeAutoEnableNativeCaptions()) return true;

    const activeAfterAttempt = isNativeCaptionActive();
    observeNativeCaptionState(activeAfterAttempt);
    return !activeAfterAttempt;
  };

  const clearCaptionDisplayState = (clearCommitted = false) => {
    state.requestSeq += 1;
    clearTimeout(state.translationRetryTimer);
    state.translationRetryAfter = 0;
    state.translationRetryAttempts = 0;
    state.lastCaptionText = '';
    state.lastTranslatedText = '';
    state.currentStableCaptionKey = '';
    state.lastOverlaySignature = '';
    state.lastRenderedOriginal = '';
    state.lastRenderedTranslation = '';
    state.lastRenderedStatus = '';
    clearTimeout(state.translationStatusTimer);
    resetVisibleBufferState(clearCommitted);
    state.originalEl?.replaceChildren?.();
    if (state.translationEl) state.translationEl.textContent = '';
    if (state.statusEl) {
      state.statusEl.textContent = '';
      state.statusEl.style.display = 'none';
    }
    hideOverlay(true);
  };

  const destroyOverlay = () => {
    clearTimeout(state.overlayInteractionTimer);
    state.overlayInteractionTimer = 0;
    state.dragDocumentCleanup?.();
    state.dragDocumentCleanup = null;
    state.dragState = null;
    state.overlayInteractionActive = false;
    state.overlayResizeObserver?.disconnect?.();
    state.overlayResizeObserver = null;
    state.overlayObservedPlayer = null;
    if (state.overlayGeometryRaf) cancelAnimationFrame(state.overlayGeometryRaf);
    state.overlayGeometryRaf = 0;
    releaseMobileSpace();
    state.overlay?.remove?.();
    state.overlay = null;
    state.overlayCard = null;
    state.dragHandle = null;
    state.originalEl = null;
    state.translationEl = null;
    state.statusEl = null;
    state.dragHandlersInstalled = false;
    state.overlayInteractionHandlersInstalled = false;
  };

  const setBilingualModeEnabled = async (enabled) => {
    if (!state.settings.enabled) return;
    const next = !!enabled;
    state.settings = { ...state.settings, youtubeEnabled: next };
    await storageSet({ youtubeEnabled: next });
    applySettingsToDom();
    updatePlayerToggleState();
    state.requestSeq += 1;
    if (!next) {
      hideOverlay(true);
      return;
    }
    state.lastCaptionText = '';
    state.lastTranslatedText = '';
    if (!isSupportedVideoPage()) {
      clearCaptionDisplayState();
      return;
    }
    if (next) maybeAutoEnableNativeCaptions();
    scheduleCaptionRead();
  };

  const toggleBilingualMode = async () => {
    await setBilingualModeEnabled(!isYouTubeBilingualEnabled());
  };

  const clearShortsToggleHost = () => {
    if (state.shortsToggleHost?.isConnected) state.shortsToggleHost.remove();
    state.shortsToggleHost = null;
  };

  const deactivateForUnsupportedPage = () => {
    installVideoEventListeners(); // Detach handlers from the previous video.
    voice?.refresh(null);
    finishSubtitleWait(false);
    state.subtitlePlaybackStartedId = null;
    clearTimeout(state.textTimer);
    state.textTimer = null;
    clearTimeout(state.playerToggleTimer);
    clearTimeout(state.prefetchTimer);
    state.prefetchTimer = null;
    clearCaptionDisplayState();
    closeLookupPopover();
    destroyOverlay();
    resetTranscriptState();
    resetVisibleBufferState(false);
    state.pageVideoId = '';
    state.pageSelectedTrack = null;
    state.pagePlayerResponse = null;
    state.activeVideoId = '';
    state.activePlayerElement = null;
    state.overlayResizeObserver?.disconnect?.();
    state.overlayObservedPlayer = null;
    if (state.overlayGeometryRaf) cancelAnimationFrame(state.overlayGeometryRaf);
    state.overlayGeometryRaf = 0;
    if (state.playerToggleButton?.isConnected) state.playerToggleButton.remove();
    state.playerToggleButton = null;
    clearSwitchNotice();
    clearShortsToggleHost();
    document.documentElement.classList.remove('ytbbi-shorts-mode', 'ytbbi-hide-native-captions');
  };

  const updateShortsToggleHostGeometry = () => {
    const host = state.shortsToggleHost;
    if (!host?.isConnected) return;

    const video = selectActiveVideoElement();
    const rect = video?.getBoundingClientRect?.();
    if (!rect || rect.width <= 16 || rect.height <= 16) {
      host.style.top = '88px';
      host.style.right = '84px';
      host.style.left = '';
      return;
    }

    const left = Math.min(window.innerWidth - 52, Math.max(8, rect.right - 48));
    const top = Math.min(window.innerHeight - 52, Math.max(8, rect.top + 48));
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
    host.style.right = 'auto';
  };

  const getShortsToggleHost = () => {
    if (!isShortsPage()) {
      clearShortsToggleHost();
      return null;
    }

    let host = state.shortsToggleHost;
    if (!host || !host.isConnected) {
      host = document.createElement('div');
      host.className = 'ytbbi-shorts-toggle-host';
      host.setAttribute('aria-hidden', 'false');
      document.body.appendChild(host);
      state.shortsToggleHost = host;
    }

    updateShortsToggleHostGeometry();
    return host;
  };

  const findPlayerToggleHost = () => {
    if (!isSupportedVideoPage()) return null;

    const ccButton = getNativeCaptionButton();
    if (ccButton?.parentElement && ccButton.closest?.(PLAYER_CONTROL_CONTAINER_SELECTOR)) {
      return { parent: ccButton.parentElement, after: ccButton };
    }

    // Shorts controls are frequently rebuilt. If the real CC button is not
    // available yet, wait for the next controls mutation instead of placing the
    // extension toggle in a guessed or floating location.
    if (isShortsPage()) return null;

    const player = findPlayer();
    const rightControls = player?.querySelector?.('.ytp-right-controls');
    if (rightControls && isVisibleInteractiveElement(rightControls)) {
      return { parent: rightControls, after: null };
    }

    return null;
  };

  const ensurePlayerToggle = () => {
    if (!isSupportedVideoPage()) {
      if (state.playerToggleButton?.isConnected) state.playerToggleButton.remove();
      state.playerToggleButton = null;
      voice?.refresh(null);
      return null;
    }
    const host = findPlayerToggleHost();
    if (!host?.parent) {
      if (state.playerToggleButton?.isConnected) state.playerToggleButton.remove();
      state.playerToggleButton = null;
      voice?.refresh(null);
      return null;
    }

    let button = state.playerToggleButton;
    if (!button || !button.isConnected) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'ytp-button ytbbi-player-toggle';
      const icon = document.createElement('img');
      icon.className = 'ytbbi-player-toggle-image';
      icon.src = EXT.runtime.getURL('icons/brand-cc-48.png');
      icon.alt = '';
      icon.setAttribute('aria-hidden', 'true');
      icon.draggable = false;
      const iconContainer = document.createElement('span');
      iconContainer.className = 'ytbbi-player-toggle-icon';
      iconContainer.setAttribute('aria-hidden', 'true');
      iconContainer.appendChild(icon);
      button.appendChild(iconContainer);
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (voice?.active) { voice.stop(); return; }
        if (!state.settings.enabled) { showSwitchNotice(); return; }
        toggleBilingualMode().catch((error) => console.warn(`[${EXT_NAME}] Toggle failed.`, error));
      }, true);
      state.playerToggleButton = button;
    }

    if (button.parentElement !== host.parent) {
      if (host.after && host.after.parentElement === host.parent) {
        host.after.insertAdjacentElement('afterend', button);
      } else {
        host.parent.insertBefore(button, host.parent.firstElementChild || null);
      }
    } else if (host.after && button.previousElementSibling !== host.after && host.after.parentElement === host.parent) {
      host.after.insertAdjacentElement('afterend', button);
    }

    updatePlayerToggleState();
    voice?.refresh(button);
    return button;
  };

  const schedulePlayerToggleEnsure = (delay = 300) => {
    clearTimeout(state.playerToggleTimer);
    if (!isSupportedVideoPage()) return;
    state.playerToggleTimer = setTimeout(() => {
      ensurePlayerToggle();
    }, delay);
  };

  const getOverlayHost = () => document.fullscreenElement || document.body || document.documentElement;

  const ensureOverlayHost = () => {
    const overlay = state.overlay;
    const host = getOverlayHost();
    if (!overlay || !host) return;
    if (overlay.parentElement !== host) host.appendChild(overlay);
  };

  const scheduleOverlayGeometryUpdate = () => {
    if (state.overlayGeometryRaf) return;
    state.overlayGeometryRaf = requestAnimationFrame(() => {
      state.overlayGeometryRaf = 0;
      const overlay = state.overlay;
      if (!isSupportedVideoPage() || !overlay?.isConnected) return;
      // Hidden subtitles are repositioned by showOverlay() before becoming visible.
      // Skipping geometry work here avoids layout reads during unrelated page activity.
      if (!overlay.classList.contains('ytbbi-visible') && !state.dragState) { releaseMobileSpace(); return; }
      ensureOverlayHost();
      applyOverlayPositionForCurrentVideo();
    });
  };

  const scheduleOverlayGeometryFromScroll = () => {
    if (state.settings.recalculateOnScroll === false && !mobileSpace) return;
    const overlay = state.overlay;
    if (!overlay?.isConnected || !overlay.classList.contains('ytbbi-visible')) return;
    // Default behavior keeps dragged subtitles anchored to their page position.
    // Rapid scroll events are still merged by requestAnimationFrame, so the overlay
    // follows the page at most once per rendered frame and hides when fully off-screen.
    scheduleOverlayGeometryUpdate();
  };

  const scheduleOverlayGeometryFromViewportResize = () => {
    if (state.settings.recalculateOnViewportResize === false && !state.overlay?.classList.contains('ytbbi-compact')) return;
    scheduleOverlayGeometryUpdate();
  };

  const observeOverlayPlayerGeometry = (player) => {
    if (state.settings.observePlayerResize === false) {
      state.overlayResizeObserver?.disconnect?.();
      state.overlayResizeObserver = null;
      state.overlayObservedPlayer = null;
      return;
    }
    if (!player || state.overlayObservedPlayer === player) return;
    state.overlayResizeObserver?.disconnect?.();
    state.overlayObservedPlayer = player;
    if (typeof ResizeObserver !== 'function') return;
    state.overlayResizeObserver = new ResizeObserver(() => scheduleOverlayGeometryUpdate());
    state.overlayResizeObserver.observe(player);
  };

  const installOverlayGeometryHandlers = () => {
    if (state.overlayGeometryHandlersInstalled) return;
    state.overlayGeometryHandlersInstalled = true;
    window.addEventListener('resize', scheduleOverlayGeometryFromViewportResize, { passive: true });
    window.addEventListener('scroll', scheduleOverlayGeometryFromScroll, { passive: true, capture: true });
    document.addEventListener('fullscreenchange', () => {
      // Firefox requires the overlay to move into the fullscreen element. Keep this
      // safety behavior even when optional geometry synchronization is disabled.
      ensureOverlayHost();
      scheduleOverlayGeometryUpdate();
    });
  };

  const ensureOverlay = () => {
    if (!isSupportedVideoPage()) return null;
    const player = findPlayer();
    if (!player) return null;

    if (!state.overlay || !state.overlay.isConnected) {
      const overlay = document.createElement('div');
      overlay.className = 'ytbbi-overlay';
      overlay.setAttribute('aria-live', 'polite');
      markNoTranslate(overlay);

      const card = document.createElement('div');
      card.className = 'ytbbi-card';

      const dragHandle = document.createElement('button');
      dragHandle.type = 'button';
      dragHandle.className = 'ytbbi-drag-handle';
      dragHandle.title = t('dragHandleTitle');
      dragHandle.setAttribute('aria-label', t('dragHandleTitle'));
      dragHandle.textContent = '⋮⋮';

      const original = document.createElement('div');
      original.className = 'ytbbi-original';
      markNoTranslate(original);

      const translation = document.createElement('div');
      translation.className = 'ytbbi-translation';
      markNoTranslate(translation);

      const status = document.createElement('div');
      status.className = 'ytbbi-status';
      markNoTranslate(status);

      card.append(dragHandle, original, translation, status);
      overlay.append(card);

      state.overlay = overlay;
      state.overlayCard = card;
      state.dragHandle = dragHandle;
      state.dragHandlersInstalled = false;
      state.overlayInteractionHandlersInstalled = false;
      state.overlayInteractionActive = false;
      state.originalEl = original;
      state.translationEl = translation;
      state.statusEl = status;
      ensureOverlayHost();
    } else {
      ensureOverlayHost();
    }

    installOverlayDragHandlers();
    installOverlayInteractionHandlers();
    installOverlayGeometryHandlers();
    observeOverlayPlayerGeometry(player);
    applySettingsToDom();
    applyOverlayPositionForCurrentVideo();
    return state.overlay;
  };

  const applySettingsToDom = () => {
    const root = document.documentElement;
    root.classList.toggle('ytbbi-shorts-mode', isShortsPage());
    if (state.settings.fixedCcEnabled) root.setAttribute('data-ytbbi-cc-language', state.settings.fixedCcLanguage);
    else root.removeAttribute('data-ytbbi-cc-language');
    root.classList.toggle('ytbbi-bilingual-enabled', isYouTubeBilingualEnabled() && !voice?.active);
    root.classList.toggle('ytbbi-outline', state.settings.captionStyle === 'outline');
    root.style.setProperty('--ytbbi-font-size', `${state.settings.fontSize}px`);
    root.style.setProperty('--ytbbi-bottom', `${state.settings.bottomPercent}%`);
    root.style.setProperty('--ytbbi-max-width', `${state.settings.maxWidthPercent}%`);

    document.documentElement.classList.toggle(
      'ytbbi-hide-native-captions',
      (voice?.active || isYouTubeBilingualEnabled()) && isSupportedVideoPage()
    );

    document.documentElement.classList.toggle(
      'ytbbi-word-underline',
      !!state.settings.showWordUnderline
    );

    if (state.originalEl) {
      state.originalEl.style.display = state.settings.showOriginal ? 'block' : 'none';
    }
    if (state.translationEl) {
      state.translationEl.style.display = state.settings.showTranslation ? 'block' : 'none';
    }
    if (state.dragHandle) {
      state.dragHandle.title = t('dragHandleTitle');
      state.dragHandle.setAttribute('aria-label', t('dragHandleTitle'));
    }
    if (state.lookupPopover) {
      state.lookupPopover.querySelector('.ytbbi-pop-close')?.setAttribute('aria-label', t('close'));
    }
    updatePlayerToggleState();
  };

  const isEnglishToken = (token) => /^[A-Za-z]+(?:[-'][A-Za-z]+)*$/.test(token);

  const renderInteractiveText = (container, text) => {
    container.textContent = '';
    const normalized = normalizeText(text);
    if (!normalized) return;

    if (!state.settings.interactiveLookup) {
      container.textContent = normalized;
      return;
    }

    const tokens = normalized.match(/[A-Za-z]+(?:[-'][A-Za-z]+)*|\s+|[^\sA-Za-z]+/g) || [normalized];
    const frag = document.createDocumentFragment();

    tokens.forEach((token) => {
      if (!isEnglishToken(token)) {
        frag.append(document.createTextNode(token));
        return;
      }

      const word = document.createElement('button');
      word.type = 'button';
      word.className = 'ytbbi-word';
      word.textContent = token;
      word.title = t('wordTitle');
      word.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (Date.now() < state.suppressLookupClickUntil) return;
        openLookup(token, word);
      });
      frag.append(word);
    });

    container.appendChild(frag);
  };

  const showOverlay = ({ original = '', translation = '', status = '', fromVoice = false }) => {
    if (!!voice?.active !== fromVoice) return;
    const overlay = ensureOverlay();
    if (!overlay) return;

    const originalText = normalizeText(original);
    const translationText = normalizeText(translation);
    const statusText = state.settings.showTranslation ? normalizeText(status) : '';
    const signature = [
      isYouTubeBilingualEnabled() ? '1' : '0',
      state.settings.showOriginal ? '1' : '0',
      state.settings.showTranslation ? '1' : '0',
      originalText,
      translationText,
      statusText
    ].join('||');

    // YouTube fires many DOM mutations while the same cue is on screen. Rewriting
    // the overlay for identical content rebuilds word buttons and looks like a
    // subtitle flicker, so skip no-op renders.
    if (state.lastOverlaySignature === signature && overlay.isConnected) return;
    state.lastOverlaySignature = signature;

    if (state.settings.showOriginal) {
      if (state.lastRenderedOriginal !== originalText) {
        renderInteractiveText(state.originalEl, originalText);
        state.lastRenderedOriginal = originalText;
      }
    } else if (state.lastRenderedOriginal) {
      state.originalEl.textContent = '';
      state.lastRenderedOriginal = '';
    }

    if (state.settings.showTranslation) {
      if (state.lastRenderedTranslation !== translationText) {
        state.translationEl.textContent = translationText;
        if (state.settings.mobileMode === 'single') state.translationEl.scrollLeft = 0;
        state.lastRenderedTranslation = translationText;
      }
    } else if (state.lastRenderedTranslation) {
      state.translationEl.textContent = '';
      state.lastRenderedTranslation = '';
    }

    if (state.lastRenderedStatus !== statusText) {
      state.statusEl.textContent = statusText;
      state.statusEl.style.display = statusText ? 'block' : 'none';
      state.lastRenderedStatus = statusText;
    }

    const hasVisibleText =
      (state.settings.showOriginal && originalText) ||
      (state.settings.showTranslation && translationText) ||
      statusText;

    overlay.classList.toggle('ytbbi-visible', (voice?.active || isYouTubeBilingualEnabled()) && !!hasVisibleText);
    if (!hasVisibleText) releaseMobileSpace();
    scheduleOverlayGeometryUpdate();
  };

  const setOverlayInteractionActive = (active) => {
    clearTimeout(state.overlayInteractionTimer);
    state.overlayInteractionActive = !!active && !!isYouTubeBilingualEnabled() && isSupportedVideoPage();
    state.overlay?.classList.toggle('ytbbi-interacting', state.overlayInteractionActive);

    if (state.overlayInteractionActive) {
      clearTimeout(state.emptyCaptionTimer);
      const hasRenderedText = !!(
        state.lastRenderedOriginal ||
        state.lastRenderedTranslation ||
        state.lastRenderedStatus
      );
      if (isYouTubeBilingualEnabled() && hasRenderedText) {
        state.overlay?.classList.add('ytbbi-visible');
      }
    }
  };

  const isOverlayStillInteracting = () => {
    const overlay = state.overlay;
    if (!overlay?.isConnected) return false;
    if (state.dragState) return true;
    if (overlay.contains(document.activeElement)) return true;
    try {
      return overlay.matches(':hover');
    } catch (_error) {
      return false;
    }
  };

  const scheduleOverlayInteractionRelease = () => {
    clearTimeout(state.overlayInteractionTimer);
    state.overlayInteractionTimer = setTimeout(() => {
      if (isOverlayStillInteracting()) return;
      setOverlayInteractionActive(false);
      scheduleCaptionRead();
    }, 140);
  };

  const installOverlayInteractionHandlers = () => {
    if (!state.overlayCard || state.overlayInteractionHandlersInstalled) return;
    state.overlayInteractionHandlersInstalled = true;

    state.overlayCard.addEventListener('pointerenter', () => {
      setOverlayInteractionActive(true);
    });
    state.overlayCard.addEventListener('pointerleave', () => {
      scheduleOverlayInteractionRelease();
    });
    state.overlayCard.addEventListener('focusin', () => {
      setOverlayInteractionActive(true);
    });
    state.overlayCard.addEventListener('focusout', () => {
      scheduleOverlayInteractionRelease();
    });
  };

  const hideOverlay = (force = false) => {
    clearStyledCaptions();
    if (!state.overlay) return;
    if (!force && (state.overlayInteractionActive || isOverlayStillInteracting())) {
      state.overlay.classList.add('ytbbi-visible');
      return;
    }
    if (force) setOverlayInteractionActive(false);
    state.overlay.classList.remove('ytbbi-visible');
    state.lastOverlaySignature = '';
    if (force) releaseMobileSpace();
  };

  const getVisibleCaptionText = () => {
    const collectFromRoot = (root) => {
      const pieces = [];
      const seen = new Set();
      if (!root?.querySelectorAll) return '';

      for (const selector of SELECTORS) {
        root.querySelectorAll(selector).forEach((node) => {
          markNoTranslate(node);
          markNoTranslate(node.closest('.ytp-caption-window-container, .caption-window'));
          const rect = node.getBoundingClientRect();
          const text = normalizeText(node.textContent);
          if (!text) return;
          if (rect.width === 0 && rect.height === 0) return;
          if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= window.innerHeight || rect.left >= window.innerWidth) return;
          if (seen.has(text)) return;
          seen.add(text);
          pieces.push(text);
        });
        if (pieces.length) break;
      }
      return normalizeText(pieces.join(' '));
    };

    return collectFromRoot(findPlayer()) || collectFromRoot(document);
  };

  const getVideoId = () => {
    if (!isSupportedVideoPage()) return '';
    try {
      if (livePathId()) return livePathId();
      const shortsMatch = location.pathname.match(/^\/shorts\/([^/?#]+)/);
      if (shortsMatch?.[1]) return decodeURIComponent(shortsMatch[1]);
      const url = new URL(location.href);
      const watchId = url.searchParams.get('v');
      if (watchId) return watchId;
      const activePlayer = findPlayer();
      const responseId = state.pagePlayerResponse?.videoDetails?.videoId || activePlayer?.getPlayerResponse?.()?.videoDetails?.videoId || '';
      return responseId || '';
    } catch (_error) {
      return '';
    }
  };


  const getOverlayPositionStorageKey = () => {
    const videoId = getVideoId();
    return videoId ? `ytbbi-overlay-position:${videoId}` : '';
  };

  const clampPercent = (value) => Math.max(0, Math.min(100, Number(value) || 0));

  const readOverlayPositionForCurrentVideo = () => {
    const key = getOverlayPositionStorageKey();
    if (!key) return null;
    if (state.overlayDragPositions.has(key)) return state.overlayDragPositions.get(key);
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);

      if (parsed.mode === 'page' && parsed.anchor === 'center') {
        const pageCenterX = Number(parsed.pageCenterX);
        const pageCenterY = Number(parsed.pageCenterY);
        if (!Number.isFinite(pageCenterX) || !Number.isFinite(pageCenterY)) return null;
        const pos = {
          mode: 'page',
          anchor: 'center',
          pageCenterX: Math.max(0, pageCenterX),
          pageCenterY: Math.max(0, pageCenterY)
        };
        state.overlayDragPositions.set(key, pos);
        return pos;
      }

      if (parsed.mode === 'viewport' && parsed.anchor === 'center') {
        const centerX = Number(parsed.centerXPercent);
        const centerY = Number(parsed.centerYPercent);
        if (!Number.isFinite(centerX) || !Number.isFinite(centerY)) return null;
        const pos = {
          mode: 'viewport',
          anchor: 'center',
          centerXPercent: clampPercent(centerX),
          centerYPercent: clampPercent(centerY)
        };
        state.overlayDragPositions.set(key, pos);
        return pos;
      }

      const left = Number(parsed.leftPercent);
      const top = Number(parsed.topPercent);
      if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
      const pos = {
        // v0.42 viewport positions used a top-left anchor; v0.41 and earlier
        // positions had no mode and were relative to the player.
        mode: parsed.mode === 'viewport' ? 'viewport' : 'player',
        anchor: parsed.mode === 'viewport' ? 'legacy-top-left' : 'player',
        leftPercent: clampPercent(left),
        topPercent: clampPercent(top)
      };
      state.overlayDragPositions.set(key, pos);
      return pos;
    } catch (_error) {
      return null;
    }
  };

  const saveOverlayPositionForCurrentVideo = (position) => {
    const key = getOverlayPositionStorageKey();
    if (!key || !position) return;

    let pos;
    if (position.mode === 'page' && position.anchor === 'center') {
      pos = {
        mode: 'page',
        anchor: 'center',
        pageCenterX: Math.max(0, Number(position.pageCenterX) || 0),
        pageCenterY: Math.max(0, Number(position.pageCenterY) || 0)
      };
    } else if (position.mode !== 'player' && position.anchor === 'center') {
      pos = {
        mode: 'viewport',
        anchor: 'center',
        centerXPercent: clampPercent(position.centerXPercent),
        centerYPercent: clampPercent(position.centerYPercent)
      };
    } else {
      pos = {
        mode: position.mode === 'player' ? 'player' : 'viewport',
        leftPercent: clampPercent(position.leftPercent),
        topPercent: clampPercent(position.topPercent)
      };
    }

    state.overlayDragPositions.set(key, pos);
    try { sessionStorage.setItem(key, JSON.stringify(pos)); } catch (_error) {}
  };

  const clearOverlayPositionForCurrentVideo = () => {
    const key = getOverlayPositionStorageKey();
    if (!key) return;
    state.overlayDragPositions.delete(key);
    try { sessionStorage.removeItem(key); } catch (_error) {}
  };

  const getOverlayViewportSize = () => ({
    width: Math.max(1, document.documentElement.clientWidth || window.innerWidth || 1),
    height: Math.max(1, document.documentElement.clientHeight || window.innerHeight || 1)
  });

  const getOverlayMaxWidthPx = (playerRect) => {
    const viewport = getOverlayViewportSize();
    const configured = Math.max(120, playerRect.width * (state.settings.maxWidthPercent / 100));
    const shortsLimit = isShortsPage() ? 360 : Number.POSITIVE_INFINITY;
    return Math.max(120, Math.min(configured, shortsLimit, viewport.width - OVERLAY_VIEWPORT_MARGIN_PX * 2));
  };

  const getOverlayRectSize = () => {
    const rect = state.overlay?.getBoundingClientRect?.();
    return {
      width: Math.max(1, rect?.width || state.overlay?.offsetWidth || 1),
      height: Math.max(1, rect?.height || state.overlay?.offsetHeight || 1)
    };
  };

  const clampOverlayToViewport = (leftPx, topPx, overlaySize = getOverlayRectSize()) => {
    const viewport = getOverlayViewportSize();
    const margin = OVERLAY_VIEWPORT_MARGIN_PX;
    const maxLeft = Math.max(margin, viewport.width - overlaySize.width - margin);
    const maxTop = Math.max(margin, viewport.height - overlaySize.height - margin);
    return {
      left: Math.max(margin, Math.min(maxLeft, Number(leftPx) || margin)),
      top: Math.max(margin, Math.min(maxTop, Number(topPx) || margin)),
      maxLeft,
      maxTop,
      viewport
    };
  };

  const getPageScrollOffset = () => ({
    x: Number(window.scrollX || document.documentElement.scrollLeft || 0),
    y: Number(window.scrollY || document.documentElement.scrollTop || 0)
  });

  const isOverlayOutsideViewport = (leftPx, topPx, overlaySize = getOverlayRectSize()) => {
    const viewport = getOverlayViewportSize();
    const left = Number(leftPx) || 0;
    const top = Number(topPx) || 0;
    const right = left + overlaySize.width;
    const bottom = top + overlaySize.height;
    return right <= 0 || bottom <= 0 || left >= viewport.width || top >= viewport.height;
  };

  const updateOverlayViewportVisibility = (leftPx, topPx, overlaySize = getOverlayRectSize()) => {
    const overlay = state.overlay;
    if (!overlay) return;
    overlay.classList.toggle(
      'ytbbi-outside-viewport',
      isOverlayOutsideViewport(leftPx, topPx, overlaySize)
    );
  };

  const setOverlayViewportPixels = (
    leftPx,
    topPx,
    overlaySize = getOverlayRectSize(),
    { clampToViewport = false } = {}
  ) => {
    const overlay = state.overlay;
    if (!overlay) return null;

    let result;
    if (clampToViewport) {
      result = clampOverlayToViewport(leftPx, topPx, overlaySize);
    } else {
      result = {
        left: Number(leftPx) || 0,
        top: Number(topPx) || 0,
        viewport: getOverlayViewportSize()
      };
    }

    overlay.style.left = `${result.left}px`;
    overlay.style.top = `${result.top}px`;
    overlay.style.right = 'auto';
    overlay.style.bottom = 'auto';
    overlay.style.transform = 'none';
    updateOverlayViewportVisibility(result.left, result.top, overlaySize);
    return result;
  };

  const savePageCenterPosition = (position, overlaySize) => {
    if (!position || !overlaySize) return;
    const scroll = getPageScrollOffset();
    saveOverlayPositionForCurrentVideo({
      mode: 'page',
      anchor: 'center',
      pageCenterX: scroll.x + position.left + overlaySize.width / 2,
      pageCenterY: scroll.y + position.top + overlaySize.height / 2
    });
  };

  const mobilePlayer = /Android/i.test(globalThis.navigator?.userAgent) || globalThis.location?.hostname === 'm.youtube.com';
  let narrowSession = false;
  let mobileSpace;
  function releaseMobileSpace() {
    mobileSpace?.remove();
    mobileSpace = null;
  }

  function reserveMobileSpace(player, rect, height) {
    // Reserve space outside the video wrapper so YouTube's title and actions remain usable.
    let anchor = player.closest('#player-container-outer, #player-container-id, ytm-player-container, #player-container') || player;
    if (anchor === document.body || !anchor.parentElement) return false;
    if (anchor.getBoundingClientRect().height > rect.height + 8) anchor = player;
    // Leave a fixed/aspect-ratio wrapper intact, including nested desktop players.
    while (anchor.parentElement && anchor.parentElement !== document.body) {
      const parent = anchor.parentElement;
      const bounds = parent.getBoundingClientRect();
      if (Math.abs(bounds.bottom-rect.bottom)>4 || Math.abs(bounds.height-rect.height)>8) break;
      anchor = parent;
    }
    if (!mobileSpace) {
      mobileSpace = document.createElement('div');
      mobileSpace.className = 'ytbbi-mobile-space';
      mobileSpace.setAttribute('aria-hidden','true');
    }
    if (anchor.nextElementSibling !== mobileSpace) anchor.after(mobileSpace);
    const value = Math.ceil(height) + 'px';
    if (mobileSpace.style.height !== value) mobileSpace.style.height = value;
    return true;
  }

  function fitMobileCaption(overlay, rect) {
    // Desktop-site mode can hide the Android UA. Keep the narrow layout through rotation.
    if (!document.fullscreenElement) {
      if (window.innerWidth <= 640) narrowSession = true;
      else if (window.innerHeight > 640) narrowSession = false;
    }
    const mobile = mobilePlayer || narrowSession || (navigator.maxTouchPoints > 0 && window.innerHeight <= 540);
    const compact = mobile && state.settings.mobileMode !== 'standard';
    const single = compact && state.settings.mobileMode === 'single';
    const dock = compact && isWatchPage() && !document.fullscreenElement &&
      window.innerHeight > window.innerWidth && rect.height < window.innerHeight * .8;
    overlay.classList.toggle('ytbbi-mobile',mobile);
    overlay.classList.toggle('ytbbi-compact',compact);
    overlay.classList.toggle('ytbbi-single',single);
    overlay.classList.toggle('ytbbi-docked',dock);
    if (!dock) releaseMobileSpace();
    if (!mobile) {
      overlay.style.removeProperty('--ytbbi-font-size');
      overlay.classList.remove('ytbbi-mobile-dual');
      return;
    }
    const scale = state.settings.fontSize / DEFAULT_SETTINGS.fontSize * state.settings.mobileScale / 100;
    const normal = Math.min(18, Math.max(dock ? 16 : 14, rect.width * .022));
    const size = Math.max(7, normal * scale);
    const dual = !single && state.settings.showOriginal && state.settings.showTranslation &&
      !!state.originalEl?.textContent && !!state.translationEl?.textContent;
    overlay.classList.toggle('ytbbi-mobile-dual',dual);
    overlay.style.setProperty('--ytbbi-ratio',state.settings.mobileRatio / 100);
    overlay.style.setProperty('--ytbbi-font-size',size+'px');
    if (!dock && size > 12 && overlay.offsetHeight > rect.height * .27)
      overlay.style.setProperty('--ytbbi-font-size', Math.max(12,size-2) + 'px');
    return dock;
  }

  const applyOverlayPositionForCurrentVideo = () => {
    const overlay = state.overlay;
    const player = findPlayer();
    if (!overlay || !player || state.dragState?.started) return;

    ensureOverlayHost();
    const playerRect = player.getBoundingClientRect();
    if (playerRect.width <= 1 || playerRect.height <= 1) return;
    overlay.style.setProperty('--ytbbi-overlay-max-width', `${getOverlayMaxWidthPx(playerRect)}px`);

    const dock = fitMobileCaption(overlay, playerRect);
    if (dock) overlay.style.setProperty('--ytbbi-overlay-max-width',playerRect.width+'px');
    const overlaySize = getOverlayRectSize();
    if (dock && overlay.classList.contains('ytbbi-visible') &&
        reserveMobileSpace(player,playerRect,overlaySize.height)) {
      overlay.classList.remove('ytbbi-dragged','ytbbi-page-position','ytbbi-viewport-position');
      setOverlayViewportPixels(playerRect.left,playerRect.bottom,overlaySize);
      return;
    }
    if (dock) releaseMobileSpace();
    const pos = overlay.classList.contains('ytbbi-compact') ? null : readOverlayPositionForCurrentVideo();

    if (pos?.mode === 'page') {
      const scroll = getPageScrollOffset();
      const left = pos.pageCenterX - scroll.x - overlaySize.width / 2;
      const top = pos.pageCenterY - scroll.y - overlaySize.height / 2;
      overlay.classList.add('ytbbi-dragged', 'ytbbi-page-position');
      overlay.classList.remove('ytbbi-viewport-position');
      setOverlayViewportPixels(left, top, overlaySize);
      return;
    }

    if (pos?.mode === 'viewport') {
      const viewport = getOverlayViewportSize();
      let left;
      let top;

      if (pos.anchor === 'center') {
        const centerX = viewport.width * (pos.centerXPercent / 100);
        const centerY = viewport.height * (pos.centerYPercent / 100);
        left = centerX - overlaySize.width / 2;
        top = centerY - overlaySize.height / 2;
      } else {
        const availableWidth = Math.max(0, viewport.width - overlaySize.width - OVERLAY_VIEWPORT_MARGIN_PX * 2);
        const availableHeight = Math.max(0, viewport.height - overlaySize.height - OVERLAY_VIEWPORT_MARGIN_PX * 2);
        left = OVERLAY_VIEWPORT_MARGIN_PX + availableWidth * (pos.leftPercent / 100);
        top = OVERLAY_VIEWPORT_MARGIN_PX + availableHeight * (pos.topPercent / 100);
      }

      // v0.42-v0.44 stored dragged subtitles relative to the browser viewport.
      // Migrate once to page coordinates so scrolling moves the subtitle with
      // its original page location instead of pinning it to the screen.
      const visiblePosition = setOverlayViewportPixels(left, top, overlaySize, { clampToViewport: true });
      savePageCenterPosition(visiblePosition, overlaySize);
      overlay.classList.add('ytbbi-dragged', 'ytbbi-page-position');
      overlay.classList.remove('ytbbi-viewport-position');
      return;
    }

    if (pos?.mode === 'player') {
      const left = playerRect.left + playerRect.width * (pos.leftPercent / 100);
      const top = playerRect.top + playerRect.height * (pos.topPercent / 100);
      overlay.classList.add('ytbbi-dragged');
      overlay.classList.remove('ytbbi-viewport-position', 'ytbbi-page-position');
      setOverlayViewportPixels(left, top, overlaySize);
      return;
    }

    overlay.classList.remove(
      'ytbbi-dragged',
      'ytbbi-dragging',
      'ytbbi-viewport-position',
      'ytbbi-page-position'
    );
    const left = playerRect.left + (playerRect.width - overlaySize.width) / 2;
    const top = isShortsPage()
      ? playerRect.top + Math.max(56, Math.min(84, playerRect.height * 0.07))
      : playerRect.bottom - playerRect.height * (state.settings.bottomPercent / 100) - overlaySize.height;
    setOverlayViewportPixels(left, top, overlaySize);
  };

  const setDraggedOverlayPosition = (leftPx, topPx, overlayRect, shouldSave = false) => {
    const overlay = state.overlay;
    if (!overlay || !overlayRect) return;
    overlay.classList.add('ytbbi-dragged', 'ytbbi-page-position');
    overlay.classList.remove('ytbbi-viewport-position', 'ytbbi-outside-viewport');
    const visiblePosition = setOverlayViewportPixels(leftPx, topPx, {
      width: overlayRect.width,
      height: overlayRect.height
    }, { clampToViewport: true });
    if (!visiblePosition || !shouldSave) return;

    savePageCenterPosition(visiblePosition, {
      width: overlayRect.width,
      height: overlayRect.height
    });
  };

  const installOverlayDragHandlers = () => {
    if (!state.overlay || !state.overlayCard || !state.dragHandle || state.dragHandlersInstalled) return;
    state.dragHandlersInstalled = true;

    const finishDrag = (event, cancelled = false) => {
      const drag = state.dragState;
      if (!drag) return;

      if (drag.started) {
        event?.preventDefault?.();
        event?.stopPropagation?.();
        const clientX = event?.clientX ?? drag.lastClientX ?? drag.startClientX;
        const clientY = event?.clientY ?? drag.lastClientY ?? drag.startClientY;
        if (!cancelled) {
          const leftPx = clientX - drag.offsetX;
          const topPx = clientY - drag.offsetY;
          setDraggedOverlayPosition(leftPx, topPx, drag.overlayRect, true);
        }
        state.suppressLookupClickUntil = Date.now() + 650;
      }

      state.overlay?.classList.remove('ytbbi-dragging');
      try { state.overlayCard?.releasePointerCapture?.(drag.pointerId); } catch (_error) {}
      state.dragState = null;
      scheduleOverlayInteractionRelease();
      state.dragDocumentCleanup?.();
      state.dragDocumentCleanup = null;
    };

    const onPointerMove = (event) => {
      const drag = state.dragState;
      if (!drag || event.pointerId !== drag.pointerId) return;
      drag.lastClientX = event.clientX;
      drag.lastClientY = event.clientY;

      if (!drag.started) {
        const distance = Math.hypot(
          event.clientX - drag.startClientX,
          event.clientY - drag.startClientY
        );
        if (distance < OVERLAY_DRAG_START_DISTANCE_PX) return;

        drag.started = true;
        setOverlayInteractionActive(true);
        state.suppressLookupClickUntil = Date.now() + 650;
        state.lookupAbortSeq += 1;
        closeLookupPopover();
        state.overlay?.classList.add('ytbbi-dragging');
        try { state.overlayCard?.setPointerCapture?.(event.pointerId); } catch (_error) {}
      }

      event.preventDefault();
      event.stopPropagation();
      const leftPx = event.clientX - drag.offsetX;
      const topPx = event.clientY - drag.offsetY;
      setDraggedOverlayPosition(leftPx, topPx, drag.overlayRect, false);
    };

    const onPointerUp = (event) => finishDrag(event, false);
    const onPointerCancel = (event) => finishDrag(event, true);
    const cleanupDocumentDragListeners = () => {
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerCancel, true);
    };

    state.overlayCard.addEventListener('pointerdown', (event) => {
      if (state.overlay?.classList.contains('ytbbi-compact')) return;
      if (event.button !== undefined && event.button !== 0) return;
      if (event.isPrimary === false) return;

      const player = findPlayer();
      const overlay = state.overlay;
      if (!player || !overlay) return;

      const overlayRect = overlay.getBoundingClientRect();
      setOverlayInteractionActive(true);
      state.dragState = {
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        lastClientX: event.clientX,
        lastClientY: event.clientY,
        offsetX: event.clientX - overlayRect.left,
        offsetY: event.clientY - overlayRect.top,
        overlayRect,
        started: false
      };

      // Keep pointer interactions on the subtitle card from reaching YouTube's
      // player while preserving a normal click for vocabulary lookup.
      event.stopPropagation();
      state.dragDocumentCleanup?.();
      document.addEventListener('pointermove', onPointerMove, true);
      document.addEventListener('pointerup', onPointerUp, true);
      document.addEventListener('pointercancel', onPointerCancel, true);
      state.dragDocumentCleanup = cleanupDocumentDragListeners;
    });

    state.overlayCard.addEventListener('click', (event) => {
      if (Date.now() < state.suppressLookupClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!event.target.closest?.('.ytbbi-word')) event.stopPropagation();
    });

    state.dragHandle.addEventListener('dblclick', (event) => {
      event.preventDefault();
      event.stopPropagation();
      clearOverlayPositionForCurrentVideo();
      applyOverlayPositionForCurrentVideo();
    });
  };

  const getVideoElement = () => selectActiveVideoElement();

  const getVideoCurrentMs = () => {
    const video = getVideoElement();
    const seconds = Number(video?.currentTime || 0);
    return Number.isFinite(seconds) ? Math.max(0, Math.round(seconds * 1000)) : 0;
  };

  const isVideoPaused = () => {
    const video = getVideoElement();
    return !!video && (video.paused || video.ended);
  };


  const resetVisibleBufferState = (clearCommitted = true) => {
    state.visibleBufferText = '';
    state.visibleBufferStartedAt = 0;
    state.visibleBufferUpdatedAt = 0;
    state.lastVisibleRawText = '';
    state.visibleProgressiveScore = 0;
    state.visibleProgressiveMode = false;
    clearTimeout(state.visibleBufferTimer);
    clearTimeout(state.emptyCaptionTimer);
    if (clearCommitted) {
      state.visibleBufferCommittedText = '';
      state.visibleRecentCommittedSegments = [];
    }
  };

  const invalidateUpcomingPrefetch = ({ stopActive = false } = {}) => {
    state.prefetchGeneration += 1;
    state.prefetchLeadStart = null;
    state.prefetchLeadReady = false;
    state.prefetchError = '';
    state.transcriptPrefetchingKeys.clear();
    clearTimeout(state.prefetchTimer);
    state.prefetchTimer = null;
    sendMessage({ type: 'YTBBI_CANCEL_PREFETCH', contextId: `${getVideoId()}|${state.prefetchGeneration}`, stopActive }).catch(() => undefined);
  };

  const resetTranscriptState = ({ stopActive = false } = {}) => {
    clearCaptionDisplayState(true);
    state.transcriptFetchController?.abort();
    state.transcriptFetchController = null;
    state.transcriptRetryAfter = 0;
    state.trackProbeAfter = 0;
    invalidateUpcomingPrefetch({ stopActive });
    state.transcriptKey = '';
    state.youtubeTrack = '';
    state.transcriptLoadingKey = '';
    state.transcriptLoadStartedAt = 0;
    state.transcriptSeq += 1;
    state.transcriptCues = [];
    state.transcriptRawCues = [];
    state.transcriptVideoId = '';
    state.transcriptTrackLang = '';
    state.transcriptIsAuto = false;
    state.styledTrack = false;
    state.subtitleSkipUntilMs = 0;
    state.currentStableCaptionKey = '';
    state.transcriptPrefetchingKeys = new Set();
    state.transcriptPrefetchRetryAfter = new Map();
    state.transcriptPrefetchRetryAttempts = new Map();
    state.lastTranscriptIndex = -1;
  };

  const detectCaptionLanguage = (text) => {
    const value = String(text || '');
    if (/[\u3040-\u30ff]/.test(value)) return 'ja';
    if (/[\uac00-\ud7af]/.test(value)) return 'ko';
    if (/[A-Za-z]/.test(value)) return 'en';
    if (/[\u4e00-\u9fff]/.test(value)) return 'zh';
    return 'auto';
  };


  const cloneJson = (value) => {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (_error) {
      return null;
    }
  };

  const installPageBridge = () => {
    if (state.bridgeInstalled) return;
    state.bridgeInstalled = true;

    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const message = event.data;
      if (!message || typeof message !== 'object') return;
      if (!String(message.type || '').startsWith('YTBBI_BRIDGE_')) return;

      if (message.type === 'YTBBI_BRIDGE_PLAYER_DATA') {
        const previousVideoId = state.pageVideoId;
        const previousSelectedKey = getTrackSelectionKey(state.pageSelectedTrack);
        state.pageVideoId = normalizeText(message.videoId || message.playerResponse?.videoDetails?.videoId || '');
        state.pagePlayerResponse = message.playerResponse ? cloneJson(message.playerResponse) : null;
        voice?.refresh(state.playerToggleButton);
        state.pageSelectedTrack = message.selectedTrack ? cloneJson(message.selectedTrack) : null;
        state.pageAudioTrack = message.audioTrack ? cloneJson(message.audioTrack) : null;

        const selectedKey = getTrackSelectionKey(state.pageSelectedTrack);
        if (selectedKey !== previousSelectedKey && pageBridgeMatchesCurrentVideo()) {
          resetTranscriptState();
          state.lookupAbortSeq += 1;
          closeLookupPopover();
        }
        if (state.pageVideoId !== previousVideoId || selectedKey !== previousSelectedKey) scheduleCaptionRead();

        if (message.requestId && state.bridgeRequests.has(message.requestId)) {
          state.bridgeRequests.get(message.requestId)({
            videoId: state.pageVideoId,
            playerResponse: state.pagePlayerResponse,
            selectedTrack: state.pageSelectedTrack,
            audioTrack: state.pageAudioTrack
          });
          state.bridgeRequests.delete(message.requestId);
        }
      }

      if (message.type === 'YTBBI_BRIDGE_TIMEDTEXT_URL' && message.url) {
        rememberTimedtextUrl(message.url);
      }
    });

    try {
      const script = document.createElement('script');
      script.src = EXT.runtime.getURL('page-bridge.js');
      script.async = false;
      script.onload = () => script.remove();
      script.onerror = () => script.remove();
      (document.documentElement || document.head || document.body).appendChild(script);
    } catch (error) {
      log('page bridge injection failed', error);
    }
  };

  const requestPagePlayerData = () => new Promise((resolve) => {
    const requestId = `req-${Date.now()}-${++state.bridgeRequestSeq}`;
    const timer = setTimeout(() => {
      if (state.bridgeRequests.has(requestId)) {
        state.bridgeRequests.delete(requestId);
        resolve({ videoId: state.pageVideoId, playerResponse: state.pagePlayerResponse, selectedTrack: state.pageSelectedTrack, audioTrack: state.pageAudioTrack });
      }
    }, 800);
    state.bridgeRequests.set(requestId, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
    window.postMessage({ type: 'YTBBI_CONTENT_GET_PLAYER_DATA', requestId }, '*');
  });

  const rememberTimedtextUrl = (rawUrl) => {
    try {
      const url = new URL(String(rawUrl), location.href);
      if (!/\/api\/timedtext|\/timedtext/.test(url.pathname)) return;
      const value = url.toString();
      state.observedTimedtextUrls = [value, ...state.observedTimedtextUrls.filter((item) => item !== value)].slice(0, 12);
      log('observed timedtext', url.searchParams.get('lang'));
    } catch (_error) {
      // Ignore malformed URL.
    }
  };

  const addTimedtextTokenHints = (url) => {
    const observed = state.observedTimedtextUrls.find((item) => {
      try {
        const src = new URL(item);
        const lang = src.searchParams.get('lang');
        return src.searchParams.get('v') === url.searchParams.get('v')
          && (!lang || !url.searchParams.get('lang') || lang === url.searchParams.get('lang'));
      } catch (_error) {
        return false;
      }
    });
    if (!observed) return url;

    try {
      const src = new URL(observed);
      ['pot', 'c', 'cver', 'cpn', 'signatureTimestamp', 'key'].forEach((name) => {
        const value = src.searchParams.get(name);
        if (value && !url.searchParams.get(name)) url.searchParams.set(name, value);
      });
    } catch (_error) {
      // Ignore token copy failures.
    }
    return url;
  };

  const extractJsonObjectAfterMarker = (source, marker) => {
    const text = String(source || '');
    const markerIndex = text.indexOf(marker);
    if (markerIndex < 0) return null;

    const start = text.indexOf('{', markerIndex);
    if (start < 0) return null;

    let depth = 0;
    let inString = false;
    let quote = '';
    let escaped = false;

    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === quote) {
          inString = false;
        }
        continue;
      }

      if (ch === '"' || ch === "'") {
        inString = true;
        quote = ch;
        continue;
      }

      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(text.slice(start, i + 1));
          } catch (_error) {
            return null;
          }
        }
      }
    }

    return null;
  };

  const getInitialPlayerResponse = () => {
    if (state.pagePlayerResponse?.captions && responseMatchesCurrentVideo(state.pagePlayerResponse)) return state.pagePlayerResponse;

    try {
      const pageWindow = window.wrappedJSObject || window;
      const direct = pageWindow.ytInitialPlayerResponse;
      if (direct?.captions && responseMatchesCurrentVideo(direct)) return cloneJson(direct);
    } catch (_error) {
      // Content scripts may not be allowed to read page globals; script parsing below is the fallback.
    }

    try {
      const pageWindow = window.wrappedJSObject || window;
      const rawPlayerResponse = pageWindow.ytplayer?.config?.args?.raw_player_response;
      if (rawPlayerResponse) {
        const parsed = typeof rawPlayerResponse === 'string' ? JSON.parse(rawPlayerResponse) : rawPlayerResponse;
        if (parsed?.captions && responseMatchesCurrentVideo(parsed)) return cloneJson(parsed);
      }
    } catch (_error) {
      // Some YouTube layouts expose caption tracks through ytplayer config instead of ytInitialPlayerResponse.
    }

    const scripts = Array.from(document.scripts || []).reverse();
    for (const script of scripts) {
      const text = script.textContent || '';
      if (!text.includes('ytInitialPlayerResponse')) continue;
      const response = extractJsonObjectAfterMarker(text, 'ytInitialPlayerResponse');
      if (response?.captions && responseMatchesCurrentVideo(response)) return response;
    }
    return null;
  };

  const getCaptionTracks = () => {
    const response = getInitialPlayerResponse();
    const tracks = response?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    return Array.isArray(tracks) ? tracks.filter((track) => track?.baseUrl) : [];
  };

  const chooseCaptionTrack = (tracks, captionText) => {
    if (hasPageSelectedTrackForCurrentVideo()) {
      const selection = state.pageSelectedTrack;
      const id = selection.vssId || selection.vss_id || selection.id;
      const matchesLanguage = (track) => track.languageCode === selection.languageCode;
      const track = selection.baseUrl ? selection
        : (id && tracks.find((track) => track.vssId === id || track.vss_id === id || track.id === id))
          || tracks.find((track) => matchesLanguage(track) && (track.kind || '') === (selection.kind || ''))
          || (!selection.kind && tracks.find(matchesLanguage));
      if (!track?.baseUrl) return null;
      const translated = getTrackTranslationLanguage(selection);
      if (!translated) return track;
      const url = new URL(track.baseUrl);
      url.searchParams.set('tlang', translated);
      return { ...track, baseUrl: url.toString() };
    }
    if (!tracks.length) return null;
    const detected = detectCaptionLanguage(captionText);
    const normalizedDetected = detected.split('-')[0];

    const langMatch = tracks.find((track) => {
      const lang = String(track.languageCode || '').toLowerCase();
      return normalizedDetected !== 'auto' && lang.split('-')[0] === normalizedDetected;
    });
    if (langMatch) return langMatch;

    const manual = tracks.find((track) => track.kind !== 'asr');
    return manual || tracks[0];
  };

  const stripCaptionMarkup = (text) => normalizeText(String(text || '')
    .replace(/\{\\an\d+\}/g, '')
    .replace(/<[^>]+>/g, '')
  );

  const getEventText = (event) => stripCaptionMarkup((event?.segs || []).map((seg) => seg.utf8 || '').join(''));

  // Styled manual tracks can encode a single title as hundreds of overlapping
  // outline/fade frames. Use JSON3 for translation planning only. YouTube owns
  // the actual frame timing, original type and animated window positions.
  const cleanStyledText = (text) => normalizeText(text.replace(/[\u200b\ufeff]/g, ''));
  const hasStyledWindows = (data) => data?.events?.some(event => {
    const pos = data.wpWinPositions?.[event.wpWinPosId];
    const customInk = event.segs?.some(seg => {
      const pen = data.pens?.[seg.pPenId];
      return pen && (pen.etEdgeType || (pen.boBackAlpha > 0 && pen.bcBackColor > 0)
        || (pen.fcForeColor != null && pen.fcForeColor !== 0xffffff && pen.foForeAlpha !== 0));
    });
    return !!customInk || !!pos && ((pos.apPoint ?? 7) !== 7 || (pos.ahHorPos ?? 50) !== 50
      || (pos.avVerPos ?? 100) < 90 || event.segs?.some(s => s.utf8?.includes('\u200b')));
  });

  // Keep decorative markers out of the translation request.
  const styledLine = (raw) => {
    const source = cleanStyledText(raw);
    const prefix = source.match(/^(?:\*\s+|[^\p{L}\p{N}]*?(?:<-+|←|◀)\s*)/u)?.[0] || '';
    // Emphasis in dialogue is often mistaken for a technical acronym.
    const text = source.slice(prefix.length).replace(/\b(?:SOUL|LOVE|DIE|BE|ANYONE|YOU|YOUR|WE|ARE|THE|NOT|YES|ALL|WHY|WHAT|HOW|KILL)\b/g,
      word => word.toLowerCase());
    return { source, prefix, text, label: /<-|←|◀/.test(prefix) };
  };

  const compactStyled = text => text.replace(/\s/g, '');
  const styledWords = new Intl.Segmenter('zh-Hant', { granularity: 'word' });
  // A manual line break is often just typesetting. Never join separate
  // windows, speakers, credit entries, or a question with its answer.
  const styledSentences = (block) => {
    const sentences = [];
    let previous;
    for (const raw of block.split('\n')) {
      const line = styledLine(raw);
      if (!line.source) { previous = null; continue; }
      const separate = line.prefix || /^(?:[-–—]\s|[@♪♫\[【"“]|https?:|[\w-]+\.\w{2,})/u.test(line.source);
      if (previous && !previous.label && !separate && !endsWithSegmentBoundary(previous.source)
          && !/[\]】]$|@/u.test(previous.source)
          && (/^[\p{Ll}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(line.source)
            || endsWithSoftBoundary(previous.source)
            || (previous.source.includes(' ') && endsWithSegmentBoundary(line.source)))) {
        previous.parts ??= [styledLine(previous.source)];
        previous.parts.push(line);
        previous.text = joinTimedCaptionText(previous.text, line.text);
        previous.source = joinTimedCaptionText(previous.source, line.source);
      } else {
        previous = line;
        sentences.push(line);
      }
    }
    return sentences;
  };

  // Prefer a clause boundary over matching the English line count. A short
  // translation can fit on one line; never split a word to fill a row.
  const splitStyledChinese = (text, maxRows) => {
    if (maxRows < 2 || text.length < 9 || !/\p{Script=Han}/u.test(text)) return [text];
    const rows = [];
    let rest = text;
    while (rows.length + 1 < maxRows && rest.length >= 9) {
      const remaining = Math.min(maxRows - rows.length, Math.max(2, Math.ceil(rest.length / 12)));
      const ideal = rest.length / remaining;
      let cut = 0, best = Infinity;
      // Browser dictionaries differ. Also consider punctuation and explicit
      // subject/predicate boundaries when the segmenter joins several words.
      const candidates = new Set();
      for (const part of styledWords.segment(rest)) if (part.isWordLike) candidates.add(part.index);
      for (const match of rest.matchAll(/(?:[，。！？；：、,;:!?]|者(?=[有無會可不應需將能])|的人|人們|之后|之後)\s*/gu)) {
        candidates.add(match.index + match[0].length);
      }
      for (const index of candidates) {
        if (index < 3 || rest.length - index < 4) continue;
        const left = rest.slice(0, index).trimEnd(), right = rest.slice(index);
        if (/[（「『【的與和或把被在向對從將讓這那每個]$/u.test(left)
            || /^[的了嗎呢吧著過]/u.test(right)) continue;
        const clause = /[，。！？；：、,;:!?]$/u.test(left);
        const phrase = /(?:者|的人|人們|之后|之後)$/u.test(left)
          || /^(?:就|再也|永遠|不會|但是|可是|所以|才會|卻|便|而且)/u.test(right);
        const score = Math.abs(index - ideal) - (clause ? 8 : phrase ? 5 : 0);
        if (score < best) { best = score; cut = index; }
      }
      if (!cut || (rest.length <= 13 && best >= 0)) break;
      rows.push(rest.slice(0, cut).trimEnd());
      rest = rest.slice(cut).trimStart();
    }
    rows.push(rest);
    return rows;
  };

  const styledRows = (line, same, lookup) => {
    if (same) return (line.parts || [line]).map(part => ({ ...part, translated: localCaptionText(part.source) }));
    const translated = lookup(line.text);
    if (!translated || !line.parts) return [{ ...line, translated }];
    if (line.layout?.translated === translated) return line.layout.rows;
    const chunks = LANG.baseLanguage(getCaptionTargetLang()) === 'zh'
      ? splitStyledChinese(translated, line.parts.length) : [translated];
    const rows = chunks.map((chunk, index) => {
      const boundary = i => Math.round(i * line.parts.length / chunks.length);
      const source = line.parts.slice(boundary(index), boundary(index + 1))
        .map(part => part.source).reduce(joinTimedCaptionText);
      return { source, prefix: index === 0 ? line.prefix : '', translated: chunk };
    });
    line.layout = { translated, rows };
    return rows;
  };

  const revealStyledLine = (source, visible, translation) => {
    if (visible <= 0 || !translation) return '';
    if (visible >= compactStyled(source).length) return translation;
    // Map source word beats to target words. A short word such as "or"
    // still gets a beat even when the previous word was much longer.
    const words = source.split(/\s+/);
    let beats = 0;
    for (const word of words) {
      if (visible <= 0) break;
      beats += Math.min(1, visible / word.length);
      visible -= word.length;
    }
    const units = [];
    for (const part of styledWords.segment(translation)) {
      if (part.isWordLike || !units.length) units.push(part.segment);
      else units[units.length - 1] += part.segment;
    }
    // Keep the last word until the source line finishes, including on seek.
    const count = Math.max(1, Math.min(units.length - 1,
      Math.round(units.length * beats / words.length)));
    return units.slice(0, count).join('').trimEnd();
  };

  const styledOutput = (lines, visible, same, native, lookup) => {
    const rows = [];
    const full = [];
    let waitingForEarlierLine = false;
    for (const line of lines.flatMap(item => styledRows(item, same, lookup))) {
      const length = compactStyled(line.source).length;
      const shown = Math.min(length, Math.max(visible, 0));
      visible -= length;
      const { translated } = line;
      const prefix = same ? '' : line.prefix;
      const bodySource = line.source.slice(prefix.length);
      const duplicate = native && translated === bodySource;
      // The original label already draws the icon and arrow.
      const marker = native && line.label ? '' : prefix;
      full.push(!duplicate && translated ? marker + translated : '');
      // Independent requests can finish out of order after a seek.
      if (!translated && shown > 0 && bodySource) waitingForEarlierLine = true;
      const body = waitingForEarlierLine ? '' :
        revealStyledLine(bodySource, shown - compactStyled(prefix).length, translated);
      rows.push(!duplicate && body ? marker + body : '');
    }
    return { text: rows.join('\n').trim(), full: full.join('\n').trim() };
  };

  // Some lyric tracks encode one sentence as short, consecutive title
  // cards. Keep their individual windows, but pretranslate the full phrase.
  const prepareStyledLyrics = (cues) => {
    let run = [];
    const flush = () => {
      if (!run.length) return;
      let phrase = '', previous = '';
      for (const cue of run) {
        if (previous && cue.text.startsWith(previous + ' ')) {
          phrase = phrase.slice(0, -previous.length);
        } else if (phrase) phrase += ' ';
        previous = cue.text;
        phrase += previous;
        cue.lyricProgress = compactStyled(phrase).length;
      }
      // Standalone short acronyms (e.g. USB, NASA) keep their spelling.
      if (/[A-Z]{6,}/.test(phrase) || /\b(?:A|I|IN|ON|THE|OF|IS|MY|YOUR|TO|IT|AND|AT|FOR|WAS|BE)\b/.test(phrase)) {
        const text = phrase.toLowerCase();
        const lines = [{ source: phrase, prefix: '', text }];
        for (const cue of run) cue.lyricLines = lines;
      }
      run = [];
    };
    for (const cue of cues) {
      if (!/^[A-Z][A-Z '\u2019,!?.-]*$/.test(cue.text) || cue.lines.some(l => l.prefix)) {
        flush();
        continue;
      }
      const last = run.at(-1);
      if (last) {
        const gap = cue.startMs - last.endMs;
        const continuation = /\b(?:OF|ON|THE|IN|TO|A|WAS|IS|AND)$/.test(last.text);
        const overlappingTail = gap < 0 && continuation && cue.startMs > last.startMs
          && cue.endMs <= last.endMs + 50;
        if (gap > 100 || cue.startMs === last.startMs || (gap < -40 && !overlappingTail) || endsWithSegmentBoundary(last.text)
            || (!continuation && last.endMs - last.startMs > 750)
            || cue.startMs - run[0].startMs > 4500) flush();
      }
      run.push(cue);
    }
    flush();
  };

  const styledTranslationLines = cue => cue.lyricLines && LANG.baseLanguage(getCaptionTargetLang()) === 'zh'
    && LANG.baseLanguage(getCaptionSourceLanguage()) === 'en' ? cue.lyricLines : cue.lines;

  const styledTimeline = (events, pens = []) => {
    const cues = [];
    const recent = new Map();
    for (const event of events) {
      const startMs = Number(event.tStartMs || 0);
      const endMs = startMs + Math.max(1, Number(event.dDurationMs || 0));
      const raw = (event.segs || []).map(s => s.utf8 || '').join('').replace(/<[^>]+>/g, '').replace(/[\u200b\ufeff]/g, '');
      // Short dissolve frames punch holes into the same line with non-breaking
      // spaces and transparent letters. Never translate the damaged spelling.
      if (event.dDurationMs <= 120 && /\u00a0{2,}/.test(raw)
          && event.segs.some(s => pens[s.pPenId]?.foForeAlpha === 0)) continue;
      for (const block of raw.split(/\n(?:[^\S\n]*\n){2,}/)) {
        const text = cleanStyledText(block);
        if (!text || (styledBackdrop(text) && event.segs.some(s => {
          const pen = pens[s.pPenId];
          return pen?.boBackAlpha > 0 && pen.fcForeColor === pen.bcBackColor;
        })) || /^[,\\]+$/.test(text)) continue;
        const last = recent.get(text);
        if (last && startMs <= last.endMs + 100) {
          last.endMs = Math.max(last.endMs, endMs);
        } else {
          const lines = styledSentences(block);
          const cue = { text, lines, startMs, endMs, key: startMs + '|styled|' + text };
          cues.push(cue);
          recent.set(text, cue);
        }
      }
    }
    cues.sort((a, b) => a.startMs - b.startMs);
    prepareStyledLyrics(cues);
    return cues;
  };

  let styledLayer = null;
  let styledObserver = null;
  let styledMutations = null;
  let styledFrame = 0;
  const clearStyledCaptions = () => {
    if (!styledLayer) return;
    cancelAnimationFrame(styledFrame);
    styledFrame = 0;
    styledObserver.disconnect();
    styledMutations.disconnect();
    styledLayer.remove();
    styledLayer = null;
    document.documentElement.classList.remove('ytbbi-native-art');
  };

  // Project the changing foreground colors onto complete target graphemes.
  // Sampling by relative position keeps the highlight in the same part of
  // the line without breaking emoji, combining marks or punctuation.
  const styledGraphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const styledColorRuns = (text, palette) => {
    if (!palette.length || palette.every(color => color === palette[0])) return [];
    const chars = Array.from(styledGraphemes.segment(text), part => part.segment);
    const length = chars.filter(c => c.trim()).length;
    if (!length) return [];
    const samples = Array.from({ length }, (_, i) => palette[Math.floor((i + 0.5) * palette.length / length)]);
    // A one-letter flash can fall between two sample points in a shorter
    // translation. Keep at least one accent at the corresponding position.
    if (samples.every(color => color === samples[0])) {
      const accents = palette.map((_, i) => i).filter(i => palette[i] !== samples[0]);
      const at = accents[Math.floor(accents.length / 2)];
      samples[Math.floor(at * length / palette.length)] = palette[at];
    }
    let i = 0;
    const runs = [];
    for (const char of chars) {
      const color = char.trim() ? samples[i++] : runs.at(-1)?.color || samples[0];
      if (runs.at(-1)?.color === color) runs.at(-1).text += char;
      else runs.push({ text: char, color });
    }
    return runs;
  };

  const hasInk = color => color && color !== 'transparent' && !/^rgba\(.*,\s*0(?:\.0+)?\)$/.test(color);
  const styledBackdrop = text => /^X{6,}$/.test(text);
  const scaleStyledPixels = (value, ratio) => value.replace(/(-?[\d.]+)px/g, (_, n) => Number(n) * ratio + 'px');

  // Read the final player styles, including repeated shadows (glow) and
  // offset shadows (edges). Preserve foreground and background alpha separately.
  const styledInk = (style, win) => ({
    color: style.color,
    backgroundColor: hasInk(style.backgroundColor) ? style.backgroundColor : win.backgroundColor || 'transparent',
    textShadow: style.textShadow || 'none',
    boxShadow: style.boxShadow || 'none',
    webkitTextStroke: style.webkitTextStroke || '0px',
    fontStyle: style.fontStyle || 'normal',
    fontWeight: style.fontWeight || '600',
    textDecorationLine: style.textDecorationLine || 'none'
  });

  const paintStyledText = (node, text, box, ratio) => {
    const { palette, backing, echoes = [] } = box;
    const runs = styledColorRuns(text, palette);
    const key = JSON.stringify([text, palette[0], runs, backing, echoes, ratio]);
    if (node.renderKey === key) return;
    node.renderKey = key;
    const apply = (span, ink) => {
      const shadows = ink.textShadow === 'none' ? [] : [ink.textShadow];
      shadows.push(...echoes);
      let backgroundColor = hasInk(ink.backgroundColor) ? ink.backgroundColor : backing || 'transparent';
      if (!hasInk(backgroundColor) && !shadows.length && !parseFloat(ink.webkitTextStroke)) {
        const [r, g, b] = ink.color.match(/[\d.]+/g)?.map(Number) || [];
        backgroundColor = r * .299 + g * .587 + b * .114 < 120
          ? 'rgba(255,255,255,.8)' : 'rgba(0,0,0,.55)';
      }
      Object.assign(span.style, ink, { backgroundColor,
        textShadow: scaleStyledPixels(shadows.join(', ') || 'none', ratio),
        boxShadow: scaleStyledPixels(ink.boxShadow, ratio),
        webkitTextStroke: scaleStyledPixels(ink.webkitTextStroke, ratio) });
    };
    if (!runs.length) {
      apply(node, palette[0]);
      node.textContent = text;
      return;
    }
    node.removeAttribute('style');
    node.replaceChildren(...runs.map(run => {
      const span = document.createElement('span');
      apply(span, run.color);
      span.textContent = run.text;
      return span;
    }));
  };

  const readStyledBlocks = (player) => {
    const blocks = [];
    const inks = new Map();
    for (const win of player.querySelectorAll('.ytp-caption-window-container .caption-window')) {
      const windowStyle = getComputedStyle(win);
      let group = null;
      let blanks = 0;
      const lines = win.querySelectorAll('.caption-visual-line');
      for (const line of lines.length ? lines : [win]) {
        const text = cleanStyledText(line.textContent);
        if (!text) { blanks++; continue; }
        const rect = line.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        // textContent includes all the future words. YouTube uses both
        // transparent pens and visibility:hidden spans for progressive cues.
        const pens = Array.from(line.querySelectorAll('.ytp-caption-segment'));
        const shownPens = pens.filter(pen => pen.style.visibility !== 'hidden'
          && pen.style.opacity !== '0' && !/^rgba\(.*,\s*0(?:\.0+)?\)$/.test(pen.style.color))
          .filter(pen => cleanStyledText(pen.textContent));
        const visibleText = pens.length ? shownPens.map(pen => pen.textContent).join('') : text;
        const palette = (pens.length ? shownPens : [line]).flatMap(pen => {
          const ink = styledInk(getComputedStyle(pen), windowStyle);
          const key = JSON.stringify(ink);
          if (!inks.has(key)) inks.set(key, ink);
          return Array.from(compactStyled(cleanStyledText(pen.textContent)), () => inks.get(key));
        });
        const visible = compactStyled(cleanStyledText(visibleText)).length;
        if (!group || blanks >= 2) {
          const pen = shownPens[0] || pens.find(s => cleanStyledText(s.textContent)) || line;
          const style = getComputedStyle(pen);
          // A short label can share a window with a much wider dialogue.
          const anchor = pens.length && styledLine(text).label ? pen.getBoundingClientRect() : rect;
          group = { text, visible, palette, left: anchor.left, top: rect.top, right: anchor.right, bottom: rect.bottom,
            align: win.style.textAlign || 'center', size: parseFloat(style.fontSize),
            color: style.color, alpha: Number(style.color.match(/^rgba\(.*,\s*([\d.]+)\)$/)?.[1] ?? 1) };
          blocks.push(group);
        } else {
          group.text += ' ' + text;
          group.visible += visible;
          group.palette.push(...palette);
          group.bottom = rect.bottom;
          group.left = Math.min(group.left, rect.left);
          group.right = Math.max(group.right, rect.right);
        }
        blanks = 0;
      }
    }
    // Solid X runs can form a separate coloured speech bubble behind the text.
    const backdrops = blocks.filter(b => styledBackdrop(b.text) && hasInk(b.palette[0]?.backgroundColor)
      && b.palette[0].color === b.palette[0].backgroundColor);
    const distinct = [];
    for (const box of blocks) {
      if (!box.visible || !box.palette.length || backdrops.includes(box)) continue;
      const layer = distinct.find(a => a.text === box.text
        && Math.abs(a.left - box.left) < Math.max(6, box.size * 0.8)
        && Math.abs(a.top - box.top) < Math.max(6, box.size * 0.4));
      if (!layer) distinct.push(box);
      else if (box.color !== layer.color || box.left !== layer.left || box.top !== layer.top) {
        const offsets = layer.offsets || [];
        offsets.push({ left: layer.left, top: layer.top, color: layer.color });
        Object.assign(layer, box, { offsets });
      }
    }
    for (const box of distinct) {
      const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
      const bg = backdrops.find(b => b.left <= x && x <= b.right && b.top <= y && y <= b.bottom);
      box.backing = bg?.palette[0].backgroundColor;
      box.echoes = box.offsets?.map(o => o.color + ' ' + (o.left - box.left) + 'px ' + (o.top - box.top) + 'px');
    }
    return distinct;
  };

  const styledPlacement = (box, width, height, bounds, obstacles, replace) => {
    const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
    const x = box.align === 'left' ? box.left : box.align === 'right' ? box.right - width
      : (box.left + box.right - width) / 2;
    const y = (box.top + box.bottom - height) / 2;
    const below = [x, box.bottom + 4], above = [x, box.top - height - 4];
    const sides = [[box.right + 8, y], [box.left - width - 8, y]];
    const choices = box.label ? [...sides, above, below] : [below, above, ...sides];
    if (replace) choices.unshift([x, y]);
    let best;
    for (const [px, py] of choices) {
      const left = clamp(px, bounds.left, bounds.right - width);
      const top = clamp(py, bounds.top, bounds.bottom - height);
      const right = left + width, bottom = top + height;
      const overlap = obstacles.reduce((sum, b) => sum
        + Math.max(0, Math.min(right, b.right) - Math.max(left, b.left))
        * Math.max(0, Math.min(bottom, b.bottom) - Math.max(top, b.top)), 0);
      const score = overlap * 100 + Math.abs(left - px) + Math.abs(top - py);
      if (!best || score < best.score) best = { left, top, right, bottom, score };
      if (!score) break;
    }
    return best;
  };

  const drawStyledCaptions = () => {
    styledFrame = 0;
    if (!styledLayer?.isConnected) return;
    const player = styledLayer.parentElement;
    const same = isCaptionInTargetLanguage();
    const { showOriginal, showTranslation, fontSize } = state.settings;
    const native = showOriginal && !(same && showTranslation && LANG.chineseScript(getCaptionTargetLang()));
    document.documentElement.classList.toggle('ytbbi-native-art', native);
    // YouTube also renders language/settings notices in caption windows.
    // Only translate text from this track, never transient player UI.
    const blocks = [];
    const now = getVideoCurrentMs();
    for (const box of readStyledBlocks(player)) {
      const cue = state.transcriptCues.find(c => c.startMs <= now + 160 && c.endMs >= now - 160
        && compactStyled(c.text) === compactStyled(box.text));
      if (!cue) continue;
      // During a scatter effect several partial copies of one sentence can
      // appear far apart. Retain a single readable translation on the fullest.
      const partial = box.visible < compactStyled(box.text).length;
      const prior = partial && blocks.find(b => b.cue === cue && b.partial && !cue.lyricLines);
      if (prior) {
        if (box.visible > prior.fragmentLength) {
          Object.assign(prior, box, { fragmentLength: box.visible });
        }
        prior.visible = compactStyled(box.text).length;
        continue;
      }
      box.cue = cue;
      box.fragmentLength = box.visible;
      box.partial = partial;
      box.lines = styledTranslationLines(cue);
      if (box.lines === cue.lyricLines) {
        if (!box.visible) continue;
        box.visible += cue.lyricProgress - compactStyled(cue.text).length;
        const earlier = blocks.find(b => b.lines === box.lines);
        if (earlier) {
          earlier.visible = Math.max(earlier.visible, box.visible);
          earlier.top = Math.min(earlier.top, box.top);
          earlier.left = Math.min(earlier.left, box.left);
          earlier.right = Math.max(earlier.right, box.right);
          earlier.bottom = Math.max(earlier.bottom, box.bottom);
          continue;
        }
      }
      box.label = cue.lines.length === 1 && cue.lines[0].label;
      blocks.push(box);
    }
    const visibleStyledTexts = blocks.flatMap(box => box.lines.map(line => line.text)).filter(Boolean);
    // A seek can land on a very short cue. Never wait for an entire batch
    // of future credits before requesting the currently visible dialogue.
    if (!same && showTranslation && !state.subtitleWait && !ownsYouTubeTranslation()) {
      for (const text of new Set(visibleStyledTexts)) {
        const key = 'styled|' + text;
        if (getDisplayCachedTranslation(text) || state.displayTranslationInflight.has(makeDisplayTranslationKey(text))
            || (state.transcriptPrefetchRetryAfter.get(key) || 0) > Date.now()) continue;
        const generation = state.prefetchGeneration;
        requestDisplayTranslation(text).then(scheduleStyledDraw).catch(() => {
          if (generation === state.prefetchGeneration) schedulePrefetchRetry(key);
        });
      }
    }
    const area = styledLayer.getBoundingClientRect();
    const bounds = { left: area.left + 6, right: area.right - 6, top: area.top + 5,
      bottom: area.bottom - (player.classList.contains('ytp-autohide') ? 6 : Math.min(64, area.height * 0.16)) };
    const occupied = native ? [...blocks] : [];
    let count = 0;
    for (const box of blocks) {
      if (!showTranslation || (same && native)) continue;
      const { text, full } = styledOutput(box.lines, box.visible, same, native, getDisplayCachedTranslation);
      if (!text.trim()) continue;
      let el = styledLayer.children[count++];
      if (!el) {
        el = document.createElement('div');
        el.dir = 'auto';
        el.append(document.createElement('span'));
        styledLayer.append(el);
      }
      // Size to the finished lines so each new word doesn't move the anchor.
      if (el.dataset.measure !== full) el.dataset.measure = full;
      const size = Math.max(12, Math.min(area.height * 0.075, (box.size || 18) * fontSize / 18));
      const maxWidth = Math.min(area.width - 16, Math.max(area.width * 0.45, (box.right - box.left) * 1.18));
      paintStyledText(el.firstChild, text, box, size / (box.size || 18));
      Object.assign(el.style, { fontSize: size + 'px', maxWidth: maxWidth + 'px', textAlign: box.align });
      let pos = styledPlacement(box, el.offsetWidth, el.offsetHeight, bounds, occupied, !native);
      // Long credits may need the full player width on narrow screens.
      if (pos.score > 100 && maxWidth < area.width - 16) {
        el.style.maxWidth = (area.width - 16) + 'px';
        const wide = styledPlacement(box, el.offsetWidth, el.offsetHeight, bounds, occupied, !native);
        if (wide.score < pos.score) pos = wide;
        else el.style.maxWidth = maxWidth + 'px';
      }
      el.style.transform = 'translate(' + Math.round(pos.left - area.left) + 'px,' + Math.round(pos.top - area.top) + 'px)';
      occupied.push(pos);
    }
    while (styledLayer.childElementCount > count) styledLayer.lastChild.remove();
    if (styledLayer.captionRoot?.getAnimations?.({ subtree: true }).some(a => a.playState === 'running')) {
      scheduleStyledDraw();
    }
  };

  const scheduleStyledDraw = () => {
    if (styledLayer && !styledFrame) styledFrame = requestAnimationFrame(drawStyledCaptions);
  };

  const showStyledCaptions = () => {
    const player = findPlayer();
    if (!player) return;
    if (styledLayer?.parentElement !== player) {
      clearCaptionDisplayState(true);
      styledLayer = document.createElement('div');
      styledLayer.className = 'ytbbi-styled';
      markNoTranslate(styledLayer);
      player.append(styledLayer);
      styledObserver = new ResizeObserver(scheduleStyledDraw);
      styledObserver.observe(player);
      styledMutations = new MutationObserver(scheduleStyledDraw);
    }
    const container = player.querySelector('.ytp-caption-window-container');
    if (container && styledLayer.captionRoot !== container) {
      styledLayer.captionRoot = container;
      styledMutations.disconnect();
      styledMutations.observe(container, { subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    }
    scheduleStyledDraw();
    scheduleUpcomingPrefetch('');
  };

  const upcomingStyledCues = () => {
    const now = getVideoCurrentMs();
    const texts = new Map();
    for (const cue of state.transcriptCues) {
      if (cue.endMs < now || cue.startMs > now + 30000) continue;
      if (!state.subtitleWait && cue.startMs <= now) continue;
      for (const { text } of styledTranslationLines(cue)) {
        if (text) texts.set(text, { text, startMs: cue.startMs, endMs: cue.endMs, key: 'styled|' + text });
      }
    }
    return Array.from(texts.values()).filter(cue => canPrefetchCue(cue, Date.now())).slice(0, 6);
  };

  const parseJson3Transcript = (data) => {
    const events = Array.isArray(data?.events) ? data.events : [];
    return events.map((event) => {
      const text = getEventText(event);
      const startMs = Number(event.tStartMs || 0);
      const durationMs = Number(event.dDurationMs || 0);
      return {
        startMs,
        endMs: startMs + Math.max(durationMs, 900),
        text,
        key: `${startMs}|${text}`,
        rawEvent: event
      };
    }).filter((cue) => cue.text && Number.isFinite(cue.startMs));
  };

  const detectYouTubeCaptionFormat = (data, track = {}) => {
    const events = Array.isArray(data?.events) ? data.events : [];
    const withOffsets = events.filter((event) => Array.isArray(event?.segs) && event.segs.some((seg) => Number.isFinite(Number(seg.tOffsetMs))));
    const lineTexts = events.map(getEventText).filter(Boolean);
    let progressivePairs = 0;
    for (let i = 1; i < Math.min(lineTexts.length, 80); i += 1) {
      if (looksLikeProgressiveCaption(lineTexts[i - 1], lineTexts[i])) progressivePairs += 1;
    }
    const trackName = normalizeText(track.name?.simpleText || track.name?.runs?.map((run) => run.text).join('') || '');
    const isAsr = track.kind === 'asr' || /auto|自動|自動產生|automatic|generated/i.test(trackName);
    if (isAsr && progressivePairs >= 3) return 'scrolling-asr';
    if (isAsr && withOffsets.length >= Math.max(2, Math.floor(events.length * 0.25))) return 'karaoke-asr';
    return isAsr ? 'asr-standard' : 'standard';
  };

  // Titles and Latin abbreviations end with "." but do not end a sentence.
  const NON_TERMINAL_ABBREVIATION = /(?:^|[\s(\[“"'])(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|approx|vol|fig|inc|ltd|corp|dept|gov|sgt|capt|rev|mt|jan|feb|apr|jun|jul|aug|sept|oct|nov)\.$/i;
  const INITIALISM = /(?:^|[\s(])(?:[A-Za-z]\.){2,3}$/;

  const endsWithAbbreviation = (text) => {
    const value = normalizeText(text);
    if (!value.endsWith('.')) return false;
    return NON_TERMINAL_ABBREVIATION.test(value) || INITIALISM.test(value);
  };

  const endsWithSegmentBoundary = (text) => {
    const value = normalizeText(text);
    return /[.!?。！？…」』”")]$/.test(value) && !endsWithAbbreviation(value);
  };

  const endsWithSoftBoundary = (text) => /[,，、]$/.test(normalizeText(text));

  const segmentationWordCount = (text) => normalizeText(text).match(/[\p{L}\p{N}']+/gu)?.length || 0;

  const segmentationHasCjk = (text) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(String(text || ''));

  const isReadableSoftBoundary = (text, durationMs = 0) => {
    const value = normalizeText(text);
    if (!endsWithSoftBoundary(value)) return false;
    if (segmentationHasCjk(value)) {
      const cjkLength = value.replace(/\s+/g, '').length;
      return cjkLength >= 10 && (durationMs >= 900 || cjkLength >= 16);
    }
    const words = segmentationWordCount(value);
    return words >= 6 && (durationMs >= 1200 || value.length >= 32);
  };

  const exceedsReadableSegmentLimit = (text, durationMs = 0) => {
    const value = normalizeText(text);
    if (!value) return false;
    if (value.length >= 170) return true;
    if (!segmentationHasCjk(value) && segmentationWordCount(value) >= 24) return true;
    if (segmentationHasCjk(value) && value.replace(/\s+/g, '').length >= 48) return true;
    return durationMs >= 6500 && (segmentationHasCjk(value) || segmentationWordCount(value) >= 6);
  };

  // Han and Kana are written without spaces; Hangul and Latin scripts use them.
  const NO_SPACE_SCRIPT_END = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]$/u;
  const NO_SPACE_SCRIPT_START = /^[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/u;

  const joinTimedCaptionText = (left, right) => {
    const a = normalizeText(left);
    const b = normalizeText(right);
    if (!a) return b;
    if (!b) return a;
    if (NO_SPACE_SCRIPT_END.test(a) && NO_SPACE_SCRIPT_START.test(b)) return `${a}${b}`;
    if (/^[,，、.;:!?。！？…)\]」』”]/u.test(b)) return normalizeText(`${a}${b}`);
    if (/^['’]/u.test(b) && /[\p{L}\p{N}]$/u.test(a)) return normalizeText(`${a}${b}`);
    return normalizeText(`${a} ${b}`)
      .replace(/\s+([,，、.;:!?。！？…)\]」』”])/gu, '$1')
      .replace(/([(【「『“])\s+/gu, '$1');
  };

  const extractTimedTokensFromJson3 = (data) => {
    const events = Array.isArray(data?.events) ? data.events : [];
    const tokens = [];
    for (const event of events) {
      const eventStart = Number(event?.tStartMs || 0);
      const eventDuration = Math.max(0, Number(event?.dDurationMs || 0));
      const segs = Array.isArray(event?.segs) ? event.segs : [];
      if (!segs.length) continue;
      if (segs.some((seg) => Number.isFinite(Number(seg.tOffsetMs)))) {
        for (let i = 0; i < segs.length; i += 1) {
          const seg = segs[i];
          const text = stripCaptionMarkup(seg.utf8 || '');
          if (!normalizeText(text)) continue;
          const offset = Number(seg.tOffsetMs || 0);
          const nextOffset = Number(segs[i + 1]?.tOffsetMs);
          const startMs = eventStart + Math.max(0, offset);
          const endMs = eventStart + (Number.isFinite(nextOffset) ? Math.max(nextOffset, offset + 160) : Math.max(eventDuration, offset + 380));
          tokens.push({ startMs, endMs, text });
        }
      } else {
        const text = getEventText(event);
        if (text) tokens.push({ startMs: eventStart, endMs: eventStart + Math.max(eventDuration, 900), text });
      }
    }
    return tokens.sort((a, b) => a.startMs - b.startMs);
  };

  // v0.52: Build display-ready sentences from timed ASR tokens before playback.
  // Strong punctuation closes a sentence immediately. Commas are readable line
  // breaks only after enough semantic content, so fragments such as "I mean,"
  // remain attached to the following words. Every segment keeps the real first
  // and last token timestamps; no equal-time sentence splitting is used.
  const buildStableSegmentsFromTokens = (tokens) => {
    const result = [];
    let current = null;

    const flush = () => {
      if (!current) return;
      const text = normalizeText(current.text);
      if (text) {
        result.push({
          startMs: current.startMs,
          endMs: Math.max(current.endMs, current.startMs + 650),
          text,
          key: `${current.startMs}|tok-sentence|${text}`
        });
      }
      current = null;
    };

    for (const token of tokens) {
      const tokenText = normalizeText(token.text);
      if (!tokenText) continue;

      if (current) {
        const gap = token.startMs - current.endMs;
        const duration = current.endMs - current.startMs;
        const currentWords = segmentationWordCount(current.text);
        const pauseEndsPhrase =
          gap > 2200 ||
          (gap > 1350 && (segmentationHasCjk(current.text) || currentWords >= 6));
        if (
          endsWithSegmentBoundary(current.text) ||
          isReadableSoftBoundary(current.text, duration) ||
          pauseEndsPhrase ||
          exceedsReadableSegmentLimit(current.text, duration)
        ) {
          flush();
        }
      }

      if (!current) {
        current = {
          startMs: token.startMs,
          endMs: token.endMs,
          text: tokenText
        };
      } else {
        current.text = joinTimedCaptionText(current.text, tokenText);
        current.endMs = Math.max(current.endMs, token.endMs);
      }

      const duration = current.endMs - current.startMs;
      if (
        endsWithSegmentBoundary(current.text) ||
        isReadableSoftBoundary(current.text, duration) ||
        exceedsReadableSegmentLimit(current.text, duration)
      ) {
        flush();
      }
    }

    flush();
    return result;
  };



  const endsWithSentencePunctuation = (text) => {
    const value = normalizeText(text);
    return /[.!?。！？…」』”\)]$/.test(value) && !endsWithAbbreviation(value);
  };

  const hasCjk = (text) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(String(text || ''));

  const joinCaptionText = (left, right) => {
    const a = normalizeText(left);
    const b = normalizeText(right);
    if (!a) return b;
    if (!b) return a;
    if (a.endsWith(b)) return a;
    if (b.startsWith(a)) return b;

    // Remove small overlap such as "I have" + "have never" => "I have never".
    const aWords = a.split(/\s+/);
    const bWords = b.split(/\s+/);
    const maxOverlap = Math.min(6, aWords.length, bWords.length);
    for (let size = maxOverlap; size >= 1; size -= 1) {
      const tail = aWords.slice(-size).join(' ').toLowerCase();
      const head = bWords.slice(0, size).join(' ').toLowerCase();
      if (tail && tail === head) {
        return joinTimedCaptionText(a, bWords.slice(size).join(' '));
      }
    }

    return joinTimedCaptionText(a, b);
  };

  // Fallback for ASR tracks that do not expose per-token offsets. This follows
  // the same semantic boundaries as the timed-token path and intentionally
  // avoids equal-duration splitting, which caused subtitle timing drift.
  const mergeAutoGeneratedCues = (rawCues) => {
    const cues = (Array.isArray(rawCues) ? rawCues : [])
      .filter((cue) => cue?.text && Number.isFinite(cue.startMs))
      .sort((a, b) => a.startMs - b.startMs);

    const segments = [];
    let current = null;

    const flush = () => {
      if (!current || !current.text) return;
      const text = normalizeText(current.text);
      if (!text) return;
      segments.push({
        startMs: current.startMs,
        endMs: Math.max(current.endMs, current.startMs + 700),
        text,
        key: `${current.startMs}|stable-sentence|${text}`
      });
      current = null;
    };

    for (const cue of cues) {
      const text = normalizeText(cue.text);
      if (!text) continue;

      if (!current) {
        current = { startMs: cue.startMs, endMs: cue.endMs, text };
        continue;
      }

      const cur = normalizeText(current.text);
      const curKey = captionSimilarityKey(cur);
      const nextKey = captionSimilarityKey(text);
      const gap = cue.startMs - current.endMs;

      // Progressive ASR replacements should update the current sentence rather
      // than creating a new display cue for every added word.
      if (nextKey && curKey && (nextKey.startsWith(curKey) || nextKey.includes(curKey))) {
        current.text = text.length >= cur.length ? text : cur;
        current.endMs = Math.max(current.endMs, cue.endMs);
        const duration = current.endMs - current.startMs;
        if (
          endsWithSegmentBoundary(current.text) ||
          isReadableSoftBoundary(current.text, duration) ||
          exceedsReadableSegmentLimit(current.text, duration)
        ) {
          flush();
        }
        continue;
      }

      if (curKey && nextKey && curKey.includes(nextKey)) {
        current.endMs = Math.max(current.endMs, cue.endMs);
        continue;
      }

      const duration = current.endMs - current.startMs;
      const words = segmentationWordCount(cur);
      const pauseEndsPhrase =
        gap > 2300 ||
        (gap > 1450 && (segmentationHasCjk(cur) || words >= 6));

      if (
        endsWithSegmentBoundary(cur) ||
        isReadableSoftBoundary(cur, duration) ||
        pauseEndsPhrase ||
        exceedsReadableSegmentLimit(cur, duration)
      ) {
        flush();
        current = { startMs: cue.startMs, endMs: cue.endMs, text };
      } else {
        current.text = joinCaptionText(cur, text);
        current.endMs = Math.max(current.endMs, cue.endMs);
      }

      if (current) {
        const mergedDuration = current.endMs - current.startMs;
        if (
          endsWithSegmentBoundary(current.text) ||
          isReadableSoftBoundary(current.text, mergedDuration) ||
          exceedsReadableSegmentLimit(current.text, mergedDuration)
        ) {
          flush();
        }
      }
    }

    flush();
    return segments;
  };


  const isBracketedSoundCue = (text) => /^[\[(（【♪].*[\])）】♪]$/u.test(normalizeText(text));

  const exceedsManualMergeLimit = (text, durationMs) => {
    const value = normalizeText(text);
    if (value.length > MANUAL_MERGE_MAX_CHARS || durationMs > MANUAL_MERGE_MAX_DURATION_MS) return true;
    if (segmentationHasCjk(value)) return value.replace(/\s+/g, '').length > MANUAL_MERGE_MAX_CJK_CHARS;
    return segmentationWordCount(value) > MANUAL_MERGE_MAX_WORDS;
  };

  const mergeManualCues = (rawCues) => {
    const cues = (Array.isArray(rawCues) ? rawCues : [])
      .filter((cue) => cue?.text && Number.isFinite(cue.startMs))
      .sort((a, b) => a.startMs - b.startMs);
    const merged = [];
    let parts = [];
    let current = null;
    const flush = () => {
      if (!current) return;
      // A gap or length limit alone does not establish a complete sentence.
      if (!endsWithSegmentBoundary(current.text)) merged.push(...parts);
      else merged.push({ ...current, key: `${current.startMs}|manual-sentence|${current.text}` });
      current = null;
    };
    for (const cue of cues) {
      const text = normalizeText(cue.text);
      if (!text) continue;
      if (current) {
        const gap = cue.startMs - current.endMs;
        const joined = joinTimedCaptionText(current.text, text);
        const canMerge = !endsWithSegmentBoundary(current.text)
          && !isBracketedSoundCue(current.text) && !isBracketedSoundCue(text)
          && !/^[-–—]\s/.test(text)
          && gap <= MANUAL_MERGE_MAX_GAP_MS
          && !exceedsManualMergeLimit(joined, Math.max(current.endMs, cue.endMs) - current.startMs);
        if (canMerge) {
          parts.push(cue);
          current.text = joined;
          current.endMs = Math.max(current.endMs, cue.endMs);
          continue;
        }
        flush();
      }
      parts = [cue];
      current = { startMs: cue.startMs, endMs: cue.endMs, text };
    }
    flush();
    return merged;
  };

  const normalizeTranscriptCueWindows = (cues) => {
    const normalized = (Array.isArray(cues) ? cues : [])
      .filter((cue) => cue?.text && Number.isFinite(cue.startMs))
      .sort((a, b) => a.startMs - b.startMs);

    for (let index = 0; index < normalized.length; index += 1) {
      const cue = normalized[index];
      const next = normalized[index + 1];
      const minEnd = cue.startMs + 650;
      const naturalEnd = Math.max(Number(cue.endMs || 0), minEnd);

      // Keep the current sentence visible until shortly before the next one,
      // but never let a previous cue linger for multiple seconds after its
      // actual token window. A tiny overlap absorbs timer jitter.
      if (next) {
        const gapToNext = next.startMs - naturalEnd;
        cue.endMs = gapToNext <= CUE_BRIDGE_MAX_GAP_MS
          ? Math.min(next.startMs + 120, Math.max(naturalEnd, next.startMs - 100))
          : Math.min(naturalEnd + CUE_LINGER_MS, next.startMs - 100);
      } else {
        cue.endMs = naturalEnd + CUE_LINGER_MS;
      }
      cue.key = cue.key || `${cue.startMs}|${cue.text}`;
    }

    return normalized;
  };


  const wantsYouTubeTrack = () => state.settings.translationProvider === 'youtube'
    && !isShortsPage() && !state.pagePlayerResponse?.videoDetails?.isLive;

  // Until the track request fails, neither foreground nor prefetch may send
  // subtitle text to a fallback provider.
  const ownsYouTubeTranslation = () => wantsYouTubeTrack()
    && !(state.youtubeTrack === 'failed' && state.settings.autoFailover !== false);

  const isLocalTimedtext = url => url.origin === new URL(location.href).origin
    && url.protocol === 'https:' && url.pathname === '/api/timedtext'
    && url.searchParams.get('v') === getVideoId();

  const loadYouTubePairs = async (fetched, track, signal) => {
    const url = new URL(fetched.requestUrl);
    if (!isLocalTimedtext(url) || track.isTranslatable === false) return null;
    // A translated first line and the second line must both originate
    // from the underlying CC. Never chain two machine translations.
    const translatedSource = url.searchParams.has('tlang');
    if (translatedSource) url.searchParams.delete('tlang');
    const target = getCaptionTargetLang();
    const language = ({ 'zh-TW': 'zh-Hant', 'zh-CN': 'zh-Hans', 'pt-BR': 'pt' })[target] || target;
    const wantOriginal = translatedSource && LANG.isSameLanguage(track.languageCode, target);
    const translated = await fetchTranscriptCues({
      ...track, baseUrl: wantOriginal ? url.href : url.href + '&tlang=' + encodeURIComponent(language)
    }, signal, true);
    if (LANG.baseLanguage(target) === 'zh' && !translated.rawCues.some(c => /\p{Script=Han}/u.test(c.text))) return null;
    return globalThis.YTBBIYouTubePair(fetched.rawCues, translated.rawCues);
  };

  const fetchTranscriptCues = async (track, signal, translationOnly = false) => {
    const attempts = [];
    const trackParams = getTrackParams(track);
    const youtube = wantsYouTubeTrack();
    if (translationOnly) attempts.push(track.baseUrl);
    try {
      if (!translationOnly) {
        const url = addTimedtextTokenHints(new URL(track.baseUrl));
        url.searchParams.set('fmt', 'json3');
        attempts.push(url.toString());
      }
    } catch (_error) {
      // Ignore bad base URL.
    }

    const observedUrls = youtube ? state.observedTimedtextUrls.slice().reverse() : state.observedTimedtextUrls;
    for (const observed of translationOnly ? [] : observedUrls) {
      try {
        const url = new URL(observed);
        if (url.searchParams.get('v') !== getVideoId()) continue;
        if (url.searchParams.get('lang') && track.languageCode && url.searchParams.get('lang') !== track.languageCode) continue;
        if ((url.searchParams.get('kind') || '') !== (track.kind || trackParams?.get('kind') || '')) continue;
        if (url.searchParams.get('tlang') !== trackParams?.get('tlang') || url.searchParams.get('name') !== trackParams?.get('name')) continue;
        if (youtube && !isLocalTimedtext(url)) continue;
        if (url.searchParams.get('fmt') !== 'json3') url.searchParams.set('fmt', 'json3');
        if (track.languageCode && !url.searchParams.get('lang')) url.searchParams.set('lang', track.languageCode);
        if (youtube) attempts.unshift(url.href);
        else attempts.push(url.href);
      } catch (_error) {
        // Ignore malformed observed URL.
      }
    }

    let lastError = null;
    for (const requestUrl of Array.from(new Set(attempts))) {
      if (signal?.aborted) throw new Error('Timedtext fetch cancelled');
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal?.addEventListener('abort', cancel, { once: true });
      let timer;
      try {
        const data = await Promise.race([
          (async () => {
            const response = await fetch(requestUrl, {
              method: 'GET', credentials: youtube && isLocalTimedtext(new URL(requestUrl)) ? 'include' : 'omit',
              redirect: youtube ? 'error' : 'follow', cache: 'force-cache', signal: controller.signal
            });
            if (!response.ok) throw Object.assign(new Error(`Timedtext fetch failed: ${response.status}`), { status: response.status });
            return response.json();
          })(),
          new Promise((_resolve, reject) => {
            timer = setTimeout(() => { controller.abort(); reject(new Error('Timedtext fetch timeout')); }, TRANSCRIPT_TIMEOUT_MS);
          })
        ]);
        const format = detectYouTubeCaptionFormat(data, track);
        const rawCues = parseJson3Transcript(data);
        if (!rawCues.length) throw new Error('Timedtext returned no captions');
        const tokenSegments = (format === 'scrolling-asr' || format === 'karaoke-asr')
          ? buildStableSegmentsFromTokens(extractTimedTokensFromJson3(data))
          : [];
        return { data, rawCues, tokenSegments, format, requestUrl };
      } catch (error) {
        if (youtube && error.status === 429) throw error;
        lastError = error;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
      }
    }
    throw lastError || new Error('Timedtext fetch failed: no candidate URLs');
  };

  const ensureTranscriptForCurrentVideo = async (captionText = '') => {
    const videoId = getVideoId();
    if (!videoId || !isYouTubeBilingualEnabled() || shouldBlockOverlayBecauseNativeCaptionsOff()) return;
    if (state.transcriptVideoId && state.transcriptVideoId !== videoId) resetTranscriptState();

    if (Date.now() < state.transcriptRetryAfter) return;
    const detected = detectCaptionLanguage(captionText || state.lastCaptionText);

    let tracks = getCaptionTracks();
    if (!tracks.length && !state.pageSelectedTrack?.baseUrl) {
      // Several playback events can arrive before a missing-track request resolves.
      if (Date.now() < state.trackProbeAfter) return;
      state.trackProbeAfter = Date.now() + 1500;
      await requestPagePlayerData();
      if (getVideoId() !== videoId || !isYouTubeBilingualEnabled() || shouldBlockOverlayBecauseNativeCaptionsOff()) return;
      tracks = getCaptionTracks();
    }
    const track = chooseCaptionTrack(tracks, captionText || state.lastCaptionText);
    if (!track?.baseUrl) {
      if (wantsYouTubeTrack() && !state.youtubeTrack && !state.transcriptLoadingKey) {
        state.youtubeTrack = 'failed';
        state.currentStableCaptionKey = '';
        scheduleCaptionRead();
      }
      return;
    }
    const trackParams = getTrackParams(track);
    if (!trackParams) return;
    // Identify the actual track, without rotating URL signatures/tokens.
    const requestedKey = JSON.stringify([videoId, getTrackSelectionKey(track)]);
    if (state.transcriptKey === requestedKey && state.transcriptCues.length) return;
    if (state.transcriptLoadingKey === requestedKey) return;
    if (state.transcriptKey && state.transcriptKey !== requestedKey) resetTranscriptState();
    state.transcriptFetchController?.abort();
    const controller = new AbortController();
    state.transcriptFetchController = controller;

    const seq = ++state.transcriptSeq;
    if (wantsYouTubeTrack()) state.youtubeTrack = '';
    state.transcriptLoadingKey = requestedKey;
    state.transcriptLoadStartedAt = Date.now();

    try {
      const fetched = await fetchTranscriptCues(track, controller.signal);
      if (seq !== state.transcriptSeq) return;
      if (getVideoId() && getVideoId() !== videoId) return;
      const rawCues = fetched.rawCues || [];
      const trackName = normalizeText(track.name?.simpleText || track.name?.runs?.map((run) => run.text).join('') || '');
      const isAutoTrack = track.kind === 'asr' || /auto|自動|自動產生|automatic|generated|asr/i.test(`${trackName} ${fetched.format || ''}`);
      const trackLang = getTrackTranslationLanguage(track) || track.languageCode || trackParams.get('lang') || detected;
      const styled = !isAutoTrack && hasStyledWindows(fetched.data);
      let segmented = rawCues;
      if (isAutoTrack && state.settings.stableAutoCaptions !== false) {
        segmented = (fetched.tokenSegments && fetched.tokenSegments.length >= 3) ? fetched.tokenSegments : mergeAutoGeneratedCues(rawCues);
      } else if (!styled && !isAutoTrack && state.settings.mergeManualCaptions !== false && !isCaptionInTargetLanguage(trackLang)) {
        segmented = mergeManualCues(rawCues);
      }
      let pairs = null;
      if (wantsYouTubeTrack() && state.settings.showTranslation && !isCaptionInTargetLanguage(trackLang)) {
        if (!styled && (!getTrackTranslationLanguage(track) || state.settings.fixedCcEnabled)) {
          try {
            pairs = await loadYouTubePairs(fetched, track, controller.signal);
          } catch (error) {
            log('YouTube translation unavailable', error.name);
          }
        }
        if (seq !== state.transcriptSeq || getVideoId() !== videoId) return;
        state.youtubeTrack = pairs ? 'ready' : 'failed';
      }
      const cues = pairs || (styled ? styledTimeline(fetched.data.events, fetched.data.pens) : normalizeTranscriptCueWindows(segmented));
      state.styledTrack = styled;
      state.transcriptKey = requestedKey;
      state.transcriptLoadingKey = '';
      state.transcriptLoadStartedAt = 0;
      state.transcriptRetryAfter = 0;
      state.transcriptVideoId = videoId;
      state.transcriptRawCues = rawCues;
      state.transcriptCues = cues;
      state.transcriptTrackLang = trackLang;
      state.transcriptIsAuto = isAutoTrack;
      state.currentStableCaptionKey = '';
      state.transcriptPrefetchingKeys = new Set();
      state.transcriptPrefetchRetryAfter = new Map();
      state.transcriptPrefetchRetryAttempts = new Map();
      log('timedtext loaded', state.transcriptTrackLang, cues.length, fetched.format || (isAutoTrack ? 'stable-auto' : 'manual'));
      scheduleCaptionRead();
      scheduleUpcomingPrefetch(captionText || state.lastCaptionText || cues[0]?.text || '', { immediate: true });
    } catch (error) {
      if (seq !== state.transcriptSeq) return;
      state.transcriptLoadingKey = '';
      state.transcriptLoadStartedAt = 0;
      if (wantsYouTubeTrack()) {
        state.youtubeTrack = 'failed';
        state.currentStableCaptionKey = '';
        scheduleCaptionRead();
      }
      state.transcriptRetryAfter = Date.now() + 3000;
      log('timedtext unavailable', error);
    } finally {
      if (state.transcriptFetchController === controller) state.transcriptFetchController = null;
    }
  };

  const captionSimilarityKey = (text) => normalizeText(text)
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');

  const tokenizeCaptionWords = (text) => normalizeText(text)
    .toLowerCase()
    .match(/[\p{L}\p{N}']+/gu) || [];

  const countCaptionWords = (text) => tokenizeCaptionWords(text).length;

  const getWordOverlap = (left, right) => {
    const a = tokenizeCaptionWords(left);
    const b = tokenizeCaptionWords(right);
    const max = Math.min(8, a.length, b.length);
    let bestTailHead = 0;
    let bestHeadTail = 0;

    for (let size = max; size >= 1; size -= 1) {
      if (!bestTailHead && a.slice(-size).join(' ') === b.slice(0, size).join(' ')) bestTailHead = size;
      if (!bestHeadTail && a.slice(0, size).join(' ') === b.slice(-size).join(' ')) bestHeadTail = size;
      if (bestTailHead || bestHeadTail) break;
    }
    return { tailHead: bestTailHead, headTail: bestHeadTail };
  };

  const looksLikeProgressiveCaption = (previous, next) => {
    const a = normalizeText(previous);
    const b = normalizeText(next);
    if (!a || !b || a === b) return !!(a && b);

    const aKey = captionSimilarityKey(a);
    const bKey = captionSimilarityKey(b);
    if (!aKey || !bKey) return false;
    if (aKey.includes(bKey) || bKey.includes(aKey)) return true;

    const overlap = getWordOverlap(a, b);
    return overlap.tailHead >= 2 || overlap.headTail >= 3;
  };

  const mergeProgressiveVisibleText = (previous, next) => {
    const a = normalizeText(previous);
    const b = normalizeText(next);
    if (!a) return b;
    if (!b) return a;

    const aKey = captionSimilarityKey(a);
    const bKey = captionSimilarityKey(b);
    if (bKey && aKey && bKey.includes(aKey)) return b.length >= a.length ? b : a;
    if (aKey && bKey && aKey.includes(bKey)) return a.length >= b.length ? a : b;

    const overlap = getWordOverlap(a, b);
    if (overlap.tailHead >= 1) {
      const bWords = normalizeText(b).split(/\s+/);
      return joinTimedCaptionText(a, bWords.slice(overlap.tailHead).join(' '));
    }

    if (overlap.headTail >= 3) return a.length >= b.length ? a : b;
    return b;
  };

  const stripLeadingBoundaryPunctuation = (text) => normalizeText(text)
    .replace(/^[,，、.。!?！？\s]+/u, '')
    .trim();

  const rememberVisibleCommittedSegment = (text) => {
    const segment = normalizeText(text);
    if (!segment) return;
    const recent = state.visibleRecentCommittedSegments.filter((item) => item !== segment);
    recent.push(segment);
    state.visibleRecentCommittedSegments = recent.slice(-VISIBLE_RECENT_COMMITTED_LIMIT);
  };

  const trimCommittedPrefixFromVisibleText = (text) => {
    let value = normalizeText(text);
    if (!value || !state.visibleRecentCommittedSegments.length) return value;

    // YouTube visible ASR often keeps the previous phrase on screen while the
    // next words are appended. After we commit a punctuation-ended phrase, trim
    // that already-shown phrase from the next raw caption so it does not get
    // translated again as a growing sentence.
    let changed = true;
    while (changed && value) {
      changed = false;
      for (const segment of [...state.visibleRecentCommittedSegments].reverse()) {
        const committed = normalizeText(segment);
        if (!committed) continue;

        if (value === committed) return '';
        if (value.startsWith(`${committed} `) || value.startsWith(committed)) {
          value = stripLeadingBoundaryPunctuation(value.slice(committed.length));
          changed = true;
          break;
        }
      }
    }
    return value;
  };

  const findVisibleSentenceBoundaryIndex = (text) => {
    const value = normalizeText(text);
    if (!value) return -1;

    for (let i = 0; i < value.length; i += 1) {
      const ch = value[i];
      const isStrong = VISIBLE_STRONG_BOUNDARY_CHARS.has(ch);
      const isSoft = VISIBLE_SOFT_BOUNDARY_CHARS.has(ch);
      if (!isStrong && !isSoft) continue;

      // Do not split decimal numbers such as 3.5 or 1,000.
      if ((ch === '.' || ch === ',') && /\d/.test(value[i - 1] || '') && /\d/.test(value[i + 1] || '')) {
        continue;
      }

      const head = normalizeText(value.slice(0, i + 1));
      if (!head) continue;

      if (isStrong) return i + 1;

      // A comma is a preferred visual line break only when it already carries
      // enough meaning. This intentionally keeps fragments such as "I mean,"
      // attached to the following clause.
      if (hasCjk(head)) {
        if (head.replace(/\s+/g, '').length < 10) continue;
      } else if (countCaptionWords(head) < VISIBLE_MIN_WORDS_FOR_SOFT_BOUNDARY) {
        continue;
      }
      return i + 1;
    }
    return -1;
  };

  const splitVisibleCaptionAtBoundary = (text) => {
    const value = normalizeText(text);
    const boundaryIndex = findVisibleSentenceBoundaryIndex(value);
    if (boundaryIndex < 0) return null;

    const head = normalizeText(value.slice(0, boundaryIndex));
    const tail = stripLeadingBoundaryPunctuation(value.slice(boundaryIndex));
    if (!head) return null;
    return { head, tail };
  };

  const commitVisibleText = (text) => {
    const normalized = normalizeText(text);
    if (!normalized) return '';
    state.visibleBufferCommittedText = normalized;
    rememberVisibleCommittedSegment(normalized);
    return normalized;
  };

  const commitVisibleBuffer = () => commitVisibleText(state.visibleBufferText);

  const scheduleVisibleBufferFlush = (delayMs = VISIBLE_STABLE_DELAY_MS + 80) => {
    clearTimeout(state.visibleBufferTimer);
    state.visibleBufferTimer = setTimeout(() => {
      try {
        handleCaptionChange();
      } catch (error) {
        log('visible buffer flush failed', error);
      }
    }, delayMs);
  };

  const mergeRollingVisibleText = (previous, next) => {
    const a = normalizeText(previous);
    const b = normalizeText(next);
    if (!a) return b;
    if (!b) return a;
    if (looksLikeProgressiveCaption(a, b)) return mergeProgressiveVisibleText(a, b);
    if (endsWithSentencePunctuation(a)) return b;

    // YouTube's rolling two-line ASR window frequently replaces the DOM text
    // without textual overlap even though the speaker is still in the same
    // sentence. Keep accumulating until a semantic boundary is reached.
    return joinCaptionText(a, b);
  };

  // Emergency fallback stays sentence-oriented, with a bounded, rate-aware wait.
  const getStabilizedVisibleCaption = (visibleText) => {
    const rawText = normalizeText(visibleText);
    const text = trimCommittedPrefixFromVisibleText(rawText);
    const now = Date.now();
    const playbackRate = Math.max(1, Math.min(4, Number(getVideoElement()?.playbackRate || 1)));
    const maxWaitMs = Math.max(900, VISIBLE_MAX_WAIT_MS / playbackRate);
    const stableDelayMs = Math.max(450, VISIBLE_STABLE_DELAY_MS / playbackRate);

    if (rawText && !text) {
      scheduleVisibleBufferFlush(420);
      return null;
    }

    if (!text) {
      if (state.visibleBufferText && state.visibleBufferText !== state.visibleBufferCommittedText) {
        const buffered = normalizeText(state.visibleBufferText);
        const age = now - state.visibleBufferStartedAt;
        const wordCount = countCaptionWords(buffered);
        const canCommitOnEmpty =
          endsWithSentencePunctuation(buffered) ||
          buffered.length >= VISIBLE_MAX_CHARS ||
          wordCount >= VISIBLE_MAX_WORDS ||
          age >= maxWaitMs || now - state.visibleBufferUpdatedAt >= stableDelayMs;

        if (canCommitOnEmpty) {
          const committed = commitVisibleBuffer();
          resetVisibleBufferState(false);
          state.emptyCaptionTimer = setTimeout(() => {
            if (!getVisibleCaptionText()) hideOverlay();
          }, 1000);
          return committed;
        }

        // A brief empty native-caption frame often happens during YouTube's
        // rolling line replacement. Preserve the buffer instead of cutting it.
        scheduleVisibleBufferFlush(500);
        return null;
      }
      resetVisibleBufferState(false);
      return state.visibleBufferCommittedText ? null : '';
    }

    const prevRaw = state.lastVisibleRawText;
    const isProgressive = looksLikeProgressiveCaption(prevRaw, text) || looksLikeProgressiveCaption(state.visibleBufferText, text);
    if (isProgressive) state.visibleProgressiveScore = Math.min(8, state.visibleProgressiveScore + 1);
    else if (prevRaw && text !== prevRaw) state.visibleProgressiveScore = Math.max(0, state.visibleProgressiveScore - 1);
    state.visibleProgressiveMode = state.visibleProgressiveScore >= 1;
    state.lastVisibleRawText = text;

    if (!state.visibleBufferText) {
      state.visibleBufferText = text;
      state.visibleBufferStartedAt = now;
      state.visibleBufferUpdatedAt = now;
    } else if (text !== state.visibleBufferText) {
      state.visibleBufferText = mergeRollingVisibleText(state.visibleBufferText, text);
      state.visibleBufferUpdatedAt = now;
    }

    const buffered = normalizeText(state.visibleBufferText);
    const boundarySplit = splitVisibleCaptionAtBoundary(buffered);
    if (boundarySplit) {
      clearTimeout(state.visibleBufferTimer);
      const committed = commitVisibleText(boundarySplit.head);
      state.visibleBufferText = boundarySplit.tail;
      if (state.visibleBufferText) {
        state.visibleBufferStartedAt = now;
        state.visibleBufferUpdatedAt = now;
        scheduleVisibleBufferFlush();
      } else {
        state.visibleBufferStartedAt = 0;
        state.visibleBufferUpdatedAt = 0;
      }
      return committed;
    }

    const wordCount = countCaptionWords(buffered);
    const age = now - state.visibleBufferStartedAt;
    const shouldCommit =
      endsWithSentencePunctuation(buffered) ||
      buffered.length >= VISIBLE_MAX_CHARS ||
      wordCount >= VISIBLE_MAX_WORDS ||
      age >= maxWaitMs ||
      (now - state.visibleBufferUpdatedAt >= stableDelayMs && (wordCount >= 4 || (hasCjk(buffered) && buffered.length >= 8)));

    if (shouldCommit) {
      clearTimeout(state.visibleBufferTimer);
      return commitVisibleBuffer();
    }

    const remaining = Math.max(180, maxWaitMs - age);
    scheduleVisibleBufferFlush(Math.min(stableDelayMs, remaining));
    return null;
  };


  const findCurrentCueIndex = (_captionText = '') => {
    const cues = state.transcriptCues;
    if (!cues.length) return -1;

    const nowMs = getVideoCurrentMs();
    let low = 0;
    let high = cues.length - 1;
    let candidateIndex = -1;

    // Find the latest cue whose real sentence start is not in the future. The
    // visible rolling CC text is deliberately ignored here: timed-text owns the
    // YouTube VOD timeline once loaded.
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (cues[mid].startMs <= nowMs + 90) {
        candidateIndex = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (candidateIndex >= 0) {
      const cue = cues[candidateIndex];
      if (nowMs >= cue.startMs - 90 && nowMs <= cue.endMs + 180) return candidateIndex;
    }

    const nextIndex = candidateIndex + 1;
    if (nextIndex >= 0 && nextIndex < cues.length) {
      const next = cues[nextIndex];
      if (next.startMs - nowMs <= 90) return nextIndex;
    }

    return -1;
  };


  const getAdaptivePrefetchAheadMs = () => {
    const playbackRate = Math.max(0.25, Math.min(4, Number(getVideoElement()?.playbackRate || 1)));
    const extraMs = Math.max(0, playbackRate - 1) * PREFETCH_RATE_EXTRA_PER_1X_MS;
    return Math.round(Math.min(PREFETCH_AHEAD_MAX_MS, PREFETCH_AHEAD_BASE_MS + extraMs));
  };

  const usesTimedTranscript = () => state.settings.transcriptFirstMode
    || (state.transcriptIsAuto && state.settings.stableAutoCaptions);

  const usesPriorityPrefetch = () => usesTimedTranscript() && !state.subtitleWait && !isVideoPaused()
    && state.transcriptCues.length > 0 && state.transcriptVideoId === getVideoId()
    && (state.prefetchLeadStart !== null || state.transcriptCues.at(-1).startMs > getVideoCurrentMs());

  const canPrefetchCue = (cue, now) => !getDisplayCachedTranslation(cue.text)
    && !state.transcriptPrefetchingKeys.has(cue.key) && (state.transcriptPrefetchRetryAfter.get(cue.key) || 0) <= now;

  const getPriorityUpcomingCues = () => {
    const cues = state.transcriptCues;
    const nowMs = getVideoCurrentMs();
    const skipUntilMs = state.subtitleSkipUntilMs;
    const first = cues.findIndex((cue) => cue.startMs > nowMs && cue.startMs >= skipUntilMs);
    if (first === -1) return [];
    const now = Date.now();
    const canQueue = (cue) => canPrefetchCue(cue, now);
    const deadline = nowMs + PREFETCH_BACKFILL_LEAD_MS * (getVideoElement()?.playbackRate || 1);
    if (state.prefetchLeadStart === null) {
      // Near the end, keep enough upcoming cues to fill the first batch.
      const offset = nowMs < skipUntilMs ? 0 : PREFETCH_FIRST_FUTURE_CUE - 1;
      state.prefetchLeadStart = Math.min(first + offset, Math.max(first, cues.length - PREFETCH_LEAD_BATCH_SIZE));
    } else if (!state.prefetchLeadReady && first >= state.prefetchLeadStart + PREFETCH_LEAD_BATCH_SIZE) {
      const next = cues.findIndex((cue, index) => index >= first && cue.startMs >= deadline);
      state.prefetchLeadStart = next === -1 ? first : next;
    }
    const start = Math.max(first, state.prefetchLeadStart);
    const protectedCues = cues.slice(start, start + PREFETCH_LEAD_BATCH_SIZE);
    if (protectedCues.every((cue) => getDisplayCachedTranslation(cue.text))) {
      state.prefetchLeadReady = true;
      const backfill = cues.slice(first, start).find((cue) => cue.startMs >= deadline && canQueue(cue));
      if (backfill) return [backfill];
    } else {
      const missing = protectedCues.filter(canQueue);
      if (missing.length) return missing;
    }
    const horizonMs = nowMs + getAdaptivePrefetchAheadMs();
    const local = ['bergamot', 'qwen'].includes(state.settings.translationProvider);
    const batchSize = local || !state.prefetchLeadReady || state.settings.batchTranslationEnabled === false
      ? PREFETCH_LEAD_BATCH_SIZE : Math.min(16, Math.max(PREFETCH_LEAD_BATCH_SIZE, Number(state.settings.batchSize) || 8));
    const upcoming = [];
    for (let index = start + PREFETCH_LEAD_BATCH_SIZE; index < cues.length; index += 1) {
      const cue = cues[index];
      if (cue.startMs > horizonMs || upcoming.length >= batchSize) break;
      if (canQueue(cue)) upcoming.push(cue);
    }
    return upcoming;
  };

  const getUpcomingCueTexts = () => {
    if (state.styledTrack) return upcomingStyledCues();
    if (usesPriorityPrefetch()) return getPriorityUpcomingCues();
    const wait = state.subtitleWait;
    if (!wait) return [];

    // Qwen's optional startup wait fills the contiguous window before playback.
    const nowMs = getVideoCurrentMs();
    const untilMs = nowMs + SUBTITLE_WAIT_AHEAD_SECONDS * 1000 * (wait.video.playbackRate || 1);
    const active = findCurrentCueIndex();
    const first = active >= 0 ? active : state.transcriptCues.findIndex((cue) => cue.startMs >= nowMs);
    const now = Date.now();
    const upcoming = [];
    for (let index = first; index >= 0 && index < state.transcriptCues.length; index += 1) {
      const cue = state.transcriptCues[index];
      if (cue.startMs > untilMs || upcoming.length === PREFETCH_LEAD_BATCH_SIZE) break;
      if (canPrefetchCue(cue, now)) upcoming.push(cue);
    }
    return upcoming;
  };

  const clearPrefetchRetryState = (cueKey) => {
    state.transcriptPrefetchRetryAfter.delete(cueKey);
    state.transcriptPrefetchRetryAttempts.delete(cueKey);
  };

  const schedulePrefetchRetry = (cueKey) => {
    const previousAttempts = Number(state.transcriptPrefetchRetryAttempts.get(cueKey) || 0);
    const attempts = previousAttempts + 1;
    const delayIndex = Math.min(attempts - 1, PREFETCH_RETRY_DELAYS_MS.length - 1);
    const delayMs = PREFETCH_RETRY_DELAYS_MS[delayIndex];
    state.transcriptPrefetchRetryAttempts.set(cueKey, attempts);
    state.transcriptPrefetchRetryAfter.set(cueKey, Date.now() + delayMs);
    return delayMs;
  };

  const settlePrefetchResponse = (upcomingCues, response) => {
    const successfulTexts = new Set();
    (response?.results || []).forEach((item) => {
      const text = normalizeText(item?.text);
      const translatedText = normalizeText(item?.translatedText);
      if (!text || !translatedText) return;
      cacheDisplayTranslation(text, translatedText);
      successfulTexts.add(text);
    });

    let successCount = 0;
    let retryCount = 0;
    upcomingCues.forEach((cue) => {
      state.transcriptPrefetchingKeys.delete(cue.key);
      if (successfulTexts.has(normalizeText(cue.text))) {
        clearPrefetchRetryState(cue.key);
        successCount += 1;
      } else {
        schedulePrefetchRetry(cue.key);
        retryCount += 1;
      }
    });
    refreshCurrentTranslation();
    return { successCount, retryCount };
  };

  const failPrefetchRequest = (upcomingCues) => {
    upcomingCues.forEach((cue) => {
      state.transcriptPrefetchingKeys.delete(cue.key);
      schedulePrefetchRetry(cue.key);
    });
  };

  const scheduleUpcomingPrefetch = (captionText, { immediate = false } = {}) => {
    if (ownsYouTubeTranslation()) return;
    if (state.prefetchTimer && !immediate) return;
    clearTimeout(state.prefetchTimer);
    state.prefetchTimer = setTimeout(async () => {
      state.prefetchTimer = null;
      try {
        if (!isYouTubeBilingualEnabled() || !state.settings.showTranslation || shouldBlockOverlayBecauseNativeCaptionsOff()) return;
        await ensureTranscriptForCurrentVideo(captionText || state.lastCaptionText);
        if (!isYouTubeBilingualEnabled() || !state.settings.showTranslation || shouldBlockOverlayBecauseNativeCaptionsOff() || isCaptionInTargetLanguage()) return;
        if (ownsYouTubeTranslation()) return;
        const localQwen = state.settings.translationProvider === 'qwen';
        if (getVideoElement()?.seeking || state.transcriptPrefetchingKeys.size) return;
        const upcomingCues = getUpcomingCueTexts();
        if (!upcomingCues.length) {
          log('prefetch skipped: no upcoming transcript cues');
          return;
        }

        upcomingCues.forEach((cue) => state.transcriptPrefetchingKeys.add(cue.key));
        const texts = upcomingCues.map((cue) => cue.text);
        const requestTranscriptSeq = state.transcriptSeq;
        const requestVideoId = getVideoId();
        const requestPrefetchGeneration = state.prefetchGeneration;

        sendMessage({
          type: 'YTBBI_PREFETCH_TRANSLATIONS',
          youtubeSubtitle: true,
          texts,
          contextId: `${requestVideoId}|${requestPrefetchGeneration}`,
          sourceLang: getCaptionSourceLanguage() || CAPTION_SOURCE_LANG,
          targetLang: getCaptionTargetLang()
        }).then((response) => {
          if (requestTranscriptSeq !== state.transcriptSeq || requestVideoId !== getVideoId() || requestPrefetchGeneration !== state.prefetchGeneration) return;
          const settled = settlePrefetchResponse(upcomingCues, response);
          if (state.styledTrack) scheduleStyledDraw();
          log('prefetch completed', settled.successCount, 'retry', settled.retryCount, response?.mode || '', texts[0]);
          const error = !settled.successCount && response?.errors?.[0]?.error;
          const status = error ? explainTranslationError(error) : '';
          if (status !== state.prefetchError) {
            state.prefetchError = status;
            refreshCurrentTranslation();
          }
          if (localQwen) {
            const unavailable = (response?.errors || []).some(item =>
              /QWEN_(?:PREPARE_REQUIRED|WEBGPU_UNAVAILABLE|LOAD_FAILED|MODEL_CHECK_FAILED)/.test(item.error));
            if (state.subtitleWait && unavailable) finishSubtitleWait(true);
            else if (state.subtitleWait) updateSubtitleWait(getVideoElement());
          }
          if (usesPriorityPrefetch() && settled.successCount) scheduleUpcomingPrefetch(state.lastCaptionText, { immediate: true });
        }).catch((error) => {
          if (requestTranscriptSeq !== state.transcriptSeq || requestVideoId !== getVideoId() || requestPrefetchGeneration !== state.prefetchGeneration) return;
          failPrefetchRequest(upcomingCues);
          log('prefetch failed; retry scheduled', error);
        });

        log('prefetch queued', texts.length, texts[0]);
      } catch (error) {
        log('prefetch skipped', error);
      }
    }, immediate ? 0 : PREFETCH_DEBOUNCE_MS);
  };

  const shouldWaitForSubtitles = (video) => !voice?.active && video && state.settings.qwenWaitForSubtitles
    && state.settings.translationProvider === 'qwen' && isYouTubeBilingualEnabled() && state.settings.showTranslation
    && (isWatchPage() || isEmbedPage()) && !video.ended && video.duration !== Infinity
    && !video.closest?.('.ad-showing, .ad-interrupting, ytd-watch-flexy[is-live]')
    && !state.pagePlayerResponse?.videoDetails?.isLive
    && !shouldBlockOverlayBecauseNativeCaptionsOff() && !isCaptionInTargetLanguage();

  const getSubtitleWindow = (video, seconds) => {
    const nowMs = getVideoCurrentMs();
    const untilMs = nowMs + seconds * 1000 * (video.playbackRate || 1);
    const active = findCurrentCueIndex();
    const first = active >= 0 ? active : state.transcriptCues.findIndex(cue => cue.startMs >= nowMs);
    let ready = 0;
    let total = 0;
    for (let index = first; index >= 0 && index < state.transcriptCues.length; index += 1) {
      const cue = state.transcriptCues[index];
      if (cue.startMs > untilMs) break;
      const cached = cue.lines ? styledTranslationLines(cue).every(line => !line.text || getDisplayCachedTranslation(line.text))
        : getDisplayCachedTranslation(cue.text);
      if (ready === total && cached) ready += 1;
      total += 1;
    }
    return { ready, total };
  };

  const finishSubtitleWait = (resume) => {
    const wait = state.subtitleWait;
    if (!wait) return;
    state.subtitleWait = null;
    clearTimeout(wait.timeout);
    wait.panel.remove();
    if (!resume || getVideoId() !== wait.videoId || getVideoElement() !== wait.video || wait.video.ended) return;
    state.subtitlePlaybackStartedId = wait.videoId;
    if (wait.video.paused) {
      state.subtitleWaitResuming = wait.video;
      wait.video.play().catch(() => {
        if (state.subtitleWaitResuming === wait.video) state.subtitleWaitResuming = null;
      });
    }
  };

  const skipSubtitleBacklog = () => {
    state.subtitleSkipUntilMs = getVideoCurrentMs() + SUBTITLE_CATCH_UP_MS;
    invalidateUpcomingPrefetch();
    scheduleUpcomingPrefetch('', { immediate: true });
  };

  const restartSubtitleWaitDeadline = (wait) => {
    clearTimeout(wait.timeout);
    wait.startedAt = Date.now();
    wait.timeout = setTimeout(() => {
      if (state.subtitleWait !== wait) return;
      if (getVideoId() === wait.videoId && getVideoElement() === wait.video) skipSubtitleBacklog();
      finishSubtitleWait(true);
    }, SUBTITLE_WAIT_TIMEOUT_MS);
  };

  const updateSubtitleWait = (video, initial = false) => {
    let wait = state.subtitleWait;
    if (wait && (wait.video !== video || wait.videoId !== getVideoId())) {
      finishSubtitleWait(false);
      wait = null;
    }
    if (!shouldWaitForSubtitles(video)) {
      if (wait) finishSubtitleWait(true);
      return;
    }
    if (video.seeking || (!wait && video.paused)) return;
    const hasTimeline = state.transcriptCues.length > 0 && state.transcriptVideoId === getVideoId();

    if (!wait) {
      const videoId = getVideoId();
      if (state.subtitlePlaybackStartedId === videoId || !initial) {
        state.subtitlePlaybackStartedId = videoId;
        return;
      }
      if (hasTimeline) {
        const { ready, total } = getSubtitleWindow(video, SUBTITLE_WAIT_AHEAD_SECONDS);
        if (ready === total) {
          state.subtitlePlaybackStartedId = videoId;
          return;
        }
      }

      const panel = document.createElement('div');
      panel.className = 'ytbbi-playback-wait';
      markNoTranslate(panel);
      const message = document.createElement('span');
      message.setAttribute('role', 'status');
      const playNow = document.createElement('button');
      playNow.type = 'button';
      playNow.textContent = t('qwenPlayNow');
      playNow.addEventListener('click', (event) => {
        event.stopPropagation();
        finishSubtitleWait(true);
      });
      panel.append(message, playNow);
      findPlayer().append(panel);
      wait = { video, videoId: getVideoId(), panel, message };
      state.subtitleWait = wait;
      restartSubtitleWaitDeadline(wait);
      video.pause();
    }

    let message;
    if (hasTimeline) {
      const { ready, total } = getSubtitleWindow(video, SUBTITLE_WAIT_AHEAD_SECONDS);
      if (ready === total) {
        finishSubtitleWait(true);
        return;
      }
      message = t('qwenWaitProgress', { ready, total });
    } else {
      message = t('qwenWaitingForTrack');
    }
    if (wait.message.textContent !== message) wait.message.textContent = message;
    if (!hasTimeline && Date.now() - wait.startedAt >= SUBTITLE_TRACK_TIMEOUT_MS) finishSubtitleWait(true);
    else scheduleUpcomingPrefetch(state.lastCaptionText);
  };

  const explainTranslationError = (message) => {
    if (!message) return 'Translation failed';
    if (message === 'NO_GOOGLE_CLOUD_API_KEY') return '請在擴充功能設定填入 Google Cloud API Key，或改用免費 Google 模式';
    if (message === 'NO_CLOUD_V3_PROXY_URL') return '請在設定填入 Cloud Translation v3 proxy URL，或改用免費 Google 模式';
    if (/NO_GEMINI_API_KEY/.test(message)) return '請在設定填入 Gemini API Key';
    if (/NO_DEEPL_API_KEY/.test(message)) return '請在設定填入 DeepL API Key';
    if (/DEEPL_QUOTA_EXCEEDED/.test(message)) return 'DeepL 本月免費額度已用完';
    if (/NO_AZURE_TRANSLATOR_KEY/.test(message)) return '請在設定填入 Microsoft Translator（Azure）金鑰';
    if (/BERGAMOT_SOURCE_LANGUAGE_UNKNOWN/.test(message)) return '本機翻譯需要知道字幕語言：這段字幕沒有可用的字幕軌語言';
    if (/BERGAMOT_MODEL_NOT_AVAILABLE/.test(message)) return '本機翻譯沒有這個語言方向的模型，請改用其他翻譯來源';
    if (/BERGAMOT_PERMISSION_REQUIRED/.test(message)) return t('bergamotNeedsPermission');
    if (/BERGAMOT_MODEL_DOWNLOAD_FAILED|BERGAMOT_REGISTRY_FAILED/.test(message)) return '本機翻譯模型下載失敗，稍後會再試';
    if (/BERGAMOT_ENGINE_LOAD_FAILED/.test(message)) return '本機翻譯引擎無法啟動';
    if (/BERGAMOT_MODEL_INIT_FAILED/.test(message)) return '本機翻譯模型無法載入';
    if (/BERGAMOT_TRANSLATE_FAILED/.test(message)) return '本機翻譯失敗';
    if (/QWEN_(?:LOAD_FAILED|WORKER_FAILED|WEBGPU_UNAVAILABLE)/.test(message)) return t('qwenUnavailable');
    if (/QWEN_(?:PREPARE_REQUIRED|PERMISSION_REQUIRED)/.test(message)) return t('qwenIdle');
    if (/QWEN_LOADING/.test(message)) return t('qwenLoading');
    if (/QWEN_/.test(message)) return t('qwenFailed');
    if (/NO_GEMINI_PRIMARY_MODEL/.test(message)) return '請在設定選擇 Gemini 主要模型';
    if (/API key not valid|API_KEY_INVALID|ACCESS_TOKEN_TYPE_UNSUPPORTED|UNAUTHENTICATED/i.test(message)) return '翻譯 API Key 無效或驗證失敗，請確認完整金鑰與服務設定';
    if (/billing|Billing/i.test(message)) return 'Google Cloud 專案可能尚未啟用 Billing';
    if (/Cloud Translation API has not been used|disabled/i.test(message)) return '請在 Google Cloud 啟用 Cloud Translation API，或改用免費 Google 模式';
    if (/All translation providers failed/i.test(message)) return state.settings.translationProvider === 'gemini'
      ? 'Gemini 翻譯失敗，請檢查金鑰、模型、額度或網路狀態'
      : '翻譯來源暫時失敗，可能被限流或網路不穩';
    if (/Google Dictionary endpoint failed/i.test(message)) return '免費 Google 端點暫時無法使用，可在翻譯設定檢查其他來源';
    return message.length > 90 ? `${message.slice(0, 90)}…` : message;
  };


  const getStableTranscriptCaption = (_visibleText = '') => {
    if (!state.settings.transcriptFirstMode && !state.settings.stableAutoCaptions) return '';
    const videoId = getVideoId();
    if (state.transcriptVideoId && videoId && state.transcriptVideoId !== videoId) return '';
    if (!state.transcriptCues.length) return '';

    const index = findCurrentCueIndex();
    if (index < 0) return '';

    const cue = state.transcriptCues[index];
    const nowMs = getVideoCurrentMs();
    if (nowMs < cue.startMs - 90 || nowMs > cue.endMs + 180) return '';

    return normalizeText(cue.text);
  };

  // Even generic "zh" tracks can be converted locally without a provider.
  const isCaptionInTargetLanguage = (source = getCaptionSourceLanguage(), target = getCaptionTargetLang()) =>
    LANG.isSameLanguage(source, target) || (LANG.baseLanguage(source) === 'zh' && LANG.baseLanguage(target) === 'zh');

  const captionConverters = new Map();
  const localCaptionText = (text, source = getCaptionSourceLanguage(), target = getCaptionTargetLang()) => {
    const script = LANG.chineseScript(target);
    if (!script || script === LANG.chineseScript(source)) return text;
    if (!captionConverters.has(script)) {
      captionConverters.set(script, globalThis.OpenCC.Converter(script === 'hant'
        ? { from: 'cn', to: 'tw' } : { from: 'tw', to: 'cn' }));
    }
    return captionConverters.get(script)(text);
  };

  const requestDisplayTranslation = (original) => {
    const cacheKey = makeDisplayTranslationKey(original);
    const requestSettings = state.settings;
    let promise = state.displayTranslationInflight.get(cacheKey);
    if (!promise) {
      promise = sendMessage({
        type: 'YTBBI_TRANSLATE_TEXT',
        youtubeSubtitle: true,
        contextId: `${getVideoId()}|${state.prefetchGeneration}`,
        text: original,
        sourceLang: getCaptionSourceLanguage() || CAPTION_SOURCE_LANG,
        targetLang: getCaptionTargetLang()
      }).then((response) => {
        if (!response || !response.ok) throw new Error(response?.error || 'Translation failed');
        const translated = normalizeText(response.translatedText);
        if (!translated) throw new Error('Translation returned empty text');
        if (requestSettings === state.settings) cacheDisplayTranslation(original, translated, cacheKey);
        return translated;
      }).finally(() => {
        if (state.displayTranslationInflight.get(cacheKey) === promise) state.displayTranslationInflight.delete(cacheKey);
      });
      state.displayTranslationInflight.set(cacheKey, promise);
    }
    return promise;
  };

  const translateCaption = async (captionText, seq) => {
    const original = normalizeText(captionText);
    if (!original || shouldBlockOverlayBecauseNativeCaptionsOff()) return;
    if (!state.settings.showTranslation) {
      showOverlay({ original });
      return;
    }

    if (isCaptionInTargetLanguage()) {
      clearTimeout(state.translationStatusTimer);
      state.lastTranslatedText = '';
      const text = localCaptionText(original);
      showOverlay({ original: text, translation: state.settings.showOriginal ? '' : text });
      return;
    }

    if (ownsYouTubeTranslation()) {
      showOverlay({ original, translation: state.lastTranslatedText,
        status: state.youtubeTrack === 'failed' ? t('youtubeUnavailable') : '' });
      return;
    }
    const cached = getDisplayCachedTranslation(original);
    if (cached) {
      clearTimeout(state.translationStatusTimer);
      state.lastTranslatedText = cached;
      showOverlay({ original, translation: cached });
      return;
    }

    if (state.lastCaptionText === original && state.lastTranslatedText) {
      clearTimeout(state.translationStatusTimer);
      showOverlay({ original, translation: state.lastTranslatedText });
      return;
    }

    if (usesPriorityPrefetch()) {
      showOverlay({ original, status: state.prefetchError
        || (state.prefetchLeadReady ? '' : t('prefetchingUpcomingSubtitles')) });
      return;
    }

    if (state.settings.qwenWaitForSubtitles && state.settings.translationProvider === 'qwen'
        && state.subtitleSkipUntilMs
        && (getVideoCurrentMs() < state.subtitleSkipUntilMs
          || state.transcriptCues[findCurrentCueIndex()]?.startMs < state.subtitleSkipUntilMs)) {
      clearTimeout(state.translationStatusTimer);
      showOverlay({ original, translation: '' });
      return;
    }

    const promise = requestDisplayTranslation(original);

    // Do not flash “Translating…” for requests that will usually resolve from
    // background cache/prefetch in a few milliseconds. Show the status only if
    // it is still pending after a short delay.
    showOverlay({ original, translation: '' });
    clearTimeout(state.translationStatusTimer);
    state.translationStatusTimer = setTimeout(() => {
      if (seq === state.requestSeq && state.settings.showTranslation && state.lastCaptionText === original && !getDisplayCachedTranslation(original)) {
        const status = state.settings.translationProvider === 'bergamot' ? 'bergamotSubtitleLoading' : 'statusTranslating';
        showOverlay({ original, translation: '', status: t(status) });
      }
    }, 520);

    try {
      const translated = await promise;
      if (seq !== state.requestSeq || state.lastCaptionText !== original || !isYouTubeBilingualEnabled()
          || !state.settings.showTranslation || shouldBlockOverlayBecauseNativeCaptionsOff()) return;
      clearTimeout(state.translationStatusTimer);
      clearTimeout(state.translationRetryTimer);
      state.translationRetryAfter = 0;
      state.translationRetryAttempts = 0;
      state.lastTranslatedText = translated;
      showOverlay({ original, translation: translated });
    } catch (error) {
      if (seq !== state.requestSeq || state.lastCaptionText !== original || !isYouTubeBilingualEnabled() || !state.settings.showTranslation) return;
      clearTimeout(state.translationStatusTimer);
      state.translationRetryAttempts += 1;
      const delayMs = DISPLAY_RETRY_DELAYS_MS[state.translationRetryAttempts - 1];
      state.translationRetryAfter = delayMs ? Date.now() + delayMs : Infinity;
      clearTimeout(state.translationRetryTimer);
      if (delayMs) state.translationRetryTimer = setTimeout(() => refreshCurrentTranslation(), delayMs);
      console.warn(`[${EXT_NAME}] Translation failed.`, error);
      showOverlay({ original, translation: '', status: explainTranslationError(error.message) });
    }
  };

  const refreshCurrentTranslation = () => {
    if (ownsYouTubeTranslation()) return;
    const original = state.lastCaptionText;
    if (!original || !isYouTubeBilingualEnabled() || !state.settings.showTranslation || shouldBlockOverlayBecauseNativeCaptionsOff()) return;
    if (isCaptionInTargetLanguage()) return;
    if (state.transcriptCues.length && usesTimedTranscript() && getStableTranscriptCaption() !== original) return;
    const cached = getDisplayCachedTranslation(original);
    if (cached && cached !== state.lastTranslatedText) {
      clearTimeout(state.translationStatusTimer);
      clearTimeout(state.translationRetryTimer);
      state.lastTranslatedText = cached;
      state.translationRetryAfter = 0;
      state.translationRetryAttempts = 0;
      showOverlay({ original, translation: cached });
    } else if (!cached && usesPriorityPrefetch()) {
      showOverlay({ original, status: state.prefetchError
        || (state.prefetchLeadReady ? '' : t('prefetchingUpcomingSubtitles')) });
    } else if (!cached && !state.displayTranslationInflight.has(makeDisplayTranslationKey(original))
      && state.translationRetryAfter > 0 && Date.now() >= state.translationRetryAfter) {
      state.translationRetryAfter = 0;
      translateCaption(original, ++state.requestSeq);
    }
  };

  const handleCaptionChange = () => {
    if (voice?.active) return;
    if (!isSupportedVideoPage()) {
      deactivateForUnsupportedPage();
      return;
    }
    if (!isYouTubeBilingualEnabled()) {
      hideOverlay(true);
      return;
    }

    syncActiveVideoContext();
    const currentVideoId = getVideoId();
    if (state.transcriptVideoId && currentVideoId && state.transcriptVideoId !== currentVideoId) resetTranscriptState();

    if (shouldBlockOverlayBecauseNativeCaptionsOff()) {
      clearCaptionDisplayState();
      return;
    }

    if (state.styledTrack && isNativeCaptionActive()) {
      ensureTranscriptForCurrentVideo('').catch(error => log('styled track refresh failed', error));
      if (state.styledTrack) {
        showStyledCaptions();
        return;
      }
    }
    clearStyledCaptions();
    if (state.youtubeTrack === 'ready' && wantsYouTubeTrack()) {
      const index = findCurrentCueIndex();
      const cue = state.transcriptCues[index];
      if (!cue) {
        if (state.lastCaptionText) clearCaptionDisplayState();
        return;
      }
      state.lastCaptionText = cue.text;
      state.lastTranslatedText = cue.translation;
      state.lastHandledVideoTimeMs = getVideoCurrentMs();
      showOverlay({ original: cue.text, translation: cue.translation });
      return;
    }
    const nowMsForPauseGuard = getVideoCurrentMs();
    if ((!wantsYouTubeTrack() || state.currentStableCaptionKey) && isVideoPaused() && state.lastCaptionText && Math.abs(nowMsForPauseGuard - state.lastHandledVideoTimeMs) < 140) {
      // When a video is paused, YouTube may still mutate caption DOM or our
      // transcript watcher may fire. Do not advance to future transcript cues
      // unless the user actually seeks to a different timestamp.
      refreshCurrentTranslation();
      return;
    }

    const visibleCaptionText = getVisibleCaptionText();
    voice?.noteCaption(visibleCaptionText);
    ensureTranscriptForCurrentVideo(visibleCaptionText || state.lastCaptionText || '').catch((error) => log('timedtext load failed', error));

    const transcriptTimelineReady =
      state.transcriptCues.length > 0 &&
      (!state.transcriptVideoId || !currentVideoId || state.transcriptVideoId === currentVideoId) &&
      usesTimedTranscript();

    const transcriptStillStarting =
      !transcriptTimelineReady &&
      !!state.transcriptLoadingKey &&
      state.transcriptLoadStartedAt > 0 &&
      Date.now() - state.transcriptLoadStartedAt < 1800;

    let stableCaptionText = '';
    let captionText = '';

    if (transcriptTimelineReady) {
      // Once timed-text exists, it owns both sentence boundaries and display
      // timing. Never mix the rolling native DOM fallback into the same VOD
      // timeline; that was the main cause of phrase jumps and late captions.
      stableCaptionText = getStableTranscriptCaption();
      resetVisibleBufferState(false);
      captionText = stableCaptionText;
    } else if (transcriptStillStarting) {
      // Give YouTube timed-text a short startup grace period before falling back
      // to live DOM assembly. This avoids translating the first few growing
      // words while the full timed transcript is already being fetched.
      scheduleUpcomingPrefetch(visibleCaptionText || state.lastCaptionText);
      return;
    } else {
      // Native captions already supply the current line. No sentence buffer
      // is needed when there is nothing to translate.
      if (isCaptionInTargetLanguage()) {
        resetVisibleBufferState(false);
        captionText = visibleCaptionText;
      } else {
        captionText = getStabilizedVisibleCaption(visibleCaptionText);
      }
    }

    if (captionText === null) {
      scheduleUpcomingPrefetch(visibleCaptionText || state.lastCaptionText);
      return;
    }

    if (!captionText) {
      if (state.lastCaptionText) state.requestSeq += 1;
      clearTimeout(state.translationStatusTimer);
      clearTimeout(state.translationRetryTimer);
      state.translationRetryAfter = 0;
      state.translationRetryAttempts = 0;
      state.lastCaptionText = '';
      state.lastTranslatedText = '';
      state.currentStableCaptionKey = '';
      // With an authoritative timed transcript, a gap means there is no active
      // sentence. Clear the previous subtitle instead of letting it linger.
      hideOverlay();
      scheduleUpcomingPrefetch(visibleCaptionText || '');
      return;
    }

    state.lastHandledVideoTimeMs = getVideoCurrentMs();

    const captionKey = stableCaptionText
      ? `stable|${findCurrentCueIndex()}|${captionText}`
      : `visible-stable|${captionText}`;

    const normalizedCaptionText = normalizeText(captionText);
    if (captionKey === state.currentStableCaptionKey && normalizedCaptionText === state.lastCaptionText) {
      refreshCurrentTranslation();
      return;
    }
    clearTimeout(state.translationRetryTimer);
    state.translationRetryAfter = 0;
    state.translationRetryAttempts = 0;

    const previousText = state.lastCaptionText;
    const cachedTranslation = getDisplayCachedTranslation(normalizedCaptionText);
    const sameTextAsBefore = normalizedCaptionText && normalizedCaptionText === previousText;

    state.currentStableCaptionKey = captionKey;
    state.lastCaptionText = normalizedCaptionText;

    if (cachedTranslation) {
      state.lastTranslatedText = cachedTranslation;
    } else if (!sameTextAsBefore) {
      state.lastTranslatedText = '';
    }

    scheduleUpcomingPrefetch(normalizedCaptionText);

    // If only the internal cue key/index changed but the visible sentence is the
    // same, keep the existing translated overlay and avoid restarting the
    // translation pipeline.
    if (sameTextAsBefore && state.lastTranslatedText) {
      showOverlay({ original: normalizedCaptionText, translation: state.lastTranslatedText });
      return;
    }

    const seq = ++state.requestSeq;
    translateCaption(normalizedCaptionText, seq);
  };

  const getVideoTitle = () => {
    return normalizeText(
      document.querySelector('h1.ytd-watch-metadata')?.textContent ||
      document.querySelector('h1.title')?.textContent ||
      document.title ||
      ''
    );
  };

  const ensureLookupPopover = () => {
    if (state.lookupPopover && state.lookupPopover.isConnected) return state.lookupPopover;

    const popover = document.createElement('div');
    popover.className = 'ytbbi-popover';
    popover.setAttribute('role', 'dialog');
    markNoTranslate(popover);
    popover.innerHTML = `
      <div class="ytbbi-pop-head">
        <div>
          <strong class="ytbbi-pop-word"></strong>
          <span class="ytbbi-pop-phonetic"></span>
        </div>
        <button type="button" class="ytbbi-pop-close" aria-label="${escapeText(t('close'))}">×</button>
      </div>
      <div class="ytbbi-pop-body"></div>
    `;
    document.body.appendChild(popover);
    popover.querySelector('.ytbbi-pop-close').addEventListener('click', closeLookupPopover);
    popover.addEventListener('click', (event) => event.stopPropagation());
    state.lookupPopover = popover;
    return popover;
  };

  const closeLookupPopover = () => {
    if (state.lookupPopover) state.lookupPopover.classList.remove('ytbbi-pop-visible');
  };

  const positionLookupPopover = (anchor) => {
    const popover = ensureLookupPopover();
    const rect = anchor?.getBoundingClientRect?.() || { left: window.innerWidth / 2, top: window.innerHeight / 2, bottom: window.innerHeight / 2, width: 0 };
    const width = Math.min(360, Math.max(280, window.innerWidth - 24));
    popover.style.width = `${width}px`;

    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));

    let top = rect.bottom + 10;
    if (top + 310 > window.innerHeight) top = Math.max(12, rect.top - 320);

    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  };

  const setPopoverLoading = (term, anchor) => {
    const popover = ensureLookupPopover();
    positionLookupPopover(anchor);
    popover.querySelector('.ytbbi-pop-word').textContent = term;
    popover.querySelector('.ytbbi-pop-phonetic').textContent = '';
    popover.querySelector('.ytbbi-pop-body').innerHTML = `
      <div class="ytbbi-loading">${escapeText(t('lookupLoading'))}</div>
    `;
    popover.classList.add('ytbbi-pop-visible');
  };

  const escapeText = (text) => String(text || '').replace(/[&<>"]/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'
  }[ch]));

  const renderLookupResult = (result, anchor) => {
    const popover = ensureLookupPopover();
    positionLookupPopover(anchor);
    state.lastLookupEntry = result;

    const mode = state.settings.dictionaryMode || 'both';
    const showEn = mode === 'both' || mode === 'en';
    const showZh = mode === 'both' || mode === 'zh';

    popover.querySelector('.ytbbi-pop-word').textContent = result.word || result.term;
    popover.querySelector('.ytbbi-pop-phonetic').textContent = [result.phonetic, result.partOfSpeech].filter(Boolean).join(' · ');

    const body = popover.querySelector('.ytbbi-pop-body');
    const image = result.image || result.visualImage || null;
    const imageSrc = image?.dataUrl || image?.url || '';
    const imageHref = image?.sourceUrl || image?.url || '';
    const imageMarkup = imageSrc ? `
      <section class="ytbbi-pop-image-section">
        <a class="ytbbi-pop-image-link" href="${escapeText(imageHref || imageSrc)}" target="_blank" rel="noreferrer">
          <img class="ytbbi-pop-image" src="${escapeText(imageSrc)}" alt="${escapeText((result.word || result.term || 'word') + ' image')}" loading="lazy" />
          <span class="ytbbi-pop-image-caption">${escapeText(image.caption || image.title || image.source || t('wordImageCaption'))}</span>
        </a>
      </section>` : '';
    body.innerHTML = `
      ${imageMarkup}
      ${showZh ? `<section class="ytbbi-pop-section"><div class="ytbbi-pop-label">${escapeText(t('labelZh'))}</div><p>${escapeText(result.meaningZh || t('noZh'))}</p></section>` : ''}
      ${showEn ? `<section class="ytbbi-pop-section"><div class="ytbbi-pop-label">${escapeText(t('labelEn'))}</div><p>${escapeText(result.definitionEn || t('noEn'))}</p></section>` : ''}
      ${showZh && result.definitionZh ? `<section class="ytbbi-pop-section"><div class="ytbbi-pop-label">${escapeText(t('labelDefinitionZh'))}</div><p>${escapeText(result.definitionZh)}</p></section>` : ''}
      ${(showEn && result.exampleEn) ? `<section class="ytbbi-pop-section"><div class="ytbbi-pop-label">${escapeText(t('labelExampleEn'))}</div><p>${escapeText(result.exampleEn)}</p></section>` : ''}
      ${(showZh && result.exampleZh) ? `<section class="ytbbi-pop-section"><div class="ytbbi-pop-label">${escapeText(t('labelExampleZh'))}</div><p>${escapeText(result.exampleZh)}</p></section>` : ''}
      <div class="ytbbi-pop-actions">
        <button type="button" class="ytbbi-add-vocab">${escapeText(t('addVocab'))}</button>
        ${result.audio ? `<a class="ytbbi-audio" href="${escapeText(result.audio)}" target="_blank" rel="noreferrer">${escapeText(t('playAudio'))}</a>` : ''}
      </div>
      <div class="ytbbi-vocab-status" aria-live="polite"></div>
    `;

    body.querySelector('.ytbbi-pop-image')?.addEventListener('error', () => {
      body.querySelector('.ytbbi-pop-image-section')?.remove();
    });

    body.querySelector('.ytbbi-add-vocab')?.addEventListener('click', async () => {
      const status = body.querySelector('.ytbbi-vocab-status');
      status.textContent = t('addingVocab');
      try {
        const response = await sendMessage({ type: 'YTBBI_ADD_VOCAB', entry: result });
        if (!response?.ok) throw new Error(response?.error || 'Failed to add vocabulary');
        status.textContent = t('vocabAdded', { count: response.count });
      } catch (error) {
        status.textContent = t('vocabAddFailed', { error: explainTranslationError(error.message) });
      }
    });

    popover.classList.add('ytbbi-pop-visible');
  };

  const openLookup = async (term, anchor) => {
    if (!state.settings.interactiveLookup) return;
    const normalized = normalizeTerm(term);
    if (!normalized || !/[A-Za-z]/.test(normalized)) return;

    const seq = ++state.lookupAbortSeq;
    setPopoverLoading(normalized, anchor);

    try {
      const response = await sendMessage({
        type: 'YTBBI_LOOKUP_WORD',
        term: normalized,
        context: state.lastCaptionText,
        url: location.href,
        title: getVideoTitle(),
        targetLang: getCaptionTargetLang()
      });
      if (seq !== state.lookupAbortSeq) return;
      if (!response?.ok) throw new Error(response?.error || 'Lookup failed');
      renderLookupResult(response.result, anchor);
    } catch (error) {
      if (seq !== state.lookupAbortSeq) return;
      const popover = ensureLookupPopover();
      popover.querySelector('.ytbbi-pop-body').innerHTML = `<div class="ytbbi-error">查詢失敗：${escapeText(explainTranslationError(error.message))}</div>`;
    }
  };

  const scheduleCaptionRead = () => {
    if (!isSupportedVideoPage()) {
      deactivateForUnsupportedPage();
      return;
    }
    // Continuous timeupdate / rolling-CC events must not postpone reads forever.
    if (state.textTimer) return;
    state.textTimer = setTimeout(() => {
      state.textTimer = null;
      handleCaptionChange();
    }, 80);
  };

  const isCaptionMutation = (mutation) => {
    const target = mutation.target?.nodeType === Node.TEXT_NODE
      ? mutation.target.parentElement
      : mutation.target;
    if (!target?.closest) return false;
    if (target.closest('.ytp-caption-window-container, .caption-window, .ytp-caption-segment')) return true;
    for (const node of mutation.addedNodes || []) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches?.('.ytp-caption-window-container, .caption-window, .ytp-caption-segment') ||
          node.querySelector?.('.ytp-caption-window-container, .caption-window, .ytp-caption-segment')) {
        return true;
      }
    }
    return false;
  };

  const isPlayerControlsMutation = (mutation) => {
    const target = mutation.target?.nodeType === Node.TEXT_NODE
      ? mutation.target.parentElement
      : mutation.target;
    if (!target?.closest) return false;
    if (target.closest('.ytp-right-controls, .ytp-chrome-controls, ytd-shorts-player-controls, .player-controls, ytd-reel-player-overlay-renderer')) return true;
    for (const node of mutation.addedNodes || []) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches?.('.ytp-right-controls, .ytp-chrome-controls, ytd-shorts-player-controls, .player-controls, ytd-reel-player-overlay-renderer') ||
          node.querySelector?.('.ytp-right-controls, .ytp-chrome-controls, ytd-shorts-player-controls, .player-controls, ytd-reel-player-overlay-renderer')) {
        return true;
      }
    }
    return false;
  };

  const syncActiveVideoContext = () => {
    if (!isSupportedVideoPage()) {
      deactivateForUnsupportedPage();
      return false;
    }
    const videoId = getVideoId();
    const player = findPlayer();
    const playerChanged = !!(player && state.activePlayerElement && player !== state.activePlayerElement);
    const videoChanged = !!(videoId && state.activeVideoId && videoId !== state.activeVideoId);

    if (!state.activeVideoId && videoId) state.activeVideoId = videoId;
    if (!state.activePlayerElement && player) state.activePlayerElement = player;

    if (!playerChanged && !videoChanged) return false;

    if (videoChanged) {
      state.subtitlePlaybackStartedId = null;
      state.nativeCaptionUserDisabledVideoId = '';
      state.nativeCaptionStateVideoId = videoId || '';
      state.lastKnownNativeCaptionActive = false;
    }

    state.activeVideoId = videoId || state.activeVideoId;
    state.activePlayerElement = player || state.activePlayerElement;
    state.lastCaptionText = '';
    state.lastTranslatedText = '';
    state.requestSeq += 1;
    resetTranscriptState();
    state.pageVideoId = '';
    state.pageSelectedTrack = null;
    state.pagePlayerResponse = null;
    resetVisibleBufferState();
    closeLookupPopover();
    ensureOverlay();
    protectNativeCaptionNodes(player || document);
    schedulePlayerToggleEnsure(120);
    applyOverlayPositionForCurrentVideo();
    scheduleCaptionRead();
    return true;
  };

  // YouTube updates query parameters during playback. Dropping the selected
  // track here makes language detection switch tracks on every lyric change.
  const videoRouteChanged = () => {
    if (location.href === state.lastUrl) return false;
    const previous = new URL(state.lastUrl);
    state.lastUrl = location.href;
    const current = new URL(state.lastUrl);
    return previous.pathname !== current.pathname || !getVideoId()
      || previous.searchParams.get('v') !== current.searchParams.get('v');
  };

  const startObserver = () => {
    if (state.observer) state.observer.disconnect();

    state.observer = new MutationObserver((mutations) => {
      let routeChanged = false;
      let captionChanged = false;
      let controlsChanged = false;
      let activeButton;

      if (videoRouteChanged()) {
        routeChanged = true;
        if (!isSupportedVideoPage()) {
          deactivateForUnsupportedPage();
          return;
        }
        state.lastCaptionText = '';
        state.lastTranslatedText = '';
        state.requestSeq += 1;
        resetTranscriptState();
        state.pageVideoId = '';
        state.pageSelectedTrack = null;
        state.pagePlayerResponse = null;
        state.activeVideoId = getVideoId();
        state.activePlayerElement = findPlayer();
        closeLookupPopover();
        ensureOverlay();
        protectNativeCaptionNodes(findPlayer() || document);
        applyOverlayPositionForCurrentVideo();
      }

      if (!isSupportedVideoPage()) return;

      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          if (mutation.target.matches?.('.ytp-subtitles-button')) controlsChanged = true;
          if (!voice?.active && isYouTubeBilingualEnabled() && mutation.target.matches?.(CAPTION_BUTTON_SELECTOR)) {
            if (activeButton === undefined) activeButton = getNativeCaptionButton();
            if (mutation.target === activeButton) observeNativeCaptionState(isNativeCaptionActive(activeButton));
          }
          continue;
        }
        if (isCaptionMutation(mutation)) {
          captionChanged = true;
          protectCaptionMutation(mutation);
        }
        if (!controlsChanged && isPlayerControlsMutation(mutation)) controlsChanged = true;
      }

      if (routeChanged || controlsChanged) schedulePlayerToggleEnsure(routeChanged ? 100 : 450);
      if (routeChanged) refreshPagePlayerDataSoon();
      if (captionChanged) {
        scheduleStyledDraw();
        scheduleCaptionRead();
      }
    });

    state.observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-pressed', 'aria-disabled', 'disabled', 'hidden']
    });
  };

  const startRouteWatcher = () => {
    clearInterval(state.routeTimer);
    state.routeTimer = setInterval(() => {
      if (videoRouteChanged()) {
        log('YouTube route changed:', location.href);
        if (!isSupportedVideoPage()) {
          deactivateForUnsupportedPage();
          return;
        }
        state.lastCaptionText = '';
        state.lastTranslatedText = '';
        state.requestSeq += 1;
        resetTranscriptState();
        state.pageVideoId = '';
        state.pageSelectedTrack = null;
        state.pagePlayerResponse = null;
        state.activeVideoId = getVideoId();
        state.activePlayerElement = findPlayer();
        closeLookupPopover();
        ensureOverlay();
        protectNativeCaptionNodes(findPlayer() || document);
        schedulePlayerToggleEnsure(100);
        refreshPagePlayerDataSoon();
        applyOverlayPositionForCurrentVideo();
        scheduleCaptionRead();
      }
    }, 800);
  };


  const installVideoEventListeners = () => {
    if (!isSupportedVideoPage()) {
      if (state.videoEventTarget && state.videoEventHandler) {
        ['play', 'playing', 'pause', 'seeked', 'seeking', 'timeupdate', 'ratechange'].forEach((eventName) => {
          state.videoEventTarget.removeEventListener(eventName, state.videoEventHandler, true);
        });
      }
      state.videoEventTarget = null;
      return;
    }
    const video = getVideoElement();
    if (!video || state.videoEventTarget === video) return;
    if (state.videoEventTarget) {
      ['play', 'playing', 'pause', 'seeked', 'seeking', 'timeupdate', 'ratechange'].forEach((eventName) => {
        state.videoEventTarget.removeEventListener(eventName, state.videoEventHandler, true);
      });
    }
    state.videoEventTarget = video;
    state.videoEventHandler = (event) => {
      if (voice?.active) return;
      if (event.type === 'play' && !video.paused) {
        if (state.subtitleWaitResuming === video) state.subtitleWaitResuming = null;
        else if (state.subtitleWait?.video === video) {
          state.subtitlePlaybackStartedId = getVideoId();
          finishSubtitleWait(false);
        }
        else updateSubtitleWait(video, true);
      }
      if (!isYouTubeBilingualEnabled() || shouldBlockOverlayBecauseNativeCaptionsOff()) return;
      const nowMs = getVideoCurrentMs();
      if (event.type === 'pause') {
        state.lastHandledVideoTimeMs = nowMs;
        if (!state.subtitleWait && state.lastCaptionText && !state.lastTranslatedText) {
          translateCaption(state.lastCaptionText, ++state.requestSeq);
        }
        return;
      }
      const isTimelineJump = event.type === 'seeking' || event.type === 'seeked';
      if (isTimelineJump) {
        clearCaptionDisplayState();
        invalidateUpcomingPrefetch();
        state.subtitleSkipUntilMs = 0;
      }
      if (event.type === 'seeked' && state.subtitleWait?.video === video) restartSubtitleWaitDeadline(state.subtitleWait);
      if (event.type === 'seeked' || event.type === 'ratechange') updateSubtitleWait(video, true);
      scheduleCaptionRead();
      if (!isVideoPaused()) {
        scheduleUpcomingPrefetch(state.lastCaptionText, {
          immediate: isTimelineJump || event.type === 'play' || event.type === 'playing' || event.type === 'ratechange'
        });
      }
    };
    ['play', 'playing', 'pause', 'seeked', 'seeking', 'timeupdate', 'ratechange'].forEach((eventName) => {
      video.addEventListener(eventName, state.videoEventHandler, true);
    });
  };

  const startPlaybackWatcher = () => {
    clearInterval(state.playbackTimer);
    state.playbackTimer = setInterval(() => {
      // Initial setup and route changes already tear down the old overlay.
      if (!isSupportedVideoPage()) return;
      if (!state.playerToggleButton || !state.playerToggleButton.isConnected) schedulePlayerToggleEnsure(100);
      installVideoEventListeners();
      syncActiveVideoContext();
      voice?.check();
      if (voice?.active) return;
      updateSubtitleWait(getVideoElement());
      if (!isYouTubeBilingualEnabled()) return;
      if (shouldBlockOverlayBecauseNativeCaptionsOff()) {
        clearCaptionDisplayState();
        return;
      }
      if (isVideoPaused()) return;
      if (!state.transcriptCues.length) {
        ensureTranscriptForCurrentVideo(state.lastCaptionText || getVisibleCaptionText() || '').catch((error) => log('timedtext load failed', error));
        return;
      }
      scheduleCaptionRead();
      scheduleUpcomingPrefetch(state.lastCaptionText);
    }, 260);
  };

  // Settings that only change how the overlay looks. Changing them (including
  // the in-player on/off button) must not refetch captions or drop translations.
  const DISPLAY_ONLY_SETTING_KEYS = new Set([
    'mobileMode', 'mobileScale', 'mobileRatio', 'enabled', 'youtubeEnabled', 'hideNativeCaptions', 'showOriginal', 'showTranslation', 'fontSize', 'bottomPercent',
    'maxWidthPercent', 'showWordUnderline', 'uiLanguage', 'recalculateOnScroll', 'recalculateOnViewportResize'
  ]);

  const applyDisplayOnlySettingsChange = async () => {
    const wasShowingTranslation = state.settings.showTranslation;
    state.settings = await storageGet();
    if (wantsYouTubeTrack() && !wasShowingTranslation && state.settings.showTranslation && !state.youtubeTrack) {
      resetTranscriptState();
    }
    if (!isYouTubeBilingualEnabled()) voice?.stop();
    voice?.refresh(state.playerToggleButton);
    applySettingsToDom();
    if (state.overlay?.isConnected) scheduleOverlayGeometryUpdate();
    updatePlayerToggleState();
    if (!isSupportedVideoPage()) return;
    if (!isYouTubeBilingualEnabled()) {
      hideOverlay(true);
      return;
    }
    // Force one re-render with the new flags, including on a paused video.
    state.lastOverlaySignature = '';
    state.currentStableCaptionKey = '';
    if (state.lastCaptionText && !shouldBlockOverlayBecauseNativeCaptionsOff()) {
      if (isCaptionInTargetLanguage() || (isVideoPaused() && !wasShowingTranslation && state.settings.showTranslation)) {
        translateCaption(state.lastCaptionText, ++state.requestSeq);
      } else {
        showOverlay({ original: state.lastCaptionText, translation: state.lastTranslatedText });
      }
    }
    scheduleCaptionRead();
  };

  const onSettingsChanged = async () => {
    const settings = await storageGet();
    const providerChanged = settings.translationProvider !== state.settings.translationProvider;
    const keepTimeline = settings.translationProvider !== 'youtube' && state.settings.translationProvider !== 'youtube'
      && state.transcriptCues.length > 0 && state.transcriptVideoId === getVideoId()
      && (state.transcriptIsAuto || isCaptionInTargetLanguage() === isCaptionInTargetLanguage(state.transcriptTrackLang, settings.targetLang))
      && settings.mergeManualCaptions === state.settings.mergeManualCaptions
      && settings.stableAutoCaptions === state.settings.stableAutoCaptions;
    if (voice?.active && settings.youtubeVoice && settings.enabled && settings.youtubeEnabled === state.settings.youtubeEnabled
        && settings.targetLang === state.settings.targetLang && settings.sourceLang === state.settings.sourceLang
        && isSupportedVideoPage()) {
      state.settings = settings;
      applySettingsToDom();
      ensurePlayerToggle();
      return;
    }
    voice?.stop();
    state.settings = settings;
    state.displayTranslationCache.clear();
    state.displayTranslationInflight.clear();
    state.requestSeq += 1;
    clearTimeout(state.translationRetryTimer);
    if (providerChanged && !isVideoPaused()) state.subtitlePlaybackStartedId = getVideoId();
    if (settings.translationProvider !== 'qwen' || !settings.qwenWaitForSubtitles) finishSubtitleWait(true);
    if (!isSupportedVideoPage()) {
      applySettingsToDom();
      deactivateForUnsupportedPage();
      return;
    }
    ensurePlayerToggle();
    applySettingsToDom();
    observeOverlayPlayerGeometry(findPlayer());
    scheduleOverlayGeometryUpdate();
    state.lastCaptionText = '';
    state.lastTranslatedText = '';
    state.requestSeq += 1;
    if (keepTimeline) {
      clearCaptionDisplayState(true);
      state.subtitleSkipUntilMs = 0;
      invalidateUpcomingPrefetch();
      state.transcriptPrefetchRetryAfter.clear();
      state.transcriptPrefetchRetryAttempts.clear();
      scheduleUpcomingPrefetch('', { immediate: true });
    } else {
      resetTranscriptState();
    }
    closeLookupPopover();
    scheduleCaptionRead();
  };

  const installMessageListener = () => {
    try {
      EXT.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (message?.type === 'YTBBI_VOICE_TOGGLE' || message?.type === 'YTBBI_VOICE_STATUS') {
          if (_sender.id !== EXT.runtime.id || _sender.url?.split(/[?#]/, 1)[0] !== EXT.runtime.getURL('popup/popup.html')) return false;
          const available = !!voice?.available() && !!getVideoElement() && !!getVideoId();
          if (available && message.type === 'YTBBI_VOICE_TOGGLE' && message.videoId === getVideoId()) voice.toggle();
          sendResponse({ available, videoId: getVideoId(), active: !!voice?.active, loading: !!voice?.loading, speechUsage: voice?.speechUsage });
          return false;
        }
        if (!message || message.type !== 'YTBBI_SETTINGS_UPDATED') return false;
        onSettingsChanged().then(() => sendResponse({ ok: true }));
        return true;
      });
    } catch (error) {
      log('runtime.onMessage is unavailable:', error);
    }

    try {
      EXT.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes?.captionStyle && Object.keys(changes).length === 1) {
          state.settings.captionStyle = changes.captionStyle.newValue || 'box';
          applySettingsToDom();
          return;
        }
        const changedKeys = Object.keys(changes || {}).filter((key) => key in DEFAULT_SETTINGS);
        if (!changedKeys.length) return;
        if (changedKeys.every((key) => DISPLAY_ONLY_SETTING_KEYS.has(key))) applyDisplayOnlySettingsChange();
        else onSettingsChanged();
      });
    } catch (error) {
      log('storage.onChanged is unavailable:', error);
    }

    document.addEventListener('click', (event) => {
      if (!state.lookupPopover?.classList.contains('ytbbi-pop-visible')) return;
      if (state.lookupPopover.contains(event.target)) return;
      if (event.target?.classList?.contains('ytbbi-word')) return;
      closeLookupPopover();
    }, true);
  };

  const init = async () => {
    if (state.initialized) return;
    if (!/youtube\.com/.test(location.hostname)) return;

    state.initialized = true;
    state.settings = await storageGet();
    installPageBridge();
    startObserver();
    startRouteWatcher();
    startPlaybackWatcher();
    installMessageListener();

    if (!isSupportedVideoPage()) {
      applySettingsToDom();
      deactivateForUnsupportedPage();
      log('initialized on non-video page', state.settings);
      return;
    }

    state.activeVideoId = getVideoId();
    state.activePlayerElement = findPlayer();
    ensureOverlay();
    protectNativeCaptionNodes(findPlayer() || document);
    ensurePlayerToggle();
    applyOverlayPositionForCurrentVideo();
    installVideoEventListeners();
    ensureTranscriptForCurrentVideo('').catch((error) => log('timedtext init failed', error));
    scheduleCaptionRead();
    log('initialized', state.settings);
  };

  init();
})();
