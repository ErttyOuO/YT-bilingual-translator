"""Offline Firefox with a real WebM clock and simulated Netflix metadata."""
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
video = subprocess.check_output([
    'ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=navy:size=640x360:rate=30',
    '-f','lavfi','-i','anullsrc=r=48000:cl=mono','-t','6','-c:v','libvpx','-c:a','libopus','-f','webm','pipe:1'])
xml = '<tt xmlns:ttp="http://www.w3.org/ns/ttml#parameter" ttp:tickRate="10000000"><body><div>' + ''.join(
    f'<p begin="{i*3000000}t" end="{(i+1)*3000000}t"><span>繁中{i}</span></p>' for i in range(18)) + '</div></body></tt>'
vtt = 'WEBVTT\n\n' + ''.join(f'00:0{i}.000 --> 00:0{i+1}.000\n<i>Line {i}</i>\n\n' for i in range(6))
with sync_playwright() as pw:
    b = pw.firefox.launch(headless=True)
    p = b.new_page()
    errors = []
    p.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        if r.request.url.endswith('/video'):
            r.fulfill(body=video,content_type='video/webm')
        elif '.nflxvideo.net/' in r.request.url:
            r.fulfill(body=xml if r.request.url.endswith('zh') else vtt.replace('Line','日本語') if r.request.url.endswith('ja') else vtt,headers={'Access-Control-Allow-Origin':'*'})
        elif r.request.url.endswith('/watch/42'):
            r.fulfill(content_type='text/html',body='<div class="watch-video" style="position:relative;width:640px"><video muted src="/video"></video><div class="player-timedtext">native</div></div>')
        else: r.abort()
    p.route('**/*',route)
    p.goto('https://www.netflix.com/watch/42')
    p.add_style_tag(path=ROOT/'netflix.css')
    p.add_script_tag(path=ROOT/'netflix-page.js')
    p.evaluate("""() => {
      window.v=document.querySelector('video');
      window.calls=[];
      window.browser={storage:{local:{get:async d=>({...d,netflixEnabled:true,netflixTranslate:true})},
        onChanged:{addListener:fn=>window.change=(k,v)=>fn({[k]:{newValue:v}},'local')}},
        runtime:{sendMessage:async m=>{calls.push(m);return {results:m.texts.map(text=>({text,translatedText:'T'+text}))}}}};
      window.manifest=(id,langs)=>JSON.parse(JSON.stringify({result:{movieId:id,
        timedtexttracks:langs.map(language=>({language,ttDownloadables:{'webvtt-lssdh-ios8':{
          downloadUrls:{a:'https://cdn.nflxvideo.net/'+(language==='zh-Hant'?'zh':'en')}}}}))}}));
      manifest(42,['en','zh-Hant']);
    }""")
    p.add_script_tag(path=ROOT/'netflix.js')
    p.wait_for_selector('.ytbbi-nf',state='attached')
    assert p.locator('.ytbbi-nf > div').all_text_contents()==['','繁中0']
    p.evaluate("change('netflixDual',true)")
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.textContent==='Line 0繁中0'")
    for rate in [1.5,1.75,2,3]:
        result=p.evaluate("""async rate=>{
          v.pause();v.currentTime=0;v.playbackRate=rate;
          await v.play();
          return new Promise(resolve=>{
            const seen=new Set(),lag=[];
            const frame=()=>{
              const t=v.currentTime,box=document.querySelector('.ytbbi-nf');
              const txt=box?.lastChild.textContent;
              if(txt&&!seen.has(txt)){seen.add(txt);lag.push(Math.abs(t-Number(txt.slice(2))*.3)*1000/rate)}
              if(t>=5.45){v.pause();resolve([seen.size,Math.round(Math.max(...lag))]);}
              else requestAnimationFrame(frame);
            };requestAnimationFrame(frame)
          })
        }""",rate)
        print(rate,result,flush=True)
        assert result[0]==18 and result[1]<100
    p.evaluate("v.currentTime=1.33")
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.textContent==='Line 1繁中4'")
    p.wait_for_timeout(360)
    assert p.locator('.ytbbi-nf > div').all_text_contents()==['Line 1','繁中4']
    assert p.evaluate('calls.length')==0
    p.evaluate("v.playbackRate=1;v.play()")
    p.wait_for_timeout(200)
    p.evaluate("v.playbackRate=2.5")
    p.wait_for_timeout(400)
    p.evaluate("v.pause()")
    p.wait_for_timeout(100)
    assert p.evaluate("document.querySelector('.ytbbi-nf').lastChild.textContent==='繁中'+Math.floor(v.currentTime/.3)")
    # Modern manifest with a 330 ms name cue followed by a blank gap.
    xml = '<tt><body><div><p begin="1s" end="1.33s">多…多聞？</p><p begin="2.2s" end="3s">下一句</p><p begin="3s" end="4s">F/ACE絕對會成為<br/>這個時代的代表人物</p><p begin="4s" end="5s">-你好<br/>-早安</p></div></body></tt>'
    p.evaluate("""() => {
      const payload={url:'/licensedManifest',params:{profiles:['other']}};
      const sent=JSON.parse(JSON.stringify(payload));
      if (!sent.params.profiles.includes('webvtt-lssdh-ios8') || payload.params.profiles.length!==1) throw Error('profile');
      window.netflix={appContext:{state:{playerApp:{getAPI:()=>({videoPlayer:{
        getAllPlayerSessionIds:()=>[1],getVideoPlayerBySessionId:()=>({
          getAudioTrack:()=>({language:'ja'}),getTimedTextTrack:()=>({language:'en'})
        })}})}}}};
      JSON.parse(JSON.stringify({result:[{movieId:42,textTracks:['ja','en','zh-Hans','zh-Hant'].map(bcp47=>({
        bcp47,downloadables:{'webvtt-lssdh-ios8':{urls:[{url:'https://cdn.nflxvideo.net/'+(bcp47==='zh-Hant'?'zh':bcp47)}]}}
      }))}]}));
      v.currentTime=1.1;v.playbackRate=2;
    }""")
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.textContent==='Line 1多…多聞？'",timeout=4000)
    for lang,expected in [('ja','日本語 1'),('ko',''),('en','Line 1')]:
        p.evaluate("lang=>change('netflixSecond',lang)",lang)
        p.wait_for_function("expected=>document.querySelector('.ytbbi-nf')?.textContent===expected+'多…多聞？'",arg=expected,timeout=3000)
    p.evaluate("v.style.width='1536px';v.style.height='864px';v.closest('.watch-video').style.width='1536px'")
    p.wait_for_function("document.querySelector('.ytbbi-nf').style.fontSize==='35px'")
    size="Array.from(document.querySelector('.ytbbi-nf').children,e=>parseFloat(getComputedStyle(e).fontSize))"
    assert p.evaluate(size)==[17,35]
    p.evaluate("change('netflixRatio',55);change('netflixScale',120)")
    assert p.evaluate(size)==[23,41]
    p.evaluate("change('netflixRatio',50);change('netflixScale',100)")
    p.evaluate('''() => {
      browser.storage.local.set=async data=>change('netflixDual',data.netflixDual);
      const bar=document.createElement('div');
      bar.style.cssText='display:flex;position:absolute;bottom:0;right:0';
      bar.innerHTML='<button data-uia="control-audio-subtitle">CC</button>';
      bar.id='native-bar';
      bar.style.cssText+=';background:#242424;align-items:center;padding:12px';
      bar.innerHTML=['episodes','audio-subtitle','playback-speed'].map((name,i)=>
        '<div style="display:flex;width:98px;justify-content:center"><span style="display:flex"><button style="display:grid;place-items:center;background:none;border:0;width:56px;height:56px;padding:0" data-uia="control-'+name+'"><svg width="52" height="52" viewBox="0 0 52 52"><path fill="none" stroke="white" stroke-linejoin="round" stroke-width="4" d="'+[
          'M2 26h30v18H2Z M8 17H41V37 M16 8H50V28',
          'M4 6h44v31H38v8l-13-8H4Z M11 17h10m5 0h15M11 26h18m5 0h7',
          'M8 46A24 24 0 1 1 44 46 M26 28l11-11 M26 23a5 5 0 1 0 .01 0'
        ][i]+'"/></svg></button></span></div>').join('');
      v.parentNode.append(bar);
    }''')
    toggle=p.locator('.ytbbi-nf-switch')
    toggle.wait_for(timeout=2500)
    def check_icons(step):
        positions=p.locator('#native-bar svg').evaluate_all('els=>els.map(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width]})')
        print('Icon centers and widths',positions,flush=True)
        assert len(positions)==4 and len({tuple(row[1:]) for row in positions})==1
        assert all(abs(b[0]-a[0]-step)<.1 for a,b in zip(positions,positions[1:]))
    check_icons(98)
    # Reproduce the 137 / 59 px center distances in the user's screenshot.
    p.evaluate('''() => {
      const bar=document.querySelector('#native-bar');
      const style=document.createElement('style');
      style.textContent='#native-bar .ytbbi-nf-switch {margin-left:39px!important;margin-right:-39px!important;transform:translateY(4px)}';
      style.id='uneven';
      document.head.append(style);
      const xs=[...bar.querySelectorAll('svg')].map(e=>e.getBoundingClientRect().x);
      if(xs[1]-xs[0]!==137 || xs[2]-xs[1]!==59) throw Error('Bad fixture');
    }''')
    p.wait_for_function("document.querySelector('.ytbbi-nf-switch').style.left==='-39px'",timeout=3000)
    check_icons(98)
    p.wait_for_timeout(850)
    check_icons(98)
    assert toggle.evaluate('el=>{const r=el.getBoundingClientRect();el.scrollIntoView();const v=el.getBoundingClientRect();return el.contains(document.elementFromPoint(v.x+v.width/2,v.y+v.height/2))}')
    p.locator('#native-bar').screenshot(path=str(ROOT/'dist/netflix-controls.png'))
    p.evaluate('''() => {
      document.querySelector('#uneven').remove();
      for (const el of document.querySelectorAll('#native-bar > div')) el.style.width='64px';
      for (const el of document.querySelectorAll('#native-bar button[data-uia] svg')) el.style.width=el.style.height='34px';
    }''')
    p.wait_for_function("document.querySelector('.ytbbi-nf-switch svg').clientWidth===34",timeout=2500)
    check_icons(64)
    toggle.click()
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.textContent==='多…多聞？'")
    assert toggle.get_attribute('aria-pressed')=='false'
    toggle.press('Enter')
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.textContent==='Line 1多…多聞？'")
    p.evaluate("v.playbackRate=1;v.currentTime=1.15")
    p.wait_for_timeout(150)
    bounds="Array.from(document.querySelector('.ytbbi-nf').children,e=>e.getBoundingClientRect().top)"
    top=p.evaluate(bounds)[0]
    p.evaluate("v.currentTime=1.55")
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.textContent==='Line 1'")
    assert abs(p.evaluate(bounds)[0]-top)<0.1
    print('Secondary drift',p.evaluate(bounds)[0]-top,'px',flush=True)
    p.evaluate("v.playbackRate=2")
    for _ in range(3):
        duration=p.evaluate("""async () => {
          v.currentTime=.65;
          await v.play();
          return new Promise(resolve=>{
            let start;
            function sample(){
              const t=v.currentTime, line=document.querySelector('.ytbbi-nf')?.lastChild.textContent;
              if(line==='多…多聞？' && !start)start=t;
              if(t>2.25){v.pause();resolve(-1);return;}
              if(start && line!=='多…多聞？'){resolve(Math.round((t-start)*500));v.pause();return;}
              requestAnimationFrame(sample)
            }
            requestAnimationFrame(sample);
          })
        }""")
        print('rewind ms',duration,flush=True)
        assert 400<=duration<=600
    p.evaluate("v.currentTime=2.25")
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.lastChild.textContent==='下一句'")
    assert p.evaluate('calls.length')==0
    p.evaluate("v.currentTime=3.2")
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.lastChild.textContent==='F/ACE絕對會成為這個時代的代表人物'")
    measure='''() => {
      const el=document.querySelector('.ytbbi-nf').lastChild;
      const range=document.createRange();range.selectNodeContents(el);
      return [new Set(Array.from(range.getClientRects(),r=>Math.round(r.bottom))).size,el.scrollWidth<=el.clientWidth+1];
    }'''
    lines="() => {const el=document.querySelector('.ytbbi-nf').lastChild; const css=getComputedStyle(el);return Math.round((el.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom))/parseFloat(css.lineHeight))}"
    assert p.evaluate(lines)==1
    p.evaluate("v.style.width='320px';v.parentNode.style.width='320px'")
    p.wait_for_function("document.querySelector('.ytbbi-nf').style.fontSize==='20px'")
    assert p.evaluate(lines)==2 and p.evaluate(measure)[1]
    print('PASS Chinese wide 1 line / narrow 2 lines without overflow')
    p.evaluate("v.currentTime=4.2")
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.lastChild.textContent==='-你好\\n-早安'")
    assert p.evaluate(lines)==2
    p.evaluate("v.currentTime=2.25")
    p.evaluate("history.pushState({},'', '/watch/43')")
    p.wait_for_selector('.ytbbi-nf',state='detached')
    p.evaluate("manifest(43,['en']);change('netflixTranslate',false)")
    p.wait_for_timeout(850)
    assert p.locator('.player-timedtext').evaluate('e=>getComputedStyle(e).opacity')=='1'
    p.evaluate("change('netflixTranslate',true);v.play()")
    p.wait_for_function("document.querySelector('.ytbbi-nf')?.lastChild.textContent.startsWith('TLine')")
    p.evaluate("v.pause();history.pushState({},'', '/watch/44');manifest(44,['zh-Hant'])")
    p.route('https://cdn.nflxvideo.net/*',lambda r:r.fulfill(status=403,body=''))
    p.wait_for_timeout(1100)
    assert p.locator('.player-timedtext').evaluate('e=>getComputedStyle(e).opacity')=='1'
    assert not p.locator('.ytbbi-nf').count()
    p.evaluate("change('netflixEnabled',false)")
    assert not p.locator('.ytbbi-nf').count() and not errors,errors
    b.close()
    print('PASS Netflix single/dual, pause, seek, episode, missing language, opt-in translation, disable')
