// Optional offline replay of local API results. No network or credentials.
const fs=require('node:fs'),assert=require('node:assert/strict');
const code=fs.readFileSync('background.js','utf8');
const parse=new Function(code.slice(code.indexOf('  function timedPhrases'),code.indexOf('  const speechBudget'))+';return timedPhrases')();
const parts=[{words:[{word:'今天。',endOffset:'0.8s'},{word:'明天',startOffset:'1s',endOffset:'2s'}]}];
assert.deepEqual(parse(parts,1.8).map(c=>[c.start,c.end]),[[0,.8],[1,1.8]]);
console.log('PASS sentence split, missing zero offset and clipping');
if(!process.argv[2])process.exit();
const {refs,runs}=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const convert=require('../vendor/opencc/full.js').Converter({from:'cn',to:'tw'});
const expected='今天我們要一起去台北看展覽 出門以前記得帶一把雨傘 氣象預報說下午可能會下雨 我們先搭捷運再走路到車站 如果你提早到了就在門口等我 附近有一家很好吃的牛肉麵 吃完午餐再去河邊散步 路上有很多人在騎腳踏車 晚上七點我們要回家看比賽 這場比賽最後一分鐘非常精彩 大家都站起來為選手加油 明天早上還要記得準時起床'.split(' ');
for(const [index,run] of runs.entries()){
 const ok=run.filter(a=>a.status===200);
 const results=ok.flatMap(a=>index?[{start:a.start,end:a.end,text:a.parts[0].audioTranscription.text}]:
 parse(a.parts.map(p=>p.audioTranscription),a.to-a.from).map(c=>({...c,start:c.start+a.from,end:c.end+a.from})));
 const texts=results.map(c=>convert(c.text).replace(/[\p{P}\s]/gu,'').replaceAll('臺','台'));
 console.log('passages',texts.length,'mismatches',texts.filter((t,i)=>t!==expected[i]),'characters',texts.join('').length,'tokens',ok.reduce((n,a)=>n+a.usage.totalTokenCount,0));
 for(const n of new Set([5,results.length])){
  const errors=['start','end'].map((field,k)=>results.slice(0,n).map((c,i)=>Math.abs(c[field]-refs[i][k])*1000));
  console.log(n,'mean and maximum ms',errors.map(e=>[Math.round(e.reduce((a,b)=>a+b)/n),Math.round(Math.max(...e))]));
 }
}

if (process.argv[3]) {
 const harness=fs.readFileSync('tests/voice-phrases.cjs','utf8').split('if (process.argv[2])')[0];
 const playback=new Function('require',harness+';return playback')(require);
 const raw=fs.readFileSync(process.argv[3]);
 const samples=Float32Array.from(new Int16Array(raw.buffer,raw.byteOffset,raw.length/2),v=>v/32768);
 (async()=>{
   for(const rate of [1,2]){
     const v=playback(false,null,false,samples.length,true);
     v.s.fixture=samples;
     v.s.timed=true;
     v.video.playbackRate=rate;
     await v.buffer();
     let index=0;
     for(let ms=0;ms<50600;ms+=40*rate) {
       if(index<v.messages.length && index<runs[0].length){
         const a=runs[0][index];
         if(ms>=a.done*rate){
           assert.equal(atob(v.messages[index].pcm).length,Math.round((a.to-a.from)*32000));
           v.s.reply({timed:parse(a.parts.map(p=>p.audioTranscription),a.to-a.from).map(c=>({...c,original:c.text,single:true}))});
           index++;
         }
       }
       v.advance(40*rate);
     }
     assert.equal(v.messages.length,3);
     assert.equal(v.lines.length,12);
     console.log('PASS simulated clock',rate,'x',v.messages.length,'requests',v.lines.length,'lines');
   }
 })().catch(e=>{console.error(e);process.exitCode=1});
}
