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
    }
  });
  let settings;
  port.onMessage.addListener(message => {
    if (message.keepAlive || !voiceClients.has(id)) return;
    if (message.target) settings = { source: message.source, target: message.target };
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
