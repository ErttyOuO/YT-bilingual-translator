// Use UTF-16 offsets for DOM Range but compare whole Unicode characters.
function revisionRanges(previous,current) {
  const a=Array.from(previous), b=Array.from(current);
  let start=0,end=b.length,oldEnd=a.length;
  while (start<end && a[start]===b[start]) start++;
  while (end>start && oldEnd>start && a[oldEnd-1]===b[end-1]) { end--; oldEnd--; }
  if (start===end) return [];
  const left=b.slice(0,start).join('').length;
  const m=oldEnd-start,n=end-start;
  if (!m || m*n>16384) return [[left,left+b.slice(start,end).join('').length]];
  const lengths=Array.from({length:m+1},()=>new Uint16Array(n+1));
  for(let i=m-1;i>=0;i--) for(let j=n-1;j>=0;j--) {
    lengths[i][j]=a[start+i]===b[start+j] ? 1+lengths[i+1][j+1]
      : Math.max(lengths[i+1][j],lengths[i][j+1]);
  }
  const ranges=[];
  let pos=left;
  for(let i=0,j=0;j<n;) {
    const char=b[start+j];
    if (i<m && a[start+i]===char) i++;
    else if (i<m && lengths[i+1][j]>=lengths[i][j+1]) { i++;continue; }
    else if (ranges.at(-1)?.[1]===pos) ranges.at(-1)[1]+=char.length;
    else ranges.push([pos,pos+char.length]);
    pos+=char.length;
    j++;
  }
  return ranges;
}

function markRevision(field,previous) {
  if (!previous || previous===field.textContent) return;
  const ranges=revisionRanges(previous,field.textContent).reverse();
  if (!ranges.length) return;
  const walker=document.createTreeWalker(field,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let offset=0;
  for (const node of nodes) {
    const size=node.length;
    // Right to left so splitting a node preserves earlier offsets and word buttons.
    for (const [left,right] of ranges) {
      const from=Math.max(0,left-offset), to=Math.min(node.length,right-offset);
      if (from>=to) continue;
      const span=document.createElement('span');
      span.className='ytbbi-revision';
      const range=document.createRange();
      range.setStart(node,from);
      range.setEnd(node,to);
      range.surroundContents(span);
    }
    offset+=size;
  }
}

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
  const sources = {auto:'', zh:'中文', en:'English', ja:'日本語', ko:'한국어', es:'Español',
    fr:'Français', de:'Deutsch', it:'Italiano', pt:'Português', vi:'Tiếng Việt', ar:'العربية',
    el:'Ελληνικά', nl:'Nederlands', pl:'Polski'};
  let picker, lastSource='auto';
  const storage=(globalThis.browser || globalThis.chrome)?.storage?.local;
  async function savedSource() {
    try {
      const code=(await storage?.get('voiceInputLanguage'))?.voiceInputLanguage;
      if (Object.hasOwn(sources,code)) lastSource=code;
    } catch { /* Private windows may only have this tab's choice. */ }
    return lastSource;
  }
  function closePicker() {
    if (!picker) return;
    picker.dialog.close();
    picker.dialog.remove();
    picker=null;
  }
  async function chooseSource() {
    if (picker) return;
    const id=api.id();
    const dialog=document.createElement('dialog');
    picker={id,dialog};
    const previous=await savedSource();
    const speech=await storage?.get(['voiceEngine','transcribeModel','voiceMode','speechReview','localReview','speechLive']).catch(()=>({}));
    const realtime=speech?.speechLive!==false && api.live?.();
    const model=speech?.voiceEngine==='gemini' ? (realtime ? 'gemini-transcribe-live-1' : speech.transcribeModel) : '';
    const review=!!(model ? speech?.speechReview : speech?.localReview);
    const mode=!model && ['adaptive','game','song'].includes(speech?.voiceMode) ? speech.voiceMode:'normal';
    if (picker?.dialog!==dialog) return;
    if (!api.available() || id!==api.id() || session) return closePicker();
    dialog.className='ytbbi-language-dialog';
    dialog.setAttribute('aria-label',label('Input'));
    const field=document.createElement('label');
    field.textContent=label('Input');
    const select=document.createElement('select');
    for (const [code,name] of Object.entries(sources)) select.add(new Option(name || label('Auto'),code));
    select.value=previous;
    field.append(select);
    const actions=document.createElement('div');
    const cancel=document.createElement('button'), confirm=document.createElement('button');
    cancel.type=confirm.type='button';
    cancel.textContent=label('Cancel');
    confirm.textContent=label('Confirm');
    confirm.className='ytbbi-confirm';
    actions.append(cancel,confirm);
    dialog.append(field);
    if (model) {
      const note=document.createElement('small');
      note.textContent=model+' · '+label(realtime?'StreamConfirm':'CloudConfirm');
      dialog.append(note);
    }
    if (!model && mode!=='normal') {
      const note=document.createElement('small');
      note.textContent=api.t('mode'+mode[0].toUpperCase()+mode.slice(1));
      dialog.append(note);
    }
    if (review && (model || /^zh/i.test(api.target()))) {
      const note=document.createElement('small');
      note.textContent=label('ReviewOn');
      dialog.append(note);
    }
    dialog.append(actions);
    for(const type of ['click','keydown','keyup','pointerdown']) dialog.addEventListener(type,e=>e.stopPropagation());
    dialog.oncancel=cancel.onclick=closePicker;
    confirm.onclick=e=>{
      if (!e.isTrusted || picker?.dialog!==dialog) return;
      const code=select.value;
      closePicker();
      if (!Object.hasOwn(sources,code) || session || !api.available() || api.id()!==id) return;
      lastSource=code;
      storage?.set({voiceInputLanguage:code})?.catch(()=>{});
      start(code,model,mode,review);
    };
    (document.fullscreenElement || document.body).append(dialog);
    dialog.showModal();
    confirm.focus();
  }
  function toggle() {
    if (session) stop();
    else if (api.available()) chooseSource();
  }
  const label = key => api.t('voice' + key);
  const announce = (key,suffix="") => {
    clearTimeout(noticeTimer);
    notice?.remove();
    notice = document.createElement('div');
    notice.className = 'ytbbi-voice-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = label(key)+suffix;
    api.player().append(notice);
    if (key === 'Offline' || key==='Vocals') {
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
    closePicker();
    const s = session;
    if (!s) { notice?.remove(); return; }
    session = null;
    s.restoreCaptions?.();
    clearTimeout(s.timer);
    clearTimeout(s.expire);
    clearInterval(s.keepAlive);
    clearInterval(s.watch);
    release(s);
    s.reviewPort?.disconnect();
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
    if (s.streaming && session===s) s.port.postMessage({reset:true,generation:++s.generation});
    s.liveReply=null;
    s.events.abort();
    s.source?.disconnect();
    if (s.node) { s.node.onaudioprocess=null; s.node.disconnect(); }
    s.stream?.getTracks().forEach(track=>track.stop());
    s.track=s.source=s.stream=s.node=s.reply=null;
    ++s.seq;
  }

  function check() {
    if (picker && (picker.id!==api.id() || !api.available())) closePicker();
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
    // A live track can remain in the stream after Firefox stops delivering callbacks.
    if (s.node && api.live() && video && !video.paused && !video.seeking && !api.ad?.()) {
      if (s.context.state==='suspended') s.context.resume().catch(()=>{});
      if (performance.now()-s.lastAudio>4500 && video.currentTime>s.audioAt+2) s.retrySilent=true;
    }
    if (s.retrySilent || s.video!==video || s.stream &&
        (!s.track || s.track.readyState==='ended' || !s.stream.getAudioTracks().includes(s.track))) {
      s.retrySilent=false;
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

  async function start(source,model='',mode='normal',review=false) {
    const video = api.video();
    if (!video || !api.id()) return announce('Audio');
    const s = session = { video, inputLanguage:source, id: api.id(), events: new AbortController(), seq: 0 };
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
      s.cloud=!!model;
      s.timed=model==="gemini-3.5-transcribe" && !api.live?.();
      s.streaming=model==='gemini-transcribe-live-1';
      s.generation=0;
      s.mode=mode;
      if (review && (source==='zh' || source==='auto') && /^zh/i.test(api.target())) {
        const port=s.reviewPort=browser.runtime.connect({name:'ytbbi-review'});
        const pending=new Map();
        let count=0;
        s.review=(original,previous,next)=>new Promise(resolve=>{
          const id=++count;
          const timer=setTimeout(()=>finish(null),1750);
          function finish(value){clearTimeout(timer);pending.delete(id);resolve(value);}
          pending.set(id,finish);
          try {port.postMessage({id,original,previous,next});}
          catch {finish(null);}
        });
        port.onMessage.addListener(({id,result})=>pending.get(id)?.(result));
        port.onDisconnect.addListener(()=>{
          for (const finish of pending.values()) finish(null);
          s.reviewPort=s.review=null;
        });
      }
      if (model) s.usage={model,seconds:0,requests:0};
      s.port = browser.runtime.connect({ name: model ? 'ytbbi-transcribe' : 'ytbbi-voice' });
      // A cold start or a long pause can exceed the event page idle timeout.
      s.keepAlive = setInterval(() => {
        try { s.port.postMessage({ keepAlive: true }); }
        catch { if (session === s) stop(s.cloud?'CloudError':'Offline'); }
      }, 10000);
      s.port.onDisconnect.addListener(() => { if (session === s) stop(s.cloud?'CloudError':'Offline'); });
      s.timer = setTimeout(() => { if (session === s) stop(s.cloud?'CloudError':'Offline'); }, 90000);
      s.port.onMessage.addListener(msg => {
        if (session!==s || s.id!==api.id()) return;
        if (msg.seq!=null && msg.seq!==s.seq) return;
        if (!s.cloud && (msg.error==='vocals' || (msg.ready && mode!=='normal' && msg.mode!==mode))) return stop('Vocals');
        if (s.cloud && msg.waitMs) {
          clearTimeout(s.timer);
          s.setWaiting?.(true);
          announce('CloudWait',' · '+Math.ceil(msg.waitMs/1000));
          if (s.streaming) s.coolUntil=performance.now()+msg.waitMs;
          if (!s.streaming) s.timer=setTimeout(()=>{if(valid(s))stop('CloudQuota');},msg.waitMs+65000);
          return;
        }
        if (s.cloud && msg.attempt) {
          s.setWaiting?.(false);
          s.usage.requests++;
          if (msg.attempt>1) s.usage.seconds+=msg.seconds;
          return;
        }
        if (msg.error==='daily') return stop('CloudDay');
        if (msg.error && s.cloud) return stop(msg.error==='quota'?'CloudQuota':'CloudError');
        if (msg.reviewSkipped && !s.reviewWarned) {s.reviewWarned=true;announce('ReviewSkipped');}
        if (msg.translationFailed && !s.warned) { s.warned=true; announce('CloudTranslation'); }
        if (msg.error) return stop(msg.error === 'language' ? 'Language' : 'Failed');
        if (msg.connected) {
          s.port.postMessage({ target: api.target(), source, ...(model ? {model,playerReview:!!s.review} : {mode}) });
        } else if (msg.ready) {
          clearTimeout(s.timer);
          s.phrasePairs=msg.phrasePairs===true;
          s.ready=true;
          s.watch=setInterval(check,400);
          check();
          if (session===s) announce('Ready');
        } else if (msg.stream && s.streaming) {
          if (msg.generation===s.generation) s.liveReply?.(msg);
        } else if (msg.seq === s.seq) {
          s.reply?.(msg);
        }
      });
    } catch { if (session===s) stop('Failed'); }
  }

  // Search 20 ms frames for a breath. Prefer longer pauses and avoid
  // stranding an unrecognizable sliver at the end of a WebM cluster.
  function phraseEnd(data,start) {
    const limit=Math.min(start+80000,data.length);
    if (limit-start<=32000) return limit;
    let best=Infinity, cut=limit, energy=0;
    const last=Math.min(limit,data.length-12800);
    for(let i=start+32000;i+320<=last;i+=320) {
      let sum=0;
      for(let j=i;j<i+320;j++) sum+=data[j]*data[j];
      energy=energy*.65+sum;
      if(i>=start+35200 && energy<.004) return i+160;
      if(i>=start+51200 && energy<best) {best=energy;cut=i+160;}
    }
    return limit===data.length ? limit : cut;
  }

  function capture(s) {
    const { video, context } = s;
    const stream = s.stream = (video.captureStream || video.mozCaptureStream).call(video);
    // Keep the player's own tracks untouched. Only release captured video copies.
    const audioOnly=track=>{ if (track.kind==='video') track.stop(); };
    stream.getVideoTracks?.().forEach(audioOnly);
    // A MediaStream constructed from getAudioTracks() is only a snapshot.
    // Follow Twitch's replacement audio track even when the old one stays live.
    const options = {signal:s.events.signal};
    const observed = new WeakSet();
    function route(preferred) {
      if (s.stream!==stream || session!==s || options.signal.aborted) return;
      const tracks=stream.getAudioTracks().filter(t=>t.readyState!=='ended');
      for (const t of tracks) {
        if (observed.has(t)) continue;
        observed.add(t);
        t.addEventListener('ended',()=>route(),options);
        t.addEventListener('mute',()=>route(),options);
        t.addEventListener('unmute',()=>route(t),options);
      }
      const audible=t=>tracks.includes(t) && !t.muted && t.enabled!==false;
      const next=audible(preferred) ? preferred : audible(s.track) ? s.track :
        tracks.find(audible) || tracks[0];
      if (!next || next===s.track) return;
      const source=context.createMediaStreamSource(new MediaStream([next]));
      source.connect(node);
      s.source?.disconnect();
      if (s.track) {
        if (api.live()) invalidate();
        else reset();
        s.silenceRetried=false;
      }
      s.source=source;
      s.track=next;
      zeroSamples=0;
      s.lastAudio=performance.now();
      s.audioAt=video.currentTime;
    }
    // Firefox content scripts cannot rely on the page allowing an AudioWorklet module.
    const node = s.node = context.createScriptProcessor(s.streaming ? 2048 : 4096, 1, 1);
    node.connect(context.destination); // silent output, original playback stays intact
    const ad = () => api.ad?.() || api.player()?.classList.contains('ad-showing');
    // YouTube may append several minutes ahead. Retain bounded PCM
    // (~18 MiB maximum) but only run inference within the next 22 s.
    const audioHorizon=360, maxChunks=192;
    let warm=false, covered=[];
    let epoch=0, active, pending=[], future=[], cues=[], shown=null;
    // Only final, same-language Chinese captions enter this session's context.
    // Keep native source/translation pairs intact for all other languages.
    let history=[],lastLiveAt=0;
    const reviewText=msg=>msg.single && /^zh/i.test(api.target()) &&
      (msg.translation || msg.original || '').trim().slice(0,101);
    async function revise(msg,previous,next,allowed) {
      const text=reviewText(msg);
      if (!text || text.length>100 || !/\p{Script=Han}/u.test(text) || /[ぁ-ヿ가-힣]/u.test(text)) return;
      const value=await s.review(text,previous,next);
      if (!valid(s) || s.stream!==stream || !allowed()) return;
      if (!value) {
        if (!s.reviewWarned) {s.reviewWarned=true;announce('ReviewSkipped');}
        return;
      }
      if (value!==text) {msg.original=value;msg.translation=value;}
    }
    function reviewCue(cue,next='') {
      if (!s.review || !cue || cue.reviewed || cue.start<=video.currentTime || !cue.sourceText) return;
      cue.reviewed=true;
      const generation=epoch;
      const previous=[];
      let start=cue.start;
      for (let k=cues.indexOf(cue)-1;k>=0 && previous.length<6;k--) {
        const prior=cues[k];
        if (start-prior.end>3 || prior.end>start+.05 || prior.generation!==epoch) break;
        if (prior.sourceText) previous.unshift(prior.sourceText);
        start=prior.start;
      }
      revise(cue.msg,previous,next,()=>epoch===generation && cue!==shown &&
        cue.start>video.currentTime && cues.includes(cue));
    }
    // Interim transcripts are cumulative. Keep full text for review and translation.
    function liveWindow(text) {
      if (!text) return text;
      const cjk=/[\p{Script=Han}ぁ-ヿ]/u.test(text);
      if (cjk) text=text.replace(/([\p{Script=Han}]) +(?=\p{Script=Han})/gu,'$1')
        .replace(/(\p{Script=Han})[,，] *(?=\p{Script=Han})/gu,'$1，');
      const limit=cjk?38:92;
      while (text.length>limit) {
        const head=text.slice(0,limit-5);
        const split=Math.max(head.search(/[，。！？、,.!?][^，。！？、,.!?]*$/u),head.lastIndexOf(' '));
        let cut=split>=limit/3?split+1:Math.floor(limit*.65);
        if (/[\uDC00-\uDFFF]/.test(text[cut])) cut++;
        text=text.slice(cut).trimStart();
      }
      return text;
    }
    function display(msg,previous) {
      if (s.streaming) msg={...msg,original:liveWindow(msg.original),translation:liveWindow(msg.translation)};
      if (msg.single || (msg.single==null && /^zh/i.test(api.target()) &&
          /\p{Script=Han}/u.test(msg.original) && !/[\u3040-\u30ff\uac00-\ud7af]/u.test(msg.original))) {
        const converted=msg.single && msg.original && api.convertSingle?.(msg.original);
        const text=converted || msg.translation || msg.original;
        msg=api.showTranslation() ? {original:'',translation:text} : {original:text,translation:''};
      }
      api.render(msg);
      const fields=api.fields?.();
      if (fields) for (const field of fields) {
        if (!field) continue;
        if (api.live() && field.textContent && !previous?.get(field) && field.animate &&
            !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
          field.animate([{opacity:0,transform:'translateY(.38em)'},{opacity:1,transform:'translateY(0)'}],
            {duration:185,easing:'cubic-bezier(.2,.75,.25,1)'});
        }
        if (!s.streaming || !previous) markRevision(field,previous?.get(field) || '');
      }
      return new Map((fields || []).filter(Boolean).map(field=>[field,field.textContent]));
    }
    // A decoded WebM cue is immutable once visible. Use the same phrase
    // boundaries as YouTube CC to join adjacent ASR results before playback.
    function cache(job,msg,finalized=false) {
      const now=video.currentTime;
      const prev=cues.at(-1);
      const gap=prev ? job.start-prev.end : Infinity;
      if (!(s.review && msg.single) && !finalized && prev && !prev.finalized && prev.start>now && gap>=0 && gap<.55 && job.end-prev.start<=6.5 &&
          prev.msg.single===msg.single && !!prev.msg.translation===!!msg.translation) {
        const joined=api.joinVoice?.(prev,{start:job.start,end:job.end,msg});
        if (joined) {
          prev.msg=joined;
          prev.end=job.end;
          return;
        }
      }
      const text=s.review && reviewText(msg);
      const sourceText=text && text.length<=100 ? text : '';
      if (s.review && prev?.generation===epoch) reviewCue(prev,gap>=0 && gap<=3 ? sourceText : '');
      cues.push({start:job.start,end:job.end,msg,finalized,sourceText,generation:epoch});
      cues=cues.filter(c=>c.end>now-35).slice(-64);
    }

    // A preview and its corrections share one phrase number. Never diff
    // unrelated phrases, even when they happen to begin with the same words.
    let lastPhrase, lastText;
    const ambient=/^(?:[♪♫♬🎵🎶\s]+|[\[【(（]\s*(?:music|background music|sound effects?|game audio|applause|音樂|音乐|音楽|効果音|音效|BGM)\s*[\]】)）])$/iu;
    let ready=[], holdUntil=0, lastLine=null;
    // Each interim is the current hypothesis, never a suffix to append.
    let interim=false,revision=0;
    if (s.streaming) s.liveReply=msg=>{
      if (!valid(s) || s.stream!==stream || ad() || video.seeking || video.paused ||
          !msg.original?.trim() || ambient.test(msg.original.trim())) return;
      const id=++revision;
      const sameTurn=interim || msg.update;
      interim=!msg.final;
      if (lastLine?.original!==msg.original || lastLine?.translation!==msg.translation) {
        lastText=display(msg,sameTurn?lastText:null);
        lastLine=msg;
      }
      clearTimeout(s.expire);
      s.expire=setTimeout(()=>{
        if (valid(s) && id===revision) {lastLine=null;lastText=null;interim=false;api.clear();}
      },3600);
      if (!msg.final || msg.update || !s.review || !msg.single) return;
      const text=reviewText(msg);
      if (performance.now()-lastLiveAt>9000) history=[];
      lastLiveAt=performance.now();
      revise(msg,history,'',()=>revision===id).then(()=>{
        if (revision===id && lastLine===msg && msg.original!==text) lastText=display(msg,lastText);
      });
      history=[...history,text].slice(-6);
    };
    function present() {
      const time=performance.now();
      while (ready.length && time-ready[0].queued>5000) ready.shift();
      if (shown || time<holdUntil || !ready.length) return;
      if (ready[0].reviewing && time-ready[0].reviewStart<1600 && time-ready[0].queued<4000) return;
      const {msg,phrase,preview}=ready.shift();
      // A speculative rewrite can flicker before the final. Keep the
      // readable line if the next guess replaces most of its translation.
      if (preview && lastPhrase===phrase && lastLine?.translation && msg.translation) {
        const changed=revisionRanges(lastLine.translation,msg.translation)
          .reduce((sum,[l,r])=>sum+r-l,0);
        if (changed>msg.translation.length*.65 && !msg.translation.startsWith(lastLine.translation)) return;
      }
      if (lastLine?.original===msg.original && lastLine?.translation===msg.translation) {
        lastPhrase=phrase;
        return;
      }
      lastLine=msg;
      lastText=display(msg,lastPhrase===phrase ? lastText : null);
      lastPhrase=phrase;
      holdUntil=time+(api.live()?750:950);
      clearTimeout(s.expire);
      s.expire=setTimeout(()=>{
        if(valid(s)&&!shown){lastLine=null;api.clear();}
      },api.live()?3600:5200);
    }
    function tick() {
      if (!valid(s) || ad() || video.seeking) return;
      const now=video.currentTime;
      if (s.cloud && active?.end<=now && !active.obsolete && active.waiting) {
        active.obsolete=true;
        s.port.postMessage({cancel:s.seq});
      }
      const tail=cues.at(-1);
      if (s.review && tail?.generation===epoch && tail.start-now<=2*Math.max(1,video.playbackRate || 1)) reviewCue(tail);
      const cue=cues.find(c=>c.start<=now && now<c.end);
      // Protect the last warm-up phrase during handoff, but leave at
      // least 1.2 seconds for the incoming timed line when possible.
      if (cue && !shown && lastLine && performance.now()<holdUntil &&
          (cue.end-now)/Math.max(.25,video.playbackRate || 1)>1.2) {
        pump();
        return;
      }
      // Do not flash a blank card across a short breath between cached cues.
      if (!cue && shown && now>=shown.end && now-shown.end<.35 &&
          cues.some(c=>c.start>now && c.start-shown.end<=.35)) {
        pump();
        return;
      }
      if (cue!==shown) {
        clearTimeout(s.expire);
        if (cue) {
          // Discard streaming work that would overwrite the timed track.
          reset();ready=[];pending=[];lastLine=null;holdUntil=0;
          if (active && active.start==null) active.obsolete=true;
        }
        if (cue) display(cue.msg);
        else if (shown) api.clear();
        shown=cue;
      }
      present();
      pump();
    }
    function encodeAudio(job) {
      const bytes=new Uint8Array(job.pcm.buffer,job.pcm.byteOffset,job.pcm.byteLength);
      if (bytes.toBase64) return bytes.toBase64();
      let raw='';
      for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
      return btoa(raw);
    }
    function pump() {
      if (active || (!pending.length && !future.length) || !valid(s) || ad() || video.seeking) return;
      const now=video.currentTime;
      future=future.filter(c=>c.end>now && c.start<now+audioHorizon);
      // Give live finals priority while a buffered track is warming up.
      active=pending.shift() || (future[0]?.start<now+22 && future.shift());
      if (!active) return;
      active.sent=performance.now();
      const timed=s.timed && active.start!=null;
      if (timed) {
        // Stitch short adjacent WebM clusters only when the PCM clocks agree.
        while (warm && future.length && Math.abs(future[0].base-active.base-active.pcm.length/16000)<.002 &&
               active.pcm.length+future[0].pcm.length<=320000) {
          const more=future.shift(), joined=new Int16Array(active.pcm.length+more.pcm.length);
          joined.set(active.pcm); joined.set(more.pcm,active.pcm.length);
          active.pcm=joined;
          active.end=more.end;
        }
        warm=true;
      }
      const request={seq:++s.seq,pcm:encodeAudio(active),...(timed?{timed:true}:{})};
      const next=future[0];
      // Never wait for more audio or delay a live / warm-up result.
      if (s.phrasePairs && !api.live() && next && active.start>now+4*Math.max(1,video.playbackRate||1) &&
          next.start>=active.end && next.start-active.end<.35 && next.end-active.start<=9 &&
          next.start<now+22) {
        active.next=future.shift();
        request.nextPcm=encodeAudio(active.next);
      }
      s.port.postMessage(request);
      if (s.cloud) s.usage.seconds+=active.pcm.length/16000;
      s.timer=setTimeout(()=>{if(valid(s))stop('Failed');},s.cloud?65000:30000);
    }
    s.setWaiting=value=>{if(active)active.waiting=value;};
    s.reply=msg=>{
      clearTimeout(s.timer);
      const job=active;
      active=null;
      if (msg.expired) {pending=[];reset();}
      if (job && job.epoch===epoch && job.start==null) {
        turnaround=turnaround*.6+(performance.now()-job.sent)*.4;
      }
      if (job && job.epoch===epoch && !job.obsolete && !ad() && msg.timed && Number.isFinite(job.base)) {
        covered.push([job.base,job.base+job.pcm.length/16000]);
        covered=covered.filter(([,end])=>end>video.currentTime-35).slice(-48);
        for (const part of msg.timed) {
          if (!part.original || ambient.test(part.original)) continue;
          cache({start:job.base+part.start,end:job.base+part.end},part,true);
        }
        cues.sort((a,b)=>a.start-b.start);
      } else if (job?.next && job.epoch===epoch && !ad() && !job.obsolete && msg.parts) {
        const merged=msg.parts.length===1;
        for (const [index,part] of msg.parts.entries()) {
          if (!part.original?.trim()) continue;
          const timing=index ? job.next : job;
          cache({start:timing.start,end:merged ? job.next.end : timing.end},part,true);
        }
      } else if (job && !job.obsolete && job.epoch===epoch && !ad() && msg.original?.trim()) {
        if (job.start!=null) cache(job,msg);
        else if (!shown && !ambient.test(msg.original.trim()) && !(job.preview && (job.phrase!==phrase ||
            (s.inputLanguage==='zh' && !/\p{Script=Han}/u.test(msg.original))))) {
          ready=ready.filter(item=>item.phrase!==job.phrase);
          const item={msg,phrase:job.phrase,preview:job.preview,queued:job.queued};
          ready.push(item);
          if (s.review && !job.preview) {
            const text=reviewText(msg);
            if (performance.now()-lastLiveAt>9000) history=[];
            if (text && text.length<=100) {
              lastLiveAt=performance.now();
              item.reviewing=true;
              item.reviewStart=lastLiveAt;
              revise(msg,history,'',()=>job.epoch===epoch && ready.includes(item))
                .finally(()=>{item.reviewing=false;});
              history=[...history,text].slice(-6);
            }
          }
          if (ready.length>2) ready.shift();
        }
      }
      tick();
    };
    // The installed native host accepts 0.4–5 seconds of 16 kHz mono PCM.
    const pcm=new Int16Array(80000);
    let offset=0,count=0,silence=0,spoken=false,quiet=0,phrase=0;
    function reset() {
      phrase++;
      count=silence=framePower=cut=peakPower=valley=0;
      previewed=false;
      bestPower=Infinity;
      spoken=false;
    }
    function flush(end=count) {
      if (spoken && count>=6400 && !shown) {
        pending.push({pcm:pcm.slice(0,end),epoch,phrase,queued:performance.now()});
        if(pending.length>2) pending.shift();
        pump();
      }
      const tail=count-end;
      if (tail) pcm.copyWithin(0,end,count);
      reset();
      count=tail;
      spoken=tail>0;
    }
    function invalidate(event) {
      history=[];lastLiveAt=0;
      if (s.streaming) {
        revision++;interim=false;lastText=null;
        s.port.postMessage({reset:true,generation:++s.generation});
      }
      if (s.cloud && !s.streaming && active && (event?.type!=='seeking' || active.start==null || active.end<=video.currentTime || active.start>video.currentTime+22)) {
        active.obsolete=true;
        s.port.postMessage({cancel: s.seq});
      }
      warm=false;
      if (event?.type!=='seeking') covered=[];
      epoch++;reset();turnaround=0;offset=quiet=0;ready=[];lastLine=null;holdUntil=0;pending=[];shown=null;
      future=event?.type==='seeking' ? future.filter(c=>c.end>video.currentTime && c.start<video.currentTime+audioHorizon) : [];
      for (const job of future) job.epoch=epoch;
      if (event?.type==='seeking' && active?.start!=null && (active.next?.end ?? active.end)>video.currentTime) active.epoch=epoch;
      clearTimeout(s.expire);api.clear();
    }
    video.addEventListener('pause',()=>{ if(!ad()&&!video.seeking) s.streaming ? invalidate() : flush(); },options);
    video.addEventListener('seeking',invalidate,options);
    video.addEventListener('seeked',tick,options);
    video.addEventListener('timeupdate',tick,options);
    let wasAd=false;
    s.clock=setInterval(()=>{
      if(!valid(s))return;
      if(!!ad()!==wasAd){wasAd=!!ad();invalidate();cues=[];}
      tick();
    },api.live()?100:40);
    if(!api.live() && !s.streaming) {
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
            const base=d.start+i/16000;
            const end=phraseEnd(data,i);
            // Trim quiet edges for display only. Keep the full ASR context.
            let left=i, right=end, peak=0;
            for(let k=i;k<end;k++) peak=Math.max(peak,Math.abs(data[k]));
            const threshold=Math.max(.001,peak*.035);
            while(left<end && Math.abs(data[left])<threshold) left++;
            while(right>left && Math.abs(data[right-1])<threshold) right--;
            const start=d.start+Math.max(i,left-960)/16000;
            const finish=d.start+Math.min(end,right+2400)/16000;
            if(right-left>=640 && end-i>=6400 && finish>video.currentTime &&
                !(s.timed && [...covered,...[active,...future].filter(c=>c?.base!=null).map(c=>[c.base,c.base+c.pcm.length/16000])]
                  .some(([from,to])=>base>=from-.002 && base<to-.002)) && ![...cues,...future,active,active?.next].some(c=>Math.abs(c?.start-start)<.1)){
              const samples=Int16Array.from(data.subarray(i,end),v=>Math.max(-32768,Math.min(32767,v*32767)));
              if(samples.some(v=>Math.abs(v)>32))future.push({pcm:samples,epoch,base,start,end:finish});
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
    // Check energy in 20 ms frames, independent of ScriptProcessor block
    // boundaries. Keep the tail after a quiet cut for the next phrase.
    let previewed=false,turnaround=0,valley=0;
    let framePower=0, bestPower=Infinity, cut=0, peakPower=0;
    function frame(live) {
      const power=framePower/320;
      framePower=0;
      // Prefer sustained troughs over a single weak syllable in continuous speech.
      valley=.65*valley+power;
      peakPower=Math.max(peakPower*.97,power);
      const voiced=power>Math.max(1e-7,peakPower*.008);
      if (voiced) { spoken=true; silence=quiet=0; }
      else {
        silence+=.02;
        quiet+=.02;
        if (quiet>10) { announce('Quiet'); quiet=0; }
      }
      if (!spoken && silence>.4) { reset(); return; }
      // A short hesitation is often mid-clause. Give unbuffered VOD more
      // context, while keeping live latency and the native 5 s limit intact.
      const limit=live ? 43200 : pcm.length;
      const pause=live
        ? silence>=.32 || (silence>=.18 && count>=19200)
        : (silence>=.60 && count>=28800) || (silence>=.26 && count>=48000);
      if (spoken && count>=6400 && pause) {
        flush();
      } else if (count>=limit) {
        flush(cut || count);
      } else if (!s.cloud && (!s.mode || s.mode==='normal') && voiced && !active && !pending.length && !ready.length &&
                 (live ? !previewed && count>=19200 && count<=22400 &&
                    turnaround<(limit-count)/16-200 && power>peakPower*.02
                   : count===25600 || count===51200)) {
        previewed=true;
        // Send a snapshot only to an idle worker. Keep the full PCM for
        // correction and preserve the existing pause/low-energy cuts.
        pending.push({pcm:pcm.slice(0,count),epoch,phrase,preview:true,queued:performance.now()});
        pump();
      } else if (count>=limit-(live ? 12800 : 22400) && valley<bestPower) {
        cut=count;
        bestPower=valley;
      }
    }
    let zeroSamples=0;
    route();
    if (!s.track) throw Error('Missing audio track');
    stream.addEventListener?.('addtrack',e=>{
      if (e.track.kind==='video') audioOnly(e.track);
      else route(e.track);
    },options);
    stream.addEventListener?.('removetrack',()=>route(),options);
    node.onaudioprocess = event => {
      if (!valid(s)) return;
      s.lastAudio=performance.now();
      s.audioAt=video.currentTime;
      if (video.paused || video.seeking || ad() || shown || s.coolUntil>performance.now() ||
          (s.timed && (active?.base<=video.currentTime && active.end>=video.currentTime ||
            covered.some(([a,b])=>a<=video.currentTime && video.currentTime<b)))) {
        reset();
        return;
      }

      const data = event.inputBuffer.getChannelData(0);
      if (api.live() && !video.muted && video.volume!==0) {
        if (data.some(x=>x!==0)) {zeroSamples=0;s.silenceRetried=false;}
        else if ((zeroSamples+=data.length)>context.sampleRate*8 && !s.silenceRetried) {
          s.silenceRetried=s.retrySilent=true;
          return;
        }
      }
      const step = context.sampleRate / 16000;
      const live=api.live();
      let i = offset;
      for (; i < data.length; i += step) {
        let sum = 0;
        const end = Math.min(data.length, Math.floor(i + step));
        for (let j = Math.floor(i); j < end; ++j) sum += data[j];
        const sample = sum / (end - Math.floor(i));
        framePower += sample * sample;
        pcm[count++] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
        if (s.streaming) {
          if (count===1280) {
            s.port.postMessage({generation:s.generation,pcm:encodeAudio({pcm:pcm.subarray(0,count)})});
            s.usage.seconds+=count/16000;
            count=framePower=0;
          }
        } else if (count%320===0) frame(live);
      }
      offset = i - data.length;
    };
  }
  // Only an explicit resume click in this same tab can start the next page.
  if (api.recover && (location.pathname==='/watch' || /^\/live\/[\w-]{11}\/?$/.test(location.pathname)) && new URL(location.href).searchParams.has('t')) {
    const initialId=location.pathname==='/watch' ? new URL(location.href).searchParams.get('v')
      : location.pathname.match(/^\/live\/([\w-]{11})\/?$/)?.[1];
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
        savedSource().then(async source=>{
          const speech=await storage?.get(['voiceEngine','voiceMode','localReview']).catch(()=>({}));
          if (speech?.voiceEngine==='gemini' || (speech?.voiceMode && speech.voiceMode!=='normal')) {
            if (!cancelled && !session && !picker && api.id()===initialId && api.available()) chooseSource();
            return;
          }
          if (!cancelled && !session && !picker && api.id()===initialId && api.available()) start(source,'','normal',speech?.localReview);
        });
      },350);
    }).catch(()=>{});
  }
  window.addEventListener('pagehide', () => stop());
  return { refresh, stop, toggle, noteCaption, available: api.available, get speechUsage() { return session?.usage; }, get active() { return !!session; }, get loading() { return !!session && !session.node; },
    check };
};
