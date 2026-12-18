// Run from repo root with node tests/voice-recovery.cjs.
const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const src = fs.readFileSync('content.js','utf8');
const begin = src.indexOf('function recoverVoicePlayback(');
const end = src.indexOf('const voice = globalThis.createYtbbiVoice',begin);
let error='',ad=false,id='test',now=0,played=[],status='OK';
const player = {
  classList:{contains:key=>key==='ad-showing'&&ad},
  querySelector:sel=>sel==='.ytp-error'?{innerText:error}:true,
  getPlayerResponse:()=>({playabilityStatus:{status},videoDetails:{videoId:id}}),
  loadVideoById:opts=>played.push(opts)
};
const ctx = {
  URL,MediaSource:class{},SourceBuffer:class{},performance:{now:()=>now},
  findPlayer:()=>player,state:{},document:{getElementById:()=>player},
  location:new URL('https://www.youtube.com/watch?v=test')
};
let receive;
ctx.window={MediaSource:ctx.MediaSource,SourceBuffer:ctx.SourceBuffer,
  addEventListener:(type,cb)=>{if(type==='message')receive=cb;},
  postMessage:data=>receive({data,source:ctx.window,origin:ctx.location.origin})};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('voice-buffer.js','utf8'),ctx);
vm.runInContext(src.slice(src.indexOf('const livePathId ='),src.indexOf('const isEmbedPage =')),ctx);
vm.runInContext(src.slice(begin,end),ctx);
const sample=(s,extra={})=>ctx.recoverVoicePlayback(s,{duration:1000,currentTime:42,readyState:4,playbackRate:1,...extra});
for(const skip of ['paused','seeking','ended','stale','ad','wrong','unavailable']){
  error='';now=0;id='test';status='OK';ad=false;
  const s={id:'test'};
  sample(s,{[skip]:true});
  if(skip==='stale')now=9000;
  if(skip==='ad')ad=true;
  if(skip==='wrong')id='another';
  if(skip==='unavailable')status='UNPLAYABLE';
  error='Playback failed';
  sample(s,{currentTime:0});
  assert.equal(played.length,0,skip);
}
status='OK';error='';
const s={id:'test'};
sample(s);error='Playback failed';sample(s);sample(s);
assert.equal(played.length,1);
assert.equal(played[0].startSeconds,42);
error='';sample(s,{currentTime:60});error='Playback failed';
assert.equal(sample(s),60);
assert.equal(played.length,1);
console.log('PASS one same-video retry, resume offer and seven negative cases');
for (const mode of ['steady','stalled','seek','brief','paused']) {
  error='';now=0;played=[];
  const session={id:'test'};
  sample(session);
  error='Failed';sample(session);
  error='';
  for (let i=0;i<=70;i++) {
    now+=400;
    const currentTime=42+(mode==='stalled'?0:mode==='seek'&&i>=40?100+i*.4:i*.4);
    sample(session,{currentTime,paused:mode==='paused'});
    if(mode==='brief'&&i===12) break;
  }
  error='Failed';sample(session);
  assert.equal(played.length,mode==='steady'?2:1,mode);
  if(mode==='steady')assert.equal(played[1].startSeconds,70);
}
console.log('PASS retry re-armed only by sustained playback');

for (const [path,expected] of [['/live/4tUSxgLhF5U?t=894',1],['/live/invalid',0],['/live/4tUSxgLhF5U/extra',0],['/live/aaaaaaaaaaa?v=4tUSxgLhF5U',0]]) {
  ctx.location=new URL('https://www.youtube.com'+path);
  id='4tUSxgLhF5U'; now=0; error=''; played=[];
  const session={id};
  sample(session);
  error='Failed'; sample(session);
  assert.equal(played.length,expected,path);
}
console.log('PASS live replay URLs and mismatched video rejection');
