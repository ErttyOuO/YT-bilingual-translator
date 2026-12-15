"""Run from repo root. python tests/live-cost.py yt 9 10 or twitch 10 9."""
import sys, os, time, json, psutil
from pathlib import Path
from selenium import webdriver
from selenium.common.exceptions import NoSuchWindowException

os.environ['SE_OFFLINE']='true'
site = sys.argv[1]
yt = site == 'yt'
url = os.getenv('BENCH_URL') or ('https://www.youtube.com/watch?v=WUvTyaaNkzM&t=31s' if yt else 'https://www.twitch.tv/bobross')
opt = webdriver.FirefoxOptions()
for arg in ['-headless','--width=1280','--height=860']:
    opt.add_argument(arg)
opt.page_load_strategy='eager'
for k,v in [('media.autoplay.default',0),('media.volume_scale','0.0'),('intl.accept_languages','en-US, en')]:
    opt.set_preference(k,v)

def sample(root):
    cpu = rss = private = 0
    for p in [root]+root.children(recursive=True):
        try:
            c=p.cpu_times()
            m=p.memory_info()
            cpu+=c.user+c.system
            private+=m.private
            rss+=m.rss
        except psutil.NoSuchProcess:
            pass
    return time.monotonic(),cpu,round(private/1048576),round(rss/1048576)

def run(version):
    with webdriver.Firefox(options=opt) as d:
        d.set_page_load_timeout(40)
        root=psutil.Process(d.capabilities['moz:processID'])
        d.install_addon(str(Path('dist/yt-bilingual-translator-0.68.'+version+'.xpi').resolve()),temporary=True)
        time.sleep(2)
        # Firefox may close a transient startup window during installation.
        for win in d.window_handles:
            try:
                d.switch_to.window(win)
                if 'onboarding=install' in d.current_url or '/guide/index.html' in d.current_url:
                    d.close()
            except NoSuchWindowException:
                continue
        d.switch_to.window(d.window_handles[0])
        d.get(url)
        rows=[]
        for i in range(38):
            time.sleep(2)
            state=d.execute_script("""const q=s=>document.querySelector(s),v=q('video'),cc=q('.ytp-subtitles-button,[data-a-target="player-closed-caption-button"]');
            if(v?.paused)v.play().catch(()=>{});
            if(cc?.getAttribute('aria-pressed')==='false' && location.host.includes('youtube')&&!cc.disabled)cc.click();
            const quality=v?.getVideoPlaybackQuality();
            return {t:v?.currentTime||0,h:v?.videoHeight||0,f:quality?.totalVideoFrames||0,drop:quality?.droppedVideoFrames||0,
              ad:!!q('.ad-showing,[data-a-target="video-ad-label"],[data-test-selector="ad-banner-default-text"]'),
              cc:cc?.getAttribute('aria-pressed')||!!cc,
              translated:!!q('.ytbbi-translation,.tbt-twitch-translation')?.innerText,
              overlay:!!q('.ytbbi-overlay,.tbt-twitch-overlay'),
              native:!!q('.ytp-caption-segment,.closed-captions-text')?.innerText}""")
            if i%12==0:
                print(site,version,i,state,flush=True)
            if state['ad'] or not state['h'] or not state['f'] or (rows and (state['t']<=rows[-1]['t'] or state['h']!=rows[-1]['h'])):
                rows=[]
                continue
            stamp,cpu,private,rss=sample(root)
            rows.append(dict(state,stamp=stamp,cpu=cpu,private=private,rss=rss))
            if len(rows)==21:
                break
        result=dict(url=url,version=version,browser=d.capabilities['browserVersion'],cores=psutil.cpu_count(),rows=rows)
        if len(rows)>=6:
            a,b=rows[5],rows[-1]
            dt=b['stamp']-a['stamp']
            if dt>0:
                result['stats']=dict(seconds=round(dt,1),played=round(b['t']-a['t'],1),height=b['h'],
                    cpu=round(100*(b['cpu']-a['cpu'])/dt/psutil.cpu_count(),2),
                    private=round(sum(r['private'] for r in rows[5:])/len(rows[5:])),
                    rss=round(sum(r['rss'] for r in rows[5:])/len(rows[5:])),
                    frames=b['f']-a['f'],dropped=b['drop']-a['drop'],translations=sum(r['translated'] for r in rows[5:]))
        print(site,version,result.get('stats','no continuous playback'),flush=True)
        with open(os.getenv('BENCH_LOG','dist/live-cost.jsonl'),'a') as log:
            log.write(json.dumps(result)+'\n')

for version in sys.argv[2:]:
    run(version)
