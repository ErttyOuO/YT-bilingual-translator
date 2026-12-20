const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const zh = { languageCode: 'zh-TW', vssId: '.zh-TW' };
const en = { languageCode: 'en', vssId: '.en' };
const asr = { languageCode: 'en', kind: 'asr', vssId: 'a.en' };
const translated = { ...zh, translationLanguage: { languageCode: 'ja' } };
let selected = translated;
let enabled = true, pressed = true, poll, reported;
const writes = [], listeners = {};
const location = new URL('https://www.youtube.com/watch?v=one');
const response = {
  videoDetails: { videoId: 'one' },
  captions: { playerCaptionsTracklistRenderer: { captionTracks: [zh, en, asr] } }
};
const player = {
  getPlayerResponse: () => response,
  getOption: () => selected,
  querySelector: () => ({ getAttribute: () => String(pressed) }),
  setOption(module, option, track) {
    assert.equal(module, 'captions');
    assert.equal(option, 'track');
    writes.push(track.vssId);
    selected = track;
  }
};
vm.runInNewContext(fs.readFileSync(require.resolve('../page-bridge.js'), 'utf8'), {
  URL, URLSearchParams, location, XMLHttpRequest: class {},
  document: {
    documentElement: { classList: { contains: name => enabled && name === 'ytbbi-bilingual-enabled' } },
    querySelectorAll: () => [], querySelector: () => null, getElementById: () => player
  },
  window: {
    addEventListener: (name, fn) => { listeners[name] = fn; },
    postMessage: message => { reported = message.selectedTrack; }
  },
  setInterval: fn => { poll = fn; }, setTimeout: fn => fn()
});
assert.deepEqual(writes, ['.zh-TW']);
assert.equal(reported.translationLanguage, undefined);
selected = translated;
poll(); // No repeated writes, even if the player ignores the change.
assert.equal(writes.length, 1);

function navigate(id, track) {
  location.search = '?v=' + id;
  poll(); // Previous player response during SPA navigation.
  response.videoDetails.videoId = id;
  selected = track;
  poll();
}
navigate('two', { languageCode: 'en', baseUrl: 'https://www.youtube.com/api/timedtext?lang=en&kind=asr&tlang=ja' });
assert.deepEqual(writes, ['.zh-TW', 'a.en']);
navigate('three', en);
selected = translated;
poll();
navigate('four', null);
selected = translated;
listeners.click({ isTrusted: true, target: { closest: () => true } });
pressed = false;
navigate('five', translated);
pressed = true;
enabled = false;
navigate('six', translated);
enabled = true;
navigate('seven', { languageCode: 'de', translationLanguage: 'ja' });
assert.deepEqual(writes, ['.zh-TW', 'a.en']);
console.log('Opening caption selection checks passed');
