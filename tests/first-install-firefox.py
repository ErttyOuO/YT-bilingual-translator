import json, os, time
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait, Select
root=Path(__file__).resolve().parents[1]
ver=json.loads((root/'manifest.json').read_bytes())['version']
os.environ['SE_OFFLINE']='true'
opt=webdriver.FirefoxOptions()
opt.page_load_strategy='eager'
opt.add_argument('-headless')
opt.add_argument('--width=1200')
opt.add_argument('--height=820')
opt.set_preference('browser.startup.page',0)
opt.set_preference('browser.startup.homepage','about:blank')
opt.set_preference('browser.startup.homepage_override.mstone','ignore')
import tempfile, zipfile
with tempfile.TemporaryDirectory() as tmp, webdriver.Firefox(options=opt) as d:
 time.sleep(2)
 d.switch_to.window(d.window_handles[-1])
 d.get('about:blank')
 wait=WebDriverWait(d,30)
 test=Path(tmp)/'test.xpi'
 with zipfile.ZipFile(root/f'dist/yt-bilingual-translator-{ver}.xpi') as src,zipfile.ZipFile(test,'w',8) as out:
  for f in src.namelist():
   data=src.read(f)
   if f=='popup/popup.js':data+=b"""
;(async()=>{
 const el=id=>document.getElementById(id);
 for(let i=0;i<100&&el('onboarding').hidden;i++)await new Promise(r=>setTimeout(r,100));
 if(!el('onboardingStep1').getBoundingClientRect().width){location.hash='step1Failed';return;}
 if(!location.search){setTimeout(()=>location.replace(location.pathname+'?onboarding=install#resume'),1200);return;}
 if(!location.hash){location.replace(location.pathname);return;}
 location.hash='step1';
 await new Promise(r=>setTimeout(r,4000));
 el('onboardingUiLanguage').value='en';
 el('onboardingNext').click();
 for(let i=0;i<100&&el('onboardingStep2').hidden;i++)await new Promise(r=>setTimeout(r,100));
 if(!el('onboardingStep2').getBoundingClientRect().width||!el('voiceWelcome').href){location.hash='step2Failed';return;}
 el('onboardingTargetLang').value='ja';
 el('onboardingDone').click();
})();
"""
   if f=='guide/guide.js':data+=b"""
;browser.storage.local.get(null).then(s=>location.hash=s.onboardingDone&&s.uiLanguage==='en'&&s.targetLang==='ja'?'saved':'failed');
"""
   out.writestr(f,data)
 d.install_addon(str(test),temporary=True)
 def opened(_):
  for h in d.window_handles:
   d.switch_to.window(h)
   if 'popup.html' in d.current_url:return True
 wait.until(opened)
 print('opened',d.current_url.split('/')[-1],flush=True)
 base=d.current_url.split('?')[0]
 wait.until(lambda _:d.current_url.endswith('#step1'))
 print('step1 and popup OK',flush=True)
 wait.until(lambda _:d.current_url.endswith('guide/index.html?lang=en#saved'))
 print('saved and guide OK',flush=True)
