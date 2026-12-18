// Background-only streaming transport. Never forward the credential or a socket error URL.
globalThis.createLiveASR = function ({key, source, signal, emit, fail, waiting}) {
  let socket, timer, started, generation = 0, ready = false, queue = [], retried = false;
  function close() {
    clearTimeout(timer);
    ready = false;
    const old = socket;
    socket = null;
    if (old) old.close();
  }
  let cooling=false, retries=0;
  function stop() { close(); queue = []; cooling=false; retries=0; }
  function recover(delay) {
    if (++retries>2 || delay>90000) { stop();fail('quota');return; }
    close();
    queue=[];
    cooling=true;
    waiting?.(delay);
    timer=setTimeout(()=>{cooling=false;},delay);
  }
  signal.addEventListener('abort',stop,{once:true});
  function error() {
    stop();
    if (!signal.aborted) fail();
  }
  function connect() {
    if (signal.aborted) return;
    close();
    const ws = socket = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key='+encodeURIComponent(key));
    ws.binaryType='arraybuffer';
    timer=setTimeout(error,12000);
    ws.onopen=()=>{
      if (socket!==ws) return;
      ws.send(JSON.stringify({setup:{model:'models/gemini-transcribe-live-1',
        generationConfig:{responseModalities:['TEXT']},
        inputAudioTranscription:{mode:'VERBATIM',languageCodes:source?[source]:[]}}}));
    };
    ws.onmessage=event=>{
      if (socket!==ws) return;
      try {
        const data=JSON.parse(typeof event.data==='string'?event.data:new TextDecoder().decode(event.data));
        if (data.error?.code===429 || data.error?.status==='RESOURCE_EXHAUSTED') {
          const details=data.error.details || [];
          if (details.some(d=>d.violations?.some(v=>/perday|daily/i.test(v.quotaId)))) {
            stop();fail('daily');return;
          }
          const retry=parseFloat(details.find(d=>d.retryDelay)?.retryDelay);
          return recover(retry>0 ? Math.ceil(retry*1000) : 5000*2**retries);
        }
        if (data.error) return error();
        if (data.setupComplete) {
          clearTimeout(timer);
          ready=true;
          started=Date.now();
          for (const pcm of queue) send(pcm);
          queue=[];
        }
        const content=data.serverContent;
        const final=content?.inputTranscription;
        const part=final || content?.interimInputTranscription;
        if (part?.text?.trim()) retries=0;
        if (part?.text?.trim()) emit(part.text.trim(),!!final,part.languageCode,generation);
        if (data.goAway) connect();
      } catch { error(); }
    };
    ws.onclose=()=>{
      if (socket!==ws || signal.aborted) return;
      if (!ready || retried) return error();
      retried=true;
      try { connect(); } catch { error(); }
    };
  }
  function send(pcm) {
    if (socket.bufferedAmount>128000) throw Error('slow live transport');
    socket.send(JSON.stringify({realtimeInput:{audio:{data:pcm,mimeType:'audio/pcm;rate=16000'}}}));
  }
  return message=>{
    if (signal.aborted) return;
    if (message.reset) { stop(); generation=message.generation; return; }
    if (typeof message.pcm!=='string' || !message.pcm.length || message.pcm.length>8192) throw Error('live frame');
    if (generation!==message.generation) { stop(); generation=message.generation; }
    if (cooling) return;
    if (!socket || (ready && Date.now()-started>=570000)) { retried=false; connect(); }
    if (ready) send(message.pcm);
    else if (queue.length<60) queue.push(message.pcm);
    else error();
  };
};
