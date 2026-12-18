// Request a standard text subtitle format only when the user enables Netflix captions.
(() => {
  'use strict';
  const episodes = new Map();
  const current = () => location.pathname.match(/\/watch\/(\d+)/)?.[1];
  const parse = JSON.parse;
  let version = 0;
  let enabled = false;
  const stringify = JSON.stringify;
  const profile = 'webvtt-lssdh-ios8';
  document.addEventListener('ytbbi-nf-mode', e => { enabled = e.detail === 'on'; });
  // Work on a serialized copy. Preserve the player's original objects and all existing profiles.
  JSON.stringify = function (...args) {
    const raw = Reflect.apply(stringify, this, args);
    if (!enabled || typeof raw !== 'string' || !raw.includes('"profiles"') || !/manifest/i.test(raw)) return raw;
    try {
      let changed = false, manifest = false;
      const copy = parse(raw, (key, value) => {
        if (key === 'url' && typeof value === 'string' && /manifest/i.test(value)) manifest = true;
        if (key === 'profiles' && Array.isArray(value) && value.length &&
            value.every(v => typeof v === 'string') && !value.includes(profile)) {
          value.push(profile);
          changed = true;
        }
        return value;
      });
      if (manifest && changed) return stringify(copy);
    } catch { /* Keep the original request. */ }
    return raw;
  };
  function collect(data) {
    const m = data?.result ?? data;
    const id = String(m?.movieId ?? m?.viewableId ?? '');
    const list = m?.textTracks ?? m?.timedtexttracks;
    if (!/^\d+$/.test(id) || !Array.isArray(list)) return;
    const tracks = [];
    for (const t of list) {
      const lang = t.bcp47 || t.language;
      const kind = t.rawTrackType || t.trackType || '';
      if (!lang || t.isNoneTrack || t.isForcedNarrative || /forced/i.test(kind)) continue;
      const files = [];
      for (const [type, file] of Object.entries(t.downloadables || t.ttDownloadables || {}).sort(([a],[b]) => Number(b === profile) - Number(a === profile))) {
        if (!/^(webvtt|dfxp|ttml)/i.test(type) || /cenc|encrypted/i.test(type)) continue;
        for (const link of [...Object.values(file.urls || {}), ...Object.values(file.downloadUrls || {})]) {
          const url = link?.url || link;
          if (typeof url === 'string' && /^https:\/\/[\w.-]+\.(?:nflxvideo\.net|nflxso\.net|netflix\.com)\//i.test(url))
            if (!files.includes(url)) files.push(url);
        }
      }
      tracks.push({lang, cc:/closedcaptions|sdh/i.test(kind), files});
    }
    if (!tracks.length) return;
    if (stringify(episodes.get(id)?.tracks) === stringify(tracks)) return;
    episodes.delete(id);
    episodes.set(id, {version:++version, tracks, original:m.audioTracks?.find(a => a.isOriginal || a.isNative)?.language});
    if (episodes.size > 4) episodes.delete(episodes.keys().next().value);
  }
  JSON.parse = function (...args) {
    const value = Reflect.apply(parse, this, args);
    if (typeof args[0] === 'string' && /"(?:textTracks|timedtexttracks)"/.test(args[0])) {
      try {
        const queue = [value];
        for (let i = 0; i < queue.length && i < 500; i++) {
          const item = queue[i];
          if (!item || typeof item !== 'object') continue;
          if (item.textTracks || item.timedtexttracks) collect(item);
          else for (const child of Object.values(item)) {
            if (queue.length >= 500) break;
            if (child && typeof child === 'object') queue.push(child);
          }
        }
      } catch { /* Unknown schema. */ }
    }
    return value;
  };

  const emit = data => document.dispatchEvent(new CustomEvent('ytbbi-nf-result', {detail:JSON.stringify(data)}));
  document.addEventListener('ytbbi-nf-request', async event => {
    const id = current();
    if (!enabled || !id || typeof event.detail !== 'string') return;
    const info = episodes.get(id);
    if (event.detail === 'list') {
      let audio, selected;
      try {
        const api = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
        const player = api.getVideoPlayerBySessionId(api.getAllPlayerSessionIds()[0]);
        const text = player.getTimedTextTrack?.();
        selected = text?.bcp47 || text?.language;
        const sound = player.getAudioTrack?.();
        audio = sound?.bcp47 || sound?.language;
      } catch { /* Player API is optional. */ }
      emit({id, audio, selected, original:info?.original, version:info?.version,
        tracks:info?.tracks.map(({lang,cc,files}, index) => ({lang,cc,index,available:files.length>0})) || []});
      return;
    }
    const [rev, n, token] = event.detail.split(':');
    if (!info || String(info.version) !== rev || !/^\d+$/.test(n) || !/^\d+$/.test(token)) return;
    const track = info.tracks[n];
    if (!track) return;
    for (const url of track.files.slice(0, 3)) {
      if (current() !== id || !enabled) return;
      try {
        const r = await fetch(url, {credentials:'omit',signal:AbortSignal.timeout(6000)});
        if (!r.ok || Number(r.headers.get('content-length')) > 4000000) continue;
        const text = await r.text();
        if (text.length <= 4000000 && /^(WEBVTT|<)/.test(text.trim())) {
          emit({id,token,text});
          return;
        }
      } catch { /* Try another CDN if available. */ }
    }
    emit({id,token,text:''});
  });
})();
