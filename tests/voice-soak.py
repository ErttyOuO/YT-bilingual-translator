"""Opt-in Firefox soak. Logs timing and counters only, never transcripts."""
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
import time,json,zipfile,tempfile,sys,os,traceback
os.environ['SE_OFFLINE']='true'
root=Path(__file__).resolve().parents[1]
site,url=sys.argv[1:3]
yt=site=='yt'
duration=int(sys.argv[3])
# The fault-injection harness deliberately stops tracks, seeks and restarts.
# Keep those interventions out of continuous playback acceptance tests.
if yt and 300<=duration<=600 and '--inject' not in sys.argv:
 from urllib.parse import urlparse,parse_qs
 import subprocess
 u=urlparse(url)
 if u.hostname not in ('www.youtube.com','youtube.com') or u.path!='/watch':
  raise ValueError('Expected a YouTube watch URL')
 key=parse_qs(u.query)['v'][0]
 sys.exit(subprocess.call([sys.executable,str(root/'tests/youtube-playback.py'),key,'--seconds',str(duration),'--headless']))
version=json.loads((root/'manifest.json').read_bytes())['version']
start=time.monotonic()
def log(*a):print(round(time.monotonic()-start,2),*a,flush=True)
def build(path):
 with zipfile.ZipFile(root/f'dist/yt-bilingual-translator-{version}.xpi') as src,zipfile.ZipFile(path,'w',8) as z:
  for name in src.namelist():
   data=src.read(name)
   if name=='voice-background.js':data+=b'\nbrowser.storage.local.set({youtubeVoice:true,twitchVoice:true,twitchEnabled:true});'
   if name=='voice.js':
    s=data.decode().replace('  let button,',"""  const stats={bind:0,cached:0,shown:0,live:0,final:0,changes:0,err:0,lead:0,late:0,seq:0};
  let lastTranslationForStats='';
  setInterval(()=>document.body.dataset.soak=JSON.stringify(stats),500);
  addEventListener('qa-loss',()=>session?.stream?.getAudioTracks().forEach(t=>t.stop()));
  let button,""").replace('capture(s);','capture(s);stats.bind++;').replace('cues.push(','stats.cached++;stats.lead=job.start-video.currentTime;cues.push(').replace('if (cue) display(cue.msg);','if(cue){stats.shown++;stats.late=now-cue.start;display(cue.msg);}').replace('display(msg);','stats.live++;stats.final++;display(msg);').replace('api.render(msg);','stats.seq++;if(lastTranslationForStats!==msg.translation)stats.changes++;lastTranslationForStats=msg.translation;api.render(msg);').replace('session = null;', 'if(error)stats.err++;session = null;')
    data=s.encode()
   z.writestr(name,data)
def run(path):
 o=webdriver.FirefoxOptions()
 for a in ['-headless','--width=1350','--height=880','-url','about:blank']:o.add_argument(a)
 o.page_load_strategy='eager'
 for k,v in [('media.autoplay.default',0),('media.volume_scale','0.0'),('browser.startup.page',0),('browser.startup.homepage','about:blank'),('browser.startup.homepage_override.mstone','ignore')]:o.set_preference(k,v)
 with webdriver.Firefox(options=o) as d:
  d.set_page_load_timeout(60)
  js=d.execute_script
  time.sleep(3)
  d.switch_to.window(d.window_handles[0])
  js('return document.readyState')
  d.install_addon(str(path),temporary=True)
  time.sleep(2)
  d.get(url)
  log('opened',url)
  def read():
   return js("""const v=document.querySelector('#movie_player video,video'),b=document.querySelector('.ytbbi-voice');return [v?.currentTime,v?.duration,v?.paused,b?.getAttribute('aria-pressed'),document.querySelector('#movie_player')?.classList.contains('ad-showing'),JSON.parse(document.body.dataset.soak||'null'),document.querySelector('.ytbbi-visible .ytbbi-translation,.tbt-twitch-visible .tbt-twitch-translation')?.innerText?.length,document.title.slice(0,30)]""")
  def play():
   js("""const v=document.querySelector('#movie_player video,video');v?.play().catch(()=>{});document.getElementById('movie_player')?.setPlaybackQualityRange?.('tiny','tiny')""")
  def click():
   ActionChains(d).move_to_element(d.find_element(By.CSS_SELECTOR,'video')).perform()
   time.sleep(.4)
   ActionChains(d).move_to_element(d.find_element(By.CSS_SELECTOR,'.ytbbi-voice')).click().perform()
   from selenium.webdriver.support.ui import WebDriverWait
   WebDriverWait(d,10).until(lambda _:d.find_element(By.CSS_SELECTOR,'.ytbbi-language-dialog .ytbbi-confirm')).click()
  played=0;last=None;lastwall=time.monotonic();progress=lastwall;clicked=False;attempt=0;steps=[45,135,350,980,1850,2850] if yt else [75,1650]
  while played<duration and time.monotonic()-start<duration+1500:
   time.sleep(3)
   row=read();pos,length,paused,on,ad,stats,visible,title=row
   now=time.monotonic()
   log('sample',round(played,2),json.dumps(row,ensure_ascii=False))
   if pos!=None and last!=None and 0<pos-last<now-lastwall+1 and not ad and on=='true':
    played+=min(pos-last,now-lastwall)
    progress=now
   last=pos;lastwall=now
   if now-progress>110:
    log('stall-reload')
    d.get(url);progress=time.monotonic();last=None;clicked=False
    continue
   if pos==None:continue
   if paused:play()
   if ad or not on or (yt and (not length or length<3600)):continue
   if on=='false' and now-attempt>15:
    attempt=now
    try:play();click();log('start' if not clicked else 'manual-resume');clicked=True
    except Exception as e:log('click-failed',type(e).__name__)
   if steps and played>=steps[0] and on=='true':
    t=steps.pop(0)
    if t in [45,75,1650,1850]:
     js("dispatchEvent(new Event('qa-loss'))");log('track-loss',stats)
    else:
     delta=18 if t in [135,980] else -12
     js("document.querySelector('#movie_player video').currentTime+=arguments[0]",delta);last=None;log('seek',delta,stats)
  log('done',played)
  if read()[3]=='true':click()
with tempfile.TemporaryDirectory() as folder:
 path=Path(folder)/'qa.xpi';build(path)
 for n in range(4):
  try:run(path);break
  except Exception as e:
   log('exception',type(e).__name__,str(e)[:150])
   if n==3:raise

