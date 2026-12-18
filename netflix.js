(() => {
  'use strict';
  const defaults = {enabled:true, netflixEnabled:false, netflixSecond:'auto', netflixScale:100, netflixRatio:50, uiLanguage:'zh-TW', netflixDual:false, netflixTranslate:false,
    targetLang:'zh-TW', fontSize:18, bottomPercent:12, maxWidthPercent:92, captionStyle:'box'};
  const episode = () => location.pathname.match(/\/watch\/(\d+)/)?.[1];
  const request = detail => document.dispatchEvent(new CustomEvent('ytbbi-nf-request', {detail}));
  const norm = code => String(code || '').toLowerCase().replace('_','-')
    .replace(/^zh-(tw|hk|mo|hant).*$/, 'zh-hant').replace(/^zh-(cn|sg|hans).*$/, 'zh-hans');
  const base = code => norm(code).split('-')[0];
  const plain = node => [...node.childNodes].map(n => n.localName === 'br' ? '\n' :
    n.nodeType === 3 ? n.data : plain(n)).join('').trim();

  function stamp(s, ticks, frames) {
    const m = /^([\d.]+)(ms|h|m|s|t|f)$/.exec(s);
    if (m) return Number(m[1]) * ({ms:.001,h:3600,m:60,s:1,t:1/ticks,f:1/frames})[m[2]];
    const parts = String(s).replace(',','.').split(':').map(Number);
    const frac = parts.length === 4 ? parts.pop()/frames : 0;
    return parts.reduce((sum,x) => sum*60 + x, 0) + frac;
  }
  function parseTrack(text) {
    const rows = [];
    if (/^WEBVTT/.test(text.trim())) {
      const el = document.createElement('textarea');
      for (const block of text.trim().split(/\r?\n\s*\r?\n/)) {
        const m = /(?:^|\n)([\d:.]+)\s+-->\s+([\d:.]+)[^\n]*\n([\s\S]+)/.exec(block);
        if (!m) continue;
        el.innerHTML = m[3].replace(/<[^>]*>/g,'').replaceAll('<','&lt;');
        rows.push({start:stamp(m[1]),end:stamp(m[2]),text:el.value.trim()});
      }
    } else if (text && !/<!DOCTYPE/i.test(text)) {
      const xml = new DOMParser().parseFromString(text,'application/xml');
      const param = key => Number([...xml.documentElement.attributes].find(a => a.localName === key)?.value);
      const time = s => stamp(s, param('tickRate') || 10000000, param('frameRate') || 30);
      for (const p of xml.getElementsByTagNameNS('*','p')) {
        const start = time(p.getAttribute('begin'));
        const end = p.hasAttribute('end') ? time(p.getAttribute('end')) : start + time(p.getAttribute('dur'));
        rows.push({start,end,text:plain(p)});
      }
    }
    return rows;
  }
  function timeline(rows) {
    let max = 0;
    const cues = rows.filter(c => c.text && Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start)
      .sort((a,b) => a.start-b.start);
    for (const cue of cues) cue.maxEnd = max = Math.max(max, cue.end);
    return cues;
  }
  function at(cues, t, rate = 1) {
    let lo = 0, hi = cues.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cues[mid].start <= t) lo = mid + 1;
      else hi = mid;
    }
    const active = [];
    for (let i=lo-1; i>=0 && cues[i].maxEnd>t; i--)
      if (cues[i].end>t) active.unshift(cues[i].text);
    // Extend a short cue only into an empty gap. Deterministic even after a backwards seek.
    if (!active.length && rate > 1.5 && lo) {
      const last = cues[lo-1];
      const limit = Math.min(last.start + rate * .5, last.end + rate * .4);
      if (t < limit && last.end === last.maxEnd) {
        for (let i=lo-1; i>=0 && cues[i].start === last.start; i--)
          active.unshift(cues[i].text);
      }
    }
    return {text:[...new Set(active)].join('\n'),next:lo};
  }

  let settings, session, token = 0;
  const pending = new Map();
  document.addEventListener('ytbbi-nf-result', e => {
    if (typeof e.detail !== 'string' || !session) return;
    let data;
    try { data = JSON.parse(e.detail); } catch { return; }
    if (data?.id !== session.id || data.id !== episode()) return;
    if (data.token) pending.get(data.token)?.(data.text);
    else if (Array.isArray(data.tracks)) configure(session, data);
  });
  async function load(track, version) {
    if (!track) return [];
    if (track.native) return timeline(Array.from(track.native.cues || [], c => ({
      start:c.startTime,end:c.endTime,text:c.getCueAsHTML?.().textContent || c.text
    })));
    const key = String(++token);
    const text = await new Promise(resolve => {
      const timeout = setTimeout(() => pending.get(key)?.(''),19000);
      pending.set(key, value => { clearTimeout(timeout); pending.delete(key); resolve(value); });
      request([version,track.index,key].join(':'));
    });
    return timeline(parseTrack(text));
  }
  function choose(tracks, lang) {
    if (!lang) return;
    return tracks.find(t => norm(t.lang) === norm(lang)) ||
      tracks.find(t => base(t.lang) === base(lang) && (base(lang) !== 'zh' || norm(lang) === 'zh'));
  }
  async function configure(s, data) {
    const native = Array.from(s.video.textTracks).filter(t => /^(captions|subtitles)$/.test(t.kind) && t.cues?.length);
    const selected = data.selected || native.find(t => t.mode === 'showing')?.language;
    const tracks = [...data.tracks, ...native.map(native => ({lang:native.language,native}))].sort((a,b) => +!!a.cc - +!!b.cc);
    const readable = tracks.filter(t => t.available !== false);
    const target = choose(readable, settings.targetLang) || choose(tracks, settings.targetLang);
    const others = readable.filter(t => base(t.lang) !== base(settings.targetLang));
    s.languages = [...new Set(others.map(t => t.lang).filter(lang => typeof lang === 'string' && /^[a-zA-Z-]{2,24}$/.test(lang)))];
    const explicit = settings.netflixDual && settings.netflixSecond !== 'auto';
    const source = explicit ? choose(others,settings.netflixSecond) : [selected,data.audio,data.original,'en'].map(lang => choose(others, lang)).find(Boolean) || others[0];
    const translate = !target && settings.netflixTranslate && source;
    const original = settings.netflixDual || translate ? source : null;
    const signature = JSON.stringify([data.version,selected,data.audio,...[target,original].map(t =>
      t && [t.lang,t.index,t.native?.cues?.length])]);
    if (signature === s.signature && (!s.retryAt || Date.now() < s.retryAt)) return;
    if (signature !== s.signature) s.retries = 0;
    s.retryAt = 0;
    s.signature = signature;
    const seq = ++s.seq;
    if (!target && !translate) {
      cancelAnimationFrame(s.frame);
      s.ready = false;
      s.state = tracks.length ? 'nfNoTarget' : 'nfNative';
      clear(s);
      return;
    }
    s.state = 'nfLoading';
    const [main, extra] = await Promise.all([load(target,data.version),load(original,data.version)]);
    if (s !== session || seq !== s.seq || episode() !== s.id) return;
    const failed = target ? !main.length : !extra.length;
    if ((failed || (original && !extra.length)) && s.retries++ < 2) s.retryAt = Date.now()+2500*s.retries;
    if (failed) {
      s.state = s.ready ? 'nfCached' : 'nfFailed';
      return;
    }
    cancelAnimationFrame(s.frame);
    Object.assign(s,{main,extra,translate:!!translate,lang:original?.lang,cache:new Map(),busy:false,ready:true,
      state:translate ? 'nfFallback' : extra.length ? 'nfBoth' : explicit ? 'nfMissing' : 'nfSingle',target:target?.lang});
    draw(s);
  }
  function prefetch(s, active) {
    if (s.busy || s.video.seeking || s.video.paused) return;
    const t = s.video.currentTime;
    const texts = [active.text,...s.extra.slice(active.next,active.next+5)
      .filter(c => c.start < t+12*s.video.playbackRate).map(c => c.text)]
      .filter(text => text && !s.cache.has(text));
    if (!texts.length) return;
    const cache = s.cache;
    s.busy = true;
    texts.forEach(text => cache.set(text,''));
    browser.runtime.sendMessage({type:'YTBBI_TRANSLATE_BATCH',texts,sourceLang:s.lang,targetLang:settings.targetLang})
      .then(response => {
        for (const row of response?.results || []) cache.set(row.text,row.translatedText);
      }).catch(() => {}).finally(() => { if (cache === s.cache) s.busy = false; });
  }
  function clear(s) {
    s.host.classList.remove('ytbbi-nf-active');
    s.box.remove();
  }
  // Netflix often splits one Chinese sentence for its own font and viewport.
  function reflowChinese(text) {
    if (!text.includes('\n')) return text;
    return text.replace(/[ \t]*\r?\n\s*/g, (gap, index) => {
      const next = text[index + gap.length] || '';
      if (/[-–—－]/.test(next)) return '\n';
      return /[\p{Script=Han}，。！？、：；「」『』（）…]/u.test((text[index-1] || '') + next) ? '' : ' ';
    });
  }
  function draw(s) {
    if (s !== session) return;
    if (s.id !== episode() || !s.video.isConnected) return stop();
    if (!s.ready) return;
    if (s.src === s.video.currentSrc && !s.video.seeking && !s.video.ended && !s.video.error) {
      const t = s.video.currentTime;
      const original = at(s.extra,t,s.video.playbackRate);
      if (s.translate) prefetch(s,original);
      const raw = s.translate ? s.cache.get(original.text) || '' : at(s.main,t,s.video.playbackRate).text;
      const target = base(settings.targetLang) === 'zh' ? reflowChinese(raw) : raw;
      const source = (settings.netflixDual || !target && s.translate) && original.text !== target ? original.text : '';
      const changed = s.first.textContent !== source || s.last.textContent !== target;
      if (s.first.textContent !== source) s.first.textContent = source;
      if (s.last.textContent !== target) s.last.textContent = target;
      if (!s.box.isConnected) { s.host.append(s.box); s.layout = true; }
      if (changed || s.layout) {
        // Hold the space of the previous main cue until the secondary cue ends.
        if (s.layout || !source || s.previous !== source) s.slot = 0;
        if (source && target) s.slot = Math.max(s.slot,s.last.getBoundingClientRect().height);
        s.box.style.setProperty('--nf-slot',(s.slot || parseFloat(s.box.style.fontSize)*(settings.captionStyle==='outline'?1.26:1.63))+'px');
        s.previous = source;
        s.layout = false;
      }
      s.host.classList.add('ytbbi-nf-active');
    } else if (s.box.isConnected) clear(s);
    s.frame = requestAnimationFrame(() => draw(s));
  }
  function stop() {
    if (!session) return;
    session.button?.remove();
    session.resize.disconnect();
    cancelAnimationFrame(session.frame);
    clear(session);
    session = null;
    for (const finish of pending.values()) finish('');
  }
  function style(s) {
    s.layout = true;
    const {box,video} = s;
    const width = Math.min(video.clientWidth, video.clientHeight * 2);
    const size = Math.min(52, Math.max(20, width * .0225)) * settings.fontSize / 18 * settings.netflixScale / 100;
    box.style.fontSize = Math.round(size) + 'px';
    box.style.setProperty('--nf-second-size', Math.max(11,Math.round(size * settings.netflixRatio / 100)) + 'px');
    box.style.bottom = settings.bottomPercent + '%';
    box.style.maxWidth = settings.maxWidthPercent + '%';
    box.classList.toggle('outline',settings.captionStyle === 'outline');
  }
  function centerToggle(button, root, icon) {
    // Tooltip wrappers and spacers can put the SVG well off the center of its slot.
    const rect = button.getBoundingClientRect();
    const ref = icon?.getBoundingClientRect();
    if (!rect.width || !ref?.width) return;
    const x = ref.left + ref.width / 2;
    const y = ref.top + ref.height / 2;
    const direction = rect.left + rect.width / 2 < x ? -1 : 1;
    let span = Infinity;
    let pitch = Infinity;
    for (const svg of root.querySelectorAll('button svg,[role="button"] svg,[data-uia^="control-"] svg')) {
      if (svg === icon || button.contains(svg)) continue;
      const r = svg.getBoundingClientRect();
      if (r.width < ref.width * .55 || Math.abs(r.top + r.height / 2 - y) > ref.height * .4) continue;
      const distance = direction * (r.left + r.width / 2 - x);
      if (distance > ref.width) span = Math.min(span,distance);
      if (distance < -ref.width) pitch = Math.min(pitch,-distance);
    }
    const step = span < ref.width * 5 ? span / 2 : pitch;
    if (step < ref.width || step > ref.width * 2.8) return;
    // Move the hit area and indicator together. Subtract the previous correction
    // so repeated measurements never accumulate a shift.
    const dx = x + direction * step - (rect.left + rect.width / 2);
    const dy = y - (rect.top + rect.height / 2);
    if (Math.abs(dx) > rect.width || Math.abs(dy) > rect.height / 2) return;
    if (Math.abs(dx) > .25) button.style.left = ((parseFloat(button.style.left) || 0) + dx) + 'px';
    if (Math.abs(dy) > .25) button.style.top = ((parseFloat(button.style.top) || 0) + dy) + 'px';
  }
  function mountToggle(s) {
    const root = s.video.closest('.watch-video') || s.host;
    const anchor = root.querySelector('[data-uia="control-audio-subtitle"],[data-uia="control-audio-subtitles"]') ||
      root.querySelector('[data-uia="control-playback-speed"],[data-uia="control-fullscreen-enter"],[data-uia="control-fullscreen-exit"]');
    if (!anchor) { s.button?.remove(); return; }
    if (!s.button) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ytbbi-nf-switch';
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 32 32');
      svg.setAttribute('aria-hidden','true');
      const path = document.createElementNS(svg.namespaceURI,'path');
      path.setAttribute('d','M2.5 5h27v22h-27Z M7 19.5h18 M10 12.5h12');
      svg.append(path);
      button.append(svg);
      button.addEventListener('click',async event => {
        event.preventDefault();
        event.stopPropagation();
        if (s !== session || button.disabled) return;
        button.disabled = true;
        try { await browser.storage.local.set({netflixDual:!settings.netflixDual}); }
        finally { button.disabled = false; }
      });
      button.addEventListener('keydown',e => { if ([' ','Enter'].includes(e.key)) e.stopPropagation(); });
      s.button = button;
    }
    const label = settings.uiLanguage.startsWith('zh') ? '第二語言' : 'Second language';
    s.button.setAttribute('aria-label',label);
    s.button.setAttribute('aria-pressed',String(settings.netflixDual));
    s.button.title = label + (settings.uiLanguage.startsWith('zh') ? (settings.netflixDual ? '（已開啟）' : '（已關閉）') : (settings.netflixDual ? ' (on)' : ' (off)'));
    const control = anchor.closest('button,[role="button"]') || anchor;
    // Join the row shared by adjacent controls, outside Netflix's tooltip wrappers.
    let slot = control;
    for (let parent = control.parentElement; parent && parent !== root; parent = parent.parentElement) {
      const peers = parent.querySelectorAll('button:not(.ytbbi-nf-switch),[role="button"]');
      if ([...peers].some(el => !slot.contains(el) && !el.contains(slot))) break;
      if (parent.offsetWidth > control.offsetWidth * 2.5) break;
      slot = parent;
    }
    const icon = control.querySelector('svg');
    const height = Math.max(32, Math.min(100, control.offsetHeight || 40));
    const width = Math.max(32, Math.min(120, slot.offsetWidth || height));
    const glyph = Math.min(width, height, icon?.clientWidth || height * .88);
    const style = s.button.style;
    style.width = width + 'px';
    style.height = height + 'px';
    style.marginInlineStart = getComputedStyle(slot).marginInlineStart;
    style.marginInlineEnd = getComputedStyle(slot).marginInlineEnd;
    style.setProperty('--nf-glyph',glyph+'px');
    if (s.button.nextElementSibling !== slot) {
      style.left = style.top = '0px';
      slot.before(s.button);
    }
    centerToggle(s.button,root,icon);
  }
  function check() {
    const id = episode();
    if (!settings?.enabled || !settings.netflixEnabled || !id) return stop();
    const video = [...document.querySelectorAll('video')].filter(v => v.clientWidth && v.clientHeight)
      .sort((a,b) => b.clientWidth*b.clientHeight - a.clientWidth*a.clientHeight)[0];
    if (!video) return stop();
    const host = video.closest('.watch-video--player-view,.watch-video') || video.closest('.VideoContainer') || video.parentElement;
    if (session?.video !== video || session.id !== id || session.host !== host || session.src !== video.currentSrc) {
      stop();
      const box = document.createElement('div');
      box.className = 'ytbbi-nf';
      const first = document.createElement('div'), last = document.createElement('div');
      box.append(first,last);
      const resize = new ResizeObserver(() => { if (session?.box === box) style(session); });
      session = {video,src:video.currentSrc,id,host,box,first,last,seq:0,resize};
      resize.observe(video);
      style(session);

    }
    mountToggle(session);
    request('list');
  }
  function syncMode() {
    document.dispatchEvent(new CustomEvent('ytbbi-nf-mode', {
      detail:settings.enabled && settings.netflixEnabled ? 'on' : 'off'
    }));
    check();
  }
  browser.runtime.onMessage?.addListener(message => {
    if (message?.type !== 'YTBBI_NETFLIX_STATUS') return;
    return Promise.resolve({state:session?.state || 'nfNative',source:session?.lang,target:session?.target,languages:session?.languages});
  });
  browser.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local' || !settings) return;
    const keys = Object.keys(changes).filter(k => Object.hasOwn(defaults,k));
    if (!keys.length) return;
    for (const key of keys) settings[key] = changes[key].newValue ?? defaults[key];
    if (session && keys.length === 1 && keys[0] === 'netflixDual') {
      if (!settings.netflixDual) session.first.textContent = '';
      check();
      return;
    }
    if (session && keys.every(k => ['netflixRatio','netflixScale','fontSize','bottomPercent','maxWidthPercent','captionStyle'].includes(k))) {
      style(session);
      return;
    }
    stop();
    syncMode();
  });
  browser.storage.local.get(defaults).then(value => { settings = value; syncMode(); });
  setInterval(check, 700);
})();
