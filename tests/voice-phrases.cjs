// Deterministic playback clock, local host replies and synthetic 16 kHz audio.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('voice.js','utf8').replace('  return { refresh, stop, toggle,',
  '  return { bind(s){ session=s; capture(s); }, phraseEnd, refresh, stop, toggle,');

function playback(live,convertSingle,phrasePairs=false,samples=64000,cloud=false) {
  let now=0, tick;
  const messages=[], lines=[], events={}, handlers={};
  const node={connect(){}};
  const tracks=[Object.assign(new EventTarget(),{kind:'audio',readyState:'live'})];
  const stream=Object.assign(new EventTarget(),{getAudioTracks:()=>tracks});
  const video={ currentTime:0, currentSrc:'blob:test',
    addEventListener(type,cb){events[type]=cb;},
    captureStream:()=>stream };
  const api={convertSingle,id:()=>1,available:()=>true,video:()=>video, live:()=>live,player:()=>null,
    target:()=> 'zh-TW',showTranslation:()=>true,clear(){},render:m=>lines.push(m.translation)};
  const s={cloud,usage:{seconds:0},phrasePairs,id:1,video,seq:0,events:new AbortController(),port:{postMessage:m=>messages.push(m)},
    context:{sampleRate:16000,createMediaStreamSource:()=>({connect(){},disconnect(){this.detached=true;}}),createScriptProcessor:()=>node}};
  const window={dispatchEvent(){},addEventListener(type,cb){handlers[type]=cb;}};
  const ctx={window, Event,location:{origin:'https://www.youtube.com'},MediaStream:class{}, btoa,
    OfflineAudioContext:class {async decodeAudioData(){return {duration:samples/16000,getChannelData:()=>new Float32Array(samples).fill(.1)};}},
    setInterval(fn,ms){if(ms===(live?100:40))tick=fn;},setTimeout(){},clearTimeout(){},performance:{now:()=>now}};
  vm.runInNewContext(source,ctx);
  const voice=ctx.createYtbbiVoice(api);
  voice.bind(s);
  return {voice,lines,tracks,stream,s,messages,video,events,parts:parts=>s.reply({parts}),
    feed(ms,level=.1){now+=ms;video.currentTime+=ms/1000;
      node.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(ms*16).fill(level)}});},
    advance(ms){now+=ms;video.currentTime+=ms/1000;tick();},
    answer(text,extra){s.reply({original:text,translation:text,...extra});},
    buffer:()=>handlers.message({source:window,origin:ctx.location.origin,
      data:{type:'YTBBI_BUFFER',url:video.currentSrc,start:10,bytes:new ArrayBuffer(8)}})};
}

{
  const {s,tracks,stream,feed}=playback(true);
  const first=s.source;
  const next=Object.assign(new EventTarget(),{kind:'audio',readyState:'live',muted:true});
  tracks.push(next);
  stream.dispatchEvent(Object.assign(new Event('addtrack'),{track:next}));
  assert.equal(s.track,tracks[0],'wait until replacement is audible');
  next.muted=false;
  next.dispatchEvent(new Event('unmute'));
  assert.equal(s.track,next,'follow new audio while previous track is still live');
  assert.equal(first.detached,true);
  tracks.shift();
  stream.dispatchEvent(new Event('removetrack'));
  assert.equal(s.track,next);
  feed(8300,0);
  assert.equal(s.retrySilent,true);
  s.retrySilent=false;
  feed(9000,0);
  assert.equal(s.retrySilent,false,'do not loop on silent broadcasts');
  feed(300);
  feed(8300,0);
  assert.equal(s.retrySilent,true,'rearm after sound resumes');
}

(async()=>{
  for (const live of [false,true]) {
    const cloud=playback(live,null,false,64000,true);
    cloud.feed(1800);
    assert.equal(cloud.messages.length,0,'no duplicate billable previews');
    cloud.feed(700,0);
    assert.equal(cloud.messages.length,1);
    assert.equal(cloud.voice.speechUsage.seconds,Buffer.from(cloud.messages[0].pcm,'base64').length/32000);
  }
  for (const single of [true,false]) {
    const p=playback(false,()=> '後來');
    p.feed(2000);
    p.answer('后来',{single,translation:'host'});
    assert.deepEqual(p.lines,[single?'後來':'host']);
  }
  for (const live of [false,true]) {
    const p=playback(live);
    const preview=live?1200:1600;
    p.feed(preview-20);
    assert.equal(p.messages.length,0,'no word-by-word guesses');
    p.feed(20);
    assert.equal(p.messages.length,1);
    p.answer('first');
    p.feed(400);p.feed(live?320:620,0);
    assert.equal(p.messages.length,2);
    p.answer('first corrected');
    p.advance(300);
    assert.deepEqual(p.lines,['first','first corrected']);
    p.feed(900);p.events.pause();p.events.seeking();p.answer('stale');
    assert.equal(p.lines.length,2);
    const loud=playback(live);
    loud.feed(live?2700:5000);
    assert.equal(loud.messages.length,1);
    loud.answer("late preview");
    assert.deepEqual(loud.lines,[],'drop stale preview when final pending');
    loud.events.pause();loud.answer("first");
    const lengths=loud.messages.slice(1).map(m=>Buffer.from(m.pcm,'base64').length/2);
    assert.ok(lengths.every(n=>n>=6400 && n<=80000));
    assert.equal(lengths.reduce((a,b)=>a+b),live?43200:80000,'no audio lost at forced split');
  }
  const diff=vm.runInNewContext(source+'; revisionRanges');
  const edits=(a,b)=>Array.from(diff(a,b),([l,r])=>b.slice(l,r));
  assert.deepEqual(edits('我去看電影','我想去看新電影'),['想','新']);
  assert.deepEqual(edits('🌊see old words here','🌊see new words there'),['new','t']);
  assert.deepEqual(edits('ab中','a中'),[]);
  assert.deepEqual(edits('a🎵b','a🌎b'),['🌎']);
  const quiet=playback(true);
  quiet.feed(1200);quiet.answer('[Music]');
  quiet.feed(1500);quiet.answer('♪');
  assert.deepEqual(quiet.lines,[]);
  const cutTest=playback(true);
  cutTest.feed(1200);cutTest.answer('first');
  cutTest.feed(720);cutTest.feed(20,0); // isolated dip inside the word
  cutTest.feed(320);cutTest.feed(120,.025); // sustained trough
  cutTest.feed(320);
  const cutMs=Buffer.from(cutTest.messages[1].pcm,'base64').length/32;
  assert.equal(cutMs,2380,'prefer a sustained trough to a short dropout');
  const mix=playback(true);
  mix.feed(1180);mix.feed(220,.011);
  assert.equal(mix.messages.length,0,'avoid guessing over low-level background');
  mix.feed(1300);mix.answer('music is on');
  assert.deepEqual(mix.lines,['music is on'],'retain speech mentioning music');
  const retry=playback(true);
  retry.feed(1180);retry.feed(20,0);retry.feed(40);
  assert.equal(retry.messages.length,1,'a breath at 1.2s need not skip the preview');
  const slow=playback(true);
  slow.feed(1200);slow.advance(4000);slow.answer('slow');
  slow.feed(1500);slow.advance(1500);slow.answer('final');slow.advance(1000);
  slow.feed(1200);
  assert.equal(slow.messages.length,2,'skip speculative work when worker falls behind');
  slow.feed(1500);
  assert.equal(slow.messages.length,3,'final survives backpressure');
  const rewrite=playback(false);
  rewrite.feed(1600);rewrite.answer('穩定預覽');
  rewrite.feed(1600);rewrite.answer('完全不同');
  assert.deepEqual(rewrite.lines,['穩定預覽']);
  rewrite.feed(1800);rewrite.answer('最終結果');
  assert.deepEqual(rewrite.lines,['穩定預覽','最終結果']);
  const clause=playback(false);
  clause.feed(2500);
  clause.feed(200,0);
  assert.equal(clause.messages.length,1,'only a preview during a mid-clause hesitation');
  clause.answer('preview');
  clause.feed(960);
  clause.feed(300,0);
  assert.equal(clause.messages.length,2,'finish at the next breath');
  assert.ok(clause.messages[1].pcm.length>clause.messages[0].pcm.length);
  const short=playback(false);
  short.feed(600);short.feed(620,0);
  assert.equal(short.messages.length,0,'hold a short fragment');
  short.feed(620,0);
  assert.equal(short.messages.length,1,'a standalone short phrase is not lost');
  const backlog=playback(true);
  backlog.feed(1000);backlog.events.pause();
  backlog.advance(5200);backlog.answer('expired');
  assert.deepEqual(backlog.lines,[]);
  backlog.feed(800);backlog.events.pause();backlog.answer('current');
  backlog.feed(800);backlog.events.pause();backlog.answer('current');
  backlog.advance(1000);
  assert.deepEqual(backlog.lines,['current']);
  const first={original:'one',translation:'甲'};
  const second={original:'two',translation:'乙'};
  const pair=playback(false,null,true,128000);
  await pair.buffer();
  assert.ok(pair.messages[0].nextPcm);
  pair.parts([first,second]);
  pair.advance(10100);
  assert.deepEqual(pair.lines,['甲']);
  pair.advance(4000);
  assert.deepEqual(pair.lines,['甲','乙']);
  for (const cloud of [false,true]) {
    const review=playback(false,null,!cloud,128000,cloud);
    const seen=[];
    review.s.review=async (line,previous,next)=>{seen.push([line,previous.length,next]);return '正確人名';};
    await review.buffer();
    if (cloud) {
      review.answer('原始字幕',{single:true});
      review.answer('下一句話',{single:true});
    } else review.parts([{original:'原始字幕',single:true},{original:'下一句話',single:true}]);
    await new Promise(setImmediate);
    assert.deepEqual(seen,[['原始字幕',0,'下一句話']]);
    review.advance(10100);
    assert.equal(review.lines[0],'正確人名');
    review.advance(3000);
    assert.deepEqual(seen[1],['下一句話',1,'']);
  }
  for (const seek of [false,true]) {
    const stale=playback(false,null,true,128000);
    let finish;
    stale.s.review=()=>new Promise(resolve=>{finish=resolve;});
    await stale.buffer();
    const original={original:'王曉名',single:true};
    stale.parts([original,{original:'王小明',single:true}]);
    if (seek) stale.events.seeking();
    else stale.advance(10100);
    finish('王小明');
    await new Promise(setImmediate);
    assert.equal(original.original,'王曉名','late reviews cannot rewrite visible or invalidated cues');
  }
  const realtime=playback(true,null,false,64000,true);
  const observed=[];
  realtime.s.review=async (text,previous,next)=>{observed.push([previous.length,next]);return text};
  for (const index of [0,1,2]) {
    if (index===2) realtime.events.seeking();
    realtime.feed(1100);realtime.feed(500,0);
    realtime.answer('直播文字',{single:true});
    await Promise.resolve();await Promise.resolve();
    realtime.advance(1000);
  }
  assert.deepEqual(observed,[[0,''],[1,''],[0,'']]);
  const merged=playback(false,null,true,128000);
  await merged.buffer();
  merged.parts([{original:'one two',translation:'甲乙'}]);
  merged.advance(15000);
  assert.deepEqual(merged.lines,['甲乙']);
  const legacy=playback(false,null,false,128000);
  await legacy.buffer();
  assert.equal(legacy.messages[0].nextPcm,undefined);
  legacy.answer('legacy');
  assert.equal(legacy.messages.length,2);
  const near=playback(false,null,true,128000);
  near.video.currentTime=9;
  await near.buffer();
  assert.equal(near.messages[0].nextPcm,undefined);
  const vod=playback(false);
  await vod.buffer();
  vod.answer('prepared');
  assert.deepEqual(vod.lines,[]);
  vod.advance(10000);vod.advance(500);vod.advance(300);
  assert.deepEqual(vod.lines,['prepared']);
  vod.advance(4000);
  vod.events.seeking();vod.video.currentTime=11;vod.events.seeked();
  assert.deepEqual(vod.lines,['prepared','prepared']);
  const handoff=playback(false);
  await handoff.buffer();
  handoff.answer('timed');
  handoff.advance(8000);
  handoff.feed(1200);handoff.events.pause();handoff.answer('warm');
  handoff.advance(850);
  assert.deepEqual(handoff.lines,['warm']);
  handoff.advance(1100);
  assert.deepEqual(handoff.lines,['warm','timed']);
  const sound=new Float32Array(128000).fill(.2);
  sound.fill(0,42000,52000);
  const end=vod.voice.phraseEnd(sound,0);
  assert.ok(end>42000 && end<52000);
  console.log('PASS final phrases, live pacing, stale replies, pause, audio continuity, timed cache, seek and breath cuts');
})().catch(e=>{console.error(e);process.exitCode=1;});
