'use strict';
// Regression tests execute extension code with fake clocks and network services.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const repo = process.argv[2] || path.resolve(__dirname, '..');
const results = [];
const quiet = { log() {}, warn() {}, error() {} };
const pump = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };
class Clock {
  constructor() { this.time = 1000000; this.seq = 0; this.timers = new Map(); }
  setTimeout(fn, delay = 0) { const id = ++this.seq; this.timers.set(id, { fn, at: this.time + delay }); return id; }
  clearTimeout(id) { this.timers.delete(id); }
  async advance(ms) {
    const end = this.time + ms;
    await pump();
    while (true) {
      const next = [...this.timers].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      this.time = next[1].at; this.timers.delete(next[0]); next[1].fn(); await pump();
    }
    this.time = end; await pump();
  }
}
function makeContext(settings = {}) {
  const clock = new Clock();
  class FakeDate extends Date { static now() { return clock.time; } }
  const mock = { currentMs: 500, rate: 1, overlays: [], hides: 0, sends: 0, visibleText: '' };
  const browser = {
    storage: { local: { get: async defaults => ({ ...defaults, ...settings }), set: async () => {} } },
    runtime: { onInstalled: { addListener() {} }, onMessage: { addListener() {} },
      sendMessage: async () => { mock.sends++; return mock.response || { ok: false, error: 'mock failure' }; }, getURL: x => x },
    tabs: { create: async () => {} }
  };
  const context = vm.createContext({ browser, console: quiet, Date: FakeDate, AbortController,
    URL, URLSearchParams, setTimeout: clock.setTimeout.bind(clock), clearTimeout: clock.clearTimeout.bind(clock),
    setInterval: () => 0, clearInterval() {}, location: { href: 'https://www.youtube.com/watch?v=video-a', hostname: 'www.youtube.com', pathname: '/watch' },
    document: {}, window: {}, mock,
    fetch: async () => { throw new Error('Unexpected network call: real network disabled'); }
  });
  return { context, clock, mock };
}
function background(settings = {}) {
  const env = makeContext(settings);
  for (const file of ['lang-codes.js', 'bergamot-engine.js']) vm.runInContext(fs.readFileSync(path.join(repo, file), 'utf8'), env.context, { filename: file });
  let source = fs.readFileSync(path.join(repo, 'background.js'), 'utf8');
  for (const name of ['translateBatchUsingProviders', 'translateUsingProviders']) source = source.replace(`const ${name} =`, `let ${name} =`);
  source = source.replace(/\}\)\(\);\s*$/, `globalThis.audit = { fetchWithTimeout, providerQueues, getProviderState, translateBatch, translateText,
    inflightTranslate, translateCache, makeTranslateCacheKey, callGeminiGenerateContent, translationJobs, cancelObsoletePrefetch, getSettings,
    acquireProviderSlot, callProvider, translateBatchUsingProviders, markerUnreliableUntil, getProviderState,
    getProviderOrder, resolveSourceLang, handleMessage,
    setBatch(fn) { translateBatchUsingProviders = fn; }, setSingle(fn) { translateUsingProviders = fn; } }; })();`);
  vm.runInContext(source, env.context, { filename: 'background.js' });
  env.api = env.context.audit;
  return env;
}
function content(options = {}) {
  const env = makeContext();
  if (options.voice) env.context.createYtbbiVoice = api => { env.voice = api; };
  vm.runInContext(fs.readFileSync(path.join(repo, 'lang-codes.js'), 'utf8'), env.context, { filename: 'lang-codes.js' });
  vm.runInContext(fs.readFileSync(path.join(repo, 'youtube-translation.js'), 'utf8'), env.context);
  let source = fs.readFileSync(path.join(repo, 'content.js'), 'utf8');
  const stubs = {
    isSupportedVideoPage: '() => true', syncActiveVideoContext: '() => false', getVideoId: "() => 'video-a'",
    shouldBlockOverlayBecauseNativeCaptionsOff: '() => false', isVideoPaused: '() => false',
    getVideoCurrentMs: '() => mock.currentMs', getVideoElement: '() => ({ playbackRate: mock.rate })',
    getVisibleCaptionText: '() => mock.visibleText', ensureTranscriptForCurrentVideo: 'async () => {}',
    scheduleUpcomingPrefetch: '() => {}', showOverlay: '(value) => mock.overlays.push(value)',
    hideOverlay: '() => { mock.hides++; }'
  };
  if (options.transcript) {
    delete stubs.ensureTranscriptForCurrentVideo;
    if (options.countProbes) stubs.requestPagePlayerData = 'async () => { mock.probes++; }';
    stubs.getCaptionTracks = '() => mock.tracks || [mock.track]';
    if (!options.trackSelection) stubs.chooseCaptionTrack = '() => mock.track';
  }
  if (options.trackSelection) {
    env.context.window.addEventListener = (_name, handler) => { env.mock.pageMessage = handler; };
  }
  if (options.nativeCc) {
    delete stubs.shouldBlockOverlayBecauseNativeCaptionsOff;
    stubs.isNativeCaptionActive = '() => mock.cc';
    stubs.refreshPagePlayerDataSoon = '() => {}';
  }
  if (options.prefetch) delete stubs.scheduleUpcomingPrefetch;
  if (options.siteToggle) {
    stubs.applySettingsToDom = '() => {}';
    stubs.showOverlay = '(value) => { if (!state.lastOverlaySignature) mock.overlays.push(value); }';
  }
  if (options.buffering) {
    stubs.findPlayer = '() => mock.player';
    stubs.markNoTranslate = '() => {}';
    const createElement = () => ({
      children: [], dataset: {},
      setAttribute() {},
      append(...children) { this.children.push(...children); },
      addEventListener(_name, callback) { this.click = () => callback({ stopPropagation() {} }); },
      remove() {}
    });
    env.context.document.createElement = createElement;
    env.mock.player = createElement();
  }
  for (const name of Object.keys(stubs)) source = source.replace(`const ${name} =`, `let ${name} =`);
  const assignments = Object.entries(stubs).map(([k,v]) => `${k} = ${v};`).join('\n');
  source = source.replace(/  init\(\);\s*\}\)\(\);\s*$/, `${assignments}\n globalThis.audit = { state, handleCaptionChange, settlePrefetchResponse,
    makeDisplayTranslationKey, getAdaptivePrefetchAheadMs, getStabilizedVisibleCaption, ensureTranscriptForCurrentVideo,
    resetTranscriptState, invalidateUpcomingPrefetch, installVideoEventListeners, installPageBridge, onSettingsChanged, scheduleCaptionRead, scheduleUpcomingPrefetch,
    updateSubtitleWait, getSubtitleWindow, getUpcomingCueTexts, translateCaption, shouldBlockOverlayBecauseNativeCaptionsOff,
    styledColorRuns, styledTranslationLines, styledPlacement, styledTimeline, styledOutput, hasStyledWindows, readStyledBlocks,
    paintStyledText, styledInk, videoRouteChanged,
    mergeManualCues, normalizeTranscriptCueWindows, joinTimedCaptionText, endsWithSegmentBoundary, buildStableSegmentsFromTokens,
    setBilingualModeEnabled, applyDisplayOnlySettingsChange, setVideo(video) { getVideoElement = () => video; } }; })();`);
  vm.runInContext(source, env.context, { filename: 'content.js' });
  env.api = env.context.audit;
  const s = env.api.state;
  s.transcriptVideoId = 'video-a';
  s.transcriptCues = [{ startMs: 0, endMs: 1000, text: 'Hello there.', key: '0|Hello there.' }];
  return env;
}
async function test(id, fn) {
  try { const evidence = await fn(); results.push({ id, passed: true, evidence }); }
  catch (error) { results.push({ id, passed: false, error: error.stack }); process.exitCode = 1; }
}
function twitch() {
  const env = makeContext();
  let source = fs.readFileSync(path.join(repo, 'twitch-content.js'), 'utf8');
  const stubs = {
    showOverlay: '(value) => mock.overlays.push(value)', applySettingsToDom: '() => {}',
    updatePlayerToggleState: '() => {}', syncContext: '() => {}', hideOverlay: '() => {}'
  };
  for (const name of Object.keys(stubs)) source = source.replace(`const ${name} =`, `let ${name} =`);
  source = source.replace(/  init\(\)\.catch\([^\n]+\);\s*\}\)\(\);\s*$/,
    `${Object.entries(stubs).map(([name, fn]) => `${name} = ${fn};`).join('\n')}
    globalThis.audit = { state, flushPendingCaption, onSettingsChanged, setTwitchBilingualEnabled }; })();`);
  vm.runInContext(source, env.context, { filename: 'twitch-content.js' });
  env.api = env.context.audit;
  return env;
}
// With a fake clock, a never-settling promise empties the event loop and Node
// would exit 0 without a report. Treat an unfinished run as a failure.
let runFinished = false;
process.on('exit', () => {
  if (!runFinished) { console.error('Regression run did not finish (a test never settled).'); process.exitCode = 1; }
});
(async () => {
  await test('network_timeout_starts_after_dequeue', async () => {
    const e = background(), calls = [];
    // Occupy every slot of the gate (gemini:* allows 4 concurrent requests).
    const releases = [];
    for (let i = 0; i < 4; i++) {
      // Starts are spaced by the provider delay (80 ms for Gemini).
      const slot = e.api.acquireProviderSlot('gemini:mock', 0); await e.clock.advance(100); releases.push(await slot);
    }
    e.context.fetch = async (_url, options) => {
      calls.push({ at: e.clock.time, alreadyAborted: options.signal.aborted });
      if (options.signal.aborted) { const err = new Error('aborted before start'); err.name = 'AbortError'; throw err; }
      return { ok: true, text: async () => '{}' };
    };
    const p = e.api.fetchWithTimeout('gemini:mock', 'https://mock.invalid').then(() => 'ok', x => x.message);
    await e.clock.advance(16000); assert.equal(calls.length, 0);
    releases[0](); await pump(); const outcome = await p;
    assert.equal(calls[0].alreadyAborted, false); assert.equal(outcome, 'ok');
    return { queuedMs: 16000, fetchEnteredWithAbortedSignal: false, outcome };
  });
  await test('network_timeout_includes_response_body', async () => {
    const e = background(), body = deferred();
    e.context.fetch = async () => ({ ok: true, text: () => body.promise });
    let settled = false;
    const p = e.api.callGeminiGenerateContent({ apiKey: 'AQ.mock-key', model: 'gemini-mock', payload: {} }).then(
      () => { settled = true; return 'unexpected success'; }, error => { settled = true; return error.message; });
    await pump(); await e.clock.advance(15000); assert.equal(settled, true); assert.match(await p, /timeout/);
    return { timeoutMs: 15000, timedOut: true };
  });
  await test('successful_fallback_item_delivered_before_slow_sibling', async () => {
    const e = background(), slow = deferred(), alpha = deferred();
    e.api.setBatch(async () => { throw new Error('mock batch failure'); });
    e.api.setSingle(async ({ normalized }) => normalized === 'alpha' ? alpha.promise : slow.promise);
    const p = e.api.translateBatch({ texts: ['alpha', 'beta'], sourceLang: 'en', targetLang: 'zh-TW' });
    await pump();
    const key = e.api.makeTranslateCacheKey('en', 'zh-TW', 'alpha');
    let itemDelivered = false;
    e.api.inflightTranslate.get(key).then(() => { itemDelivered = true; });
    alpha.resolve('甲'); await pump(); assert.equal(itemDelivered, true); assert.equal(e.api.translateCache.get(key), '甲');
    slow.resolve('乙'); await pump(); await p;
    return { alphaDeliveredBeforeBetaCompletes: true };
  });
  await test('foreground_promotes_reserved_prefetch_without_duplicate_call', async () => {
    const e = background(), first = deferred(), calls = [], texts = Array.from({ length: 10 }, (_, i) => `sentence ${i}`);
    e.api.setBatch(async ({ texts: group }) => {
      calls.push({ kind: 'batch', texts: [...group] });
      if (calls.filter(x => x.kind === 'batch').length === 1) await first.promise;
      return { provider: 'mock', translated: group.map(t => `譯:${t}`) };
    });
    e.api.setSingle(async ({ normalized }) => { calls.push({ kind: 'single', texts: [normalized] }); return `譯:${normalized}`; });
    const p = e.api.translateBatch({ texts, sourceLang: 'en', targetLang: 'zh-TW', priority: 0 }); await pump();
    assert.equal(calls.length, 1);
    await e.api.translateText({ text: texts[8], sourceLang: 'en', targetLang: 'zh-TW' });
    assert.equal(calls.length, 2); assert.equal(calls[1].kind, 'batch');
    first.resolve(); await pump(); await e.clock.advance(240); await p;
    const count = calls.filter(x => x.texts.includes(texts[8])).length;
    assert.equal(count, 1);
    return { ninthItemProviderCalls: count, calls };
  });
  await test('new_missing_item_starts_without_waiting_for_unrelated_inflight', async () => {
    const e = background(), old = deferred(); let newCalls = 0;
    await e.api.getSettings();
    e.api.inflightTranslate.set(e.api.makeTranslateCacheKey('en', 'zh-TW', 'old sentence'), old.promise);
    e.api.setSingle(async () => { newCalls++; return '新句翻譯'; });
    const p = e.api.translateBatch({ texts: ['old sentence', 'new sentence'], sourceLang: 'en', targetLang: 'zh-TW' });
    await pump(); assert.equal(newCalls, 1); old.resolve('舊句翻譯'); await p;
    return { newItemStartedBeforeOldResolved: true };
  });
  await test('semantic_cache_keys_preserve_meaning', async () => {
    const b = background(), c = content();
    const pairs = [["I'll", 'ill'], ['US', 'us'], ['1.0', '10'], ['re-sign', 'resign']];
    for (const [a,z] of pairs) {
      assert.notEqual(b.api.makeTranslateCacheKey('auto','zh-TW',a), b.api.makeTranslateCacheKey('auto','zh-TW',z));
      assert.notEqual(c.api.makeDisplayTranslationKey(a), c.api.makeDisplayTranslationKey(z));
    }
    return { distinctPairs: pairs, layers: ['background', 'content'] };
  });
  await test('same_caption_recovers_after_one_failed_request', async () => {
    const e = content(); e.api.handleCaptionChange(); await pump();
    for (let i = 0; i < 10; i++) { e.api.handleCaptionChange(); await pump(); }
    assert.equal(e.mock.sends, 1);
    assert.match(e.mock.overlays.at(-1).status, /mock failure/);
    e.mock.response = { ok: true, translatedText: '你好。' };
    await e.clock.advance(1500); assert.equal(e.mock.sends, 2); assert.equal(e.mock.overlays.at(-1).translation, '你好。');
    return { initialCaptionReads: 11, translateRequests: e.mock.sends, recovered: true };
  });
  await test('prefetch_recovery_updates_unchanged_caption', async () => {
    const e = content(); e.api.handleCaptionChange(); await pump();
    const renders = e.mock.overlays.length;
    e.api.settlePrefetchResponse(e.api.state.transcriptCues, { results: [{ text: 'Hello there.', translatedText: '你好。' }] });
    e.api.handleCaptionChange(); await pump();
    assert.equal(e.mock.overlays.length, renders + 1); assert.equal(e.mock.overlays.at(-1).translation, '你好。');
    return { recoveredTranslationRendered: true };
  });
  await test('late_translation_cannot_resurrect_caption_in_gap', async () => {
    const e = content(), pending = deferred();
    e.context.browser.runtime.sendMessage = async () => pending.promise;
    e.api.handleCaptionChange(); await pump();
    e.mock.currentMs = 2000; e.api.handleCaptionChange(); await pump(); assert.ok(e.mock.hides > 0);
    pending.resolve({ ok: true, translatedText: '遲到的譯文' }); await pump();
    assert.equal(e.api.state.lastCaptionText, ''); assert.equal(e.mock.overlays.some(x => x.translation === '遲到的譯文'), false);
    return { noActiveCue: true, staleReplyShownAfterGap: false };
  });
  await test('AQ_key_preserved_in_native_Gemini_header', async () => {
    const e = background(); let captured;
    e.context.fetch = async (url, options) => { captured = { url, header: options.headers['x-goog-api-key'], bearer: options.headers.Authorization || null }; return { ok: true, text: async () => JSON.stringify({ candidates: [] }) }; };
    await e.api.callGeminiGenerateContent({ apiKey: 'AQ.mock-key', model: 'gemini-mock', payload: {} });
    assert.equal(captured.header, 'AQ.mock-key'); assert.equal(captured.bearer, null); assert.match(captured.url, /generativelanguage\.googleapis\.com/);
    return { nativeEndpoint: true, prefixPreserved: true, xGoogApiKeyUsed: true, bearerUsed: false, realKeyOrApiCall: false };
  });
  await test('gemini_batch_prefetch_keeps_source_languages_and_subtitle_ids', async () => {
    const e = background({ translationProvider: 'gemini', geminiApiKey: 'fixture-key', geminiPrimaryModel: 'gemini-test' });
    const requests = [];
    e.context.fetch = async (url, options) => {
      assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
      assert.equal(options.headers['x-goog-api-key'], 'fixture-key');
      const body = JSON.parse(options.body);
      const instruction = body.systemInstruction.parts[0].text;
      const source = instruction.match(/Source language hint: (en|ja)[.]/)[1];
      const payload = JSON.parse(body.contents[0].parts[0].text);
      assert.equal(payload.targetLanguageCode, 'zh-TW');
      requests.push(source);
      const translations = payload.items.slice().reverse().map(({ id }) => ({ id, text: source + '-' + id }));
      return { ok: true, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ translations }) }] } }] }) };
    };
    for (const sourceLang of ['en', 'ja', 'en']) {
      const pending = e.api.handleMessage({ type: 'YTBBI_PREFETCH_TRANSLATIONS', sourceLang, targetLang: 'zh-TW', texts: ['Menu.', 'OK.'] });
      await e.clock.advance(3000);
      const reply = await pending;
      assert.equal(reply.results.find((item) => item.text === 'Menu.').translatedText, sourceLang + '-0');
      assert.equal(reply.results.find((item) => item.text === 'OK.').translatedText, sourceLang + '-1');
    }
    assert.deepEqual(requests, ['en', 'ja']);
    return { languagesSent: requests, correctResultOrder: true, switchBackCached: true };
  });
  await test('DOM_fallback_wait_is_bounded_and_rate_aware', async () => {
    const waits = [];
    for (const rate of [1, 1.5, 2]) {
    const e = content(); e.api.state.transcriptCues = [];
    e.mock.rate = rate; e.mock.visibleText = 'hello there'; e.api.handleCaptionChange();
    const waitMs = 2500 / rate;
    await e.clock.advance(waitMs - 1); assert.equal(e.mock.sends, 0);
    await e.clock.advance(181); assert.equal(e.mock.sends, 1);
    waits.push({ rate, maxBufferMs: Math.ceil(waitMs + 180) });
    }
    return { waits };
  });
  await test('source_change_invalidates_previous_provider_cache', async () => {
    const settings = { translationProvider: 'google-dict' }, e = background(settings); let calls = 0;
    e.api.setSingle(async ({ settings }) => { calls++; return `provider:${settings.translationProvider}`; });
    const args = { text: 'provider switch example', sourceLang: 'en', targetLang: 'zh-TW' };
    const first = await e.api.translateText(args); settings.translationProvider = 'gemini';
    // Override storage so subsequent settings reads reflect an actual provider switch.
    e.context.browser.storage.local.get = async defaults => ({ ...defaults, ...settings });
    const second = await e.api.translateText(args); assert.notEqual(second, first); assert.equal(calls, 2);
    return { firstProvider: 'google-dict', selectedProviderAfterSwitch: 'gemini', secondResultStillFromFirstProvider: false };
  });
  await test('display_retries_stop_after_two_retries', async () => {
    const e = content(); e.api.handleCaptionChange(); await pump();
    await e.clock.advance(20000); assert.equal(e.mock.sends, 3);
    for (let i = 0; i < 5; i++) e.api.handleCaptionChange();
    await e.clock.advance(20000); assert.equal(e.mock.sends, 3);
    return { initialRequestPlusRetries: 3 };
  });
  await test('retry_does_not_translate_expired_cue', async () => {
    const e = content(); e.api.handleCaptionChange(); await pump();
    e.mock.currentMs = 2000; await e.clock.advance(1500); assert.equal(e.mock.sends, 1);
    return { expiredCueRetried: false };
  });
  await test('batch_failure_cleans_every_reservation', async () => {
    const e = background();
    e.api.setBatch(async () => { throw new Error('batch failed'); });
    e.api.setSingle(async () => { throw new Error('single failed'); });
    const result = await e.api.translateBatch({ texts: ['first failed sentence', 'second failed sentence'] });
    assert.equal(result.errors.length, 2); assert.equal(e.api.inflightTranslate.size, 0);
    return { errors: result.errors.length, reservationsLeft: 0 };
  });
  await test('zh_hans_subtitles_localize_browser_english_and_preserve_product_names', async () => {
    const e = background();
    const calls = [];
    const hansToHant = text => text.replaceAll('通过', '透過').replaceAll('浏览环境', '瀏覽環境')
      .replaceAll('进行', '進行').replaceAll('隔离', '隔離')
      .replaceAll('类似', '類似').replaceAll('隐私', '隱私').replaceAll('use privacy shortcut', '使用privacy shortcut');
    e.api.setBatch(async ({ texts, sourceLang }) => {
      calls.push([sourceLang, Array.from(texts)]);
      return { provider: 'fixture', translated: texts.map(hansToHant) };
    });
    e.api.setSingle(async ({ normalized, sourceLang }) => {
      calls.push([sourceLang, normalized]);
      return sourceLang === 'en' ? '清除瀏覽資料' : hansToHant(normalized);
    });
    const input = [
      '通过profile和container进行浏览环境隔离。',
      'Strict fingerprinting protection模式。',
      'Chrome不具备类似Firefox和Brave的隐私防护。',
      '查看https://example.com/profile，可以use privacy shortcut。'
    ];
    const sender = { tab: { id: 5 } };
    const getPrefetch = () => e.api.handleMessage({ type: 'YTBBI_PREFETCH_TRANSLATIONS', texts: input,
      youtubeSubtitle: true, contextId: 'video|1', sourceLang: 'zh-CN', targetLang: 'zh-TW' }, sender);
    const pending = getPrefetch();
    await e.clock.advance(150);
    const byText = Object.fromEntries((await pending).results.map(result => [result.text, result.translatedText]));
    assert.equal(byText[input[0]], '透過設定檔和容器進行瀏覽環境隔離。');
    assert.equal(byText[input[1]], '嚴格指紋防護模式。');
    assert.match(byText[input[2]], /^Chrome.*Firefox和Brave.*隱私/);
    assert.match(byText[input[3]], /https:\/\/example\.com\/profile/);
    assert.deepEqual(calls[1], ['en', 'privacy shortcut']);
    assert.equal(calls.length, 2);
    const cached = getPrefetch();
    await e.clock.advance(150);
    assert.equal((await cached).results.length, 4);
    assert.equal(calls.length, 2);
    return { screenshotsCovered: 3, englishFallback: true, linksAndCachePreserved: true };
  });

  await test('mixed_chinese_visible_cue_keeps_brands_and_base_translation_if_english_pass_fails', async () => {
    const e = background();
    const calls = [];
    e.api.setSingle(async ({ normalized, sourceLang }) => {
      calls.push([sourceLang, normalized]);
      if (sourceLang === 'en') throw new Error('Provider unavailable');
      return normalized.replaceAll('设置', '設定').replaceAll('浏览器', '瀏覽器');
    });
    const result = await e.api.handleMessage({ type: 'YTBBI_TRANSLATE_TEXT', text: '设置Brave浏览器的privacy shortcut與API。',
      youtubeSubtitle: true, contextId: 'video|1', sourceLang: 'zh-Hans', targetLang: 'zh-TW' }, { tab: { id: 7 } });
    assert.equal(result.translatedText, '設定Brave瀏覽器的privacy shortcut與API。');
    assert.match(calls[0][1], /YTBBINAME0ZX/);
    assert.deepEqual(calls[1], ['en', 'privacy shortcut']);
    return { primaryTranslationPreserved: true };
  });

  await test('english_track_to_traditional_chinese_fills_residual_japanese_and_spanish', async () => {
    const e = background();
    const calls = [];
    e.context.browser.i18n = { detectLanguage: async (text) => ({
      isReliable: text !== 'borrar el historial',
      languages: [{ language: text === 'mostrar opciones' ? 'es' : 'en', percentage: 100 }]
    }) };
    const texts = [
      'Chrome uses the GFW API: 追跡を防ぐ and borrar el historial.',
      'The original label is release notes.',
      'The Spanish page says mostrar opciones.'
    ];
    e.api.setBatch(async ({ texts: requested, sourceLang }) => {
      calls.push([sourceLang, Array.from(requested)]);
      if (sourceLang === 'es') {
        assert.deepEqual(Array.from(requested), ['Borrar el historial', 'Mostrar opciones']);
        return { provider: 'fixture', translated: ['清除瀏覽紀錄', '顯示選項'] };
      }
      assert.equal(sourceLang, 'en-US');
      const first = requested[0];
      assert.match(first, /YTBBINAME0ZX.*YTBBINAME1ZX.*YTBBINAME2ZX/);
      assert.doesNotMatch(first, /Chrome|GFW|API|追跡を防ぐ|borrar el historial/);
      return { provider: 'fixture', translated: [
        'YTBBINAME0ZX 使用 YTBBINAME1ZX 的 YTBBINAME2ZX 防護設定YTBBINAME3ZX，並顯示「YTBBINAME4ZX」。',
        '原始標籤是 release notes。',
        '西班牙文頁面上寫著「mostrar opciones」。'
      ] };
    });
    e.api.setSingle(async ({ normalized, sourceLang }) => {
      calls.push([sourceLang, normalized]);
      assert.equal(sourceLang, 'ja');
      assert.equal(normalized, '追跡を防ぐ');
      return '防止追蹤';
    });
    const sender = { tab: { id: 5 } };
    const prefetch = () => e.api.handleMessage({ type: 'YTBBI_PREFETCH_TRANSLATIONS', texts: Array.from(texts),
      youtubeSubtitle: true, contextId: 'video|1', sourceLang: 'en-US', targetLang: 'zh-TW' }, sender);
    const pending = prefetch();
    await e.clock.advance(150);
    const result = Object.fromEntries((await pending).results.map(item => [item.text, item.translatedText]));
    assert.equal(result[texts[0]], 'Chrome 使用 GFW 的 API 防護設定防止追蹤，並顯示「清除瀏覽紀錄」。');
    assert.equal(result[texts[1]], '原始標籤是 release notes。');
    assert.equal(result[texts[2]], '西班牙文頁面上寫著「顯示選項」。');
    assert.equal(calls.length, 3);
    const cached = prefetch();
    await e.clock.advance(150);
    assert.equal((await cached).results.length, 3);
    assert.equal(calls.length, 3);
    return { translatedResidualLanguages: ['ja', 'es'], retainedTokens: ['Chrome', 'GFW', 'API'], cached: true };
  });

  await test('english_track_mixed_visible_cue_preserves_completed_translation_on_fill_failure', async () => {
    const e = background();
    e.api.setSingle(async ({ normalized, sourceLang }) => {
      if (sourceLang === 'en') {
        assert.match(normalized, /YTBBINAME1ZX.*YTBBINAME0ZX/);
        return '在 YTBBINAME0ZX 中使用 YTBBINAME1ZX，選單顯示「YTBBINAME2ZX」。';
      }
      assert.equal(sourceLang, 'es');
      throw new Error('The provider did not return a Spanish translation');
    });
    const reply = await e.api.handleMessage({ type: 'YTBBI_TRANSLATE_TEXT',
      text: 'Use the API in Chrome: borrar el historial.', youtubeSubtitle: true, contextId: 'video|2',
      sourceLang: 'en', targetLang: 'zh-Hant' }, { tab: { id: 8 } });
    assert.equal(reply.translatedText, '在 Chrome 中使用 API，選單顯示「borrar el historial」。');
    return { existingTranslationPreserved: true };
  });

  await test('seek_cancels_queued_prefetch_and_keeps_shared_consumers', async () => {
    const e = background(), first = deferred(), calls = [], texts = Array.from({ length: 24 }, (_, i) => `old subtitle ${i}`);
    e.api.setBatch(async ({ texts: group }) => { calls.push([...group]); if (calls.length === 1) await first.promise; return { provider: 'mock', translated: group.map(x => `譯:${x}`) }; });
    const p = e.api.translateBatch({ texts, priority: 0, owners: ['tab:1|old'] }); await pump();
    // Another tab still needs the final batch; cancelling tab 1 must keep it.
    const shared = e.api.translateBatch({ texts: texts.slice(16), priority: 0, owners: ['tab:2|same'] }); await pump();
    e.api.cancelObsoletePrefetch(1, 'new'); await pump();
    first.resolve(); const result = await p; await shared;
    assert.equal(result.errors.length, 8); assert.equal(calls.length, 2);
    assert.equal(calls.some(group => group.includes(texts[8])), false);
    return { obsoleteBatchCancelled: true, otherTabPreserved: true };
  });
  await test('cc_off_cancels_queued_batches_and_blocks_gemini_model_and_single_fallbacks', async () => {
    const e = background({ translationProvider: 'gemini', geminiApiKey: 'fixture',
      geminiPrimaryModel: 'gemini-primary', geminiFallbackModel: 'gemini-backup', batchSize: 3 });
    const first = deferred();
    const requests = [];
    e.context.fetch = async (url, options) => {
      requests.push([url, JSON.parse(options.body)]);
      if (requests.length === 1) return first.promise;
      return { ok: true, status: 200, text: async () => JSON.stringify({
        candidates: [{ content: { parts: [{ text: '新字幕譯文' }] } }]
      }) };
    };
    const sender = { tab: { id: 1 } };
    const prefetch = (texts, contextId) => e.api.handleMessage({
      type: 'YTBBI_PREFETCH_TRANSLATIONS', youtubeSubtitle: true, texts, contextId, sourceLang: 'en', targetLang: 'zh-TW'
    }, sender);
    const old = prefetch(['one', 'two', 'three', 'four', 'five', 'six'], 'video|1');
    await e.clock.advance(150);
    assert.equal(requests.length, 1);
    assert.match(requests[0][0], /gemini-primary/);
    await e.api.handleMessage({ type: 'YTBBI_CANCEL_PREFETCH', contextId: 'video|2', stopActive: true }, sender);
    first.resolve({ ok: false, status: 503, text: async () => '{"error":{"message":"deliberate failure"}}' });
    await e.clock.advance(1500);
    assert.equal((await old).mode, 'cancelled');
    assert.equal(requests.length, 1);
    assert.equal(e.api.inflightTranslate.size, 0);
    const next = prefetch(['new cue'], 'video|3');
    await e.clock.advance(150);
    assert.equal((await next).results[0].translatedText, '新字幕譯文');
    assert.equal(requests.length, 2);
    return { cancelledOutstandingWork: true, sentRequestsWhileOff: 0, resumed: true };
  });

  await test('cc_off_does_not_cancel_another_tabs_consumers', async () => {
    const e = background(), original = deferred(), singles = [];
    e.api.setBatch(async () => original.promise);
    e.api.setSingle(async ({ normalized }) => { singles.push(normalized); return '譯文'; });
    const pending = e.api.translateBatch({ texts: ['one', 'two'], priority: 0, owners: ['tab:1|old'] });
    await pump();
    const shared = e.api.translateBatch({ texts: ['one', 'two'], priority: 0, owners: ['tab:2|active'] });
    await pump();
    e.api.cancelObsoletePrefetch(1, 'new', true);
    original.reject(new Error('Batch unsupported'));
    assert.equal((await shared).count, 2);
    await pending;
    assert.deepEqual(singles, ['one', 'two']);
    return { sharesStillTranslated: true };
  });

  await test('cc_off_cancels_only_its_tabs_batch_when_another_tab_requests_one_of_its_cues', async () => {
    const e = background(), failed = deferred(), batches = [], singles = [];
    e.api.setBatch(async ({ texts }) => { batches.push(Array.from(texts)); return failed.promise; });
    e.api.setSingle(async ({ normalized }) => { singles.push(normalized); return '共享譯文'; });
    const prefetch = (tabId, texts) => e.api.handleMessage({ type: 'YTBBI_PREFETCH_TRANSLATIONS',
      youtubeSubtitle: true, contextId: 'video|1', texts, sourceLang: 'en', targetLang: 'zh-TW' }, { tab: { id: tabId } });
    const original = prefetch(1, ['exclusive', 'shared cue']);
    await e.clock.advance(150);
    const other = prefetch(2, ['shared cue']);
    await e.clock.advance(150);
    await e.api.handleMessage({ type: 'YTBBI_CANCEL_PREFETCH', contextId: 'video|2', stopActive: true }, { tab: { id: 1 } });
    failed.reject(new Error('Batch failed'));
    await pump();
    assert.equal((await original).mode, 'cancelled');
    assert.deepEqual(batches, [['exclusive', 'shared cue']]);
    assert.deepEqual(singles, ['shared cue']);
    assert.equal((await other).results[0].translatedText, '共享譯文');
    return { onlyTheOpenTabContinued: true };
  });

  await test('cc_off_cancels_foreground_requests_before_the_provider_slot_opens', async () => {
    const e = background({ translationProvider: 'auto-free' });
    const calls = [];
    e.context.fetch = async (url) => {
      calls.push(url);
      return { ok: true, status: 200, text: async () => JSON.stringify([[['已翻譯']]]) };
    };
    const release = await e.api.acquireProviderSlot('google-dict');
    const sender = { tab: { id: 1 } };
    const request = e.api.handleMessage({ type: 'YTBBI_TRANSLATE_TEXT', youtubeSubtitle: true,
      contextId: 'video|1', text: 'old text', sourceLang: 'en', targetLang: 'zh-TW' }, sender);
    const rejection = assert.rejects(request, /PREFETCH_CANCELLED/);
    await pump();
    await e.api.handleMessage({ type: 'YTBBI_CANCEL_PREFETCH', contextId: 'video|2', stopActive: true }, sender);
    release();
    await e.clock.advance(1500);
    await rejection;
    assert.equal(calls.length, 0);
    return { providerQueueCancelled: true };
  });

  await test('native_cc_off_blocks_timed_reads_and_resumes_prefetch_without_disabling_bilingual', async () => {
    const e = content({ nativeCc: true, transcript: true, prefetch: true });
    const state = e.api.state;
    state.transcriptCues = [];
    e.mock.track = { baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=en', languageCode: 'en', vssId: '.en' };
    e.mock.cc = true;
    assert.equal(e.api.shouldBlockOverlayBecauseNativeCaptionsOff(), false);
    const requests = [];
    e.context.browser.runtime.sendMessage = async message => { requests.push(message); return { results: [] }; };
    let reads = 0;
    e.context.fetch = async () => {
      reads++;
      return { ok: true, json: async () => ({ events: Array.from({ length: 10 }, (_, index) => ({
        tStartMs: index * 3000, dDurationMs: 2500, segs: [{ utf8: 'Sentence ' + index + '.' }]
      })) }) };
    };
    e.mock.cc = false;
    e.api.scheduleUpcomingPrefetch('', { immediate: true });
    await e.clock.advance(100);
    assert.deepEqual(requests.map(message => [message.type, message.stopActive]), [['YTBBI_CANCEL_PREFETCH', true]]);
    assert.equal(reads, 0);
    assert.equal(state.settings.youtubeEnabled, true);
    e.mock.cc = true;
    assert.equal(e.api.shouldBlockOverlayBecauseNativeCaptionsOff(), false);
    await e.clock.advance(100);
    assert.equal(reads, 1);
    assert.equal(requests[1].type, 'YTBBI_PREFETCH_TRANSLATIONS');
    assert.deepEqual(Array.from(requests[1].texts), ['Sentence 5.', 'Sentence 6.', 'Sentence 7.']);
    return { readsWhileOff: 0, resumedAtFifthCue: true };
  });

  await test('missing_track_probe_backoff_does_not_delay_available_track', async () => {
    const e = content({ transcript: true, countProbes: true, trackSelection: true });
    e.mock.tracks = [];
    e.mock.probes = 0;
    await Promise.all(Array.from({length: 12}, () => e.api.ensureTranscriptForCurrentVideo('hello')));
    assert.equal(e.mock.probes, 1);
    await e.clock.advance(1501);
    await e.api.ensureTranscriptForCurrentVideo('hello');
    assert.equal(e.mock.probes, 2);
    e.mock.tracks = [{baseUrl:'https://www.youtube.com/api/timedtext?v=video-a&lang=en', languageCode:'en'}];
    e.context.fetch = async () => ({ok:true, json:async () => ({events:[{tStartMs:0,dDurationMs:3000,segs:[{utf8:'New track.'}]}]})});
    await e.api.ensureTranscriptForCurrentVideo('hello');
    assert.equal(e.api.state.transcriptCues[0].text, 'New track.');
  });

  await test('same_language_track_change_refetches_transcript', async () => {
    const e = content({ transcript: true }); e.api.state.transcriptCues = [];
    const urls = [];
    e.mock.track = { baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=en&name=first', languageCode: 'en', vssId: 'manual-first' };
    e.context.fetch = async url => { urls.push(url); return { ok: true, json: async () => ({ events: [{ tStartMs: 0, dDurationMs: 3000, segs: [{ utf8: urls.length === 1 ? 'First track.' : 'Second track.' }] }] }) }; };
    await e.api.ensureTranscriptForCurrentVideo('hello');
    e.mock.track = { ...e.mock.track, baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=en&name=second', vssId: 'manual-second' };
    await e.api.ensureTranscriptForCurrentVideo('hello');
    assert.equal(urls.length, 2); assert.equal(e.api.state.transcriptCues[0].text, 'Second track.');
    return { sameLanguageTrackFetches: urls.length };
  });
  await test('metadata_only_track_switch_isolates_inflight_and_cached_translations', async () => {
    const e = content({ transcript: true, trackSelection: true });
    const state = e.api.state;
    const en = { languageCode: 'en', vssId: '.en', baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=en' };
    const ja = { languageCode: 'ja', vssId: '.ja', baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=ja' };
    e.mock.tracks = [en, { ...ja, vssId: '.ja.other', baseUrl: ja.baseUrl + '&name=other' }, ja];
    const sendTrack = (track) => e.mock.pageMessage({
      source: e.context.window,
      data: { type: 'YTBBI_BRIDGE_PLAYER_DATA', videoId: 'video-a',
        selectedTrack: { languageCode: track.languageCode, vss_id: track.vssId } }
    });
    const urls = [];
    e.context.fetch = async (url) => {
      urls.push(new URL(url));
      return { ok: true, json: async () => ({ events: [{ tStartMs: 0, dDurationMs: 3000, segs: [{ utf8: 'Menu.' }] }] }) };
    };
    const oldTranslation = deferred();
    const requestedSources = [];
    e.context.browser.runtime.sendMessage = async (message) => {
      if (message.type !== 'YTBBI_TRANSLATE_TEXT') return { ok: true };
      requestedSources.push(message.sourceLang);
      return message.sourceLang === 'en' ? oldTranslation.promise : { ok: true, translatedText: '日文軌譯文' };
    };
    e.api.installPageBridge();
    sendTrack(en);
    await e.api.ensureTranscriptForCurrentVideo();
    e.api.handleCaptionChange();
    await pump();
    state.translationEl = { textContent: '前一字幕的譯文' };

    sendTrack(ja);
    assert.equal(state.translationEl.textContent, '');
    assert.equal(state.transcriptCues.length, 0);
    await e.api.ensureTranscriptForCurrentVideo();
    e.api.handleCaptionChange();
    await pump();
    assert.equal(e.mock.overlays.at(-1).translation, '日文軌譯文');

    oldTranslation.resolve({ ok: true, translatedText: '英文軌譯文' });
    await pump();
    assert.equal(e.mock.overlays.at(-1).translation, '日文軌譯文');
    sendTrack(en);
    await e.api.ensureTranscriptForCurrentVideo();
    e.api.handleCaptionChange();
    await pump();
    assert.equal(e.mock.overlays.at(-1).translation, '英文軌譯文');
    assert.deepEqual(requestedSources, ['en', 'ja']);
    assert.deepEqual(urls.map((url) => url.searchParams.get('lang')), ['en', 'ja', 'en']);
    assert.equal(urls[1].searchParams.has('name'), false);
    return { changes: ['en', 'ja', 'en'], staleReplyDisplayed: false, restoredCorrectCache: true };
  });
  function youtubeCase(kind = '') {
    const e = content({ transcript: true, prefetch: true });
    e.api.state.settings = { ...e.api.state.settings, translationProvider: 'youtube', autoFailover: false };
    e.api.state.transcriptCues = [];
    e.mock.track = { languageCode: 'en', kind, baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=en' + (kind ? '&kind=asr' : '') };
    e.api.state.observedTimedtextUrls = [e.mock.track.baseUrl + '&fmt=json3&cpn=observed'];
    return e;
  }
  const timed = (start, text) => ({ tStartMs: start, dDurationMs: 3000, segs: [{ utf8: text }] });
  const jsonTrack = events => ({ ok: true, json: async () => ({ events }) });

  await test('youtube_asr_translated_without_native_chinese_or_text_calls', async () => {
    const e = youtubeCase('asr');
    const urls = [];
    e.context.fetch = async (url, init) => {
      urls.push(url);
      assert.equal(init.credentials, 'include');
      return jsonTrack(urls.length === 1 ? [timed(0, 'Hello there.'), timed(3000, 'Hello there.')]
        : [timed(0, '這裡是第一句。這裡是第二句。')]);
    };
    await e.api.ensureTranscriptForCurrentVideo();
    const source = e.api.state.observedTimedtextUrls[0];
    assert.deepEqual(urls, [source, source + '&tlang=zh-Hant']);
    for (const ms of [500, 3500, 500]) {
      e.mock.currentMs = ms;
      e.api.handleCaptionChange();
      assert.equal(e.mock.overlays.at(-1).translation, ms === 500 ? '這裡是第一句。' : '這裡是第二句。');
    }
    await e.clock.advance(500);
    assert.equal(e.mock.sends, 0);
    assert.equal(urls.length, 2);
    return { seeks: 2, requests: urls.length };
  });
  await test('fixed_cc_two_translations_use_single_original_language', async () => {
    const e = youtubeCase();
    e.api.state.settings.fixedCcEnabled = true;
    e.mock.track = { languageCode:'ja', baseUrl:'https://www.youtube.com/api/timedtext?v=video-a&lang=ja&tlang=en' };
    const urls = [];
    e.context.fetch = async url => {
      const params = new URL(url).searchParams;
      urls.push([params.get('lang'), ...params.getAll('tlang')]);
      return jsonTrack([timed(0, params.get('tlang') === 'en' ? 'Hello' : '你好')]);
    };
    await e.api.ensureTranscriptForCurrentVideo();
    e.api.handleCaptionChange();
    assert.deepEqual(urls, [['ja','en'], ['ja','zh-Hant']]);
    assert.equal(e.mock.overlays.at(-1).original, 'Hello');
    assert.equal(e.mock.overlays.at(-1).translation, '你好');
    assert.equal(e.mock.sends, 0);
    return { urls };
  });
  await test('youtube_empty_translation_respects_disabled_failover', async () => {
    const e = youtubeCase();
    e.context.fetch = async url => jsonTrack(url.includes('tlang') ? [] : [timed(0, 'Original.')]);
    await e.api.ensureTranscriptForCurrentVideo();
    e.api.handleCaptionChange();
    await e.clock.advance(500);
    assert.equal(e.mock.overlays.at(-1).original, 'Original.');
    assert.equal(e.api.state.youtubeTrack, 'failed');
    assert.equal(e.mock.sends, 0);
    return { fallbackRequests: 0 };
  });
  await test('youtube_failed_track_allows_free_fallback_only', async () => {
    const e = youtubeCase();
    e.api.state.settings.autoFailover = true;
    e.context.fetch = async url => jsonTrack(url.includes('tlang') ? [] : [timed(0, 'Original.')]);
    await e.api.ensureTranscriptForCurrentVideo();
    e.api.handleCaptionChange();
    await e.clock.advance(500);
    assert.ok(e.mock.sends > 0);
    assert.deepEqual(Array.from(background().api.getProviderOrder(e.api.state.settings)), ['google-dict', 'mymemory']);
    return { freeFallback: true };
  });
  await test('youtube_late_translation_cannot_replace_new_video', async () => {
    const e = youtubeCase();
    const pending = deferred();
    e.context.fetch = async url => url.includes('tlang') ? pending.promise : jsonTrack([timed(0, 'Old.')]);
    const loading = e.api.ensureTranscriptForCurrentVideo();
    await pump();
    e.api.resetTranscriptState();
    pending.resolve(jsonTrack([timed(0, '舊影片。')]));
    await loading;
    assert.equal(e.api.state.transcriptCues.length, 0);
    assert.equal(e.api.state.youtubeTrack, '');
    return { stale: false };
  });

  await test('track_switch_clears_old_retry_and_matches_native_translation_variant', async () => {
    const e = content({ transcript: true, trackSelection: true });
    const state = e.api.state;
    const base = 'https://www.youtube.com/api/timedtext?v=video-a';
    e.mock.tracks = [
      { languageCode: 'en', vssId: '.en', baseUrl: base + '&lang=en' },
      { languageCode: 'ja', vssId: '.ja', baseUrl: base + '&lang=ja' }
    ];
    const select = (selectedTrack) => e.mock.pageMessage({ source: e.context.window,
      data: { type: 'YTBBI_BRIDGE_PLAYER_DATA', videoId: 'video-a', selectedTrack } });
    e.api.installPageBridge();
    select({ languageCode: 'en' });
    e.context.fetch = async () => { throw new Error('caption request failed'); };
    await e.api.ensureTranscriptForCurrentVideo();
    assert.ok(state.transcriptRetryAfter > e.clock.time);

    state.observedTimedtextUrls = [
      base + '&lang=ja&tlang=fr&name=other',
      base + '&lang=ja&tlang=en',
      base + '&lang=ja&tlang=fr&pot=valid'
    ];
    select({ languageCode: 'ja', translationLanguage: { languageCode: 'fr' } });
    const fetched = [];
    e.context.fetch = async (url) => {
      const params = new URL(url).searchParams;
      fetched.push([params.get('tlang'), params.get('name'), params.get('pot')]);
      if (fetched.length === 1) return { ok: false, status: 404 };
      return { ok: true, json: async () => ({ events: [{ tStartMs: 0, dDurationMs: 3000, segs: [{ utf8: 'Bonjour.' }] }] }) };
    };
    await e.api.ensureTranscriptForCurrentVideo();
    assert.equal(state.transcriptTrackLang, 'fr');
    assert.equal(state.transcriptCues[0].text, 'Bonjour.');
    assert.deepEqual(fetched, [['fr', null, null], ['fr', null, 'valid']]);
    return { clearedOldRetry: true, nativeTranslationLanguage: state.transcriptTrackLang, observedTrackVariantMatched: true };
  });
  await test('rapid_track_changes_ignore_a_delayed_old_timeline', async () => {
    const e = content({ transcript: true, trackSelection: true });
    const state = e.api.state;
    const oldResponse = deferred();
    let oldSignal;
    e.mock.tracks = ['en', 'ja'].map(languageCode => ({
      languageCode, baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=' + languageCode
    }));
    const sendTrack = (languageCode) => e.mock.pageMessage({ source: e.context.window,
      data: { type: 'YTBBI_BRIDGE_PLAYER_DATA', videoId: 'video-a', selectedTrack: { languageCode } } });
    const timedtext = (text) => ({ ok: true, json: async () => ({
      events: [{ tStartMs: 0, dDurationMs: 3000, segs: [{ utf8: text }] }]
    }) });
    e.context.fetch = async (url, options) => {
      if (new URL(url).searchParams.get('lang') === 'ja') {
        oldSignal = options.signal;
        return oldResponse.promise;
      }
      return timedtext('Back to English.');
    };
    e.api.installPageBridge();
    sendTrack('en');
    await e.api.ensureTranscriptForCurrentVideo();
    sendTrack('ja');
    const oldLoading = e.api.ensureTranscriptForCurrentVideo();
    await pump();
    assert.ok(oldSignal);
    sendTrack('en');
    await e.api.ensureTranscriptForCurrentVideo();
    assert.equal(oldSignal.aborted, true);
    oldResponse.resolve(timedtext('日本語字幕。'));
    await oldLoading;
    assert.equal(state.transcriptTrackLang, 'en');
    assert.equal(state.transcriptCues[0].text, 'Back to English.');
    return { inFlightTrackCancelled: true, keptLatestTimeline: true };
  });
  await test('stalled_transcript_fetch_times_out_and_can_retry', async () => {
    const e = content({ transcript: true }); e.api.state.transcriptCues = [];
    e.mock.track = { baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=en', languageCode: 'en' };
    let calls = 0; e.context.fetch = async () => { calls++; return new Promise(() => {}); };
    const p = e.api.ensureTranscriptForCurrentVideo('hello'); await pump(); await e.clock.advance(8000); await p;
    assert.equal(e.api.state.transcriptLoadingKey, '');
    await e.api.ensureTranscriptForCurrentVideo('hello'); assert.equal(calls, 1);
    await e.clock.advance(3000);
    e.context.fetch = async () => { calls++; return { ok: true, json: async () => ({ events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'Recovered.' }] }] }) }; };
    await e.api.ensureTranscriptForCurrentVideo('hello'); assert.equal(calls, 2); assert.equal(e.api.state.transcriptCues[0].text, 'Recovered.');
    return { timeoutMs: 8000, retriesAfterCooldown: true };
  });
  await test('prefetch_in_one_language_does_not_wait_for_another_group_in_flight', async () => {
    const e = background();
    const pending = deferred();
    const calls = [];
    e.api.setSingle(async ({ normalized, sourceLang }) => {
      calls.push(sourceLang);
      return normalized === '日文來源' ? pending.promise : '播放下一句';
    });
    const visible = e.api.handleMessage({ type: 'YTBBI_TRANSLATE_TEXT', sourceLang: 'ja', text: '日文來源', targetLang: 'zh-TW' });
    await pump();
    const nico = e.api.handleMessage({
      type: 'YTBBI_PREFETCH_TRANSLATIONS', sourceLang: 'ja', texts: ['日文來源'], targetLang: 'zh-TW', contextId: 'niconico'
    }, { tab: { id: 5 } });
    const youtube = e.api.handleMessage({
      type: 'YTBBI_PREFETCH_TRANSLATIONS', sourceLang: 'en', texts: ['Next subtitle'], targetLang: 'zh-TW', contextId: 'youtube'
    }, { tab: { id: 6 } });
    await e.clock.advance(150);
    assert.deepEqual(calls, ['ja', 'en']);
    assert.equal((await youtube).results[0].translatedText, '播放下一句');
    pending.resolve('日文彈幕');
    await Promise.all([visible, nico]);
    return { unrelatedPrefetchRunsWhileOldTranslationPending: true };
  });
  await test('old_settings_response_cannot_poison_new_display_cache', async () => {
    const e = content(), pending = deferred(); e.context.browser.runtime.sendMessage = async () => pending.promise;
    e.api.handleCaptionChange(); await pump();
    e.api.state.settings = { ...e.api.state.settings, targetLang: 'ja' };
    e.api.state.requestSeq++; e.api.state.displayTranslationCache.clear();
    pending.resolve({ ok: true, translatedText: '舊目標語言' }); await pump();
    assert.equal(e.api.state.displayTranslationCache.size, 0);
    assert.equal(e.mock.overlays.some(x => x.translation === '舊目標語言'), false);
    return { oldResponseCachedOrRendered: false };
  });
  await test('seek_invalidates_visible_request_before_next_caption_read', async () => {
    const e = content(), pending = deferred(); const handlers = {};
    e.context.browser.runtime.sendMessage = async message => message.type === 'YTBBI_TRANSLATE_TEXT' ? pending.promise : { ok: true };
    const video = { playbackRate: 2, addEventListener: (name, handler) => { handlers[name] = handler; } };
    // The installed listener uses the same video getter as the timeline tests.
    e.context.mock.video = video;
    // Inject a getter override only in the isolated VM.
    e.api.setVideo(video); e.api.installVideoEventListeners(); e.api.handleCaptionChange(); await pump();
    handlers.seeking({ type: 'seeking' }); pending.resolve({ ok: true, translatedText: 'seek 前譯文' }); await pump();
    assert.equal(e.mock.overlays.some(x => x.translation === 'seek 前譯文'), false);
    return { oldReplyRenderedDuringSeek: false };
  });
  await test('original_only_display_does_not_request_translation', async () => {
    const e = content();
    e.api.state.settings.showTranslation = false;
    e.api.handleCaptionChange();
    await pump();
    assert.equal(e.mock.sends, 0);
    assert.equal(e.mock.overlays.at(-1).original, 'Hello there.');
    e.api.state.settings.showTranslation = true;
    e.api.state.currentStableCaptionKey = '';
    e.mock.response = { ok: true, translatedText: '你好。' };
    e.api.handleCaptionChange();
    await pump();
    assert.equal(e.mock.sends, 1);
    assert.equal(e.mock.overlays.at(-1).translation, '你好。');
    return { originalOnlyRequests: 0, recoveredWhenEnabled: true };
  });
  await test('continuous_caption_events_do_not_starve_display_reads', async () => {
    const e = content();
    for (let i = 0; i < 20; i++) { e.api.scheduleCaptionRead(); await e.clock.advance(20); }
    assert.equal(e.mock.sends, 1); assert.ok(e.mock.overlays.length > 0);
    return { continuousEventIntervalMs: 20, subtitleWasRead: true };
  });
  await test('visible_caption_mode_translates_text_without_requiring_a_matching_timed_cue', async () => {
    const e = content({ prefetch: true });
    e.api.state.settings.transcriptFirstMode = false;
    e.api.state.transcriptCues.push({ startMs: 2000, endMs: 3000, text: 'Next timed cue.', key: 'next' });
    e.mock.currentMs = 500;
    e.mock.visibleText = 'Visible caption has different segmentation.';
    const requests = [];
    e.context.browser.runtime.sendMessage = async (message) => {
      requests.push(message);
      return { ok: true, translatedText: '畫面字幕譯文' };
    };
    await e.api.translateCaption(e.mock.visibleText, e.api.state.requestSeq);
    assert.equal(requests[0].type, 'YTBBI_TRANSLATE_TEXT');
    assert.equal(requests[0].text, e.mock.visibleText);
    return { translatedVisibleText: true };
  });
  await test('continuous_timeupdate_events_do_not_starve_prefetch', async () => {
    const e = content({ prefetch: true });
    e.api.state.transcriptCues.push({ startMs: 2000, endMs: 3000, text: 'Next cue.', key: 'next' });
    for (let i = 0; i < 20; i++) { e.api.scheduleUpcomingPrefetch('Hello there.'); await e.clock.advance(20); }
    assert.ok(e.mock.sends > 0);
    return { continuousEventIntervalMs: 20, prefetchStarted: true };
  });
  for (const provider of ['auto-free', 'gemini', 'bergamot', 'qwen']) {
    await test(provider + '_prefetches_three_from_the_fifth_future_cue_before_backfill', async () => {
      const e = content({ prefetch: true });
      const deferredBatch = deferred();
      const requests = [];
      e.api.state.settings.translationProvider = provider;
      e.api.state.transcriptCues = Array.from({ length: 13 }, (_, index) => ({
        startMs: 20000 + index * 1000, endMs: 20950 + index * 1000, text: 'cue ' + index, key: String(index)
      }));
      e.mock.currentMs = 20500;
      e.context.browser.runtime.sendMessage = async (message) => {
        requests.push(message);
        if (message.type === 'YTBBI_PREFETCH_TRANSLATIONS') {
          if (requests.length === 1) return deferredBatch.promise;
          return { results: [], errors: [] };
        }
        throw new Error('Visible uncached text must not create a foreground request');
      };
      e.api.handleCaptionChange();
      await e.clock.advance(100);
      assert.deepEqual(requests.map((r) => Array.from(r.texts || [])), [['cue 5', 'cue 6', 'cue 7']]);
      e.mock.currentMs = 21500;
      e.api.handleCaptionChange();
      await e.clock.advance(100);
      assert.equal(requests.length, 1);
      deferredBatch.resolve({ results: ['cue 5', 'cue 6', 'cue 7'].map((text) => ({ text, translatedText: 'translated ' + text })) });
      await e.clock.advance(100);
      assert.deepEqual(Array.from(requests[1].texts), ['cue 3']);
      e.mock.currentMs = 25200;
      e.api.handleCaptionChange();
      await pump();
      assert.equal(e.mock.overlays.at(-1).translation, 'translated cue 5');
      return { firstBatch: [5, 6, 7], backfilledCue: 3, cachedAtPlayback: true };
    });
  }
  await test('a_partial_lead_batch_does_not_start_backfill_while_a_cue_is_retrying', async () => {
    const e = content();
    e.api.state.transcriptCues = Array.from({ length: 15 }, (_, index) => ({
      startMs: 20000 + index * 1000, endMs: 20950 + index * 1000, text: 'cue ' + index, key: String(index)
    }));
    e.mock.currentMs = 20500;
    const firstBatch = e.api.getUpcomingCueTexts();
    e.api.settlePrefetchResponse(firstBatch, { results: firstBatch.slice(0, 2).map(cue => ({
      text: cue.text, translatedText: 'translated ' + cue.text
    })) });
    assert.deepEqual(Array.from(e.api.getUpcomingCueTexts(), cue => cue.text), ['cue 8', 'cue 9', 'cue 10']);
    return { earlierCuesDeferred: true, upcomingCuesCanProceed: true };
  });
  await test('bergamot_rebases_expired_cold_start_batch_on_the_current_position', async () => {
    const e = content();
    e.api.state.settings.translationProvider = 'bergamot';
    e.api.state.transcriptCues = Array.from({ length: 15 }, (_, index) => ({
      startMs: 20000 + index * 1000, endMs: 20950 + index * 1000, text: 'cue ' + index, key: String(index)
    }));
    const upcoming = () => Array.from(e.api.getUpcomingCueTexts(''), (cue) => cue.text);
    e.mock.currentMs = 20500;
    assert.deepEqual(upcoming(), ['cue 5', 'cue 6', 'cue 7']);
    e.mock.currentMs = 27850;
    assert.deepEqual(upcoming(), ['cue 10', 'cue 11', 'cue 12']);
    e.mock.currentMs = 33150;
    e.api.invalidateUpcomingPrefetch();
    assert.deepEqual(upcoming(), ['cue 14']);
    return { expiredCuesSkipped: true, lastCueCanBePrefetched: true };
  });
  await test('qwen_playback_waits_for_a_contiguous_window_at_double_speed', async () => {
    const e = content({ buffering: true });
    const handlers = {};
    const video = { paused: true, playbackRate: 2, duration: 90,
      pause() { this.paused = true; },
      play() { this.paused = false; handlers.play({ type: 'play' }); return Promise.resolve(); },
      addEventListener(name, listener) { handlers[name] = listener; }
    };
    e.api.setVideo(video);
    e.api.installVideoEventListeners();
    const state = e.api.state;
    Object.assign(state.settings, { translationProvider: 'qwen', qwenWaitForSubtitles: true });
    state.transcriptCues = [0, 4000, 8000, 13000, 25000, 30000, 33000].map((startMs, index) => ({
      startMs, endMs: startMs + 3000, text: 'caption ' + index, key: String(index)
    }));
    const cache = (index) => {
      const cue = state.transcriptCues[index];
      e.api.settlePrefetchResponse([cue], { results: [{ text: cue.text, translatedText: '譯文 ' + index }] });
      e.api.updateSubtitleWait(video);
    };
    cache(0);
    cache(2);
    video.paused = false;
    handlers.ratechange({ type: 'ratechange' });
    assert.equal(video.paused, true);
    // A queued play event from the same attempt can arrive after pausing.
    const wait = state.subtitleWait;
    handlers.play({ type: 'play' });
    assert.equal(state.subtitleWait, wait);
    assert.equal(video.paused, true);
    assert.deepEqual({...e.api.getSubtitleWindow(video, 6)}, { ready: 1, total: 3 });
    cache(1);
    assert.equal(video.paused, false);
    assert.equal(state.subtitleWait, null);
    // Playback continues with the remaining future cues, even if one missed its deadline.
    e.mock.currentMs = 15000;
    e.api.updateSubtitleWait(video);
    assert.equal(video.paused, false);
    assert.equal(state.subtitleWait, null);
    assert.equal(state.subtitleSkipUntilMs, 0);
    assert.deepEqual(Array.from(e.api.getUpcomingCueTexts(), cue => cue.startMs), [25000, 30000, 33000]);
    const sends = e.mock.sends;
    await e.api.translateCaption('caption 3', state.requestSeq);
    assert.equal(e.mock.sends, sends);
    assert.equal(e.mock.overlays.at(-1).original, 'caption 3');
    e.api.updateSubtitleWait(video, true);
    assert.equal(video.paused, false);
    return { contiguous: true, prebufferTimelineSecondsAt2x: 12, nextCueAtMs: 25000 };
  });

  await test('qwen_seek_schedules_future_cues_without_restarting_the_wait', async () => {
    const e = content({ buffering: true });
    const handlers = {};
    const video = { paused: false, playbackRate: 1.5, duration: 90,
      pause() { this.paused = true; },
      addEventListener(name, listener) { handlers[name] = listener; }
    };
    const state = e.api.state;
    Object.assign(state.settings, { translationProvider: 'qwen', qwenWaitForSubtitles: true });
    state.subtitlePlaybackStartedId = 'video-a';
    state.transcriptCues = [
      { startMs: 0, endMs: 2500, text: 'Old cue.', key: 'old' },
      { startMs: 10000, endMs: 24000, text: 'Seek destination.', key: 'destination' },
      { startMs: 36000, endMs: 39000, text: 'Catch-up cue.', key: 'later' }
    ];
    e.api.setVideo(video);
    e.api.installVideoEventListeners();
    e.api.handleCaptionChange();
    video.seeking = true;
    handlers.seeking({ type: 'seeking' });
    e.mock.currentMs = 20000;
    video.seeking = false;
    handlers.seeked({ type: 'seeked' });
    assert.equal(state.subtitleSkipUntilMs, 0);
    assert.equal(video.paused, false);

    assert.deepEqual(Array.from(e.api.getUpcomingCueTexts(), cue => cue.startMs), [36000]);
    e.mock.currentMs = 23150;
    e.api.updateSubtitleWait(video);
    assert.deepEqual(Array.from(e.api.getUpcomingCueTexts(), cue => cue.startMs), [36000]);
    assert.equal(state.subtitleSkipUntilMs, 0);
    assert.equal(video.paused, false);
    return { futureCueRetained: true, prefetchedTheDestinationCue: false };
  });
  await test('qwen_playback_releases_when_no_timeline_is_available', async () => {
    const e = content({ buffering: true });
    const video = { paused: false, playbackRate: 1, duration: 50,
      pause() { this.paused = true; },
      play() { this.paused = false; return Promise.resolve(); }
    };
    e.api.setVideo(video);
    const state = e.api.state;
    Object.assign(state.settings, { translationProvider: 'qwen', qwenWaitForSubtitles: true });
    state.transcriptCues = [];
    e.api.updateSubtitleWait(video, true);
    assert.equal(video.paused, true);
    await e.clock.advance(8000);
    e.api.updateSubtitleWait(video);
    assert.equal(video.paused, false);
    assert.equal(state.subtitleWait, null);
    e.api.updateSubtitleWait(video, true);
    assert.equal(video.paused, false);
    return { releasedAtMs: 8000 };
  });

  await test('qwen_initial_wait_has_a_ten_second_deadline_and_skips_fifteen_video_seconds', async () => {
    const e = content({ buffering: true });
    const video = { paused: false, playbackRate: 1, duration: 90,
      pause() { this.paused = true; },
      play() { this.paused = false; return Promise.resolve(); }
    };
    e.api.setVideo(video);
    const state = e.api.state;
    Object.assign(state.settings, { translationProvider: 'qwen', qwenWaitForSubtitles: true });
    e.api.updateSubtitleWait(video, true);
    assert.equal(video.paused, true);
    await e.clock.advance(9999);
    assert.equal(video.paused, true);
    await e.clock.advance(1);
    assert.equal(video.paused, false);
    assert.equal(state.subtitleWait, null);
    assert.equal(state.subtitleSkipUntilMs, 15500);
    state.transcriptCues = [14000, 15000, 16000, 17000, 18000, 19000, 20000, 21000].map(startMs => ({
      startMs, endMs: startMs + 900, text: String(startMs), key: String(startMs)
    }));
    assert.deepEqual(Array.from(e.api.getUpcomingCueTexts(), cue => cue.startMs), [16000, 17000, 18000]);
    return { releasedAtMs: 10000, skipAheadMs: 15000 };
  });

  await test('qwen_prefetch_delivers_each_short_batch_before_starting_the_next', async () => {
    const e = content({ prefetch: true });
    const state = e.api.state;
    state.settings.translationProvider = 'qwen';
    state.transcriptCues = Array.from({ length: 11 }, (_, index) => ({
      startMs: 1000 * index, endMs: 1000 * index + 950, text: 'caption ' + index, key: String(index)
    }));
    const sent = [];
    const pending = deferred();
    e.context.browser.runtime.sendMessage = async ({ type, texts }) => {
      assert.equal(type, 'YTBBI_PREFETCH_TRANSLATIONS');
      sent.push(Array.from(texts));
      if (sent.length === 1) return pending.promise;
      return { results: [] };
    };
    e.api.scheduleUpcomingPrefetch('', { immediate: true });
    await e.clock.advance(10);
    e.api.scheduleUpcomingPrefetch('', { immediate: true });
    await e.clock.advance(10);
    assert.deepEqual(sent, [['caption 5', 'caption 6', 'caption 7']]);
    pending.resolve({ results: sent[0].map(text => ({ text, translatedText: '本機譯文' })) });
    await pump();
    assert.equal(state.displayTranslationCache.size, 3);
    await e.clock.advance(10);
    assert.deepEqual(sent[1], ['caption 2']);
    return { firstBatchCachedBeforeSecond: 3 };
  });

  await test('player_switches_write_only_their_platform_key', async () => {
    const writes = [];
    const sites = [
      [content({ siteToggle: true }), 'setBilingualModeEnabled', 'youtubeEnabled'],
      [twitch(), 'setTwitchBilingualEnabled', 'twitchEnabled']
    ];
    for (const [env, method, ownKey] of sites) {
      env.context.document.querySelectorAll = () => [];
      env.context.browser.storage.local.set = async (value) => writes.push({ ...value });
      await env.api[method](false);
      assert.deepEqual(writes.at(-1), { [ownKey]: false });
      assert.equal(env.api.state.settings.enabled, true);
      env.api.state.settings.enabled = false;
      const previousWrites = writes.length;
      await env.api[method](true);
      assert.equal(writes.length, previousWrites);
      assert.equal(env.api.state.settings.enabled, false);
    }
    assert.equal(writes.length, 2);
    return { youtubeAndTwitchWriteTheirOwnKeys: true, respectMasterSwitch: true };
  });
  await test('youtube_site_toggle_renders_the_same_caption_when_restored', async () => {
    const e = content({ siteToggle: true });
    const state = e.api.state;
    state.settings.youtubeEnabled = false;
    state.lastOverlaySignature = 'rendered before the overlay was hidden';
    state.lastCaptionText = 'Hello there.';
    state.lastTranslatedText = '你好。';
    e.context.browser.storage.local.get = async defaults => ({ ...defaults, youtubeEnabled: true });
    await e.api.applyDisplayOnlySettingsChange();
    assert.equal(e.mock.overlays.at(-1)?.translation, '你好。');
    return { cachedCaptionRepainted: true };
  });
  await test('Twitch_language_change_retranslates_and_ignores_old_reply', async () => {
    const e = twitch(), old = deferred(), current = deferred(), requests = [];
    e.context.browser.runtime.sendMessage = async message => {
      requests.push(message);
      return requests.length === 1 ? old.promise : current.promise;
    };
    e.api.state.pendingText = 'Same caption.'; e.api.flushPendingCaption(); await pump();
    e.context.browser.storage.local.get = async defaults => ({ ...defaults, targetLang: 'ja' });
    await e.api.onSettingsChanged(); await pump();
    assert.equal(requests.length, 2); assert.equal(requests[1].targetLang, 'ja');
    old.resolve({ ok: true, translatedText: '舊語言譯文' }); await pump();
    assert.equal(e.api.state.translationCache.size, 0);
    assert.equal(e.mock.overlays.some(x => x.translation === '舊語言譯文'), false);
    current.resolve({ ok: true, translatedText: '新しい翻訳' }); await pump();
    assert.equal(e.mock.overlays.at(-1).translation, '新しい翻訳');
    return { currentCaptionRetranslated: true, oldLanguageReplyRenderedOrCached: false };
  });
  await test('Twitch_original_only_mode_does_not_request_translation', async () => {
    const e = twitch();
    e.api.state.settings.showTranslation = false;
    e.api.state.pendingText = 'Live caption.';
    e.api.flushPendingCaption();
    await pump();
    assert.equal(e.mock.sends, 0);
    assert.equal(e.mock.overlays.at(-1).original, 'Live caption.');
    assert.equal(e.mock.overlays.at(-1).status, undefined);
    return { originalOnlyRequests: 0 };
  });
  await test('Twitch_old_failure_does_not_overwrite_new_translation', async () => {
    const e = twitch(), old = deferred(); let calls = 0;
    e.context.browser.runtime.sendMessage = async () => ++calls === 1 ? old.promise : { ok: true, translatedText: '新しい翻訳' };
    e.api.state.pendingText = 'Same caption.'; e.api.flushPendingCaption(); await pump();
    e.context.browser.storage.local.get = async defaults => ({ ...defaults, targetLang: 'ja' });
    await e.api.onSettingsChanged(); await pump();
    old.reject(new Error('Old provider failed')); await pump();
    assert.equal(e.mock.overlays.at(-1).translation, '新しい翻訳');
    return { staleFailureOverwroteCurrentTranslation: false };
  });
  // ---- v0.60 translation-core regressions -----------------------------------
  await test('provider_language_codes_keep_chinese_script', async () => {
    const e = background(), L = e.context.YTBBI_LANG;
    assert.equal(L.providerLanguage('microsoft-azure', 'zh-TW'), 'zh-Hant');
    assert.equal(L.providerLanguage('microsoft-azure', 'zh-CN'), 'zh-Hans');
    assert.equal(L.providerLanguage('deepl', 'zh-TW'), 'ZH-HANT');
    assert.equal(L.providerLanguage('deepl', 'zh-CN'), 'ZH-HANS');
    assert.equal(L.providerLanguage('deepl', 'en'), 'EN-US');
    assert.equal(L.providerLanguage('deepl', 'en', 'source'), 'EN');
    assert.equal(L.providerLanguage('bergamot', 'zh-TW'), 'zh-Hant');
    assert.equal(L.providerLanguage('bergamot', 'zh-CN'), 'zh-Hans');
    assert.equal(L.providerLanguage('lingva', 'zh-TW'), 'zh_HANT');
    assert.equal(L.providerLanguage('lingva', 'zh-CN'), 'zh');
    assert.deepEqual([...L.providerLanguageCandidates('libretranslate', 'zh-TW')], ['zh-Hant', 'zt']);
    assert.equal(L.providerLanguage('mymemory', 'zh-CN'), 'zh-CN');
    assert.equal(L.providerLanguage('google-dict', 'zh-TW'), 'zh-TW');
    assert.equal(L.providerLanguage('google-dict', 'pt-BR'), 'pt');
    assert.equal(L.isSameLanguage('en', 'en'), true);
    assert.equal(L.isSameLanguage('zh-Hant', 'zh-TW'), true);
    assert.equal(L.isSameLanguage('zh-Hans', 'zh-TW'), false);
    assert.equal(L.isSameLanguage('zh', 'zh-TW'), false);
    assert.equal(L.guessLanguageFromText('這是 iPhone 的新功能'), 'zh-CN');
    return { simplifiedNeverMappedToTraditional: true, traditionalNeverMappedToSimplified: true };
  });
  await test('foreground_request_jumps_ahead_of_queued_prefetch', async () => {
    const e = background(), order = [];
    const r1 = await e.api.acquireProviderSlot('google-dict', 0);
    const p2 = e.api.acquireProviderSlot('google-dict', 0); await e.clock.advance(800); const r2 = await p2;
    e.context.fetch = async (url) => { order.push(url); return { ok: true, status: 200, text: async () => '[]' }; };
    const prefetch = e.api.fetchWithTimeout('google-dict', 'prefetch', {}, 0);
    const foreground = e.api.fetchWithTimeout('google-dict', 'foreground', {}, 1);
    r1(); await e.clock.advance(800); r2(); await e.clock.advance(800);
    await Promise.all([prefetch, foreground]);
    assert.deepEqual(order, ['foreground', 'prefetch']);
    return { order };
  });
  await test('mymemory_quota_warning_is_rejected_not_cached', async () => {
    const e = background(); let requested = '';
    e.context.fetch = async (url) => { requested = url; return { ok: true, status: 200, text: async () => JSON.stringify({
      responseStatus: 429, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.' } }) }; };
    const outcome = await e.api.callProvider('mymemory', { text: 'Hello world', sourceLang: 'auto', targetLang: 'zh-TW', settings: {}, priority: 1 })
      .then(() => null, (error) => error);
    assert.ok(outcome); assert.equal(outcome.status, 429);
    assert.match(decodeURIComponent(requested), /langpair=en\|zh-TW/);
    return { warningShownAsSubtitle: false, status: outcome.status };
  });
  await test('azure_translator_uses_user_key_region_and_plain_text', async () => {
    const e = background(); let captured;
    e.context.fetch = async (url, options) => { captured = { url, headers: options.headers };
      return { ok: true, status: 200, text: async () => JSON.stringify([{ translations: [{ text: '你好 & <3' }] }]) }; };
    const out = await e.api.callProvider('microsoft-azure', { text: 'Hello & <3', sourceLang: 'auto', targetLang: 'zh-CN',
      settings: { azureTranslatorKey: 'key-123', azureTranslatorRegion: 'eastasia' }, priority: 1 });
    assert.equal(out, '你好 & <3');
    assert.match(captured.url, /^https:\/\/api\.cognitive\.microsofttranslator\.com\/translate\?/);
    assert.match(captured.url, /to=zh-Hans/); assert.match(captured.url, /textType=plain/);
    assert.equal(captured.headers['Ocp-Apim-Subscription-Key'], 'key-123');
    assert.equal(captured.headers['Ocp-Apim-Subscription-Region'], 'eastasia');
    const missing = await e.api.callProvider('microsoft-azure', { text: 'x', targetLang: 'zh-TW', settings: {}, priority: 1 }).then(() => null, (x) => x.message);
    assert.equal(missing, 'NO_AZURE_TRANSLATOR_KEY');
    return { endpoint: 'api.cognitive.microsofttranslator.com', regionHeader: true };
  });
  await test('deepl_uses_free_host_auth_header_and_traditional_code', async () => {
    const e = background(); const calls = [];
    e.context.fetch = async (url, options) => { calls.push({ url, auth: options.headers.Authorization, body: JSON.parse(options.body) });
      if (calls.length === 2) return { ok: false, status: 456, text: async () => '{"message":"Quota exceeded"}' };
      return { ok: true, status: 200, text: async () => JSON.stringify({ translations: [{ text: '我們走吧' }, { text: '好' }] }) }; };
    const settings = { deeplApiKey: 'abc:fx' };
    const out = await e.api.translateBatchUsingProviders({ texts: ['Let us go', 'OK'], sourceLang: 'auto', targetLang: 'zh-TW',
      settings: { ...settings, translationProvider: 'deepl', autoFailover: false }, priority: 0 });
    assert.deepEqual(Array.from(out.translated), ['我們走吧', '好']);
    assert.equal(calls[0].url, 'https://api-free.deepl.com/v2/translate');
    assert.equal(calls[0].auth, 'DeepL-Auth-Key abc:fx');
    assert.equal(calls[0].body.target_lang, 'ZH-HANT'); assert.equal(calls[0].body.source_lang, undefined);
    await e.clock.advance(200);
    const quota = await e.api.callProvider('deepl', { text: 'x', sourceLang: 'en', targetLang: 'zh-TW', settings, priority: 1 }).then(() => null, (x) => x);
    assert.equal(quota.message, 'DEEPL_QUOTA_EXCEEDED'); assert.equal(quota.status, 429); assert.equal(calls[1].body.source_lang, 'EN');
    return { nativeBatch: true, quotaMappedToRateLimit: true };
  });
  await test('key_free_order_migrates_retired_google_and_edge_endpoints', async () => {
    const e = background(), order = (settings) => Array.from(e.api.getProviderOrder(settings));
    assert.deepEqual(order({ translationProvider: 'auto-free' }), ['google-dict', 'mymemory']);
    assert.deepEqual(order({ translationProvider: 'deepl' }), ['deepl', 'google-dict', 'mymemory']);
    assert.deepEqual(order({ translationProvider: 'deepl', autoFailover: false }), ['deepl']);
    // Local translation never reaches the cloud unless explicitly allowed.
    assert.deepEqual(order({ translationProvider: 'bergamot' }), ['bergamot']);
    assert.deepEqual(order({ translationProvider: 'bergamot', bergamotCloudFallback: true }), ['bergamot', 'google-dict', 'mymemory']);
    e.context.browser.storage.local.get = async (defaults) => ({ ...defaults, translationProvider: 'microsoft-edge' });
    assert.equal((await e.api.getSettings()).translationProvider, 'auto-free');
    e.context.browser.storage.local.get = async (defaults) => ({ ...defaults, translationProvider: 'google-free' });
    assert.equal((await e.api.getSettings()).translationProvider, 'google-dict');
    assert.deepEqual(order({ translationProvider: 'google-dict', autoFailover: false }), ['google-dict']);
    assert.deepEqual(order({ translationProvider: 'mymemory' }), ['mymemory', 'google-dict']);
    return { migratedFromMicrosoftEdge: true, migratedFromGoogleGtx: true };
  });
  await test('google_cloud_basic_uses_the_user_project_key_and_official_host', async () => {
    const e = background({ translationProvider: 'cloud-v2', googleCloudApiKey: 'user-fixture-key' });
    const hosts = [];
    e.context.fetch = async (input, options) => {
      const url = new URL(input);
      hosts.push(url.hostname);
      assert.equal(url.hostname, 'translation.googleapis.com');
      assert.equal(url.pathname, '/language/translate/v2');
      assert.equal(url.searchParams.get('key'), 'user-fixture-key');
      assert.equal(options.method, 'POST');
      const body = new URLSearchParams(options.body);
      assert.equal(body.get('source'), 'ja');
      assert.equal(body.get('target'), 'zh-TW');
      return { ok: true, status: 200, text: async () => JSON.stringify({
        data: { translations: [{ translatedText: '原文正在播放。' }] }
      }) };
    };
    const pending = e.api.handleMessage({ type: 'YTBBI_TRANSLATE_TEXT', sourceLang: 'ja', targetLang: 'zh-TW', text: '原文を再生中。' });
    await e.clock.advance(1200);
    assert.equal((await pending).translatedText, '原文正在播放。');
    assert.deepEqual(hosts, ['translation.googleapis.com']);
    return { officialEndpointUsed: true, usesProjectKey: true };
  });
  await test('default_free_translation_falls_back_to_mymemory_when_google_is_limited', async () => {
    const e = background();
    const hosts = [];
    e.context.fetch = async (input) => {
      const url = new URL(input);
      hosts.push(url.hostname);
      if (url.hostname === 'clients5.google.com') return { status: 429, ok: false, text: async () => '{}' };
      assert.equal(url.hostname, 'api.mymemory.translated.net');
      assert.equal(url.searchParams.get('langpair'), 'ja|zh-TW');
      return { status: 200, ok: true, text: async () => JSON.stringify({
        responseStatus: 200, responseData: { translatedText: '會議九點開始。' }
      }) };
    };
    const pending = e.api.handleMessage({
      type: 'YTBBI_TRANSLATE_TEXT', sourceLang: 'ja', targetLang: 'zh-TW', text: '会議は九時に始まります。'
    });
    await e.clock.advance(1200);
    const reply = await pending;
    assert.equal(reply.translatedText, '會議九點開始。');
    assert.deepEqual(hosts, ['clients5.google.com', 'api.mymemory.translated.net']);
    return { hosts, retiredGoogleHostUsed: false };
  });
  await test('free_endpoint_check_uses_a_fixed_sample_and_keeps_a_timestamped_snapshot', async () => {
    const e = background();
    const stored = {};
    const hosts = [];
    const request = { type: 'YTBBI_FREE_ENDPOINT_STATUS', check: true };
    const sender = { url: 'popup/popup.html' };
    e.context.browser.storage.local.get = async (defaults) => ({ ...defaults, ...stored });
    e.context.browser.storage.local.set = async data => { Object.assign(stored, data); };
    e.context.fetch = async (input, options) => {
      const url = new URL(input);
      hosts.push(url.hostname);
      assert.equal(options.credentials, 'omit');
      if (url.hostname === 'clients5.google.com') {
        assert.equal(url.searchParams.get('q'), 'Are you coming to the meeting this time?');
        return { ok: true, status: 200, text: async () => JSON.stringify([['這次你會來參加會議嗎？']]) };
      }
      if (url.hostname === 'api.mymemory.translated.net') {
        assert.equal(url.searchParams.get('q'), 'Are you coming to the meeting this time?');
        return { ok: true, status: 200, text: async () => JSON.stringify({
          responseStatus: 429, responseData: { translatedText: 'MYMEMORY WARNING' }
        }) };
      }
      assert.equal(url.hostname, 'lingva.ml');
      return { ok: false, status: 403, text: async () => '{}' };
    };
    assert.equal((await e.api.handleMessage(request, { url: 'https://www.youtube.com/' })).ok, false);
    assert.equal((await e.api.handleMessage({ ...request, check: false }, sender)).result, null);
    assert.equal(hosts.length, 0);
    const [first, concurrent] = await Promise.all([e.api.handleMessage(request, sender), e.api.handleMessage(request, sender)]);
    assert.equal(first.result, concurrent.result);
    assert.equal(first.result.checkedAt, e.clock.time);
    assert.deepEqual(Array.from(first.result.endpoints, row => [row.provider, row.status, row.httpStatus]), [
      ['google-dict', 'available', undefined], ['mymemory', 'limited', 429],
      ['lingva', 'unavailable', 403], ['libretranslate', 'key-required', undefined]
    ]);
    assert.equal(hosts.length, 3);
    assert.equal((await e.api.handleMessage(request, sender)).result, first.result);
    assert.equal(hosts.length, 3);
    await e.clock.advance(1200);
    const refreshed = await e.api.handleMessage({ ...request, refresh: true }, sender);
    assert.ok(refreshed.result.checkedAt > first.result.checkedAt);
    assert.equal(hosts.length, 6);
    await e.clock.advance(600001);
    const expired = await e.api.handleMessage(request, sender);
    assert.ok(expired.result.checkedAt > refreshed.result.checkedAt);
    assert.equal(hosts.length, 9);
    return { cacheReadOnlyWithoutExplicitCheck: true, requestsPerCheck: 3, noSubtitleData: true };
  });
  await test('qwen_uses_local_provider_for_prefetch_cache_and_lookup', async () => {
    const e = background({ translationProvider: 'qwen', autoFailover: true });
    const calls = [];
    let networkCalls = 0;
    e.context.fetch = async () => { networkCalls++; throw new Error('Unexpected network call'); };
    e.context.YTBBI_QWEN = {
      translateTexts: async ({ texts, sourceLang, targetLang }) => {
        calls.push({ texts: Array.from(texts), sourceLang, targetLang });
        if (texts.includes('unavailable')) throw new Error('QWEN_WEBGPU_UNAVAILABLE');
        return texts.map((text) => '譯：' + text);
      }
    };
    assert.deepEqual(Array.from(e.api.getProviderOrder({ translationProvider: 'qwen', autoFailover: true })), ['qwen']);
    const request = e.api.handleMessage({
      type: 'YTBBI_PREFETCH_TRANSLATIONS', texts: ['one', 'two', 'three', 'four'], sourceLang: 'auto',
      sourceHint: 'en', targetLang: 'zh-TW'
    }, { tab: { id: 1 } });
    await e.clock.advance(100);
    const response = await request;
    assert.equal(response.ok, true);
    assert.equal(response.errors.length, 0);
    assert.deepEqual(calls.map((call) => call.texts), [['one', 'two', 'three'], ['four']]);
    assert.equal(calls[0].sourceLang, 'en');
    const cached = await e.api.handleMessage({
      type: 'YTBBI_TRANSLATE_TEXT', text: 'one', sourceLang: 'auto', sourceHint: 'en', targetLang: 'zh-TW'
    }, {});
    assert.equal(cached.translatedText, '譯：one');
    assert.equal(calls.length, 2);
    const lookup = await e.api.handleMessage({ type: 'YTBBI_LOOKUP_WORD', term: 'Train', targetLang: 'zh-TW' }, {});
    assert.equal(lookup.result.meaningZh, '譯：Train');
    await assert.rejects(e.api.translateText({ text: 'unavailable', sourceLang: 'en', targetLang: 'zh-TW' }), /QWEN_WEBGPU_UNAVAILABLE/);
    assert.equal(networkCalls, 0);
    assert.equal((await e.api.handleMessage({ type: 'YTBBI_QWEN_PREPARE' }, { url: 'https://www.youtube.com' })).error, 'QWEN_SETTINGS_ONLY');
    return { maximumBatch: 3, reusedPrefetch: true, networkCalls };
  });

  await test('qwen_requires_explicit_model_preparation_and_download_permission', async () => {
    const e = makeContext();
    let started = 0;
    e.context.caches = { has: async () => false };
    e.context.browser.permissions = { contains: async () => false };
    e.context.Worker = class { constructor() { started++; } };
    vm.runInContext(fs.readFileSync(path.join(repo, 'qwen-engine.js'), 'utf8'), e.context);
    const engine = e.context.YTBBI_QWEN;
    await assert.rejects(engine.translateTexts({ texts: ['hello'] }), /QWEN_PREPARE_REQUIRED/);
    await assert.rejects(engine.prepare(true), /QWEN_PERMISSION_REQUIRED/);
    assert.equal(started, 0);
    return { workerStartsWithoutPermission: started };
  });

  await test('qwen_worker_failure_can_retry_model_preparation', async () => {
    const e = makeContext();
    e.context.caches = { has: async () => false };
    e.context.browser.permissions = { contains: async () => true };
    let workers = 0, terminated = 0;
    e.context.Worker = class {
      constructor() { this.attempt = ++workers; }
      terminate() { terminated++; }
      postMessage({ type }) {
        queueMicrotask(() => {
          if (this.attempt === 1) this.onerror({ message: 'simulated graphics failure' });
          else this.onmessage({ data: { ok: true, result: type === 'translate' ? ['譯文'] : undefined } });
        });
      }
    };
    vm.runInContext(fs.readFileSync(path.join(repo, 'qwen-engine.js'), 'utf8'), e.context);
    const qwen = e.context.YTBBI_QWEN;
    await assert.rejects(qwen.prepare(true), /QWEN_WORKER_FAILED/);
    assert.equal((await qwen.status()).phase, 'error');
    await qwen.prepare(true);
    assert.equal((await qwen.status()).phase, 'ready');
    assert.equal((await qwen.translateTexts({ texts: ['Example.'], sourceLang: 'en', targetLang: 'zh-TW' }))[0], '譯文');
    assert.equal(workers, 2);
    assert.equal(terminated, 1);
    return { failedWorkerReplaced: true };
  });
  await test('bergamot_prefers_caption_track_then_detects_subtitle_text', async () => {
    const e = background();
    e.context.browser.storage.local.get = async (defaults) => ({ ...defaults, translationProvider: 'google-dict' });
    assert.equal(await e.api.resolveSourceLang('auto', 'en'), 'auto');
    e.context.browser.storage.local.get = async (defaults) => ({ ...defaults, translationProvider: 'bergamot' });
    e.context.browser.i18n = { detectLanguage: async () => ({ isReliable: true, languages: [
      { language: 'en', percentage: 3 }, { language: 'fr', percentage: 97 }
    ] }) };
    assert.equal(await e.api.resolveSourceLang('auto', 'en', 'こんにちは'), 'en');
    assert.equal(await e.api.resolveSourceLang('auto', '', 'こんにちは'), 'ja');
    assert.equal(await e.api.resolveSourceLang('auto', '', '안녕하세요'), 'ko');
    assert.equal(await e.api.resolveSourceLang('auto', '', 'Je vous souhaite une bonne journée.'), 'fr');
    assert.equal(await e.api.resolveSourceLang('auto', ''), 'auto');
    const B = e.context.YTBBI_BERGAMOT;
    const unknown = await B.prepare({ sourceLang: 'auto', targetLang: 'zh-TW' }).then(() => null, (x) => x.code);
    assert.equal(unknown, B.CODES.SOURCE_UNKNOWN);
    return { trackLanguageWins: true, captionTextCanSupplyMissingLanguage: true };
  });
  await test('bergamot_registry_waits_for_download_permission_then_recovers', async () => {
    const e = background();
    const engine = e.context.YTBBI_BERGAMOT;
    const hosts = [];
    let granted = false;
    e.context.browser.permissions = { contains: async () => granted };
    e.context.fetch = async (url) => {
      hosts.push(new URL(url).hostname);
      throw new Error('simulated unreachable registry');
    };
    const load = () => engine.prepare({ sourceLang: 'ja', targetLang: 'zh-TW' });
    await assert.rejects(load(), { code: engine.CODES.PERMISSION });
    assert.equal(hosts.length, 0);
    granted = true;
    await assert.rejects(load(), { code: engine.CODES.REGISTRY });
    assert.deepEqual(hosts, ['firefox.settings.services.mozilla.com', 'firefox.settings.services.mozilla.com']);
    return { noNetworkBeforePermission: true, grantAllowsRetry: true };
  });
  await test('bergamot_current_subtitle_survives_a_cold_model_load', async () => {
    const e = background({ translationProvider: 'bergamot' });
    const delayed = deferred();
    let requests = 0;
    let answer;
    e.context.YTBBI_BERGAMOT = {
      getStatus: async () => ({ state: 'downloading-model', received: 7, total: 10 }),
      translateTexts: async ({ texts, sourceLang }) => {
        assert.equal(sourceLang, 'ja');
        assert.equal(texts[0], '字幕です。');
        requests++;
        return delayed.promise;
      }
    };
    const pending = e.api.handleMessage({ type: 'YTBBI_TRANSLATE_TEXT', text: '字幕です。', sourceLang: 'ja', targetLang: 'zh-TW' })
      .then((reply) => { answer = reply; }, (error) => { answer = error.message; });
    await e.clock.advance(12000);
    assert.equal(answer, undefined);
    assert.equal(requests, 1);
    delayed.resolve(['這是字幕。']);
    await pending;
    assert.equal(answer.translatedText, '這是字幕。');
    return { heldPastPreviousTimeout: true, singleRequestCompleted: true };
  });
  await test('switching_from_cold_bergamot_allows_the_new_provider_to_translate', async () => {
    const settings = { translationProvider: 'bergamot' };
    const e = background(settings);
    const cold = deferred();
    const calls = [];
    e.api.setSingle(async (args) => {
      calls.push(args.settings.translationProvider);
      return args.settings.translationProvider === 'bergamot' ? cold.promise : '新譯文';
    });
    const translate = (text) => e.api.handleMessage({ type: 'YTBBI_TRANSLATE_TEXT', sourceLang: 'ja', text, targetLang: 'zh-TW' });
    const earlier = ['一', '二', '三'].map(translate);
    await pump();
    settings.translationProvider = 'google-dict';
    const fresh = translate('四');
    await pump();
    assert.ok(calls.includes('google-dict'));
    assert.equal((await fresh).translatedText, '新譯文');
    cold.resolve('舊譯文');
    await Promise.all(earlier);
    return { cloudResumedWhileLocalWasStillLoading: true };
  });
  await test('local_provider_word_lookup_does_not_call_online_dictionaries', async () => {
    for (const translationProvider of ['bergamot', 'qwen']) {
      const e = background({ translationProvider, bergamotCloudFallback: false });
      let networkRequests = 0;
      e.context.fetch = async () => { networkRequests++; throw new Error('unexpected online dictionary'); };
      e.api.setSingle(async ({ sourceLang, settings }) => {
        assert.equal(sourceLang, 'en');
        assert.equal(settings.translationProvider, translationProvider);
        return '圖書館';
      });
      const response = await e.api.handleMessage({ type: 'YTBBI_LOOKUP_WORD', term: 'library', targetLang: 'zh-TW' });
      assert.equal(response.result.meaningZh, '圖書館');
      assert.equal(networkRequests, 0);
    }
    return { checked: ['bergamot', 'qwen'], networkRequests: 0 };
  });
  await test('bergamot_rejects_model_deletion_during_preparation_and_recovers', async () => {
    const e = background();
    const engine = e.context.YTBBI_BERGAMOT;
    const pendingRegistry = deferred();
    e.context.browser.permissions = { contains: async () => true };
    e.context.browser.storage.local.get = () => pendingRegistry.promise;
    e.context.browser.storage.local.remove = async () => {};
    e.context.fetch = async () => { throw new Error('local test registry unavailable'); };
    const preparing = engine.prepare({ sourceLang: 'en', targetLang: 'zh-TW' });
    const failedPreparation = assert.rejects(preparing, { code: engine.CODES.REGISTRY });
    await pump();
    await assert.rejects(engine.clearModels(), { code: 'BERGAMOT_MODEL_BUSY' });
    pendingRegistry.resolve({});
    await failedPreparation;
    let clears = 0;
    e.context.indexedDB = { open() {
      const request = {};
      queueMicrotask(() => {
        request.result = { transaction() {
          const tx = { objectStore: () => ({ clear() { clears++; } }) };
          queueMicrotask(() => {
            if (clears === 1) {
              tx.error = new Error('simulated storage error');
              tx.onerror();
            } else tx.oncomplete();
          });
          return tx;
        } };
        request.onsuccess();
      });
      return request;
    } };
    await assert.rejects(engine.clearModels(), { code: engine.CODES.CLEAR });
    assert.equal((await engine.getStatus()).state, 'error');
    const result = await engine.clearModels();
    assert.equal(result.ok, true);
    assert.equal(clears, 2);
    assert.equal((await engine.getStatus()).state, 'idle');
    return { blockedDuringPreparation: true, deleteFailureReported: true, successfulRetry: true };
  });
  await test('bergamot_picks_desktop_release_model_files', async () => {
    const e = background(), B = e.context.YTBBI_BERGAMOT;
    assert.equal(B._matchesFilter(''), true);
    assert.equal(B._matchesFilter("env.appinfo.OS == 'Android'"), false);
    assert.equal(B._matchesFilter("env.appinfo.OS != 'Android' || env.channel != 'release'"), true);
    assert.equal(B._matchesFilter("env.channel == 'default' || env.channel == 'nightly'"), false);
    assert.equal(B._matchesFilter("env.version|versionCompare('130') >= 0"), false);
    const rec = (fileType, version, filter = '') => ({ fromLang: 'en', toLang: 'zh-Hans', fileType, version, filter, name: `${fileType}-${version}`, hash: fileType + version, size: 1 });
    const types = ['model', 'lex', 'srcvocab', 'trgvocab'];
    const registry = { records: [
      ...types.map((t) => rec(t, '2.2')),
      ...types.map((t) => rec(t, '2.1', "env.appinfo.OS == 'Android'")),
      ...types.map((t) => rec(t, '2.0a2', "env.channel == 'nightly'"))
    ] };
    const picked = B._pickModelFiles(registry, 'en', 'zh-Hans');
    assert.equal(picked.model.version, '2.2'); assert.equal(picked.srcvocab.version, '2.2');
    assert.equal(B._pickModelFiles(registry, 'en', 'ja'), null);
    return { pickedVersion: picked.model.version };
  });
  await test('mangled_batch_markers_fall_back_without_cascade', async () => {
    const e = background(); let calls = 0;
    e.context.fetch = async () => { calls++; return { ok: true, status: 200, text: async () => JSON.stringify([[['mangled output', 'x']]]) }; };
    const settings = { translationProvider: 'google-dict', autoFailover: false };
    const texts = Array.from({ length: 8 }, (_, i) => `line ${i}`);
    const first = await e.api.translateBatchUsingProviders({ texts, sourceLang: 'auto', targetLang: 'zh-TW', settings, priority: 0 }).then(() => null, (x) => x);
    assert.ok(first); assert.equal(calls, 1);
    const second = await e.api.translateBatchUsingProviders({ texts, sourceLang: 'auto', targetLang: 'zh-TW', settings, priority: 0 }).then(() => null, (x) => x);
    assert.ok(second); assert.equal(calls, 1);
    assert.equal(e.api.getProviderState('google-dict').cooldownUntil, 0);
    return { requestsForTwoFailedBatches: calls, providerCooledDown: false };
  });
  await test('manual_captions_merge_into_sentences', async () => {
    const e = content();
    const merged = e.api.mergeManualCues([
      { startMs: 0, endMs: 1500, text: 'I think that we' },
      { startMs: 1600, endMs: 3000, text: 'should go home now.' },
      { startMs: 3100, endMs: 4000, text: '[Music]' },
      { startMs: 4100, endMs: 5000, text: '- Yes.' },
      { startMs: 5100, endMs: 6000, text: '- No.' },
      { startMs: 9000, endMs: 9500, text: 'Far away' },
      { startMs: 12000, endMs: 13000, text: 'after a pause.' }
    ]).map((cue) => cue.text);
    // Arrays created inside the VM belong to another realm; compare contents.
    assert.deepEqual(Array.from(merged), ['I think that we should go home now.', '[Music]', '- Yes.', '- No.', 'Far away', 'after a pause.']);
    return { merged };
  });
  await test('abbreviations_do_not_end_sentences', async () => {
    const e = content(), end = e.api.endsWithSegmentBoundary;
    assert.equal(end('Thank you Mr.'), false); assert.equal(end('back in the U.S.'), false); assert.equal(end('apples, pears, etc.'), false);
    assert.equal(end('So do I.'), true); assert.equal(end('Say no.'), true); assert.equal(end('Really?'), true);
    return { checked: 6 };
  });
  await test('cjk_tokens_join_without_spaces', async () => {
    const e = content(), join = e.api.joinTimedCaptionText;
    assert.equal(join('今日は', 'いい天気'), '今日はいい天気'); assert.equal(join('我們', '今天'), '我們今天');
    assert.equal(join('hello', 'world'), 'hello world'); assert.equal(join('iPhone', '很好'), 'iPhone 很好');
    const segs = e.api.buildStableSegmentsFromTokens([{ startMs: 0, endMs: 300, text: '今日は' }, { startMs: 300, endMs: 600, text: 'いい天気。' }]);
    assert.equal(segs[0].text, '今日はいい天気。');
    return { cjkSpacesInserted: false };
  });
  await test('cue_does_not_linger_through_long_silence', async () => {
    const e = content(), w = e.api.normalizeTranscriptCueWindows;
    const longGap = w([{ startMs: 0, endMs: 2000, text: 'a' }, { startMs: 30000, endMs: 32000, text: 'b' }]);
    assert.equal(longGap[0].endMs, 2700);
    const shortGap = w([{ startMs: 0, endMs: 2000, text: 'a' }, { startMs: 2500, endMs: 4000, text: 'b' }]);
    assert.equal(shortGap[0].endMs, 2400);
    return { longGapEndMs: longGap[0].endMs, shortGapEndMs: shortGap[0].endMs };
  });
  await test('styled_track_deduplicates_outlines_and_preserves_short_frames', async () => {
    const e = content({ transcript: true });
    const events = [0, 0, 67, 67, 1500].map(tStartMs => ({
      tStartMs, dDurationMs: 67, wpWinPosId: 1, segs: [{ utf8: '\u200b Title \u200b' }]
    }));
    const data = { events, wpWinPositions: [{}, { apPoint: 7, ahHorPos: 50, avVerPos: 62 }] };
    e.mock.track = { baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=en', languageCode: 'en' };
    e.context.fetch = async () => ({ ok: true, json: async () => data });
    await e.api.ensureTranscriptForCurrentVideo('');
    assert.equal(e.api.state.styledTrack, true);
    assert.deepEqual(Array.from(e.api.state.transcriptCues, c => [c.text, c.startMs, c.endMs]),
      [['Title', 0, 134], ['Title', 1500, 1567]]);
    assert.equal(e.api.hasStyledWindows({ events: [{ wpWinPosId: 1 }], wpWinPositions: [{}, { apPoint: 7, ahHorPos: 50, avVerPos: 100 }] }), false);
  });
  await test('voice_uses_cc_sentence_boundaries_for_prepared_phrases', async () => {
    const { joinVoice } = content({voice:true}).voice;
    const start = { start:1,end:3,msg:{original:'We can',translation:'我們可以'} };
    const end = { start:3.1,end:5,msg:{original:'go now.',translation:'走了。'} };
    assert.equal(joinVoice(start,end).original,'We can go now.');
    assert.equal(joinVoice(start,end).translation,'我們可以走了。');
    start.msg.original='We can.';
    assert.equal(joinVoice(start,end),null);
  });
  await test('styled_default_position_ink_and_short_dissolve_frames', async () => {
    const e = content();
    const pens = [{ etEdgeType: 3 }, { foForeAlpha: 0 }, { fcForeColor: 123, bcBackColor: 123, boBackAlpha: 254 }];
    const events = [
      { dDurationMs: 2000, segs: [{ utf8: 'Days wasted', pPenId: 0 }] },
      { dDurationMs: 33, segs: [{ utf8: 'Days ', pPenId: 1 }, { utf8: 'w\u00a0\u00a0ed', pPenId: 0 }] },
      { segs: [{ utf8: 'XXXXXXX', pPenId: 2 }] }
    ];
    assert.equal(e.api.hasStyledWindows({ pens, events }), true);
    assert.deepEqual(Array.from(e.api.styledTimeline(events, pens), c => c.text), ['Days wasted']);
  });
  await test('styled_same_text_repaints_background_glow_and_stroke', async () => {
    const e = content();
    const node = { style: {} };
    const style = { color: 'rgb(0, 0, 0)', backgroundColor: 'rgb(255, 255, 255)' };
    const draw = () => e.api.paintStyledText(node, '有多少', { palette: [e.api.styledInk(style, {})] }, 1.5);
    draw();
    assert.equal(node.style.backgroundColor, style.backgroundColor);
    style.backgroundColor = 'transparent';
    style.textShadow = 'rgb(1, 100, 255) 0px 0px 2px, red -2px 1px 0px';
    style.webkitTextStroke = '2px blue';
    draw();
    assert.equal(node.style.textShadow, 'rgb(1, 100, 255) 0px 0px 3px, red -3px 1.5px 0px');
    assert.equal(node.style.webkitTextStroke, '3px blue');
    assert.equal(node.style.backgroundColor, 'transparent');
    delete style.textShadow;
    delete style.webkitTextStroke;
    draw();
    assert.equal(node.style.textShadow, 'none');
    assert.match(node.style.backgroundColor, /255,255,255/);
  });
  await test('styled_offset_layers_and_backdrop_follow_visible_text', async () => {
    const e = content();
    e.context.getComputedStyle = pen => pen.style;
    const win = (textContent, left, color, backgroundColor) => {
      const line = { textContent, style: { color, backgroundColor, fontSize: '20px' }, querySelectorAll: () => [],
        getBoundingClientRect: () => ({ left, right: left + 120, top: 10, bottom: 30, width: 120, height: 20 }) };
      return { style: {}, querySelectorAll: () => [line] };
    };
    const boxes = e.api.readStyledBlocks({ querySelectorAll: () => [
      win('XXXXXXX', 20, 'cyan', 'cyan'), win('Lyrics', 18, 'red'), win('Lyrics', 20, 'blue')
    ] });
    assert.equal(boxes.length, 1);
    assert.equal(boxes[0].backing, 'cyan');
    assert.equal(boxes[0].echoes[0], 'red -2px 0px');
  });
  await test('watch_url_updates_preserve_selection_until_video_changes', async () => {
    const e = content();
    e.context.location.href += '&t=40';
    assert.equal(e.api.videoRouteChanged(), false);
    e.context.location.href = 'https://www.youtube.com/watch?v=video-b';
    assert.equal(e.api.videoRouteChanged(), true);
    assert.equal(e.api.videoRouteChanged(), false);
  });
  await test('styled_caption_windows_keep_separate_blocks_and_collapse_shadow_layers', async () => {
    const e = content();
    e.context.getComputedStyle = () => ({ fontSize: '20px', color: 'rgba(255, 255, 255, 0.4)' });
    const line = (textContent, y) => ({ textContent, querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 40, right: 200, top: y, bottom: y + 20, width: 160, height: 20 }) });
    const lines = [line('Label', 10), line('', 30), line('', 50), line('Two', 70), line('lines', 90)];
    const win = { style: { textAlign: 'left' }, querySelectorAll: () => lines };
    const blocks = e.api.readStyledBlocks({ querySelectorAll: () => [win, win] });
    const cues = e.api.styledTimeline([{ segs: [{ utf8: 'Label\n\n\nTwo\nlines' }] }]);
    assert.deepEqual(Array.from(blocks, b => b.text), ['Label', 'Two lines']);
    assert.deepEqual(Array.from(cues, c => c.text), ['Label', 'Two lines']);
    assert.equal(blocks[0].alpha, 0.4);
    assert.equal(blocks[1].bottom, 110);
  });
  await test('styled_label_and_dialogue_use_independent_lines_and_cache_keys', async () => {
    const e = content();
    const cues = e.api.styledTimeline([{ tStartMs: 1000, dDurationMs: 2500,
      segs: [{ utf8: '❤️<-SOUL!\n\n\n* See that heart?\nThat is your SOUL.' }] }]);
    Object.assign(e.api.state, { styledTrack: true, transcriptCues: cues });
    const requests = Array.from(e.api.getUpcomingCueTexts(), cue => cue.text);
    assert.deepEqual(requests, ['soul!', 'See that heart?', 'That is your soul.']);
    const lookup = text => ['靈魂！', '看到那顆心了嗎？', '那就是你的靈魂。'][requests.indexOf(text)];
    const show = (index, n, native = true) => e.api.styledOutput(cues[index].lines, n, false, native, lookup).text;
    const late = e.api.styledOutput(cues[1].lines, 100, false, true, key => key === requests[2] ? '第二行' : '');
    assert.equal(late.text, '');
    assert.equal(show(0, 100), '靈魂！');
    assert.equal(show(0, 100, false), '❤️<-靈魂！');
    assert.equal(show(1, 1), '');
    assert.equal(show(1, 14), '* 看到那顆心了嗎？');
    assert.equal(show(1, 100), '* 看到那顆心了嗎？\n那就是你的靈魂。');
    assert.equal(show(1, 14), '* 看到那顆心了嗎？');
  });
  await test('styled_lyrics_translate_complete_phrases_and_keep_timing', async () => {
    const e = content(), s = e.api.state;
    s.transcriptTrackLang = 'en';
    s.styledTrack = true;
    const event = (utf8, tStartMs, dDurationMs = 400) => ({ segs: [{ utf8 }], tStartMs, dDurationMs });
    s.transcriptCues = e.api.styledTimeline([
      event('YOUR CRIES', 1000), event('FELL ON', 1400), event('DEAF EARS', 1800),
      event('A FUTURE', 3000), event('A FUTURE TENS OF', 3400), event('A FUTURE TENS OF BILLIONS OF', 3800, 1500),
      event('LIGHT-YEARS', 4200), event('LIGHT-YEARS AWAY', 4600, 700),
      event('ABYSS\nIN THE\nWORLD!', 6000), event('USB', 7000)
    ]);
    const keys = Array.from(e.api.getUpcomingCueTexts(), cue => cue.text);
    assert.deepEqual(keys, ['your cries fell on deaf ears', 'a future tens of billions of light-years away', 'abyss in the world!', 'USB']);
    const show = i => {
      const cue = s.transcriptCues[i];
      return e.api.styledOutput(e.api.styledTranslationLines(cue), cue.lyricProgress, false, true,
        () => '數百億光年以外的未來').text;
    };
    assert.equal(show(7), '數百億光年以外的未來');
    assert.ok(show(3).length > 0 && show(3).length < show(7).length);
    s.settings.targetLang = 'en';
    const original = e.api.styledTranslationLines(s.transcriptCues[8]);
    assert.equal(e.api.styledOutput(original, 100, true, false, () => assert.fail()).text, 'ABYSS\nIN THE\nWORLD!');
  });
  await test('styled_color_follows_short_flashes_without_splitting_graphemes', async () => {
    const e = content();
    const colors = Array(14).fill('white');
    const paint = () => Array.from(e.api.styledColorRuns('我愛🌟家人', colors));
    assert.equal(paint().length, 0);
    colors[13] = 'gold';
    assert.equal(paint().at(-1).color, 'gold');
    colors[13] = 'white';
    colors[0] = 'gold';
    assert.equal(paint()[0].color, 'gold');
    assert.equal(paint().map(r => r.text).join(''), '我愛🌟家人');
    const runs = e.api.styledColorRuns('❤️你好', ['pink', 'white', 'white']);
    assert.equal(runs[0].text, '❤️');
  });
  await test('styled_wrapped_sentence_translates_once_before_chinese_layout', async () => {
    const e = content();
    const input = 'Legends say that those\nwho climb the mountain\nnever return.';
    const [cue] = e.api.styledTimeline([{ tStartMs: 1000, dDurationMs: 4000, segs: [{ utf8: input }] }]);
    Object.assign(e.api.state, { styledTrack: true, transcriptCues: [cue] });
    const sentence = input.replaceAll('\n', ' ');
    assert.deepEqual(Array.from(e.api.getUpcomingCueTexts(), c => c.text), [sentence]);
    const show = (visible, result = '傳說登此山者有去無回。') => e.api.styledOutput(cue.lines, visible, false, true,
      key => { assert.equal(key, sentence); return result; });
    assert.equal(show(100).text, '傳說登此山者\n有去無回。');
    assert.equal(show(3).text.includes('有去無回'), false);
    assert.equal(show(100, '有去無回。').text, '有去無回。');
    assert.equal(show(100, '傳說那些爬上山的人永遠不會回來。').text, '傳說那些爬上山的人\n永遠不會回來。');
    e.api.state.settings.targetLang = 'en';
    assert.equal(e.api.styledOutput(cue.lines, 100, true, false, () => assert.fail()).text, input);
  });
  await test('styled_chinese_clause_order_and_speaker_boundaries', async () => {
    const e = content();
    const parse = utf8 => e.api.styledTimeline([{ segs: [{ utf8 }] }])[0].lines;
    const lines = parse('* It grows stronger\nif you gain a lot of LV!');
    assert.equal(lines.length, 1);
    assert.equal(lines[0].text, 'It grows stronger if you gain a lot of LV!');
    const show = n => e.api.styledOutput(lines, n, false, true, () => '如果您獲得大量 LV，它就會變得更強！').text;
    assert.equal(show(100), '* 如果您獲得大量 LV，\n它就會變得更強！');
    assert.equal(show(16), '* 如果您獲得大量 LV，');
    for (const text of ['* First speaker\n* second speaker', 'Original work\n\nToby Fox',
        'Audio\n@artist', 'What is LV?\nLove!', 'Disclaimer\nThis is a sample.']) {
      assert.equal(parse(text).length, 2, text);
    }
  });
  await test('styled_hidden_pens_hold_back_words_until_visible', async () => {
    const e = content();
    e.context.getComputedStyle = () => ({ fontSize: '20px', color: 'rgb(255, 255, 255)' });
    const pens = [
      { textContent: '* In ', style: {} },
      { textContent: 'this ', style: { visibility: 'hidden' } },
      { textContent: 'world', style: { color: 'rgba(0, 0, 0, 0)' } }
    ];
    const line = { textContent: '* In this world', querySelectorAll: () => pens,
      getBoundingClientRect: () => ({ left: 0, right: 180, top: 40, bottom: 60, width: 180, height: 20 }) };
    const player = { querySelectorAll: () => [{ style: {}, querySelectorAll: () => [line] }] };
    const [cue] = e.api.styledTimeline([{ segs: [{ utf8: line.textContent }] }]);
    const read = () => e.api.styledOutput(cue.lines, e.api.readStyledBlocks(player)[0].visible,
      false, true, () => '在這個世界').text;
    const first = read();
    assert.ok(first.startsWith('* 在') && !first.includes('世界'));
    pens[1].style.visibility = '';
    assert.ok(read().length >= first.length && !read().includes('世界'));
    pens[2].style.color = 'rgb(255, 255, 255)';
    assert.equal(read(), '* 在這個世界');
    pens[1].style.visibility = 'hidden';
    pens[2].style.opacity = '0';
    assert.equal(read(), first);
  });
  await test('styled_placement_avoids_edges_controls_and_adjacent_captions', async () => {
    const place = content().api.styledPlacement;
    for (const width of [320, 768, 1440]) {
      const bounds = { left: 6, top: 5, right: width - 6, bottom: width * 0.5 };
      for (const align of ['left', 'center', 'right']) {
        const left = align === 'left' ? 6 : align === 'right' ? width - 96 : width / 2 - 45;
        for (const top of [6, width / 4, bounds.bottom - 24]) {
          const box = { left, top, right: left + 90, bottom: top + 22, align };
          const pos = place(box, 150, 28, bounds, [box], false);
          assert.ok(pos.left >= 6 && pos.right <= bounds.right && pos.top >= 5 && pos.bottom <= bounds.bottom);
          assert.ok(pos.top >= box.bottom || pos.bottom <= box.top || pos.right <= box.left || pos.left >= box.right);
        }
      }
    }
    const box = { left: 200, right: 300, top: 100, bottom: 130, align: 'center' };
    const pos = place(box, 100, 20, { left: 0, top: 0, right: 500, bottom: 300 },
      [box, { ...box, top: 130, bottom: 170 }], false);
    assert.equal(pos.bottom, 96);
  });
  await test('voice_chinese_script_is_independent_of_cc_track', async () => {
    const e = content({voice:true});
    vm.runInContext(fs.readFileSync(path.join(repo, 'vendor/opencc/full.js'), 'utf8'), e.context);
    e.api.state.settings.targetLang = 'zh-TW';
    assert.equal(e.voice.convertSingle('后来在里面游玩，皇后走了一公里'), '後來在裡面遊玩，皇后走了一公里');
    e.api.state.settings.targetLang = 'zh-CN';
    assert.equal(e.voice.convertSingle('後來在裡面遊玩'), '后来在里面游玩');
    e.api.state.settings.targetLang = 'en';
    assert.equal(e.voice.convertSingle('中文'), null);
  });
  await test('manual_chinese_track_preserves_cues_and_skips_all_providers', async () => {
    const e = content({ transcript: true, prefetch: true });
    vm.runInContext(fs.readFileSync(path.join(repo, 'vendor/opencc/full.js'), 'utf8'), e.context);
    const s = e.api.state;
    s.transcriptCues = [];
    e.mock.track = { baseUrl: 'https://www.youtube.com/api/timedtext?v=video-a&lang=zh', languageCode: 'zh' };
    const lines = ['我每次把這一座島稍微弄綠之後', '我上面那一條進度條', '就会慢慢的增加。'];
    e.context.fetch = async () => ({ ok: true, json: async () => ({ events: lines.map((utf8, i) => ({
      tStartMs: 27000 + i * 1200, dDurationMs: 1200, segs: [{ utf8 }]
    })) }) });
    await e.api.ensureTranscriptForCurrentVideo('');
    assert.deepEqual(Array.from(s.transcriptCues, c => c.text), lines);
    for (const [i, expected] of [lines[0], lines[1], '就會慢慢的增加。'].entries()) {
      e.mock.currentMs = 27500 + i * 1200;
      e.api.handleCaptionChange();
      await e.clock.advance(500);
      e.api.handleCaptionChange();
      assert.equal(e.mock.overlays.at(-1).original, expected);
      assert.equal(e.mock.overlays.at(-1).translation, '');
    }
    s.settings.showOriginal = false;
    s.transcriptTrackLang = 'zh-Hans';
    await e.api.translateCaption('这座岛的进度条', 1);
    assert.equal(e.mock.overlays.at(-1).translation, '這座島的進度條');
    s.settings.targetLang = 'zh-CN';
    s.transcriptTrackLang = 'zh-TW';
    await e.api.translateCaption('這座島的進度條', 2);
    assert.equal(e.mock.overlays.at(-1).translation, '这座岛的进度条');
    assert.equal(e.mock.sends, 0);
    return { cues: lines.length, requests: e.mock.sends };
  });
  await test('same_language_native_fallback_tracks_each_visible_line', async () => {
    const e = content();
    e.api.state.transcriptCues = [];
    e.api.state.pageSelectedTrack = { languageCode: 'zh-TW' };
    for (const text of ['非常的簡單', '就是']) {
      e.mock.visibleText = text;
      e.api.handleCaptionChange();
      assert.equal(e.mock.overlays.at(-1).original, text);
    }
    assert.equal(e.mock.sends, 0);
  });
  await test('manual_unpunctuated_cues_stay_separate_for_translation', async () => {
    const e = content();
    const cues = ['那先來解釋一下我綠化的方式呢', '非常的簡單', '就是', '把地上的東西呢']
      .map((text, i) => ({ text, startMs: i * 1000, endMs: (i + 1) * 1000 }));
    assert.deepEqual(Array.from(e.api.mergeManualCues(cues)), cues);
    return { cues: cues.length };
  });
  await test('same_language_track_shows_original_without_request', async () => {
    const e = content();
    e.api.state.settings = { ...e.api.state.settings, targetLang: 'en' };
    e.api.state.transcriptTrackLang = 'en';
    e.api.handleCaptionChange(); await pump(); await e.clock.advance(1000);
    assert.equal(e.mock.sends, 0);
    assert.equal(e.mock.overlays.at(-1).original, 'Hello there.'); assert.equal(e.mock.overlays.at(-1).translation, '');
    return { translationRequests: 0 };
  });
  runFinished = true;
  console.log(JSON.stringify({ repo, checkedVersion: JSON.parse(fs.readFileSync(path.join(repo, 'manifest.json'),'utf8')).version,
    mode: 'isolated VM, synthetic inputs, fake clock, no real network or credentials',
    total: results.length, passed: results.filter(x => x.passed).length, results }, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
