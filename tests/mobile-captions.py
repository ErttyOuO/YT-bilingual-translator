"""Firefox layout regression on simulated mobile players. Optional baseline XPI."""
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
import sys

root=Path(__file__).resolve().parents[1]
def run(browser,read,host,user,tag,baseline=False):
    p=browser.new_page(viewport={'width':390,'height':844},has_touch=True,user_agent=user)
    p.route('**/*',lambda r:r.fulfill(content_type='text/html',body="""<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}#movie_player{background:linear-gradient(150deg,#376981,#18333d);width:100vw;height:56.25vw}video{width:100%;height:100%}#movie_player:fullscreen{height:100vh}</style><div id="movie_player" class="html5-video-player"><video></video></div>"""))
    p.goto('https://'+host+'/watch?v=abcdefghijk')
    p.evaluate("window.browser={runtime:{getURL:x=>x},storage:{local:{}}}")
    for f in ['content.css','caption-style.css']:p.add_style_tag(content=read(f))
    for f in ['lang-codes.js','i18n.js','content.js']:
        src=read(f).replace('  init();','  window.test={showOverlay,state,applyOverlayPositionForCurrentVideo};')
        p.add_script_tag(content=src)
    def check(name,w,h,style='box',long=False):
        if name!="fullscreen": p.set_viewport_size({'width':w,'height':h})
        p.evaluate("""([style,long])=>{
          test.state.settings.mobileMode="standard";
          test.state.settings.captionStyle=style;
          test.showOverlay({original:long?'When we look at the sky, we can see a bright star above the trees.':'The moon is rising above the mountains.',
            translation:long?'當我們仰望天空，可以看見樹梢上方有一顆明亮的星星。':'月亮正從山巒間升起。'});
        }""",[style,long])
        p.wait_for_timeout(200)
        result=p.evaluate("""()=>{
           const card=document.querySelector('.ytbbi-card'),a=card.getBoundingClientRect(),b=movie_player.getBoundingClientRect();
           return [Math.round(a.height*100/b.height),Math.round(a.height),a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top&&a.bottom<=b.bottom,
             getComputedStyle(card.querySelector('.ytbbi-translation')).fontSize,card.querySelectorAll('.ytbbi-word').length]
        }""")
        if name=='fullscreen':
            assert p.evaluate("document.fullscreenElement?.contains(document.querySelector('.ytbbi-overlay'))")
        assert p.evaluate("document.querySelector('.ytbbi-translation').textContent.endsWith('。')")
        if not baseline and name=='portrait':
            assert p.evaluate('''() => {
              const word=document.querySelector('.ytbbi-word'),r=word.getBoundingClientRect();
              return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===word;
            }''')
        print(tag,name,result,flush=True)
        if not baseline:
            assert result[2] and result[4] and result[0] <= (36 if long else 25),result
        if name=='portrait' and '--screens' in sys.argv:
            p.screenshot(path=str(root/'dist'/('android-'+tag+'.png')),clip={'x':0,'y':0,'width':w,'height':round(w*9/16)})
    check('portrait',390,844)
    if host=='www.youtube.com':
        p.close()
        return
    check('small',320,640,'outline',True)
    check('landscape',844,390)
    p.keyboard.press('f')
    p.evaluate("document.querySelector('#movie_player').requestFullscreen()")
    p.wait_for_function('!!document.fullscreenElement',timeout=3000)
    check('fullscreen',844,390,'outline')
    p.evaluate("document.exitFullscreen()")
    check('rotate-back',390,844)
    p.close()

with sync_playwright() as pw:
    b=pw.firefox.launch(headless=True)
    ua='Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0'
    if len(sys.argv)>1 and sys.argv[1].endswith('.xpi'):
        with ZipFile(sys.argv[1]) as z:run(b,lambda f:z.read(f).decode(),'m.youtube.com',ua,'before',True)
    read=lambda f:(root/f).read_text(encoding='utf8')
    run(b,read,'m.youtube.com',ua,'after')
    run(b,read,'www.youtube.com','Firefox','desktop',True)
    b.close()
