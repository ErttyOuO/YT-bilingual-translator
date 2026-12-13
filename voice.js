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
      check();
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
    s.restoreCaptions?.();
    clearTimeout(s.timer);
    clearTimeout(s.expire);
    clearInterval(s.keepAlive);
    clearInterval(s.watch);
    release(s);
    s.port?.disconnect();
    s.context?.close().catch(() => {});
    notice?.remove();
    api.reset();
    refresh(anchor);
    if (error) announce(error);
  }

  // The native port belongs to the user session. Tracks and DOM listeners
  // belong to one player generation and may be replaced independently.
  function release(s) {
    clearInterval(s.clock);
    clearInterval(s.renew);
    clearTimeout(s.timer);
    clearTimeout(s.expire);
    s.events.abort();
    s.source?.disconnect();
    if (s.node) { s.node.onaudioprocess=null; s.node.disconnect(); }
    s.stream?.getTracks().forEach(track=>track.stop());
    s.source=s.stream=s.node=s.reply=null;
    ++s.seq;
  }

  function check() {
    const s=session;
    if (!s) return;
    if (api.id()!==s.id || !api.available()) return stop();
    if (!s.ready) return;
    const video=api.video();
    const resumeAt = api.recover?.(s,video);
    if (resumeAt) offerResume(s,resumeAt);
    else if (s.panel && !api.player()?.querySelector('.ytp-error')?.innerText?.trim()) {
      s.panel.remove();
      s.panel=null;
    }
    if (s.video!==video || s.stream && !s.stream.getAudioTracks().some(t=>t.readyState==='live')) {
      release(s);
      api.clear();
      s.video=video;
    }
    if (s.node || performance.now()<s.retryAt) return;
    s.lostAt ??= performance.now();
    if (performance.now()-s.lostAt>90000) return stop('Audio');
    if (!video || video.readyState<1 || video.ended || video.seeking) return;
    s.retryAt=performance.now()+1000;
    s.events=new AbortController();
    try {
      capture(s);
      s.lostAt=null;
      s.context.resume().catch(()=>{});
      refresh(anchor);
    } catch { release(s); }
  }

  function offerResume(s, seconds) {
    if (s.panel?.isConnected) return;
    clearTimeout(noticeTimer);
    notice?.remove();
    const panel=notice=s.panel=document.createElement('div');
    panel.className='ytbbi-voice-notice ytbbi-voice-setup';
    panel.setAttribute('role','status');
    panel.textContent=label('Interrupted');
    const actions=document.createElement('div');
    const resume=document.createElement('button');
    const dismiss=document.createElement('button');
    const at=Math.max(0,Math.floor(seconds));
    resume.textContent=label('Resume')+' · '+Math.floor(at/60)+':'+String(at%60).padStart(2,'0');
    dismiss.textContent=label('Dismiss');
    panel.addEventListener('click',e=>e.stopPropagation());
    dismiss.onclick=()=>panel.remove();
    resume.onclick=async e=>{
      if (!e.isTrusted || session!==s || api.id()!==s.id || !api.available()) return;
      const url=new URL(location.href);
      url.searchParams.set('t',at+'s');
      resume.disabled=true;
      try {
        const ok=await browser.runtime.sendMessage({type:'YTBBI_RESUME_SET',id:s.id,at});
        if (session!==s || api.id()!==s.id) return;
        if (!ok) throw Error();
        if (location.href===url.href) location.reload();
        else location.replace(url.href);
      } catch { resume.disabled=false; }
    };
    actions.append(resume,dismiss);
    panel.append(actions);
    api.player().append(panel);
  }

  function valid(s) {
    return session === s && s.id === api.id() && s.video === api.video() && api.available();
  }

  async function start() {
    const video = api.video();
    if (!video || !api.id()) return announce('Audio');
    const s = session = { video, id: api.id(), events: new AbortController(), seq: 0 };
    api.reset();
    refresh(anchor);
    announce('Loading');
    try {
      s.context = new AudioContext();
      s.context.resume().catch(() => { if (session === s) stop('Audio'); });
      if (api.prepareCaptions) {
        const off = await api.prepareCaptions(s);
        if (session!==s) return;
        if (!valid(s)) return stop();
        if (!off) return stop('CC');
      }
      s.port = browser.runtime.connect({ name: 'ytbbi-voice' });
      // A cold start or a long pause can exceed the event page idle timeout.
      s.keepAlive = setInterval(() => {
        try { s.port.postMessage({ keepAlive: true }); }
        catch { if (session === s) stop('Offline'); }
      }, 10000);
      s.port.onDisconnect.addListener(() => { if (session === s) stop('Offline'); });
      s.timer = setTimeout(() => { if (session === s) stop('Offline'); }, 90000);
      s.port.onMessage.addListener(msg => {
        if (session!==s || s.id!==api.id()) return;
        if (msg.seq!=null && msg.seq!==s.seq) return;
        if (msg.error) return stop(msg.error === 'language' ? 'Language' : 'Failed');
        if (msg.connected) {
          s.port.postMessage({ target: api.target(), source: api.source() });
        } else if (msg.ready) {
          clearTimeout(s.timer);
          s.ready=true;
          s.watch=setInterval(check,400);
          check();
          if (session===s) announce('Ready');
        } else if (msg.seq === s.seq) {
          s.reply?.(msg);
        }
      });
    } catch { if (session===s) stop('Failed'); }
  }

  function capture(s) {
    const { video, context } = s;
    const stream = s.stream = (video.captureStream || video.mozCaptureStream).call(video);
    for (const track of stream.getAudioTracks()) {
      track.addEventListener('ended', () => { if (session === s) check(); }, { signal:s.events.signal });
    }
    if (!stream.getAudioTracks().length) throw Error('Missing audio track');
    const source = s.source = context.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    // Firefox content scripts cannot rely on the page allowing an AudioWorklet module.
    const node = s.node = context.createScriptProcessor(4096, 1, 1);
    source.connect(node);
    node.connect(context.destination); // silent output, original playback stays intact
    const options = {signal:s.events.signal};
    const ad = () => api.ad?.() || api.player()?.classList.contains('ad-showing');
    let lastChinese=false;
    // YouTube may append several minutes ahead. Retain bounded PCM
    // (~18 MiB maximum) but only run inference within the next 22 s.
    const audioHorizon=360, maxChunks=192;
    let epoch=0, active, pending=[], current, future=[], cues=[], shown=null;
    function display(msg) {
      if (msg.single || (msg.single==null && /^zh/i.test(api.target()) &&
          /\p{Script=Han}/u.test(msg.original) && !/[\u3040-\u30ff\uac00-\ud7af]/u.test(msg.original))) {
        const text=msg.translation || msg.original;
        msg=api.showTranslation() ? {original:'',translation:text} : {original:text,translation:''};
      }
      api.render(msg);
    }
    function tick() {
      if (!valid(s) || ad() || video.seeking) return;
      const now=video.currentTime;
      const cue=cues.find(c=>c.start<=now && now<c.end);
      if (cue!==shown) {
        clearTimeout(s.expire);
        if (cue) display(cue.msg);
        else if (shown) api.clear();
        shown=cue;
      }
      pump();
    }
    function pump() {
      if (active || !valid(s) || ad() || video.seeking) return;
      const now=video.currentTime;
      future=future.filter(c=>c.end>now && c.start<now+audioHorizon);
      // Give live finals priority while a buffered track is warming up.
      active=pending.shift() || (future[0]?.start<now+22 && future.shift()) || current;
      if (!active) return;
      if (active===current) current=null;
      const bytes=new Uint8Array(active.pcm.buffer,active.pcm.byteOffset,active.pcm.byteLength);
      let raw='';
      for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
      s.port.postMessage({seq:++s.seq,pcm:btoa(raw)});
      s.timer=setTimeout(()=>{if(valid(s))stop('Failed');},30000);
    }
    s.reply=msg=>{
      clearTimeout(s.timer);
      const job=active;
      active=null;
      if (job && job.epoch===epoch && !ad() && msg.original) {
        if (job.start!=null) {
          cues.push({start:job.start,end:job.end,msg});
          cues=cues.filter(c=>c.end>video.currentTime-35).slice(-64);
        } else if (!shown && (job.final || (job.utterance===utterance && (!lastChinese || msg.single)))) {
          if (job.final) lastChinese=!!msg.single;
          if (job.final && performance.now()-job.queued>3500) return tick();
          display(msg);
          clearTimeout(s.expire);
          s.expire=setTimeout(()=>{if(valid(s)&&!shown)api.clear();},job.final?3200:2200);
        }
      }
      tick();
    };
    const pcm=new Int16Array(16000*3);
    let utterance=0,offset=0,count=0,silence=0,spoken=false,quiet=0,next=12800;
    function reset() {if(count) utterance++; count=silence=0;spoken=false;next=12800;}
    function flush() {
      current=null;
      if (spoken && count>=6400 && !shown) {
        pending.push({pcm:pcm.slice(0,count),epoch,queued:performance.now(),final:true});
        if(pending.length>2) pending.shift();
        pump();
      }
      reset();
    }
    function invalidate(event) {
      epoch++;lastChinese=false;reset();current=null;pending=[];shown=null;
      future=event?.type==='seeking' ? future.filter(c=>c.end>video.currentTime && c.start<video.currentTime+audioHorizon) : [];
      for (const job of future) job.epoch=epoch;
      if (event?.type==='seeking' && active?.start!=null && active.end>video.currentTime) active.epoch=epoch;
      clearTimeout(s.expire);api.clear();
    }
    video.addEventListener('pause',flush,options);
    video.addEventListener('seeking',invalidate,options);
    video.addEventListener('seeked',tick,options);
    video.addEventListener('timeupdate',tick,options);
    let wasAd=false;
    s.clock=setInterval(()=>{
      if(!valid(s))return;
      if(!!ad()!==wasAd){wasAd=!!ad();invalidate();cues=[];}
      tick();
    },40);
    if(!api.live()) {
      const request=()=>window.dispatchEvent(new Event('ytbbi-buffer-on'));
      s.renew=setInterval(request,8000);
      s.events.signal.addEventListener('abort',()=>window.dispatchEvent(new Event('ytbbi-buffer-off')));
      let decoding=0;
      window.addEventListener('message',async e=>{
        const d=e.data;
        if(e.source!==window || e.origin!==location.origin || d?.type!=='YTBBI_BUFFER' ||
           !valid(s) || ad() || api.live() || d.url!==video.currentSrc ||
           !Number.isFinite(d.start) || Math.abs(d.start-video.currentTime)>audioHorizon ||
           Object.prototype.toString.call(d.bytes)!=='[object ArrayBuffer]' || d.bytes.byteLength>4194304 || decoding>=4) return;
        const gen=epoch;
        decoding++;
        try {
          // Copy into the extension realm before Firefox detaches the buffer.
          const local=new Uint8Array(d.bytes.byteLength);
          local.set(new Uint8Array(d.bytes));
          const buffer=await new OfflineAudioContext(1,1,16000).decodeAudioData(local.buffer);
          if(options.signal.aborted||!valid(s)||gen!==epoch||ad()||buffer.duration>90)return;
          const data=buffer.getChannelData(0);
          for(let i=0;i<data.length && future.length<maxChunks;) {
            let end=Math.min(i+48000,data.length);
            // Split near the quietest 40 ms in the last second.
            let min=Infinity;
            for(let j=i+32000;j+640<Math.min(i+48000,data.length-6400);j+=640){
              let energy=0;
              for(let k=j;k<j+640;k++)energy+=data[k]*data[k];
              if(energy<min){min=energy;end=j+320;}
            }
            // Trim quiet edges for display only. Keep the full ASR context.
            let left=i, right=end, peak=0;
            for(let k=i;k<end;k++) peak=Math.max(peak,Math.abs(data[k]));
            const threshold=Math.max(.001,peak*.035);
            while(left<end && Math.abs(data[left])<threshold) left++;
            while(right>left && Math.abs(data[right-1])<threshold) right--;
            const start=d.start+Math.max(i,left-960)/16000;
            const finish=d.start+Math.min(end,right+2400)/16000;
            if(right-left>=640 && end-i>=6400 && finish>video.currentTime && ![...cues,...future,active].some(c=>Math.abs(c?.start-start)<.1)){
              const samples=Int16Array.from(data.subarray(i,end),v=>Math.max(-32768,Math.min(32767,v*32767)));
              if(samples.some(v=>Math.abs(v)>32))future.push({pcm:samples,epoch,start,end:finish});
            }
            i=end;
          }
          future.sort((a,b)=>a.start-b.start);
          pump();
        } catch { /* Incomplete or unsupported WebM: keep streaming. */ }
        finally {decoding--;}
      },options);
      request();
    }
    node.onaudioprocess = event => {
      if (!valid(s)) return;
      if (video.paused || video.seeking || ad() || shown) {
        reset();current=null;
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
      if (spoken && count >= 6400 && silence >= 0.28) flush();
      else if (spoken && count >= next && count < pcm.length-4000) {
        current={pcm:pcm.slice(0,count),epoch,utterance};
        next=count+12800;
        pump();
      }
    };
  }
  // Only an explicit resume click in this same tab can start the next page.
  if (api.recover && location.pathname==='/watch' && new URL(location.href).searchParams.has('t')) {
    const initialId=new URL(location.href).searchParams.get('v');
    let cancelled=false;
    window.addEventListener('pagehide',()=>{cancelled=true;},{once:true});
    browser.runtime.sendMessage({type:'YTBBI_RESUME_TAKE',id:initialId}).then(ok=>{
      if (!ok) return;
      let attempts=0;
      const timer=setInterval(()=>{
        if (cancelled || session || api.id()!==initialId || ++attempts>180) return clearInterval(timer);
        const v=api.video();
        if (!api.available() || !anchor?.isConnected || !v || v.readyState<1 ||
            api.player()?.classList.contains('ad-showing')) return;
        clearInterval(timer);
        start();
      },350);
    }).catch(()=>{});
  }
  window.addEventListener('pagehide', () => stop());
  return { refresh, stop, toggle, noteCaption, available: api.available, get active() { return !!session; }, get loading() { return !!session && !session.node; },
    check };
};
