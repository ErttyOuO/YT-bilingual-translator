// Per-video opt-in. No microphone, tab-wide recording or fallback to cloud ASR.
globalThis.createYtbbiVoice = api => {
  let button, anchor, session, notice, noticeTimer, musicVideo;
  const musicOnly = /^(?:[♪♫♬♩🎶🎵\s]|[\[【（(]\s*(?:music|音樂|音乐|音楽|음악|música|bgm)\s*[\]】）)])+$/iu;
  function noteCaption(text) {
    const id = text && musicOnly.test(text.trim()) ? api.id() : null;
    if (musicVideo === id) return;
    musicVideo = id;
    if (anchor?.isConnected) refresh(anchor);
  }
  function toggle() {
    if (session) stop();
    else if (api.available()) start();
  }
  const label = key => api.t('voice' + key);
  const announce = key => {
    clearTimeout(noticeTimer);
    notice?.remove();
    notice = document.createElement('div');
    notice.className = 'ytbbi-voice-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = label(key);
    api.player().append(notice);
    if (key === 'Offline') {
      const panel = notice;
      panel.classList.add('ytbbi-voice-setup');
      const download = document.createElement('a');
      download.href = globalThis.YTBBI_VOICE_SETUP;
      download.target = '_blank';
      download.rel = 'noopener noreferrer';
      download.textContent = label('Download');
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.textContent = label('Dismiss');
      dismiss.onclick = () => panel.remove();
      const actions = document.createElement('div');
      actions.append(download, dismiss);
      panel.append(actions);
      panel.addEventListener('click', e => e.stopPropagation());
      noticeTimer = setTimeout(() => panel.remove(), 30000);
      return;
    }
    if (key === 'Loading') return;
    noticeTimer = setTimeout(() => notice.remove(), 5000);
  };

  function refresh(playerToggle) {
    if (anchor !== playerToggle) {
      anchor?.classList.remove('ytbbi-no-cc');
      anchor = playerToggle;
    }
    if (!anchor?.isConnected || !api.available()) {
      button?.remove();
      anchor?.classList.remove('ytbbi-no-cc');
      stop();
      return;
    }
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'ytp-button ytbbi-voice';
      // YouTube reserves button pseudo-elements for its own hover effects.
      const badge = document.createElement('span');
      badge.className = 'ytbbi-player-toggle-icon ytbbi-voice-badge';
      badge.setAttribute('aria-hidden', 'true');
      button.append(badge);
      button.addEventListener('click', event => {
        event.stopPropagation();
        event.preventDefault();
        if (!event.isTrusted) return;
        toggle();
      });
    }
    if (anchor.nextElementSibling !== button) anchor.after(button);
    const missing = api.missing();
    anchor.classList.toggle('ytbbi-no-cc', missing);
    const music = !!musicVideo && musicVideo === api.id();
    button.classList.toggle('ytbbi-voice-suggest', missing || music);
    button.setAttribute('aria-pressed', String(!!session));
    button.setAttribute('aria-busy', String(!!session && !session.node));
    const title = label(session ? 'Stop' : missing ? 'Missing' : music ? 'Music' : 'Start');
    if (button.title !== title) {
      button.title = title;
      button.setAttribute('aria-label', title);
    }
  }

  function stop(error) {
    const s = session;
    if (!s) { notice?.remove(); return; }
    session = null;
    clearTimeout(s.timer);
    clearTimeout(s.expire);
    clearInterval(s.keepAlive);
    s.events.abort();
    s.port?.disconnect();
    if (s.node) { s.node.onaudioprocess = null; s.node.disconnect(); }
    s.context?.close().catch(() => {});
    s.stream?.getTracks().forEach(track => track.stop());
    notice?.remove();
    api.reset();
    refresh(anchor);
    if (error) announce(error);
  }

  function valid(s) {
    return session === s && s.id === api.id() && s.video === api.video() && api.available();
  }

  function start() {
    const video = api.video();
    if (!video || !api.id()) return announce('Audio');
    const s = session = { video, id: api.id(), events: new AbortController(), seq: 0 };
    api.reset();
    refresh(anchor);
    announce('Loading');
    try {
      s.context = new AudioContext();
      s.context.resume().catch(() => { if (session === s) stop('Audio'); });
      s.port = browser.runtime.connect({ name: 'ytbbi-voice' });
      // A cold start or a long pause can exceed the event page idle timeout.
      s.keepAlive = setInterval(() => {
        try { s.port.postMessage({ keepAlive: true }); }
        catch { if (session === s) stop('Offline'); }
      }, 10000);
      s.port.onDisconnect.addListener(() => { if (session === s) stop('Offline'); });
      s.timer = setTimeout(() => { if (session === s) stop('Offline'); }, 90000);
      s.port.onMessage.addListener(msg => {
        if (!valid(s)) return;
        if (msg.error) return stop(msg.error === 'language' ? 'Language' : 'Failed');
        if (msg.connected) {
          s.port.postMessage({ target: api.target(), source: api.source() });
        } else if (msg.ready) {
          clearTimeout(s.timer);
          try { capture(s); refresh(anchor); announce('Ready'); } catch { stop('Audio'); }
        } else if (msg.seq === s.seq) {
          s.busy = false;
          clearTimeout(s.timer);
          if (msg.original && !(api.ad?.() || api.player().classList.contains('ad-showing'))) {
            api.render(msg);
            clearTimeout(s.expire);
            s.expire = setTimeout(api.clear, 6000);
          }
        }
      });
    } catch { stop('Failed'); }
  }

  function capture(s) {
    const { video, context } = s;
    const stream = s.stream = (video.captureStream || video.mozCaptureStream).call(video);
    for (const track of stream.getAudioTracks()) {
      track.addEventListener('ended', () => { if (session === s) stop('Audio'); }, { signal:s.events.signal });
    }
    if (!stream.getAudioTracks().length) throw Error('Missing audio track');
    const source = context.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    // Firefox content scripts cannot rely on the page allowing an AudioWorklet module.
    const node = s.node = context.createScriptProcessor(4096, 1, 1);
    source.connect(node);
    node.connect(context.destination); // silent output, original playback stays intact
    const pcm = new Int16Array(16000 * 5);
    // Keep the fractional resampling position across callbacks (44.1 / 48 kHz).
    let offset = 0;
    let count = 0, silence = 0, spoken = false, quiet = 0;
    const reset = () => { count = silence = quiet = 0; spoken = false; };
    const flush = () => {
      if (spoken && count >= 6400 && !s.busy && valid(s)) {
        const bytes = new Uint8Array(pcm.buffer, 0, count * 2);
        let raw = '';
        for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
        s.busy = true;
        s.port.postMessage({ seq: ++s.seq, pcm: btoa(raw) });
        s.timer = setTimeout(() => stop('Failed'), 30000);
      }
      reset();
    };
    const options = { signal: s.events.signal };
    video.addEventListener('pause', flush, options);
    video.addEventListener('seeking', () => {
      reset();
      ++s.seq;
      s.busy = false;
      clearTimeout(s.timer);
      clearTimeout(s.expire);
      api.clear();
    }, options);
    node.onaudioprocess = event => {
      if (!valid(s)) return;
      if (video.paused || video.seeking || (api.ad?.() || api.player().classList.contains('ad-showing'))) {
        reset();
        return;
      }
      const data = event.inputBuffer.getChannelData(0);
      const step = context.sampleRate / 16000;
      let power = 0;
      let i = offset;
      for (; i < data.length; i += step) {
        if (count === pcm.length) flush();
        let sum = 0;
        const end = Math.min(data.length, Math.floor(i + step));
        for (let j = Math.floor(i); j < end; ++j) sum += data[j];
        const sample = sum / (end - Math.floor(i));
        power += sample * sample;
        pcm[count++] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
      }
      offset = i - data.length;
      // Quiet speech can peak below -40 dBFS. Count energy before PCM quantization.
      if (power > 0.00004) { spoken = true; silence = quiet = 0; }
      else {
        silence += data.length / context.sampleRate;
        quiet += data.length / context.sampleRate;
        if (quiet > 10) { announce('Quiet'); quiet = 0; }
      }
      if (!spoken && silence > 0.4) count = 0;
      if (!s.busy && count >= 16000 && silence >= 0.28) flush();
    };
  }
  window.addEventListener('pagehide', () => stop());
  return { refresh, stop, toggle, noteCaption, available: api.available, get active() { return !!session; }, get loading() { return !!session && !session.node; },
    check() { if (session && !valid(session)) stop(); } };
};
