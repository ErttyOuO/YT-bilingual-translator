"""Run with Python, Selenium, Firefox and geckodriver after tools/build-xpi.py.
Uses only a local player fixture. --real uses the installed native host or the legacy manual service.
"""
import io, wave
import json, os, sys, tempfile, threading, time, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from contextlib import ExitStack
from selenium import webdriver
from selenium.common.exceptions import NoSuchWindowException
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from websockets.sync.server import serve

root = Path(__file__).resolve().parents[1]
qa = '--liteqa' in sys.argv
real = '--real' in sys.argv or qa
audio = root / 'windows/lite/demo.wav'
manifest = json.loads((root / 'manifest.json').read_text(encoding='utf8'))
version = manifest['version']
webm = Path(sys.argv[sys.argv.index('--webm')+1]) if '--webm' in sys.argv else None
messages = []
failed_cc = threading.Event()

class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith('/api/timedtext'):
            self.send_error(503)
            failed_cc.set()
            return
        if webm and self.path=='/test.webm':
            self.send_response(200)
            self.send_header('Content-Type','audio/webm')
            self.end_headers()
            self.wfile.write(webm.read_bytes())
            return
        sound = self.path == '/speech.wav'
        # The 5.31 s demo loop can seek before the 5 s VOD window and
        # inference complete. Keep explicit seek tests independent of looping.
        if sound:
            buf = io.BytesIO()
            with wave.open(str(audio)) as src, wave.open(buf, 'wb') as dst:
                dst.setparams(src.getparams())
                frames=src.readframes(src.getnframes())
                if '--revision' in sys.argv:
                    # Keep the sample voiced across both preview checkpoints.
                    import math, struct
                    frames=b''.join(struct.pack('<h',int(2000*math.sin(i*.08))) for i in range(src.getnframes()))
                dst.writeframes(frames * 5)
        data = buf.getvalue() if sound else b"""<!doctype html><style>
          .html5-video-player {background:#161616;width:760px;height:440px;position:relative}
          video {width:760px;height:370px} .ytp-right-controls {height:48px;text-align:right;width:200px;margin-left:auto}
          .ytp-right-controls button {width:45px;height:36px;background:transparent;color:white;border:0} .ytp-right-controls button:disabled{opacity:.4}</style>
          <div class="html5-video-player" id="movie_player">
          <video src="/speech.wav" loop preload="auto"></video>
          <div class="ytp-right-controls"><button class="ytp-subtitles-button" onclick="this.setAttribute('aria-pressed',String(this.getAttribute('aria-pressed')!=='true'))" aria-pressed="false" disabled>CC</button></div></div>
          <script>movie_player.getPlayerResponse=()=>({videoDetails:{videoId:'test'}})</script>"""
        if webm and not sound:
            data=data.replace(b'src="/speech.wav" loop',b'').replace(b'movie_player.getPlayerResponse=',b"""window.events=[];
          addEventListener('message',e=>{if(e.data?.type==='YTBBI_BUFFER')events.push(e.data.start)});
          window.v=document.querySelector('video');window.ms=new MediaSource();v.src=URL.createObjectURL(ms);
          ms.onsourceopen=async()=>{
            window.sb=ms.addSourceBuffer('audio/webm; codecs="opus"');
            window.buf=new Uint8Array(await (await fetch('/test.webm')).arrayBuffer());
            window.cuts=[];for(let i=0;i<buf.length;i++)if(buf[i]===31&&buf[i+1]===67&&buf[i+2]===182&&buf[i+3]===117)cuts.push(i);
            cuts.push(buf.length);cuts.splice(2,0,cuts[1]+512);
            sb.appendBuffer(buf.slice(0,cuts[1]));
          };
          movie_player.getPlayerResponse=""")
        self.send_response(200)
        self.send_header('Content-Type', 'audio/wav'  if sound else 'text/html')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

def mock(ws):
    print('origin', ws.request.headers.get('Origin'), flush=True)
    for raw in ws:
        msg = json.loads(raw)
        messages.append(msg)
        ws.send(json.dumps(dict(ready=True) if 'target' in msg else
                           dict(seq=msg['seq'], original='Test voice', translation='測試字幕' if '--revision' not in sys.argv or msg['seq']%3==1 else '新測試即時字幕')))

def run():
    with ExitStack() as stack:
        folder = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        xpi = folder / 'test.xpi'
        with zipfile.ZipFile(root / f'dist/yt-bilingual-translator-{version}.xpi') as src, zipfile.ZipFile(xpi, 'w') as out:
            for name in src.namelist():
                data = src.read(name)
                if name == 'manifest.json':
                    if not real and '--native' not in sys.argv:
                        manifest['permissions'].remove('nativeMessaging')
                    for script in manifest['content_scripts']:
                        if 'content.js' in script['js'] or 'voice-buffer.js' in script['js']:
                            script['matches'] = ['http://127.0.0.1/*']
                    data = json.dumps(manifest).encode()
                if name == 'background.js':
                    # The guide opens a foreground tab and freezes CSS transitions
                    # on the hidden player. It has its own guide-firefox test.
                    data = data.replace(b'await openFirstInstallSetup();', b'return;')
                    # No real provider requests for fixture captions.
                    data=b"globalThis.fetch = async () => { throw Error('Offline fixture'); };\n"+data
                if name == 'content.js':
                    data = data.replace(rb'/youtube\.com/', rb'/127\.0\.0\.1/')
                if '--manager' in sys.argv:
                    if name == 'background.js':
                        data+=b"\nbrowser.tabs.create({url:browser.runtime.getURL('popup/popup.html?manager')});"
                    if name == 'popup/popup.js':
                        # Marionette cannot inspect moz-extension pages on some Firefox versions.
                        data+=b"""
if(location.search==='?manager'){
  const timer=setInterval(async()=>{
    const button=document.getElementById('voiceFolder');
    if(button.hidden) return;
    clearInterval(timer);
    if(OPEN_FOLDER) await button.onclick();
    if(!button.hidden) location.hash='verified';
  },250);
}""".replace(b'OPEN_FOLDER', b'true' if '--open-folder' in sys.argv else b'false')
                if '--popup' in sys.argv:
                    if name=='background.js':
                        data+=b"""
browser.runtime.onMessage.addListener(m=>{
  if (m.type==='QA_OPEN') browser.tabs.create({active:false,url:browser.runtime.getURL('popup/popup.html?test')});
});"""
                    if name=='content.js':
                        data+=b"""
window.addEventListener('qa-open',()=>browser.runtime.sendMessage({type:'QA_OPEN'}).catch(()=>{}));"""
                    if name=='popup/popup.js':
                        data=data.replace(rb'/^https:\/\/([\w-]+\.)*(?:youtube\.com\/watch\?|twitch\.tv\/[^/?#]+(?:[/?#]|$))/',rb'/^http:\/\/127\.0\.0\.1:\d+\/watch\?/')
                        data+=b"""
if (location.search==='?test') {
  const timer=setInterval(()=>{
    if (!document.getElementById('voiceQuick').hidden) {
      clearInterval(timer);
      document.getElementById('voiceToggle').click();
    }
  },100);
}"""
                if qa and name in ('voice-background.js','popup/popup.js'):
                    data=data.replace(b'com.ytbbi.voice', b'com.ytbbi.voice.liteqa')
                if webm and name=='voice.js':
                    data=data.replace(b'cues.push(',b'document.body.dataset.cached=JSON.stringify([job.start,video.currentTime]);cues.push(')
                if name=='content.js':
                    data+=b"\naddEventListener('qa-enable',()=>browser.storage.local.set({youtubeVoice:true}));"
                out.writestr(name, data)
        http = ThreadingHTTPServer(('127.0.0.1', 0), Fixture)
        stack.callback(http.server_close)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        stack.callback(http.shutdown)
        if not real and '--offline' not in sys.argv:
            ws = serve(mock, '127.0.0.1', 17863)
            threading.Thread(target=ws.serve_forever, daemon=True).start()
            stack.callback(ws.shutdown)
        opt = webdriver.FirefoxOptions()
        opt.add_argument('-headless')
        opt.page_load_strategy = 'eager'
        opt.add_argument('--width=1280')
        opt.add_argument('--height=800')
        opt.set_preference('media.autoplay.default', 0)
        opt.set_preference('media.volume_scale', '0.0')
        opt.set_preference('browser.startup.page',0)
        opt.set_preference('browser.startup.homepage','about:blank')
        opt.set_preference('browser.startup.homepage_override.mstone','ignore')
        d = stack.enter_context(webdriver.Firefox(options=opt))
        def initial_window(driver):
            if not driver.window_handles:
                return False
            for h in driver.window_handles:
                try:
                    driver.switch_to.window(h)
                    driver.execute_script("return document.readyState")
                    return True
                except NoSuchWindowException:
                    continue
            return False
        d.get('about:blank')
        WebDriverWait(d, 35).until(initial_window)
        d.install_addon(str(xpi), temporary=True)
        if '--manager' in sys.argv:
            def popup_tab(driver):
                for handle in driver.window_handles:
                    driver.switch_to.window(handle)
                    if 'popup.html?manager' in driver.current_url:
                        return True
            WebDriverWait(d, 15).until(popup_tab)
            WebDriverWait(d, 20).until(lambda driver: driver.current_url.endswith('#verified'))
            print('Native host status and requested action verified')
            return
        d.get(f'http://127.0.0.1:{http.server_port}/watch?v=test')
        wait = WebDriverWait(d, 100 if real else 35)
        js = d.execute_script
        def get(selector):
            return d.find_element(By.CSS_SELECTOR, selector)
        try:
            wait.until(lambda _: get('.ytbbi-player-toggle'))
            assert js('return document.visibilityState') == 'visible'
            assert not d.find_elements(By.CSS_SELECTOR,'.ytbbi-voice')
            js("dispatchEvent(new Event('qa-enable'))")
            ai = wait.until(lambda _: get('.ytbbi-voice'))
            toggle = get('.ytbbi-player-toggle')
            cc = get('.ytp-subtitles-button')
            assert not toggle.is_displayed() and ai.is_displayed() and not messages
            if '--screens' in sys.argv:
                get('.ytp-right-controls').screenshot(str(root / 'dist/voice-no-cc.png'))
            print(ai.get_attribute('title'), flush=True)
            js('arguments[0].disabled=false; arguments[0].setAttribute("aria-disabled","false")', cc)
            wait.until(lambda _: toggle.is_displayed())
            assert ai.get_attribute('aria-pressed') == 'false'
            if '--screens' in sys.argv:
                get('.ytp-right-controls').screenshot(str(root / 'dist/voice-cc.png'))
            js('arguments[0].disabled=true', cc)
            wait.until(lambda _: not toggle.is_displayed())
            js('arguments[0].disabled=false', cc)
            wait.until(lambda _: toggle.is_displayed())
            if webm:wait.until(lambda _:js("return window.v.readyState>=2"))
            else:js('document.querySelector("video").play()')
            js("""const cc=arguments[0]; cc.setAttribute('aria-pressed','true');
                const el=document.createElement('span');el.className='ytp-caption-segment';
                el.textContent='[Music]'; document.querySelector('#movie_player').prepend(el);""",cc)
            wait.until(lambda _: 'ytbbi-voice-suggest' in ai.get_attribute('class'))
            assert toggle.is_displayed() and not messages
            print('CC on, [Music], manual only:',ai.get_attribute('title'),flush=True)
            if '--screens' in sys.argv:
                get('.ytp-right-controls').screenshot(str(root / 'dist/voice-music.png'))
            def confirm_language(first=False):
                from selenium.webdriver.support.ui import Select
                selector = wait.until(lambda _:get('.ytbbi-language-dialog select'))
                assert ai.get_attribute('aria-pressed')=='false'
                if first:
                    assert selector.get_attribute('value')=='auto'
                    assert cc.get_attribute('aria-pressed')=='true'
                    if '--screens' in sys.argv:
                        get('.ytbbi-language-dialog').screenshot(str(root/'dist/voice-language.png'))
                    Select(selector).select_by_value('en')
                else:
                    assert selector.get_attribute('value')=='en'
                get('.ytbbi-language-dialog .ytbbi-confirm').click()
            ai.click()
            wait.until(lambda _:get('.ytbbi-language-dialog button')).click()
            assert cc.get_attribute('aria-pressed')=='true'
            ai.click()
            confirm_language(True)
            wait.until(lambda _:cc.get_attribute('aria-pressed')=='false')
            print('CC off before AI captions',flush=True)
            if webm:
                wait.until(lambda _:ai.get_attribute('aria-busy')=='false')
                js("""let i=1;function append(){
                  if(i>=cuts.length-1)return;
                  sb.addEventListener('updateend',()=>setTimeout(append,300),{once:true});
                  const chunk=buf.slice(cuts[i],cuts[i+1]);i++; sb.appendBuffer(chunk);
                }append()""")
                wait.until(lambda _:js("return document.body.dataset.cached && JSON.parse(document.body.dataset.cached)[0]>7"))
                print('ahead',js("return document.body.dataset.cached"))
                assert js('return v.currentTime===0')
                js('v.currentTime=events[0]+0.2;v.play()')
                lines=set()
                for _ in range(12):
                    time.sleep(.4)
                    pair=js("return ['original','translation'].map(k=>document.querySelector('.ytbbi-'+k)?.innerText)")
                    if pair[1]:
                        if '--chinese' in sys.argv:assert not pair[0],pair
                        lines.add(pair[1])
                assert len(lines)>1,lines
                print('Timed captions',lines)
                ai.click()
                return
            if '--offline' in sys.argv:
                link = wait.until(lambda _: get('.ytbbi-voice-setup a'))
                assert link.get_attribute('href').endswith('/main/windows/YTBI-Voice-Setup.exe')
                if '--screens' in sys.argv:
                    get('.ytbbi-voice-setup').screenshot(str(root/'dist/voice-guide.png'))
                get('.ytbbi-voice-setup button').click()
                assert not d.find_elements(By.CSS_SELECTOR, '.ytbbi-voice-setup')
                assert ai.get_attribute('aria-pressed') == 'false'
                assert cc.get_attribute('aria-pressed')=='true'
                print('offline fallback OK')
                return
            def caption(_):
                # Read the button and this short-lived caption in the same frame.
                active, text = js('''const card=document.querySelector(".ytbbi-visible");
                    const line=card?.querySelector(".ytbbi-translation");
                    const visible=line?.checkVisibility({opacityProperty:true,visibilityProperty:true})
                        && line.getBoundingClientRect().width>0;
                    return [arguments[0].getAttribute("aria-pressed"),visible &&
                        [card.querySelector(".ytbbi-original")?.innerText,line.innerText]]''', ai)
                if active == 'false':
                    raise AssertionError(js('return document.body.innerText'))
                return text if text and text[1] else False
            original_text, translation_text = wait.until(caption)
            if '--screens' in sys.argv:
                time.sleep(1.1)
                get('#movie_player').screenshot(str(root/'dist/voice-player.png'))
            if '--multi' in sys.argv:
                import psutil
                def hosts():
                    return {p.pid for p in psutil.process_iter(['name', 'cmdline'])
                            if p.info['name'] == 'python.exe' and any(
                                a.endswith(('voice-host.py', r'engine\host.py')) for a in p.info['cmdline'] or [])}
                original = hosts()
                assert original
                first = d.current_window_handle
                url = d.current_url
                d.switch_to.new_window('tab')
                d.get(url)
                other = wait.until(lambda _: get('.ytbbi-voice'))
                js('document.querySelector("video").play()')
                other.click()
                confirm_language()
                wait.until(lambda _: get('.ytbbi-visible .ytbbi-translation').text)
                assert original == hosts()
                d.close()
                d.switch_to.window(first)
                assert original == hosts() and ai.get_attribute('aria-pressed') == 'true'
                print('Shared host across tabs, first tab retained', original, flush=True)
            if '--screens' in sys.argv:
                get('.ytp-right-controls').screenshot(str(root / 'dist/voice-active.png'))
            print('Firefox captions', original_text, translation_text, flush=True)
            if not real:
                assert messages[0]['source']=='en' and messages[1]['pcm'] and translation_text == '測試字幕'
                if '--revision' in sys.argv:
                    wait.until(lambda _:js("""const marks=[...document.querySelectorAll('.ytbbi-translation .ytbbi-revision')];
                        return marks.map(m=>m.textContent).join('|')==='新|即時' &&
                          marks.every(m=>getComputedStyle(m).textDecorationStyle==='dashed')"""))
                    get('#movie_player').screenshot(str(root/'dist/voice-revision.png'))
                    print('PASS inline revision')
            js('document.querySelector("video").currentTime=1')
            wait.until(lambda _: not caption(None))
            ai.click()
            assert ai.get_attribute('aria-pressed') == 'false'
            if '--multi' in sys.argv:
                WebDriverWait(d, 10).until(lambda _: not hosts())
                print('All host processes exited after last stop', flush=True)
            js('document.querySelector(".ytp-caption-segment").remove()')
            wait.until(lambda _: 'ytbbi-voice-suggest' not in ai.get_attribute('class'))
            assert toggle.is_displayed() and cc.get_attribute('aria-pressed') == 'true'
            js('''const response={videoDetails:{videoId:'test'},captions:{playerCaptionsTracklistRenderer:{
                captionTracks:[{baseUrl:location.origin+'/api/timedtext?v=test'}]}}};
                document.getElementById('movie_player').getPlayerResponse=()=>response;
                window.postMessage({type:'YTBBI_BRIDGE_PLAYER_DATA',videoId:'test',playerResponse:response},'*')''')
            assert failed_cc.wait(timeout=8), 'Missing timed-text failure'
            if '--popup' in sys.argv:
                js("window.dispatchEvent(new Event('qa-open'))")
                confirm_language()
                wait.until(lambda _: ai.get_attribute('aria-pressed') == 'true')
                print('popup started capture', flush=True)
            else:
                ai.click()
                confirm_language()
            wait.until(caption)
            if '--screens' in sys.argv:
                time.sleep(1.1)
                get('#movie_player').screenshot(str(root/'dist/voice-failed-cc.png'))
            assert cc.get_attribute('aria-pressed')=='false'
            print('CC on, unknown language and timed-text HTTP 503: AI captions OK',flush=True)
            assert ai.get_attribute('aria-pressed') == 'true'
            js('history.pushState({}, "", "/watch?v=other")')
            wait.until(lambda _: ai.get_attribute('aria-pressed') == 'false')
            print('seek, stop and navigation OK')
            if '--multi' in sys.argv:
                WebDriverWait(d, 10).until(lambda _: not hosts())
                js('history.pushState({}, "", "/watch?v=test")')
                wait.until(lambda _: get('.ytbbi-voice')).click()
                confirm_language()
                WebDriverWait(d, 8).until(lambda _: hosts())
                get('.ytbbi-voice').click()
                WebDriverWait(d, 10).until(lambda _: not hosts())
                print('Cold start cancellation released host')
        except Exception:
            print(js('''return [document.body.innerText,document.visibilityState,
                ...Array.from(document.querySelectorAll(".ytbbi-overlay"), e=>[e.className,
                  getComputedStyle(e).opacity,e.getBoundingClientRect().toJSON()])]'''),len(messages),flush=True)
            raise

if __name__ == '__main__':
    run()
