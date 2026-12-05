const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const config = {
  server: 'https://public.nvcomment.nicovideo.jp',
  params: { targets: [{ id: '123', fork: 'main' }], language: 'zh-tw' },
  threadKey: 'test-only'
};
const liveUrl = 'https://www.nicovideo.jp/watch/sm9205429';
const fixtureComments = [
  { body: 'かわいい', vposMs: 241000, commands: ['ue', 'red'], userId: 'discarded' },
  { body: 'ありがとう', vposMs: 14500, commands: ['shita'] },
  { body: '非表示', vposMs: 240000, commands: ['invisible'] }
];

async function backgroundTest() {
  let listener;
  let request;
  const sandbox = vm.createContext({
    URL, AbortSignal, setTimeout, clearTimeout, console,
    browser: {
      runtime: {
        onMessage: { addListener: (callback) => { listener = callback; } },
        onInstalled: { addListener() {} }
      },
      storage: { local: { get: async (defaults) => defaults }, onChanged: { addListener() {} } }
    },
    fetch: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ data: { threads: [{ fork: 'main', comments: fixtureComments }] } }) };
    }
  });
  vm.runInContext(read('background.js'), sandbox);
  const send = (config, url) => new Promise((resolve) => {
    assert.equal(listener({ type: 'YTBBI_NICONICO_COMMENTS', config }, { url }, resolve), true);
  });
  assert.equal((await send(config, 'https://www.youtube.com/watch?v=test')).ok, false);
  assert.equal((await send(config, 'https://www.twitch.tv/test')).ok, false);
  assert.equal((await send({ ...config, server: 'https://example.com' }, liveUrl)).ok, false);
  assert.equal((await send({ ...config, server: 'invalid' }, liveUrl)).error, 'INVALID_NICONICO_COMMENT_REQUEST');
  assert.equal(request, undefined);
  const result = await send(config, liveUrl);
  assert.equal(result.ok, true);
  assert.equal(result.threads[0].comments[0].userId, undefined);
  assert.equal(request.url.href, 'https://public.nvcomment.nicovideo.jp/v1/threads?pc=1');
  assert.equal(request.options.credentials, 'omit');
  assert.equal(JSON.parse(request.options.body).params.language, 'ja-jp');
}

async function playerTest() {
  let tick;
  let onChange;
  let onMessage;
  let toggleLabel = 'コメントを非表示にする';
  let rejectTranslation = true;
  let heldText;
  let releaseHeld;
  const requests = [];
  const drawn = [];
  let rasterized = 0;
  let scheduled;
  const positions = new Map();
  const classes = new Set();
  const player = { currentTime: 242, playbackRate: 1, readyState: 4, isConnected: true, paused: true };
  const canvas = {
    parentElement: { querySelector: () => player }, isConnected: true,
    classList: {
      add: (name) => classes.add(name), remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name)
    },
    offsetWidth: 640, offsetHeight: 360, offsetLeft: 0, offsetTop: 0, after() {}
  };
  const overlay = {
    hidden: true, isConnected: true, style: {}, setAttribute() {},
    getContext: () => ({
      setTransform() {}, clearRect: () => { drawn.length = 0; },
      measureText: (text) => ({ width: text.length * 12 }),
      drawImage: (sprite, x) => {
        drawn.push(...sprite.lines);
        positions.set(sprite.lines[0].text, x);
      }
    })
  };
  const location = new URL(liveUrl);
  const window = {
    postMessage() {},
    addEventListener(event, callback) { if (event === 'message') onMessage = callback; }
  };
  let now = 100000;
  const sandbox = vm.createContext({
    URL, URLSearchParams, window, location, AbortController, devicePixelRatio: 1,
    Date: { now: () => now }, fetch: () => { throw new Error('Embedded metadata should be used'); },
    performance: { now: () => now },
    setInterval: (callback) => { tick = callback; },
    requestAnimationFrame: (callback) => { scheduled = callback; return 1; },
    cancelAnimationFrame: () => { scheduled = undefined; },
    getComputedStyle: (element) => ({ visibility: 'visible', opacity: element === canvas && classes.size ? '0' : '1' }),
    browser: {
      storage: {
        local: { get: async () => ({ niconicoEnabled: true }) },
        onChanged: { addListener: (callback) => { onChange = callback; } }
      },
      runtime: { sendMessage: async (message) => {
        requests.push(message);
        if (message.type === 'YTBBI_NICONICO_COMMENTS') {
          return { ok: true, threads: [{ fork: 'main', comments: fixtureComments }] };
        }
        if (message.type === 'YTBBI_CANCEL_PREFETCH') return { ok: true };
        if (heldText && message.texts.includes(heldText)) {
          return new Promise((resolve) => { releaseHeld = resolve; });
        }
        if (rejectTranslation) throw new Error('Provider offline');
        const translated = { 'zh-TW': '好可愛', en: 'Cute' };
        return {
          results: Array.from(message.texts, (text) => ({
            text, translatedText: text === 'ありがとう' ? 'Thank you' : translated[message.targetLang]
          }))
        };
      } }
    },
    document: {
      querySelector: (selector) => {
        if (selector.startsWith('.CommentRenderer')) return canvas;
        if (selector.startsWith('button')) return { isConnected: true, getAttribute: () => toggleLabel };
        if (selector.startsWith('meta')) return {
          getAttribute: () => JSON.stringify({ data: { response: { video: { id: 'sm9205429' }, comment: { nvComment: config } } } })
        };
        return null;
      },
      createElement: () => {
        if (overlay.isCreated) {
          const sprite = { lines: [] };
          const pen = {
            scale() {}, strokeText() {}, fillText(text) {
              rasterized++;
              sprite.lines.push({ text, size: Number.parseInt(this.font.split(' ')[1], 10) });
            }
          };
          sprite.getContext = () => pen;
          return sprite;
        }
        overlay.isCreated = true;
        return overlay;
      }
    }
  });
  vm.runInContext(read('niconico-content.js'), sandbox);
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  await flush();
  onMessage({
    source: window, origin: location.origin,
    data: {
      source: 'YTBBI_NICONICO_PAGE', type: 'comments', id: 'sm9205429', language: 'ja-jp',
      threads: [{ fork: 'main', comments: fixtureComments }]
    }
  });
  tick();
  await flush();
  assert.equal(overlay.hidden, true, 'Keep native comments during translation failure');
  assert.equal(requests[0].sourceLang, 'ja');
  assert.equal(requests[0].type, 'YTBBI_PREFETCH_TRANSLATIONS');
  assert.equal(requests[0].contextId, 'niconico|sm9205429|0');
  assert.deepEqual(Array.from(requests[0].texts), ['かわいい']);
  rejectTranslation = false;
  now += 9000;
  tick();
  await flush();
  tick();
  assert.deepEqual(drawn.map(({ text }) => text), ['好可愛', 'かわいい']);
  assert.ok(drawn[0].size > drawn[1].size);
  const initialPaints = rasterized;
  player.currentTime += 0.1;
  tick();
  assert.equal(rasterized, initialPaints, 'Reuse sprites across frames');
  assert.equal(classes.size, 1);

  onChange({ targetLang: { newValue: 'en' }, showOriginal: { newValue: false } }, 'local');
  await flush();
  tick();
  assert.deepEqual(drawn.map(({ text }) => text), ['Cute']);

  onMessage({
    source: window, origin: location.origin,
    data: {
      source: 'YTBBI_NICONICO_PAGE', type: 'comments', id: 'sm9205429', language: 'zh-tw',
      threads: [{ fork: 'main', comments: [
        fixtureComments[0], { body: '中文區彈幕', vposMs: 241200, commands: [] }
      ] }]
    }
  });
  assert.deepEqual(drawn.map(({ text }) => text), ['Cute', '中文區彈幕']);
  player.paused = false;
  tick();
  const firstX = positions.get('中文區彈幕');
  scheduled(now + 16.7);
  const secondX = positions.get('中文區彈幕');
  scheduled(now + 33.4);
  const thirdX = positions.get('中文區彈幕');
  assert.ok(firstX > secondX && secondX > thirdX, 'Advance scroll even when the media timestamp repeats');
  assert.ok(firstX - thirdX < 6, 'Use the reading pace instead of jumping');
  assert.ok(positions.get('Cute') < firstX, 'Keep fixed comments at their original placement');
  player.paused = true;
  scheduled(now + 50.1);
  onChange({ niconicoJapaneseEnabled: { newValue: false } }, 'local');
  assert.deepEqual(drawn.map(({ text }) => text), ['かわいい', '中文區彈幕'],
    'Preserve a shared comment only as it appeared in the selected feed');
  onChange({ niconicoChineseEnabled: { newValue: false } }, 'local');
  assert.equal(overlay.hidden, true);
  assert.equal(classes.size, 1, 'Keep native comments hidden when both sources are off');
  onChange({ niconicoJapaneseEnabled: { newValue: true } }, 'local');
  assert.deepEqual(drawn.map(({ text }) => text), ['Cute']);
  onChange({ niconicoChineseEnabled: { newValue: true } }, 'local');

  player.currentTime = 15;
  tick();
  await flush();
  tick();
  assert.deepEqual(drawn.map(({ text }) => text), ['Thank you']);

  toggleLabel = 'コメントを表示する';
  tick();
  assert.equal(overlay.hidden, true);
  assert.equal(classes.size, 0);
  toggleLabel = 'コメントを非表示にする';
  tick();
  assert.equal(overlay.hidden, false);

  player.currentTime = 324;
  onChange({ targetLang: { newValue: 'zh-TW' }, showOriginal: { newValue: true } }, 'local');
  const requestsBeforeSlang = requests.length;
  const publishSlangFixture = (texts, language = 'ja-jp') => onMessage({
    source: window, origin: location.origin,
    data: {
      source: 'YTBBI_NICONICO_PAGE', type: 'comments', id: 'sm9205429', language,
      threads: [{ fork: 'main', comments: texts.map((body) => ({ body, vposMs: 323000, commands: [] })) }]
    }
  });
  for (const [original, translated] of [
    ['うぽつです！🐳', '感謝上傳！🐳'],
    ['うｐ乙ｗｗ!🐳', '感謝上傳ｗｗ！🐳'],
    ['up主', '投稿者'],
    ['888888', '拍手'],
    ['８８８８👏', '拍手👏'],
    ['www', '哈哈哈'],
    ['ｗｗｗ', '哈哈哈'],
    ['草', '哈哈哈'],
    ['乙です！', '辛苦了！'],
    ['おつ', '辛苦了'],
    ['ここすき！', '好喜歡這段！'],
    ['初見です', '第一次看'],
    ['わこつ', '感謝開台'],
    ['神調教', '歌聲調得太強了'],
    ['鳥肌立った', '雞皮疙瘩都起來了'],
    ['GJ!', '做得好！'],
    ['おめ', '恭喜'],
    ['たすかる', '幫大忙了']
  ]) {
    publishSlangFixture([original]);
    assert.deepEqual(drawn.map(({ text }) => text), [translated, original]);
  }
  onChange({ targetLang: { newValue: 'zh-CN' } }, 'local');
  publishSlangFixture(['ここ好き']);
  assert.deepEqual(drawn.map(({ text }) => text), ['好喜欢这段', 'ここ好き']);
  publishSlangFixture(['草'], 'zh-tw');
  assert.ok(drawn.some(({ text }) => text === '草'), 'Keep Traditional Chinese-region originals');
  assert.equal(requests.length, requestsBeforeSlang, 'Niconico slang overrides providers before any remote request');

  onChange({ targetLang: { newValue: 'zh-TW' } }, 'local');
  publishSlangFixture(['草が生えている', '自演乙', '1乙', '1888', 'https://www.example.com']);
  await flush();
  assert.deepEqual(Array.from(requests.at(-1).texts), ['草が生えている', '自演乙', '1乙'],
    'Ordinary Japanese uses the provider, while other numbers and URLs stay unchanged');
  onChange({ targetLang: { newValue: 'en' } }, 'local');
  publishSlangFixture(['ここすき']);
  await flush();
  tick();
  await flush();
  assert.deepEqual(Array.from(requests.at(-1).texts), ['ここすき'], 'Other target languages can still use the provider');

  onChange({ youtubeEnabled: { newValue: false }, twitchEnabled: { newValue: false } }, 'local');
  assert.equal(overlay.hidden, false, 'Other platforms do not disable Niconico');
  heldText = '原文は処理中です';
  publishSlangFixture([heldText]);
  await flush();
  assert.equal(typeof releaseHeld, 'function');
  const stale = releaseHeld;
  heldText = undefined;
  onChange({ targetLang: { newValue: 'zh-TW' } }, 'local');
  publishSlangFixture(['別のコメント']);
  await flush();
  tick();
  await flush();
  assert.ok(requests.some((request) => request.targetLang === 'zh-TW' && request.texts?.includes('別のコメント')),
    'A pending translation must not prevent requests after target language changes');

  // The old request can still resolve after navigation, but must not change the new player's overlay.
  heldText = '古い動画の処理';
  publishSlangFixture([heldText]);
  await flush();
  assert.notEqual(releaseHeld, stale);
  const oldVideo = releaseHeld;
  location.pathname = '/watch/sm12345';
  tick();
  onMessage({
    source: window, origin: location.origin,
    data: { source: 'YTBBI_NICONICO_PAGE', type: 'comments', id: 'sm12345', language: 'ja-jp',
      threads: [{ fork: 'main', comments: [{ body: '新しい動画です', vposMs: 323000, commands: [] }] }] }
  });
  await flush();
  tick();
  assert.ok(requests.some((request) => request.texts?.includes('新しい動画です')),
    'A pending translation from the old video must not delay the new video');
  stale({ results: [{ text: '原文は処理中です', translatedText: '舊目標語言' }] });
  oldVideo({ results: [{ text: '古い動画の処理', translatedText: '舊影片' }] });
  await flush();
  tick();
  assert.ok(drawn.every(({ text }) => !['舊目標語言', '舊影片'].includes(text)));
  assert.ok(requests.some((request) => request.type === 'YTBBI_CANCEL_PREFETCH'));

  onChange({ niconicoEnabled: { newValue: false } }, 'local');
  assert.equal(overlay.hidden, true);
  assert.equal(classes.size, 0);
}

async function bridgeTest(retry = false) {
  const location = new URL(liveUrl);
  const sent = [];
  const timers = new Map();
  let now = 100000;
  let timerId = 0;
  let otherFeedRequests = 0;
  let listener;
  const languages = [];
  const response = {
    ok: true, clone: () => ({ json: async () => ({ data: { threads: [{ fork: 'main', comments: fixtureComments }] } }) })
  };
  const request = Promise.resolve(response);
  const window = {
    fetch: (url, options) => {
      const requestBody = JSON.parse(options.body);
      if (String(url).startsWith('https://nvapi.nicovideo.jp/')) {
        assert.equal(requestBody.asGuest, true);
        assert.equal(options.credentials, 'omit');
        const language = options.headers['X-Niconico-Language'];
        assert.equal(language, 'zh-tw');
        assert.equal(options.headers['X-Request-With'], location.origin);
        otherFeedRequests++;
        if (retry && otherFeedRequests === 1) return Promise.resolve({ ok: false, status: 503 });
        return Promise.resolve({
          ok: true, json: async () => ({ data: { comment: { nvComment: {
            ...config, params: { ...config.params, language }, threadKey: 'alternate-locale-only'
          } } } })
        });
      }
      languages.push(requestBody.params.language);
      if (requestBody.params.language === 'zh-tw') {
        assert.equal(requestBody.threadKey, 'alternate-locale-only');
        assert.equal(options.headers['X-Niconico-Language'], 'zh-tw');
        assert.equal(new URL(url).search, '');
      }
      return request;
    },
    postMessage: (message) => sent.push(message),
    addEventListener: (_event, callback) => { listener = callback; }
  };
  vm.runInNewContext(read('niconico-page-bridge.js'), {
    URL, location, window, AbortSignal, crypto: { randomUUID: () => 'abcdefghij-123' },
    Date: { now: () => now },
    setTimeout: (callback, delay) => { const id = ++timerId; timers.set(id, { callback, at: now + delay }); return id; },
    clearTimeout: (id) => timers.delete(id)
  });
  const endpoint = 'https://public.nvcomment.nicovideo.jp/v1/threads?pc=1';
  assert.equal(window.fetch(endpoint, { body: JSON.stringify({ ...config, params: { ...config.params, language: 'ja-jp' } }) }), request);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 0);
  const selectFeeds = (languages) => listener({
    source: window, origin: location.origin,
    data: { source: 'YTBBI_NICONICO_PAGE', type: 'request-comments', id: 'sm9205429', languages }
  });
  selectFeeds(['ja-jp']);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1);
  assert.deepEqual(languages, ['ja-jp'], 'Do not request a disabled feed');
  selectFeeds(['zh-tw']);
  await new Promise((resolve) => setImmediate(resolve));
  if (retry) {
    assert.equal(otherFeedRequests, 1);
    assert.equal(sent.length, 1);
    assert.equal(timers.size, 1, 'A transient feed failure must schedule a retry without user action');
    selectFeeds([]);
    assert.equal(timers.size, 0, 'Stop retrying if the user disables the feed');
    selectFeeds(['zh-tw']);
    await new Promise((resolve) => setImmediate(resolve));
    const [id, { callback, at }] = timers.entries().next().value;
    assert.equal(at - now, 30000);
    now = at;
    timers.delete(id);
    callback();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(otherFeedRequests, 2);
  }
  assert.equal(sent[0].threads[0].comments[0].userId, undefined);
  assert.equal(sent[0].id, 'sm9205429');
  assert.deepEqual(languages, ['ja-jp', 'zh-tw']);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].language, 'zh-tw');
}

Promise.all([backgroundTest(), playerTest(), bridgeTest(), bridgeTest(true)]).then(() => {
  console.log('PASS Niconico feeds, transient recovery, stale translation isolation, seeking and native toggle');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
