"""Run real overlay rendering against offline mobile page fixtures in Firefox."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
out=root/'dist'
out.mkdir(exist_ok=True)
cover=(root/'docs/assets/cover.svg').read_text(encoding='utf8')
sky=cover[cover.index('<defs>'):cover.index('</defs>')+7]+cover[cover.index('<rect x="632" y="42" width="516" height="276" fill'):cover.index('<g text-anchor="middle" font-size="24"')]
html="""<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{background:#0f0f0f;color:white;font:14px system-ui;margin:0;min-height:150vh}header{height:48px;display:flex;align-items:center;padding:0 14px;gap:8px;font-weight:bold;font-size:18px}i{background:#f03;color:white;font:12px system-ui;padding:2px 8px;border-radius:6px}#movie_player{height:min(56.25vw,100vh);position:relative}video,svg.sky{width:100%;height:100%;position:absolute}#movie_player:fullscreen{height:100vh}h2{margin:0;padding:14px 16px 6px;font-size:18px}small{color:#aaa;padding:0 16px}section{margin:18px 16px;display:flex;align-items:center;gap:10px}strong{background:#7afbd7;border-radius:50%;padding:9px;color:#123}b{margin-left:auto;background:white;color:black;border-radius:20px;padding:6px 15px}@media(orientation:landscape){header,article{display:none}}</style>
<header><i>▶</i>YouTube</header><div id="player-container-id"><div class="html5-video-player" id="movie_player"><video></video><svg class="sky" viewBox="632 42 516 276" preserveAspectRatio="xMidYMid slice">"""+sky+"""</svg></div></div>
<article><h2>山間月色 ｜ Moonrise in the Mountains</h2><small>自然觀察　·　字幕排版測試</small><section><strong>山</strong>夜色筆記<b>訂閱</b></section></article>"""
with sync_playwright() as pw:
 b=pw.firefox.launch(headless=True)
 for width,domain in [(390,'m'),(576,'www'),(320,'m')]:
  p=b.new_page(viewport={'width':width,'height':844},has_touch=True,user_agent='Android Mobile Firefox' if domain=='m' else 'Firefox')
  errors=[]
  p.on('pageerror',lambda exc:errors.append(str(exc)))
  p.route('**/*',lambda r:r.fulfill(content_type='text/html',body=html))
  p.goto(f'https://{domain}.youtube.com/watch?v=abcdefghijk')
  p.evaluate("window.browser={runtime:{getURL:x=>x},storage:{local:{}}}")
  for f in ['content.css','caption-style.css']:p.add_style_tag(path=root/f)
  for f in ['lang-codes.js','i18n.js','content.js']:
   p.add_script_tag(content=(root/f).read_text(encoding='utf8').replace('  init();','  window.api={showOverlay,state,hideOverlay,destroyOverlay};'))
  def cue(mode='mini',scale=100,ratio=75,long=False):
   p.evaluate("""([mode,scale,ratio,long])=>{
     Object.assign(api.state.settings,{mobileMode:mode,mobileScale:scale,mobileRatio:ratio});
     api.showOverlay({original:'The moon is rising above the mountains.',translation:long?'等到太陽下山，月亮就會從遠方的山巒間慢慢升起，照亮山谷裡的小路和遠處安靜的森林，也讓我們看見遠方起伏的群山。':'月亮正從山巒間升起。'});
   }""",[mode,scale,ratio,long])
  def check(name,dock):
   p.wait_for_timeout(220)
   loc=p.evaluate("""()=>{
    const box=document.querySelector('.ytbbi-overlay'),a=box.getBoundingClientRect(),r=movie_player.getBoundingClientRect();
    const txt=box.querySelector('.ytbbi-translation'),src=box.querySelector('.ytbbi-original');
    return {y:a.y,end:a.bottom,title:document.querySelector('article').getBoundingClientRect().top,top:r.top,bottom:r.bottom,
      count:document.querySelectorAll('.ytbbi-mobile-space').length,main:parseFloat(getComputedStyle(txt).fontSize),orig:parseFloat(getComputedStyle(src).fontSize),visible:!!src.offsetHeight};
   }""")
   print(width,name,round(loc['end']-loc['y']),loc['main'],loc['orig'],flush=True)
   if dock:assert abs(loc['y']-loc['bottom'])<1 and loc['title']>=loc['end']-1 and loc['count']==1
   else:assert loc['end']<=loc['bottom']+1 and loc['y']>=loc['top'] and not loc['count']
   if name=='fullscreen' and width==390:
    p.locator('#movie_player').screenshot(path=out/'mobile-390-fullscreen.png')
   elif width==390 or name=='half':
    p.screenshot(path=out/f'mobile-{width}-{name}.png',clip={'x':0,'y':0,'width':p.viewport_size['width'],'height':int(loc['end']+140)} if dock else None)
   return loc
  cue()
  normal=check('mini',True)
  p.evaluate('window.scrollTo(0,96)')
  check('scroll',True)
  p.evaluate('window.scrollTo(0,0)')
  p.evaluate('api.hideOverlay(true)')
  assert not p.locator('.ytbbi-mobile-space').count()
  cue('mini',50)
  half=check('half',True)
  assert half['main']==normal['main']/2 and half['orig']==normal['orig']/2
  cue('mini',100,50)
  second=check('secondary',True)
  assert second['orig']==second['main']/2
  cue('single')
  assert not check('single',True)['visible']
  cue('single',long=True)
  check('long',True)
  assert p.evaluate("""()=>{const t=document.querySelector('.ytbbi-translation');t.scrollLeft=80;return t.scrollLeft>0&&t.clientHeight<25}""")
  cue('single')
  assert p.evaluate("document.querySelector('.ytbbi-translation').scrollLeft===0")
  cue()
  p.set_viewport_size({'width':844,'height':390})
  check('landscape',False)
  cue('single')
  assert not check('landscape-single',False)['visible']
  cue()
  p.set_viewport_size({'width':width,'height':844})
  check('return',True)
  p.evaluate('movie_player.requestFullscreen()')
  p.wait_for_function('!!document.fullscreenElement')
  check('fullscreen',False)
  p.evaluate('document.exitFullscreen()')
  check('exit',True)
  cue('standard')
  check('standard',False)
  cue()
  p.wait_for_timeout(100)
  p.evaluate('api.destroyOverlay()')
  assert not p.locator('.ytbbi-mobile-space').count() and not errors,errors
  p.close()
 b.close()
