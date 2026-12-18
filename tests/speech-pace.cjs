// Offline: exercise the extension's scheduler with a synthetic clock and no network.
const fs=require('node:fs'),assert=require('node:assert/strict');
const code=fs.readFileSync('background.js','utf8');
const section=code.slice(code.indexOf('  const speechBudget='),code.indexOf('  async function cloudSpeech'));
const make=new Function('Date','setTimeout','cloudSpeech',section+';return {scheduledSpeech,prefetchLimit}');
async function simulate(mode,rpm,throttle=false) {
  let now=0;
  const sent=[];
  const {scheduledSpeech,prefetchLimit}=make({now:()=>now},(fn,ms)=>{now+=ms;queueMicrotask(fn);},async(config,pcm)=>{
    sent.push([now,pcm]);
    if(throttle && sent.length===1)throw {status:429,retryMs:1000};
    return {};
  });
  const config={model:'gemini-3.5-transcribe',speechPace:mode,speechRpm:rpm};
  for(let i=0;i<12;i++){
    // Alternating tabs sharing one model, identical audio in all modes.
    await scheduledSpeech({...config,tab:i%2},{timed:true,pcm:btoa('a'.repeat(320000))},new AbortController().signal,()=>{});
  }
  assert.equal(prefetchLimit({speechPace:'custom',speechRpm:0},{},0),5);
  assert.deepEqual([0,60500,121000,181500].map(t=>prefetchLimit({},{reducedAt:0},t)),[2,3,4,5]);
  console.log(mode,rpm,throttle,sent.length,now,sent.reduce((s,[,p])=>s+atob(p).length/32000,0));
  return sent;
}
(async()=>{
  const free=await simulate('free'),paid=await simulate('paid'),custom=await simulate('custom',8);
  assert.deepEqual(free.map(x=>x[1]),paid.map(x=>x[1]));
  assert.equal(free[5][0],60500);
  assert.equal(paid[11][0],0);
  assert.equal(custom[8][0],60500);
  const retry=await simulate('auto',5,true);
  assert.equal(retry[1][0],1000);
  assert.equal(retry[2][0],60500);
  console.log('PASS same audio, shared quota, 429 recovery');
})().catch(e=>{console.error(e);process.exitCode=1});
