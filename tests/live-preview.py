"""Offline interim/final rendering and motion checks. --demo writes a silent example."""
from pathlib import Path
import sys,subprocess
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.firefox.launch(headless=True)
 p=b.new_page(viewport={'width':800,'height':220})
 p.set_content("""<style>body{background:linear-gradient(120deg,#193e47,#131c2d);font:16px system-ui;color:white;margin:0}
 header{display:flex;gap:10px;align-items:center;font-weight:bold;padding:21px 26px;color:#9fb8c6}strong{background:#ff4059;border-radius:6px;padding:3px 10px;color:white}
 main{text-align:center;margin-top:24px}#line{display:inline-block;padding:10px 18px;font-size:32px;font-weight:700;background:#05090dcc;border-radius:14px}
 #line:empty{visibility:hidden}small{margin-left:auto}</style>
 <header><strong>LIVE</strong>直播字幕動態預覽<small>示範文字 · 非雲端辨識結果</small></header>
 <main><div id="line"></div></main>""")
 p.add_script_tag(content=Path('voice.js').read_text(encoding='utf8').replace('  return { refresh, stop, toggle,','  return { bind(s){session=s; capture(s);}, refresh, stop, toggle,'))
 p.evaluate("""()=>{
 const track=Object.assign(new EventTarget(),{kind:'audio',readyState:'live'});
 const stream=Object.assign(new EventTarget(),{getAudioTracks:()=>[track]});
 window.MediaStream=class{};
 const video=Object.assign(new EventTarget(),{currentTime:0,captureStream:()=>stream});
 const line=document.getElementById('line');
 const api={id:()=>1,video:()=>video,available:()=>true,live:()=>true,player:()=>null,
   target:()=>'zh-TW',showTranslation:()=>true,fields:()=>[line],render:m=>line.textContent=m.translation,clear:()=>line.textContent=''};
 window.s={id:1,video,streaming:true,cloud:true,events:new AbortController(),
   context:{createMediaStreamSource:()=>({connect(){}}),createScriptProcessor:()=>({connect(){}})}};
 window.motion=[];
 const animate=line.animate.bind(line);
 line.animate=(frames,opt)=>{const a=animate(frames,opt);a.pause();motion.push(a);return a};
 createYtbbiVoice(api).bind(s);
 window.feed=(original,final=false)=>s.liveReply({original,single:true,final});
 }""")
 frames={0:('今天',False),11:('今天我們',False),23:('今天我們來看看',False),35:('今天我們來看看這場比賽。',True),
         69:('這一球',False),85:('這一球真的',False),97:('這一球真的太漂亮了！',True)}
 demo='--demo' in sys.argv
 if demo:
  proc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','image2pipe','-framerate','30','-i','-','-pix_fmt','yuv420p','-movflags','+faststart','dist/live-motion.mp4'],stdin=subprocess.PIPE)
 try:
  for i in range(145):
   if i in frames:
    p.evaluate('a=>feed(...a)',frames[i])
    assert p.locator('#line').inner_text()==frames[i][0]
   if demo:
    p.evaluate('t=>motion.at(-1).currentTime=t',min(185,(i if i<69 else i-69)*1000/30))
    proc.stdin.write(p.screenshot())
  assert p.evaluate('motion.length')==2
  p.emulate_media(reduced_motion='reduce')
  p.evaluate("feed('停用動態',true)")
  assert p.evaluate('motion.length')==2
  p.evaluate("feed('今天可 能跟我說， 你幾 歲啦？',false)")
  assert p.locator('#line').inner_text()=='今天可能跟我說，你幾歲啦？'
  if '--replay' in sys.argv:
   import json
   replies=json.loads(Path('dist/live-result.json').read_text(encoding='utf8'))['live']
   for _,final,text in replies:
    p.evaluate('a=>feed(...a)',[text,final])
    result=p.locator('#line').inner_text()
    assert result and len(result)<=38 and result.endswith(text[-1]),result
   print('PASS recorded updates',len(replies))
  print('PASS 7 transcript updates, 2 entry animations, reduced motion')
 finally:
  if demo:
   proc.stdin.close()
   assert proc.wait()==0
  b.close()
