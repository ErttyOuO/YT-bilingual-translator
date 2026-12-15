"""Offline Firefox microbenchmarks. Pass a prior XPI to compare it with the working tree."""
import json
from pathlib import Path
import sys
from zipfile import ZipFile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = """<!doctype html><div class="html5-video-player video-player" id="movie_player">
<video></video><button class="ytp-subtitles-button" aria-pressed="true"></button>""" + (
    '<button aria-label="Volume"></button>' * 60
) + '</div><div id="chat"><button></button></div>'


def measure(browser, read, script):
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.route('**/*', lambda route: route.fulfill(content_type='text/html', body=HTML))
    twitch = script == 'twitch-content.js'
    page.goto('https://www.twitch.tv/fixture' if twitch else 'https://www.youtube.com/watch?v=fixture')
    page.evaluate("""() => {
      window.browser = {storage:{local:{}},runtime:{getURL:x=>x,sendMessage:async m=>{if(m.type==='YTBBI_CANCEL_PREFETCH') window.cancels++}}};
      window.MutationObserver = class {
        constructor(cb){window.batch = cb}
        observe(){} disconnect(){}
      };
      window.calls = 0;
      window.setInterval = fn => { window.poll = fn };
      window.postMessage = data => {window.packet = data; calls++};
      const response = {videoDetails:{videoId:'fixture',isLive:false},playabilityStatus:{status:'OK'},
        captions:{playerCaptionsTracklistRenderer:{captionTracks:[{languageCode:'en',baseUrl:'https://example.org'}]}},
        streamingData:{unused:'x'.repeat(256*1024)}};
      document.querySelector('video').parentElement.getPlayerResponse = () => response;
      window.fixture = response;
    }""")
    page.add_script_tag(content=read('lang-codes.js'))
    source = read(script)
    if script == 'page-bridge.js':
        page.evaluate(source)
        result = page.evaluate("""() => {
          const bytes = JSON.stringify(packet).length;
          const times = [];
          for (let j=0;j<8;j++){
            const t=performance.now();
            for(let i=0;i<1000;i++) poll();
            if(j) times.push(performance.now()-t);
          }
          return {bytes, calls, ms:times.sort((a,b)=>a-b)[3]};
        }""")
        assert result['calls'] == 1
        page.evaluate("""() => { fixture.videoDetails.videoId='next'; poll(); }""")
        assert page.evaluate("packet.videoId==='next' && packet.playerResponse.captions.playerCaptionsTracklistRenderer.captionTracks[0].languageCode==='en'")
    else:
        name = 'ensurePlayerToggle' if twitch else 'getNativeCaptionButton'
        marker = 'const ' + name + ' = () => {'
        assert source.count(marker) == 1
        source = source.replace(marker, marker+' window.calls++;')
        if twitch:
            marker = 'const applyOverlayPosition = () => {'
            assert source.count(marker) == 1
            source = source.replace(marker, marker + ' window.positions++;')
        else:
            marker = 'const deactivateForUnsupportedPage = () => {'
            assert source.count(marker) == 1
            source = source.replace(marker, marker + ' window.cleanups++;')
        page.evaluate(source.rsplit('  init()', 1)[0] + """
          state.playerRoot=document.querySelector('video').parentElement;
          startObserver();
          if (location.host.includes('youtube')) {
            startPlaybackWatcher();
            window.checkCC = shouldBlockOverlayBecauseNativeCaptionsOff;
            state.pagePlayerResponse = {videoDetails:{videoId:'fixture'}};
          } else {
            window.syncPlayer = syncContext;
          }
        })();""")
        result = page.evaluate("""twitch => {
          const target = document.querySelector('#chat button');
          const records = twitch ? [{type:'childList',target,addedNodes:[target]}]
            : [{type:'attributes',target,attributeName:'hidden'}];
          const times = [];
          for(let j=0;j<8;j++){
            calls=0;
            const t=performance.now();
            for(let i=0;i<5000;i++) batch(records);
            if(j) times.push(performance.now()-t);
          }
          return {calls, ms:times.sort((a,b)=>a-b)[3]};
        }""", twitch)
        page.evaluate("""() => {
          window.calls=0;
          const target = document.querySelector('.ytp-subtitles-button');
          batch([{type:location.host.includes('twitch')?'childList':'attributes',target,addedNodes:[target]}]);
        }""")
        page.wait_for_function('calls>0', timeout=1200)
        if twitch:
            result['hidden_positions'] = page.evaluate('''() => {
                window.positions = 0;
                for (let i=0;i<100;i++) syncPlayer();
                return positions;
            }''')
        else:
            result['cc_off_lookups'] = page.evaluate('''() => {
                document.querySelector('.ytp-subtitles-button').setAttribute('aria-pressed','false');
                window.calls = 0;
                for (let i=0;i<100;i++) checkCC();
                return calls;
            }''')
            result['cleanups'] = page.evaluate("""() => {
                window.cleanups = window.cancels = 0;
                history.pushState({}, '', '/');
                batch([]);
                for (let i=0;i<100;i++) poll();
                return cleanups;
            }""")
            result['cancels'] = page.evaluate('window.cancels')
            assert result['cleanups'] >= 1
    assert not errors, errors
    page.close()
    return result


def run(browser, label, read):
    results = {file: measure(browser, read, file)
               for file in ('page-bridge.js','content.js','twitch-content.js')}
    print(label, json.dumps(results))
    if label == 'current':
        assert results['page-bridge.js']['bytes'] < 1024
        assert results['content.js']['cc_off_lookups'] == 100
        assert results['twitch-content.js']['hidden_positions'] == 0
        assert results['content.js']['cleanups'] == results['content.js']['cancels'] == 1
        assert results['content.js']['calls'] == results['twitch-content.js']['calls'] == 0


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.firefox.launch()
        try:
            print('Firefox', browser.version)
            for arg in sys.argv[1:]:
                with ZipFile(arg) as archive:
                    run(browser, arg, lambda name: archive.read(name).decode())
            run(browser, 'current', lambda name: (ROOT / name).read_text(encoding='utf8'))
        finally:
            browser.close()
