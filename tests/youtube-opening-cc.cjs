const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const zh = { languageCode: 'zh-TW', vssId: '.zh-TW' };
const en = { languageCode: 'en', vssId: '.en' };
const asr = { languageCode: 'en', kind: 'asr', vssId: 'a.en' };
const translated = { ...zh, translationLanguage: { languageCode: 'ja' } };
let preference = '';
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
    documentElement: { getAttribute: () => preference, classList: { contains: name => enabled && name === 'ytbbi-bilingual-enabled' } },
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
const renderer = response.captions.playerCaptionsTracklistRenderer;
preference = 'en';
const regional = {languageCode:'en-US', vssId:'.en-US'};
renderer.captionTracks = [asr, zh, regional, en];
navigate('manual', asr);
assert.equal(selected.vssId, '.en');
renderer.captionTracks = [asr, zh, regional];
navigate('regional', zh);
assert.equal(selected.vssId, '.en-US');
renderer.captionTracks = [zh, asr];
navigate('auto', translated);
assert.equal(selected.vssId, 'a.en');
assert.equal(selected.translationLanguage, undefined);
renderer.captionTracks = [zh];
renderer.translationLanguages = [{languageCode:'en'}, {languageCode:'ja'}];
navigate('translate', zh);
assert.equal(selected.languageCode, 'zh-TW');
assert.equal(selected.translationLanguage.languageCode, 'en');
selected = zh;
poll();
assert.equal(selected, zh); // manual change on the same video
preference = 'ja';
poll();
assert.equal(selected.translationLanguage.languageCode, 'ja');
preference = '';
poll();
assert.equal(selected.translationLanguage, undefined);
preference = 'en';
renderer.captionTracks = [{...zh,isTranslatable:false}];
navigate('blocked', zh);
assert.equal(selected, zh);
renderer.captionTracks = [zh];
renderer.translationLanguages = [];
navigate('unsupported', zh);
assert.equal(selected, zh);
renderer.captionTracks = [zh,en];
pressed = false;
navigate('cc-off', zh);
assert.equal(selected, zh);
pressed = true;
listeners.keydown({isTrusted:true,code:'KeyC'});
poll();
assert.equal(selected.vssId, '.en');
preference = 'zh-TW';
renderer.captionTracks = [en,{languageCode:'zh-CN',vssId:'.zh-CN'}];
renderer.translationLanguages = [{languageCode:'zh-Hant'}];
navigate('traditional', en);
assert.equal(selected.translationLanguage.languageCode, 'zh-Hant');
console.log('Opening and preferred caption selection checks passed');
