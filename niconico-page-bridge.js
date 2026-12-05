(() => {
  'use strict';

  const source = 'YTBBI_NICONICO_PAGE';
  const getWatchId = () => location.pathname.match(/^\/watch\/([a-z]{2}\d+|\d+)\/?$/i)?.[1];
  const nativeFetch = window.fetch;
  const locales = ['ja-jp', 'zh-tw'];
  let activeId;
  let activeLanguages = [];
  let current;
  let retryTimer;

  const isActiveFeed = (feed) => !!feed && current === feed && activeId === feed.id && getWatchId() === feed.id;
  const feedIsPending = (feed, language) => feed.requested.has(language) || feed.nativePending === language;

  function scheduleRetry(feed) {
    clearTimeout(retryTimer);
    if (!isActiveFeed(feed)) return;
    const next = Math.min(...activeLanguages
      .filter((language) => !feed.feeds.has(language) && !feedIsPending(feed, language))
      .map((language) => feed.retryAfter.get(language) ?? Infinity));
    if (Number.isFinite(next)) retryTimer = setTimeout(() => void fetchOtherFeeds(feed), Math.max(0, next - Date.now()));
  }

  function isCommentServer(url) {
    return url.protocol === 'https:' && !url.port && !url.username && !url.password
      && /^(?:[a-z0-9-]+\.)?nvcomment\.nicovideo\.jp$/.test(url.hostname);
  }

  function publish(feed, language) {
    if (activeId !== feed.id || getWatchId() !== feed.id || !activeLanguages.includes(language)) return;
    window.postMessage({ source, type: 'comments', id: feed.id, language, threads: feed.feeds.get(language) }, location.origin);
  }

  async function store(feed, language, response) {
    const value = response.ok ? await response.clone().json() : null;
    if (current !== feed || getWatchId() !== feed.id || !Array.isArray(value?.data?.threads)) return;
    feed.feeds.set(language, value.data.threads.map(({ fork, comments }) => ({
      fork, comments: Array.isArray(comments) ? comments.map(({ id, body, vposMs, commands }) => ({ id, body, vposMs, commands })) : []
    })));
    publish(feed, language);
  }

  async function fetchOtherFeeds(feed) {
    if (!isActiveFeed(feed)) return;
    for (const language of activeLanguages) {
      if (!isActiveFeed(feed) || !activeLanguages.includes(language)) continue;
      if (feed.feeds.has(language) || feedIsPending(feed, language)
        || (feed.retryAfter.get(language) || 0) > Date.now()) continue;
      feed.requested.add(language);
      try {
        const headers = {
          'Content-Type': 'application/json',
          'X-Request-With': location.origin,
          'X-Frontend-Id': '6',
          'X-Frontend-Version': '0',
          'X-Niconico-Language': language
        };
        const nonce = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
        const watchResponse = await nativeFetch.call(window, 'https://nvapi.nicovideo.jp/v4/watch/' + feed.id, {
          method: 'POST', credentials: 'omit', redirect: 'error', headers,
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({ actionTrackId: nonce + '_' + Date.now(), asGuest: true })
        });
        if (!watchResponse.ok || !isActiveFeed(feed) || !activeLanguages.includes(language)) continue;
        const config = (await watchResponse.json()).data?.comment?.nvComment;
        if (!isActiveFeed(feed) || !activeLanguages.includes(language)) continue;
        if (String(config?.params?.language || '').toLowerCase() !== language || !Array.isArray(config.params.targets)
          || typeof config.threadKey !== 'string') continue;
        const server = new URL(config.server);
        if (!isCommentServer(server)) continue;
        const commentsResponse = await nativeFetch.call(window, new URL('/v1/threads', server), {
          method: 'POST', credentials: 'omit', redirect: 'error', headers,
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            params: { targets: config.params.targets.filter((target) => target.fork !== 'easy'), language },
            threadKey: config.threadKey, additionals: {}
          })
        });
        await store(feed, language, commentsResponse);
      } catch {
        // The player can still use its own language when the other feed is unavailable.
      } finally {
        feed.requested.delete(language);
        if (!feed.feeds.has(language)) feed.retryAfter.set(language, Date.now() + 30000);
      }
    }
    if (current === feed) scheduleRetry(feed);
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== source) return;
    if (event.data.type === 'stop-comments' && event.data.id === activeId) {
      activeId = undefined;
      activeLanguages = [];
      clearTimeout(retryTimer);
      return;
    }
    if (event.data.type !== 'request-comments' || event.data.id !== getWatchId()) return;
    activeId = event.data.id;
    activeLanguages = locales.filter((language) => Array.isArray(event.data.languages) && event.data.languages.includes(language));
    if (current?.id !== activeId) {
      clearTimeout(retryTimer);
      return;
    }
    for (const language of current.feeds.keys()) publish(current, language);
    void fetchOtherFeeds(current);
  });

  window.fetch = function (input, init) {
    const request = nativeFetch.apply(this, arguments);
    const id = getWatchId();
    if (!id) return request;
    let url;
    let body;
    try {
      url = new URL(input?.url || input, location.href);
      if (!isCommentServer(url) || url.pathname !== '/v1/threads') return request;
      body = JSON.parse(init?.body);
    } catch {
      return request;
    }
    const language = String(body?.params?.language || '').toLowerCase();
    if (!Array.isArray(body?.params?.targets) || typeof body.threadKey !== 'string') return request;
    if (current?.id !== id) current = { id, feeds: new Map(), requested: new Set(), retryAfter: new Map() };
    const feed = current;
    feed.nativePending = language;
    request.then((response) => locales.includes(language) && store(feed, language, response)).catch(() => {}).finally(() => {
      if (feed.nativePending === language) feed.nativePending = undefined;
      void fetchOtherFeeds(feed);
    });
    return request;
  };
})();
