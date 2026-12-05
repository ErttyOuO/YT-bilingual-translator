(() => {
  'use strict';

  const extension = globalThis.browser || globalThis.chrome;
  const usePromises = Boolean(globalThis.browser);
  const defaults = {
    enabled: true, niconicoEnabled: false, targetLang: 'zh-TW',
    niconicoJapaneseEnabled: true, niconicoChineseEnabled: true,
    showOriginal: true, showTranslation: true, translationProvider: ''
  };
  const call = (object, method, argument) => {
    if (usePromises) return object[method](argument);
    return new Promise((resolve, reject) => {
      object[method](argument, (result) => {
        const error = extension.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve(result);
      });
    });
  };
  const send = (message) => call(extension.runtime, 'sendMessage', message);
  const pageSource = 'YTBBI_NICONICO_PAGE';
  const watchId = () => location.pathname.match(/^\/watch\/([a-z]{2}\d+|\d+)\/?$/i)?.[1];
  const nativeSelector = '.CommentRenderer > canvas:not(.ytbbi-nico-overlay), [data-name="comment"] > canvas:not(.ytbbi-nico-overlay)';
  const hiddenClass = 'ytbbi-nico-native-hidden';
  const colors = {
    white: '#fff', red: '#f44', pink: '#f9c', orange: '#fa0', yellow: '#ff0',
    green: '#0f0', cyan: '#0ff', blue: '#55f', purple: '#c4f', black: '#000'
  };
  const scrollDuration = 7;
  const extraReadingTime = 3;
  const maxScrollDuration = scrollDuration + extraReadingTime;
  const fixedDuration = 3;
  const slangLanguages = ['zh-tw', 'zh-cn'];
  // Match whole comments so ordinary words and longer, context-dependent remarks use the provider.
  const slangRules = [
    [/^(?:[うウ][ぽポ][っッつツ]|[うウ]p(?:乙|[おオ][つツ])|up乙)(?:です|でした|でーす)?([wｗ]+)?$/iu, '感謝上傳', '感谢上传'],
    [/^(?:[うウ]p|up)主$/iu, '投稿者'],
    [/^8{3,}$/u, '拍手'],
    [/^(?:w{2,}|草+|草生える)$/iu, '哈哈哈'],
    [/^(?:おつ|おっつ|乙)(?:です|でした|でーす|ですー)?$/u, '辛苦了'],
    [/^(?:ここ(?:すき|好き)|ココスキ)$/u, '好喜歡這段', '好喜欢这段'],
    [/^初見(?:です)?$/u, '第一次看'],
    [/^(?:わこつ|枠乙)(?:です|でした)?$/u, '感謝開台', '感谢开播'],
    [/^神調教$/u, '歌聲調得太強了', '歌声调得太强了'],
    [/^(?:鳥肌(?:が)?立った|鳥肌もん)$/u, '雞皮疙瘩都起來了', '鸡皮疙瘩都起来了'],
    [/^gj$/iu, '做得好'],
    [/^おめ(?:でとう(?:ございます)?)?$/u, '恭喜'],
    [/^(?:たすかる|助かる)$/u, '幫大忙了', '帮大忙了']
  ];
  let settings = { ...defaults };
  let session;
  let nativeCanvas;
  let video;
  let commentToggle;
  let overlay;
  let context;
  let frame = 0;
  let lastTime = NaN;
  let playbackClock;
  let lastWidth = 0;
  let lastHeight = 0;
  let geometry;
  let commentsEnabled = false;
  let refreshText = false;
  let nextComment = 0;
  let visible = [];
  let backoffUntil = 0;
  let loadAfter = 0;
  let loading = false;
  let batch;
  let prefetchGeneration = 0;
  const canTranslate = () => settings.showTranslation && settings.niconicoJapaneseEnabled
    && !/^ja(?:-|$)/i.test(settings.targetLang);
  const filtering = () => !settings.niconicoJapaneseEnabled || !settings.niconicoChineseEnabled;
  function matchSlang(text) {
    const body = text.match(/^[\s\S]*[\p{L}\p{N}]/u)?.[0];
    if (!body) return undefined;
    const normalized = body.normalize('NFKC');
    for (const [pattern, zhTW, zhCN = zhTW] of slangRules) {
      const match = normalized.match(pattern);
      if (!match) continue;
      const ending = (match[1] ? body.slice(-match[1].length) : '') + text.slice(body.length).replace(/^!/u, '！');
      return [zhTW + ending, zhCN + ending];
    }
    return undefined;
  }

  const localTranslation = (comment) => comment.slang?.[slangLanguages.indexOf(settings.targetLang.toLowerCase())];

  function requestFeeds(id) {
    const languages = [];
    if (settings.niconicoJapaneseEnabled) languages.push('ja-jp');
    if (settings.niconicoChineseEnabled) languages.push('zh-tw');
    window.postMessage({ source: pageSource, type: 'request-comments', id, languages }, location.origin);
  }

  function watchCommentData(data) {
    return (data?.data?.response ?? data?.data ?? data?.response ?? data)?.comment?.nvComment;
  }

  async function readCommentConfig(id, signal) {
    const responseMeta = document.querySelector('meta[name="server-response"]');
    const embedded = responseMeta?.getAttribute('content') || responseMeta?.getAttribute('data-response')
      || document.querySelector('#js-initial-watch-data')?.getAttribute('data-api-data');
    if (embedded) {
      try {
        const data = JSON.parse(embedded);
        const watch = data?.data?.response ?? data?.data ?? data?.response ?? data;
        // In-page navigation may leave the original document's embedded data in place.
        if (watch?.video?.id === id && watchCommentData(data)) return watchCommentData(data);
      } catch {
        // Fall back to the watch API if the embedded format changes.
      }
    }
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(10)), (byte) =>
      'abcdefghijklmnopqrstuvwxyz0123456789'[byte % 36]).join('');
    const query = new URLSearchParams({ actionTrackId: nonce + '_' + Date.now(), noSideEffect: 'true' });
    for (const endpoint of ['v3', 'v3_guest']) {
      const url = new URL('/api/watch/' + endpoint + '/' + id + '?' + query, location.origin);
      const response = await fetch(url, {
        credentials: 'include', redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        headers: { 'X-Frontend-Id': '6', 'X-Frontend-Version': '0' }
      });
      if (!response.ok) continue;
      const config = watchCommentData(await response.json());
      if (config) return config;
    }
    return null;
  }

  function parseComments(threads, language = 'ja-jp') {
    const comments = [];
    for (const thread of threads.slice(0, 12)) {
      if (!Array.isArray(thread?.comments)) continue;
      for (const raw of thread.comments.slice(0, 15000)) {
        if (!raw || typeof raw !== 'object') continue;
        const text = typeof raw.body === 'string' ? raw.body.trim() : '';
        if (!text || !Number.isFinite(raw.vposMs) || raw.vposMs < 0) continue;
        const commands = Array.isArray(raw.commands) ? raw.commands : [];
        if (commands.includes('invisible') || (thread.fork === 'owner' && text.startsWith('/'))) continue;
        const mode = commands.includes('ue') ? 'top' : commands.includes('shita') ? 'bottom' : 'scroll';
        const color = commands.find((command) => Object.hasOwn(colors, command) || /^#[\da-f]{6}$/i.test(command));
        comments.push({
          id: raw.id, language, text, time: raw.vposMs / 1000, mode, color: colors[color] || color || '#fff',
          slang: language === 'ja-jp' ? matchSlang(text) : undefined,
          key: language === 'ja-jp' && /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(text)
            ? text.replace(/\s+/gu, ' ') : ''
        });
      }
    }
    return comments.sort((a, b) => a.time - b.time);
  }

  function updateFeed(forSession, language, comments) {
    forSession.feeds.set(language, comments);
    rebuildTimeline(forSession);
  }

  function rebuildTimeline(forSession) {
    const japanese = settings.niconicoJapaneseEnabled ? forSession.feeds.get('ja-jp') || [] : [];
    const identity = ({ id, time, mode, text }) => id ? String(id) : JSON.stringify([time, mode, text]);
    const seen = new Set(japanese.map(identity));
    const chinese = settings.niconicoChineseEnabled
      ? (forSession.feeds.get('zh-tw') || []).filter((item) => !seen.has(identity(item))) : [];
    forSession.comments = [...japanese, ...chinese].sort((a, b) => a.time - b.time);
    forSession.hasSlang = japanese.some((item) => item.slang);
    lastTime = NaN;
  }

  async function loadComments(forSession) {
    loading = true;
    try {
      const config = await readCommentConfig(forSession.id, forSession.abort.signal);
      if (!config || session !== forSession || !settings.niconicoJapaneseEnabled) return;
      const result = await send({ type: 'YTBBI_NICONICO_COMMENTS', config });
      if (!result?.ok) throw new Error(result?.error || 'Niconico comments unavailable');
      if (!forSession.feeds.has('ja-jp')) updateFeed(forSession, 'ja-jp', parseComments(result.threads));
    } catch {
      // Leave the site's comments visible if the source is temporarily unavailable.
    } finally {
      if (session === forSession) {
        loading = false;
        loadAfter = Date.now() + 30000;
      }
    }
  }

  // Both seeking and look-ahead jump directly into the sorted comment timeline.
  function lowerBound(comments, time) {
    let low = 0;
    let high = comments.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (comments[middle].time < time) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  const getPrefetchContext = (id) => ['niconico', id, prefetchGeneration].join('|');

  function invalidatePrefetch() {
    prefetchGeneration++;
    backoffUntil = 0;
    if (!batch) return;
    batch = null;
    void send({ type: 'YTBBI_CANCEL_PREFETCH', contextId: getPrefetchContext(session.id) }).catch(() => {});
  }

  async function prefetch(time) {
    const current = session;
    if (!canTranslate() || batch || !Number.isFinite(time) || Date.now() < backoffUntil) return;
    const { comments, translations, retryAfter } = current;
    const now = Date.now();
    const targetLang = settings.targetLang;
    const far = time + 25 * Math.max(1, video.playbackRate);
    const texts = new Set();
    const batchSize = settings.translationProvider === 'qwen' ? 3 : 8;
    for (let index = lowerBound(comments, time - maxScrollDuration); index < comments.length; index++) {
      const comment = comments[index];
      const { time: start, key } = comment;
      if (start > far || texts.size === batchSize) break;
      if (key && !localTranslation(comment) && !translations.has(key) && (retryAfter.get(key) || 0) <= now) texts.add(key);
    }
    if (!texts.size) return;
    const request = send({
      type: 'YTBBI_PREFETCH_TRANSLATIONS', texts: [...texts], sourceLang: 'ja', targetLang,
      contextId: getPrefetchContext(current.id)
    });
    batch = request;
    try {
      const response = await request;
      if (batch !== request) return;
      for (const item of response?.results || []) {
        if (item.translatedText) translations.set(item.text, item.translatedText);
      }
      for (const text of texts) {
        if (!translations.has(text)) retryAfter.set(text, Date.now() + 12000);
        else retryAfter.delete(text);
      }
      if (response?.results?.length) refreshText = true;
      else backoffUntil = Date.now() + 6000;
    } catch {
      if (batch === request) backoffUntil = Date.now() + 8000;
    } finally {
      if (batch === request) batch = null;
    }
  }

  function clearOverlay(hideNative = false) {
    if (hideNative) nativeCanvas?.classList.add(hiddenClass);
    else nativeCanvas?.classList.remove(hiddenClass);
    if (overlay) overlay.hidden = true;
    lastTime = NaN;
    playbackClock = undefined;
    visible = [];
  }

  function locatePlayer() {
    const native = document.querySelector(nativeSelector);
    if (native === nativeCanvas && video?.isConnected && overlay?.isConnected) return;
    clearOverlay();
    overlay?.remove();
    nativeCanvas = native;
    geometry = undefined;
    video = null;
    commentToggle = null;
    if (!native?.parentElement) return;
    for (let parent = native.parentElement; parent && !video; parent = parent.parentElement) {
      video = parent.querySelector('video');
    }
    if (!video) return;
    overlay = document.createElement('canvas');
    overlay.className = 'ytbbi-nico-overlay';
    overlay.hidden = true;
    overlay.setAttribute('aria-hidden', 'true');
    native.after(overlay);
    context = overlay.getContext('2d');
  }

  function siteCommentsVisible() {
    if (!commentToggle?.isConnected) {
      commentToggle = document.querySelector('button[aria-label*="コメントを"][aria-label*="表示"]');
    }
    const label = commentToggle?.getAttribute('aria-label');
    const style = getComputedStyle(nativeCanvas);
    return !label?.startsWith('コメントを表示') && style.visibility === 'visible'
      && Number(getComputedStyle(nativeCanvas.parentElement).opacity) > 0
      && (nativeCanvas.classList.contains(hiddenClass) || Number(style.opacity) > 0);
  }

  function commentSprite(comment, width, fontSize, smallSize, ratio, translated) {
    const hasTranslation = translated && translated !== comment.text;
    const lines = hasTranslation
      ? [{ text: translated, size: fontSize }]
      : [{ text: comment.text, size: comment.language === 'zh-tw' ? fontSize : smallSize }];
    if (hasTranslation && settings.showOriginal) lines.push({ text: comment.text, size: smallSize });
    const pad = 4;
    const font = (size) => 'bold ' + size + 'px sans-serif';
    const textWidth = Math.min(width - 2 * pad, Math.ceil(Math.max(...lines.map(({ text, size }) => {
      context.font = font(size);
      return context.measureText(text).width;
    }))));
    const height = lines.reduce((sum, line) => sum + Math.ceil(line.size * 1.14), 2 * pad);
    const sprite = document.createElement('canvas');
    sprite.width = Math.ceil((textWidth + 2 * pad) * ratio);
    sprite.height = Math.ceil(height * ratio);
    const pen = sprite.getContext('2d');
    pen.scale(ratio, ratio);
    pen.lineJoin = 'round';
    pen.textBaseline = 'top';
    pen.fillStyle = comment.color;
    pen.strokeStyle = comment.color === '#000' ? '#fff' : '#111';
    let y = pad;
    for (const { text, size } of lines) {
      pen.font = font(size);
      pen.lineWidth = Math.max(2, size / 8);
      pen.strokeText(text, pad, y, textWidth);
      pen.fillText(text, pad, y, textWidth);
      y += Math.ceil(size * 1.14);
    }
    return { sprite, displayWidth: sprite.width / ratio, height: sprite.height / ratio };
  }

  function addComment(comment, shownAt, width, fontSize, smallSize, ratio, lineHeight, lanes, translations) {
    if (comment.time + maxScrollDuration <= shownAt) return;
    const translated = translations ? localTranslation(comment) || translations.get(comment.key) : undefined;
    context.font = 'bold ' + (translated || comment.language === 'zh-tw' ? fontSize : smallSize) + 'px sans-serif';
    let textWidth = context.measureText(translated || comment.text).width;
    if (translated && settings.showOriginal) {
      context.font = 'bold ' + smallSize + 'px sans-serif';
      textWidth = Math.max(textWidth, context.measureText(comment.text).width);
    }
    const displayWidth = Math.min(width, Math.ceil(textWidth) + 8);
    const duration = comment.mode === 'scroll'
      ? scrollDuration + extraReadingTime * displayWidth / width
      : fixedDuration;
    if (comment.time + duration <= shownAt) return;
    const speed = (width + displayWidth) / duration;
    const lane = lanes.find((candidate) => !visible.some((item) => {
      const remaining = item.time + item.duration - comment.time;
      if (item.lane !== candidate || remaining <= 0) return false;
      if (item.mode !== 'scroll' || comment.mode !== 'scroll') return true;
      const previousRight = (width + item.displayWidth) * remaining / item.duration;
      const gap = width - previousRight;
      const catchUp = Math.max(0, speed - (width + item.displayWidth) / item.duration) * remaining;
      return gap < fontSize / 2 + catchUp;
    }));
    if (lane === undefined) return;
    const image = commentSprite(comment, width, fontSize, smallSize, ratio, translated);
    visible.push({ ...comment, image, translated, duration, lane, y: lane * lineHeight, displayWidth });
  }

  function draw(time) {
    const { width, height, left, top } = geometry || {};
    if (!(width >= 30 && height >= 30)) {
      clearOverlay(filtering());
      return;
    }
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    const resized = width !== lastWidth || height !== lastHeight || overlay.width !== Math.round(width * ratio);
    if (resized || overlay.hidden) {
      overlay.style.left = left + 'px';
      overlay.style.top = top + 'px';
      overlay.style.width = width + 'px';
      overlay.style.height = height + 'px';
    }
    if (resized) {
      lastWidth = width;
      lastHeight = height;
      overlay.width = Math.round(width * ratio);
      overlay.height = Math.round(height * ratio);
    }
    if (overlay.hidden) {
      overlay.hidden = false;
      nativeCanvas.classList.add(hiddenClass);
    }
    if (time === lastTime && !resized && !refreshText) return;
    const { comments } = session;
    const translations = canTranslate() ? session.translations : null;
    const fontSize = Math.max(17, Math.round(height * 0.052));
    const smallSize = Math.max(11, Math.round(fontSize * 0.65));
    const lineHeight = Math.ceil((fontSize + (settings.showOriginal ? smallSize : 0)) * 1.14) + 9;
    const laneCount = Math.max(1, Math.floor(height * 0.88 / lineHeight));
    const lanes = Array.from({ length: laneCount }, (_, index) => index);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (resized || !Number.isFinite(lastTime) || time < lastTime || time - lastTime > 0.5) {
      nextComment = lowerBound(comments, time - maxScrollDuration);
      visible = [];
    }
    visible = visible.filter((item) => item.time + item.duration > time);
    while (nextComment < comments.length && comments[nextComment].time <= time) {
      const comment = comments[nextComment++];
      const laneOrder = comment.mode === 'bottom' ? [...lanes].reverse() : lanes;
      addComment(comment, time, width, fontSize, smallSize, ratio, lineHeight, laneOrder, translations);
    }
    for (const item of visible) {
      const progress = (time - item.time) / item.duration;
      const x = item.mode === 'scroll' ? width - (width + item.displayWidth) * progress : (width - item.displayWidth) / 2;
      if (refreshText) {
        const translated = translations ? localTranslation(item) || translations.get(item.key) : undefined;
        if (translated && translated !== item.translated) {
          item.image = commentSprite(item, width, fontSize, smallSize, ratio, translated);
          item.translated = translated;
        }
      }
      const { sprite, displayWidth, height: spriteHeight } = item.image;
      context.drawImage(sprite, Math.round(x * ratio) / ratio, Math.round(item.y * ratio) / ratio, displayWidth, spriteHeight);
    }
    lastTime = time;
    refreshText = false;
  }

  const canDraw = () => session?.comments?.length && (filtering()
    || (canTranslate() && (session.translations.size > 0 || (session.hasSlang && slangLanguages.includes(settings.targetLang.toLowerCase()))))
    || Boolean(session.feeds.get('ja-jp')?.length && session.feeds.get('zh-tw')?.length));

  function screenPlaybackTime(now) {
    const mediaTime = video.currentTime;
    const rate = video.playbackRate;
    if (video.paused || video.ended || video.readyState < 3 || !(rate > 0)) {
      playbackClock = undefined;
      // The last rendered frame can be slightly ahead of the media sample when playback stops.
      return lastTime > mediaTime && lastTime - mediaTime < 0.15 ? lastTime : mediaTime;
    }
    const previous = playbackClock;
    let time = mediaTime;
    if (previous && previous.rate === rate) {
      const elapsed = (now - previous.now) / 1000;
      const predicted = previous.time + elapsed * rate;
      const error = mediaTime - predicted;
      if (elapsed >= 0 && elapsed < 0.25 && Math.abs(error) < 0.2) {
        // Interpolate between media samples and gradually correct drift against the video clock.
        const maxCorrection = elapsed * rate / 4;
        const correction = Math.max(-maxCorrection, Math.min(maxCorrection, error * 0.12));
        time = Math.max(previous.time, Math.min(predicted + correction, mediaTime + 0.12));
      }
    }
    playbackClock = { now, time, rate };
    return time;
  }

  function render(now = performance.now()) {
    frame = 0;
    if (!canDraw() || !nativeCanvas?.isConnected || !video?.isConnected || !commentsEnabled) {
      clearOverlay(Boolean(session && filtering() && commentsEnabled && nativeCanvas?.isConnected));
      return;
    }
    if (video.seeking || !Number.isFinite(video.currentTime)) {
      clearOverlay(filtering());
    } else if (session.comments?.length) {
      draw(screenPlaybackTime(now));
    }
    if (!video.paused && !video.ended) frame = requestAnimationFrame(render);
  }

  function sync() {
    const id = settings.enabled && settings.niconicoEnabled ? watchId() : undefined;
    if (session?.id !== id) {
      if (session) {
        window.postMessage({ source: pageSource, type: 'stop-comments', id: session.id }, location.origin);
        invalidatePrefetch();
        session.abort.abort();
      }
      clearOverlay();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      loading = false;
      loadAfter = Date.now() + 5000;
      backoffUntil = 0;
      session = id ? {
        id, abort: new AbortController(), comments: null, feeds: new Map(), translations: new Map(), retryAfter: new Map()
      } : undefined;
      if (session) requestFeeds(id);
    }
    if (!session) return;
    locatePlayer();
    if (!context || !video) return;
    commentsEnabled = siteCommentsVisible();
    if (!commentsEnabled) {
      if (batch) invalidatePrefetch();
      clearOverlay();
      return;
    }
    geometry = { width: nativeCanvas.offsetWidth, height: nativeCanvas.offsetHeight,
      left: nativeCanvas.offsetLeft, top: nativeCanvas.offsetTop };
    if (settings.niconicoJapaneseEnabled && !session.feeds.has('ja-jp') && !loading && Date.now() >= loadAfter) {
      void loadComments(session);
    }
    if (session.comments?.length) void prefetch(video.currentTime);
    if (canDraw()) {
      if (!frame) render();
    } else {
      clearOverlay(filtering());
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (!session || data?.source !== pageSource || data.type !== 'comments' || data.id !== session.id
      || !['ja-jp', 'zh-tw'].includes(data.language)
      || !Array.isArray(data.threads)) return;
    updateFeed(session, data.language, parseComments(data.threads, data.language));
    sync();
  });

  extension.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const changed = Object.keys(defaults).filter((name) => changes[name]);
    const cacheCleared = changes.ytbbiTranslationCacheV1?.newValue?.entries?.length === 0;
    if (!changed.length && !cacheCleared) return;
    const previous = settings;
    settings = { ...settings };
    for (const name of changed) settings[name] = changes[name].newValue ?? defaults[name];
    if (previous.targetLang !== settings.targetLang || previous.translationProvider !== settings.translationProvider || cacheCleared) {
      if (session) {
        session.translations = new Map();
        session.retryAfter.clear();
      }
      if (session) invalidatePrefetch();
      clearOverlay();
    } else if (previous.showOriginal !== settings.showOriginal || previous.showTranslation !== settings.showTranslation) {
      lastTime = NaN;
    }
    if (session && batch && !canTranslate()) invalidatePrefetch();
    if (session && (previous.niconicoJapaneseEnabled !== settings.niconicoJapaneseEnabled
      || previous.niconicoChineseEnabled !== settings.niconicoChineseEnabled)) {
      rebuildTimeline(session);
      requestFeeds(session.id);
    }
    sync();
  });
  call(extension.storage.local, 'get', defaults).then((stored) => {
    settings = { ...defaults, ...stored };
    sync();
    setInterval(sync, 350);
  }).catch(() => {});
})();
