// Observe YouTube's WebM audio without changing the bytes passed to MSE.
(() => {
  if (!window.MediaSource || !window.SourceBuffer) return;
  // Only the page realm exposes the YouTube player API. Do not retry
  // unavailable videos, live streams, ad breaks or a different watch page.
  window.addEventListener('message', event => {
    const msg=event.data;
    if (event.source!==window || event.origin!==location.origin || msg?.type!=='YTBBI_RETRY_PLAYBACK') return;
    const id=location.pathname==='/watch' ? new URL(location.href).searchParams.get('v')
      : location.pathname.match(/^\/live\/([\w-]{11})\/?$/)?.[1];
    if (!id || id!==msg.videoId || !Number.isFinite(msg.seconds) || msg.seconds<1) return;
    const p=document.getElementById('movie_player');
    const response=p?.getPlayerResponse?.();
    if (!p || response?.playabilityStatus?.status!=='OK' || response.videoDetails?.videoId!==msg.videoId ||
        response.videoDetails.isLive || p.classList.contains('ad-showing') ||
        !p.querySelector('.ytbbi-voice[aria-pressed="true"]') ||
        !p.querySelector('.ytp-error')?.innerText?.trim() ||
        typeof p.loadVideoById!=='function') return;
    p.loadVideoById({videoId:msg.videoId,startSeconds:msg.seconds});
    if (Number.isFinite(msg.rate) && msg.rate>=0.25 && msg.rate<=4 && msg.rate!==1) {
      p.setPlaybackRate?.(msg.rate);
    }
  });
  const sources = new WeakMap(), tracks = new WeakMap();
  const create = URL.createObjectURL, add = MediaSource.prototype.addSourceBuffer;
  const append = SourceBuffer.prototype.appendBuffer;
  let until = 0, fragments = new WeakMap();
  window.addEventListener('ytbbi-buffer-on', () => { until = performance.now() + 15000; });
  window.addEventListener('ytbbi-buffer-off', () => { until = 0; fragments = new WeakMap(); });
  URL.createObjectURL = function (obj) {
    const url = create.apply(this, arguments);
    if (obj instanceof MediaSource) sources.set(obj, url);
    return url;
  };
  MediaSource.prototype.addSourceBuffer = function (type) {
    const sb = add.apply(this, arguments);
    if (/^audio\/webm/i.test(type)) tracks.set(sb, { media: this });
    return sb;
  };
  const limit = 4 * 1024 * 1024;
  function observe(sb, track, data) {
    let b = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer,data.byteOffset,data.byteLength) : new Uint8Array(data);
    const init = b[0]===0x1a && b[1]===0x45 && b[2]===0xdf && b[3]===0xa3;
    const enabled = performance.now() < until;
    if ((!init && !enabled) || b.length > limit) return;
    const url = sources.get(track.media);
    if (!init && (!url || document.querySelector('#movie_player video')?.currentSrc !== url)) return;
    const previous = fragments.get(sb);
    fragments.delete(sb);
    if (!init && previous && performance.now()-previous.at<15000 && previous.bytes.length+b.length<=limit) {
      const joined = new Uint8Array(previous.bytes.length+b.length);
      joined.set(previous.bytes);
      joined.set(b,previous.bytes.length);
      b=joined;
    }
    const view=new DataView(b.buffer,b.byteOffset,b.length);
    let pos=0;
    function findCluster() {
      while (pos+4<=b.length && view.getUint32(pos)!==0x1f43b675) pos++;
      if (pos+4>b.length) pos=b.length;
    }
    findCluster();
    if (init) track.init=pos<65536 ? b.slice(0,pos) : null;
    if (!enabled || !track.init || !url || document.querySelector('#movie_player video')?.currentSrc!==url) return;
    // WebM cluster sizes are EBML variable-length integers. A network
    // append can contain part of a cluster or multiple complete clusters.
    for(let n=0;n<32 && pos<b.length;n++) {
      const save=()=>fragments.set(sb,{bytes:b.slice(pos),at:performance.now()});
      if (pos+12>b.length) return save();
      const width=Math.clz32(b[pos+4])-23;
      if (width>8) return;
      let length=b[pos+4] & (255>>width);
      for(let k=1;k<width;k++) length=length*256+b[pos+4+k];
      let j=pos+4+width;
      if (length>limit || b[j]!==0xe7) return;
      const end=j+length;
      if (end>b.length) return save();
      const size=b[j+1]&127;
      if (!size || size>6 || j+2+size>end) return;
      let ms=0;
      for(let k=0;k<size;k++) ms=ms*256+b[j+2+k];
      const bytes=new Uint8Array(track.init.length+end-pos);
      bytes.set(track.init);
      bytes.set(b.subarray(pos,end),track.init.length);
      const start=ms/1000+sb.timestampOffset;
      window.postMessage({type:'YTBBI_BUFFER',url,start,bytes:bytes.buffer},location.origin,[bytes.buffer]);
      pos=end;
      findCluster();
    }
  }
  SourceBuffer.prototype.appendBuffer = function (data) {
    const result = append.apply(this, arguments);
    const track = tracks.get(this);
    if (track) {
      try { observe(this,track,data); } catch { fragments.delete(this); }
    }
    return result;
  };
})();
