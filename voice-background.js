// One Firefox native connection per profile. Route replies only to the
// originating document, even when several tabs use the same sequence numbers.
const voiceClients = new Map();
let voiceHost = null;
let nextVoiceId = 0;

function openVoiceHost() {
  const host = browser.runtime.connectNative('com.ytbbi.voice');
  let online = false;
  host.onMessage.addListener(({ id, result }) => {
    online = true;
    if (host !== voiceHost) return;
    voiceClients.get(id)?.postMessage(result);
  });
  host.onDisconnect.addListener(() => {
    if (host !== voiceHost) return;
    voiceHost = null;
    for (const port of voiceClients.values()) {
      if (online) port.disconnect();
      else manualVoice(port);
    }
    voiceClients.clear();
  });
  return host;
}

browser.runtime.onConnect.addListener(port => {
  if (port.name !== 'ytbbi-voice' || !port.sender?.tab) return;
  if (!browser.runtime.connectNative) return manualVoice(port);
  const id = ++nextVoiceId;
  const host = voiceHost ??= openVoiceHost();
  voiceClients.set(id, port);
  port.onDisconnect.addListener(() => {
    if (!voiceClients.delete(id)) return;
    if (!voiceClients.size) {
      voiceHost = null;
      host.disconnect();
    } else if(settings?.mode && settings.mode!=='normal') {
      host.postMessage({id,message:{action:'release'}});
    }
  });
  let settings;
  port.onMessage.addListener(message => {
    if (message.keepAlive || !voiceClients.has(id)) return;
    if (message.target) settings = { source: message.source, target: message.target, mode: message.mode || "normal" };
    host.postMessage({ id, message: { ...message, ...settings } });
  });
  port.postMessage({ connected: true });
});

// Compatibility for installations using the original manual service.
function manualVoice(port) {
  const socket = new WebSocket('ws://127.0.0.1:17863/voice');
  const deadline = setTimeout(() => socket.close(), 5000);
  port.onDisconnect.addListener(() => socket.close());
  socket.onopen = () => {
    clearTimeout(deadline);
    port.postMessage({ connected: true });
  };
  port.onMessage.addListener(message => {
    if (message.keepAlive) return;
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  });
  socket.onmessage = event => {
    try { port.postMessage(JSON.parse(event.data)); }
    catch { socket.close(); }
  };
  socket.onclose = () => {
    clearTimeout(deadline);
    port.disconnect();
  };
}

// Background session storage survives event-page suspension, never a browser restart.
browser.runtime.onMessage.addListener((msg,sender)=>{
  if (!['YTBBI_RESUME_SET','YTBBI_RESUME_TAKE'].includes(msg?.type) || !sender.tab ||
      sender.frameId!==0 || !sender.url || !browser.storage.session) return;
  const url=new URL(sender.url);
  const id=url.pathname==='/watch' ? url.searchParams.get('v')
    : url.pathname.match(/^\/live\/([\w-]{11})\/?$/)?.[1];
  if (!/(^|\.)youtube\.com$/i.test(url.hostname) || !id || id!==msg.id) return;
  const key='voiceResume:'+sender.tab.id;
  const store=browser.storage.session;
  if (msg.type==='YTBBI_RESUME_SET') {
    if (!Number.isSafeInteger(msg.at) || msg.at<0) return;
    return store.set({[key]:{id:msg.id,at:msg.at,expires:Date.now()+90000}}).then(()=>true);
  }
  return store.get(key).then(async result=>{
    const saved=result[key];
    if (!saved) return false;
    await store.remove(key);
    return saved.id===msg.id && saved.expires>Date.now() && url.searchParams.get('t')===saved.at+'s';
  });
});
browser.tabs.onRemoved.addListener(id=>browser.storage.session?.remove('voiceResume:'+id));
