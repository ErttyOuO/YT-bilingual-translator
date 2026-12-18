// Test the actual candidate matcher and output constraints without downloading weights.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const code=fs.readFileSync('qwen-worker.mjs','utf8');
const review=fs.readFileSync('background.js','utf8');
const checked=new Function(review.slice(review.indexOf('function checkedReview('),
  review.indexOf('let reviewUsers='))+';return checkedReview')();
let calls=0, answer='王小明';
const engine={chat:{completions:{create:async()=>{
  calls++;
  return {choices:[{message:{content:answer}}]};
}}}};
const correct=new Function('engine',code.slice(code.indexOf('let readings;'),
  code.indexOf('async function translate(')).replace('./vendor/mandarin/readings.mjs',
  pathToFileURL('vendor/mandarin/readings.mjs').href)+';return correct')(engine);
const title='王小明分享旅遊日記';
async function run(original){
  return checked(original, await correct({original,title}),title);
}
assert.equal(await run('歡迎王曉名！'),'歡迎王小明！');
assert.equal(await run('歡迎王小明！'),'歡迎王小明！');
assert.equal(await run('歡迎小嘉賓！'),'歡迎小嘉賓！');
assert.equal(calls,1);
answer='王曉名';
assert.equal(await run('歡迎王曉名！'),'歡迎王曉名！');
answer='王小明和其他人';
assert.equal(await run('歡迎王曉名！'),'歡迎王曉名！');
assert.equal(checked('第四季','第三季','第三季'),'第四季');
assert.equal(checked('2024','2023','2023'),'2024');
assert.equal(checked('沒有錯','無關的改寫','無關的改寫'),'沒有錯');
console.log('PASS on-device correction, unchanged text, model rejection, dates and numbers');

async function scene(original,previous,next,chosen) {
  answer=chosen;
  const title='中文直播';
  const result=await correct({original,title,previous,next});
  return checked(original,result,title,previous,next);
}
assert.equal(await scene('王曉名來了',['剛才王小明說'],'歡迎王小明','王小明'),'王小明來了');
assert.equal(await scene('王曉名來了',['剛才王小明說'],'今天好冷','王小明'),'王曉名來了');
assert.equal(await scene('王曉名來了',['王小明王小明王小明'],'','王小明'),'王曉名來了');
assert.equal(await scene('王曉名來了',['請王小明來','王曉名也說'],'請王小明講','王小明'),'王曉名來了');
assert.equal(await scene('回到Minecratt吧',['Minecraft來了'],'玩Minecraft','Minecraft'),'回到Minecraft吧');
assert.equal(await scene('流亡暗道更新',['回到流亡黯道','流亡黯道一起玩'],'','流亡黯道'),'流亡黯道更新');
assert.equal(await scene('改玩POE3吧',['再玩POE2','繼續POE2'],'','POE2'),'改玩POE3吧');
console.log('PASS neighbour votes, conflicting names, game terms, numbers and Latin tokens');
