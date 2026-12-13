"""Run locally with web-ext and a fresh Firefox profile. Only playback counters leave the tab via loopback."""
import argparse
import http.server
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import threading
import time
import zipfile

from playback_report import summarize

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("video_id")
parser.add_argument("--seconds", type=int, default=310)
parser.add_argument("--headless", action="store_true")
args = parser.parse_args()
key = args.video_id
seconds = args.seconds
if not 300 <= seconds <= 600:
    parser.error("duration must be 300-600 seconds")
if not re.fullmatch("[A-Za-z0-9_-]{11}", key):
    parser.error("invalid video ID")

samples=[]
token=secrets.token_hex(20)
start=time.monotonic()
class H(http.server.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers()
  self.wfile.write(b'<title>Firefox AI test</title>')
 def do_POST(self):
  if self.path!='/'+token:return self.send_error(404)
  msg=json.loads(self.rfile.read(min(2000,int(self.headers['content-length']))))
  samples.append(msg)
  print(round(time.monotonic()-start,1),json.dumps(msg),flush=True)
  self.send_response(200);self.end_headers()
os.chdir(Path(__file__).resolve().parents[1])
with tempfile.TemporaryDirectory() as temp,http.server.ThreadingHTTPServer(('127.0.0.1',0),H) as h:
 t=threading.Thread(target=h.serve_forever,daemon=True);t.start()
 root=Path(temp)
 v=json.loads(Path('manifest.json').read_bytes())['version']
 with zipfile.ZipFile('dist/yt-bilingual-translator-'+v+'.xpi') as z:z.extractall(temp)
 p=root/'manifest.json';m=json.loads(p.read_bytes());m['permissions'].append('http://127.0.0.1/*');p.write_text(json.dumps(m))
 b=root/'background.js';b.write_text(b.read_text(encoding='utf8').replace('await openFirstInstallSetup();','return;'),encoding='utf8')
 with (root/'voice-background.js').open('a',encoding='utf8') as f:
  f.write("""
browser.runtime.onMessage.addListener((m,s)=>{
 if(!m.qa||!s.tab?.url?.startsWith('https://www.youtube.com/watch?v=KEY'))return;
 return fetch('http://127.0.0.1:PORT/TOKEN',{method:'POST',body:JSON.stringify(m.qa)}).then(async()=>{
  if(m.done)await browser.tabs.remove(s.tab.id);
  else if(!s.tab.active)await browser.tabs.update(s.tab.id,{active:true});
 });
});
browser.runtime.onInstalled.addListener(()=>setTimeout(async()=>{
 await browser.storage.local.set({youtubeVoice:true,onboardingDone:true});
 const tab=(await browser.tabs.query({})).find(x=>x.url?.startsWith('http://127.0.0.1:PORT/'));
 if(tab)await browser.tabs.update(tab.id,{active:true,url:'https://www.youtube.com/watch?v=KEY'});
},3000));
""".replace('PORT',str(h.server_port)).replace('TOKEN',token).replace('KEY',key))
 # Collect counts in the temporary test copy only. Leave the packaged XPI intact.
 p=root/'voice.js';s=p.read_text(encoding='utf8').replace('api.render(msg);','q.updates++;if(msg.translation)q.trans++;api.render(msg);').replace('cues.push(','q.lead=job.start-video.currentTime;q.cached++;cues.push(').replace('if (cue) display(cue.msg);','if(cue){q.shown++; display(cue.msg);}').replace('capture(s);','capture(s);q.bind++;')
 s=s.replace('const gen=epoch;', 'q.ahead=Math.max(q.ahead,d.start-video.currentTime);const gen=epoch;').replace("future.sort(", "q.peak=Math.max(q.peak,future.length);future.sort(")
 s=s.replace('  let button,',"""  const q={ahead:0,peak:0,bind:0,updates:0,trans:0,cached:0,lead:0,shown:0,elapsed:0,retries:0};
  let phase=0,last=null,steps=0,dead=0;
  if(location.search.includes('KEY'))setInterval(()=>{
   const v=api.video(),ad=api.player()?.classList.contains('ad-showing'),cc=api.player()?.querySelector('.ytp-subtitles-button');
   const err=document.querySelector('.ytp-error')?.innerText?.slice(0,70);
   const pos=v?.currentTime;
   if(!phase&&v?.paused&&!v.ended&&!err)v.play().catch(()=>{});
   if(v?.duration>DURATION+15&&!ad&&pos>1&&api.available()&&button?.isConnected){
     if(!phase&&cc&&!cc.disabled){
       if(cc.getAttribute('aria-pressed')!=='true')cc.click();
       phase=1;
     }else if(phase===1&&cc?.getAttribute('aria-pressed')==='true'){
       phase=2;toggle();
     }else if(phase===2&&session){
       if(last!=null&&pos>last&&pos-last<10)q.elapsed+=pos-last;
       q.retries=session.retries||0;
       if(q.elapsed>=DURATION){toggle();phase=3;}
     }else if(phase===3)phase=4;
   }
   dead=err||pos===last?dead+1:0;
   last=pos;
   Object.assign(q,{phase,pos,dur:v?.duration,vis:document.visibilityState,paused:v?.paused,cc:cc?.getAttribute('aria-pressed'),ad,ai:!!session,err,visible:document.querySelector('.ytbbi-visible .ytbbi-translation')?.innerText?.length||0});
   browser.runtime.sendMessage({qa:q,done:++steps>DURATION/2+85||dead>=14||phase===4});
  },2000);
  let button,""".replace('KEY',key).replace('DURATION',str(seconds)));p.write_text(s,encoding='utf8')
 cmd=['node',str(Path(os.environ['APPDATA'])/'npm/node_modules/web-ext/bin/web-ext.js'),'run','--no-reload','--no-input','--source-dir',temp,'--pref=media.autoplay.default=0','--pref=media.volume_scale=0.0','--start-url=http://127.0.0.1:'+str(h.server_port)+'/']
 if args.headless:cmd+=['--arg=-headless']
 p=subprocess.Popen(cmd)
 try:p.wait(timeout=seconds+215)
 except subprocess.TimeoutExpired:subprocess.run(['taskkill.exe','/PID',str(p.pid),'/T','/F']);p.wait()
 finally:h.shutdown()
 report=summarize(samples,seconds)
 print(json.dumps(report))
 if p.returncode or report["failures"]:raise SystemExit(1)
