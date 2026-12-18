"""Offline Firefox popup and cloud-port regression. No real key or network."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as pw:
 b=pw.firefox.launch(headless=True)
 try:
  p=b.new_page(viewport={'width':390,'height':740},color_scheme='dark')
  p.set_default_timeout(3800)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)[:140]))
  p.route('https://**/*',lambda r:r.abort())
  p.add_init_script("""window.store={onboardingDone:true,uiLanguage:'zh-TW',geminiPrimaryModel:'',geminiFallbackModel:''};
  const event=()=>{const listeners=new Set();return {addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f),fire:(...a)=>Promise.all([...listeners].map(f=>f(...a)))}};
  window.browser={storage:{local:{get:async d=>({...d,...store}),set:async d=>{const changes=Object.fromEntries(Object.entries(d).map(([k,v])=>[k,{oldValue:store[k],newValue:v}]));Object.assign(store,d);await browser.storage.onChanged.fire(changes,'local')}},onChanged:event()},
    tabs:{query:async()=>[]},runtime:{onConnect:event(),onInstalled:event(),onMessage:event(),sendMessage:m=>new Promise(resolve=>browser.runtime.onMessage.fire(m,{},resolve)),getManifest:()=>({manifest_version:2,version:'0.68.18'}),getURL:s=>s,sendNativeMessage:async()=>null}};
  window.calls=[];window.fetch=async (url,options)=>{
    if(!url.includes('generativelanguage.googleapis.com'))throw Error('offline');
    const key=options.headers['x-goog-api-key'];
    calls.push([url,key,options.body]);
    const models=['gemini-3.5-transcribe-live','gemini-3.5-flash','gemini-transcribe-1','gemini-3.5-flash-lite','gemini-3.5-transcribe'].map(name=>({name:'models/'+name,supportedGenerationMethods:['generateContent']}));
    const part=url.includes('transcribe')?{audioTranscription:window.segment}:{text:'測試'};
    return new Response(JSON.stringify({error:window.mockError,models,candidates:[{content:{parts:[part]}}]}),{status:window.code||200});
  };
  window.fakeEvent=event;
  window.openPort=async()=>{
    window.responses=[];
    window.port={name:'ytbbi-transcribe',sender:{tab:{id:1,title:'測試明星直播 - YouTube'},frameId:0,url:'https://www.youtube.com/watch?v=fixture'},onMessage:event(),onDisconnect:event(),postMessage:m=>responses.push(m),disconnect:()=>window.stopped=true};
    await browser.runtime.onConnect.fire(port);
    await port.onMessage.fire({model:'gemini-3.5-transcribe',source:'auto',target:'zh-TW'});
  }""")
  p.goto(Path('popup/popup.html').resolve().as_uri(),wait_until='domcontentloaded')
  for name in ['lang-codes.js','bergamot-engine.js','live-asr.js','background.js']:
   p.add_script_tag(path=name)
  q=p.locator
  for field in ('netflixEnabled','netflixDual','netflixTranslate'):
   assert not q('#'+field).is_checked()
   q('#'+field).check()
   p.wait_for_function('key=>store[key]===true',arg=field)
   q('#'+field).uncheck()
   p.wait_for_function('key=>store[key]===false',arg=field)
  q('#netflixEnabled').check()
  q('#netflixDual').check()
  q('#netflixSecond').select_option('en')
  q('#netflixRatio').press('ArrowLeft')
  p.wait_for_function("store.netflixSecond==='en' && store.netflixRatio===45")
  q('#netflixEnabled').locator('xpath=../..').screenshot(path='dist/nf-options.png')
  q('#netflixDual').uncheck()
  q('#netflixEnabled').uncheck()
  q('[data-panel="panel-subtitle"]').click()
  q('#mobileMode').select_option('single')
  p.wait_for_function("store.mobileMode==='single'")
  assert not q('#mobileRatioRow').is_visible()
  q('#mobileMode').select_option('mini')
  for key in ['mobileScale','mobileRatio']:
   q('#'+key).press('Home')
   p.wait_for_function('key=>store[key]===50',arg=key)
  q('.mobile-options').screenshot(path='dist/mobile-settings.png')
  q('[data-panel="panel-voice"]').click()
  assert q('#geminiPrimaryModel').input_value()=='gemini-3.5-flash-lite'
  assert q('#geminiFallbackModel').input_value()=='gemini-3.5-flash'
  assert q('#speechCloud').is_hidden()
  for mode in ['game','song','adaptive']:
   q('#voiceMode').select_option(mode)
   assert '137 MB' in q('#vocalState').inner_text()
   assert q('#voiceSetup').get_attribute('href').endswith('YTBI-Voice-Setup.exe')
   assert p.evaluate("store.voiceMode") == mode
  p.evaluate("browser.runtime.sendNativeMessage=async()=>({result:{installed:true,edition:'Boost',vocals:true}})")
  q('#voiceRefresh').click()
  p.wait_for_function("document.querySelector('#vocalState').textContent.includes('已安裝')")
  q('#voiceMode').select_option('game')
  assert not q('#speechReview').is_checked()
  q('#speechReview').check()
  p.wait_for_function("store.localReview===true && !store.speechReview")
  if len(sys.argv)>2:
   p.set_viewport_size({'width':390,'height':1040})
   q('#voiceManager').locator('..').screenshot(path=sys.argv[2])
  q('#voiceMode').select_option('normal')
  q('#voiceEngine').select_option('gemini')
  assert q('#voiceManager').is_hidden()
  p.wait_for_function("!document.querySelector('#speechReview').checked")
  assert q('#reviewTools').is_hidden()
  q('#speechReview').check()
  assert q('#reviewPrepare').is_visible()
  assert q('#speechPace').input_value()=='auto' and q('#speechRpmRow').is_hidden()
  q('#speechPace').select_option('free')
  assert '5' in q('#speechPaceHint').inner_text()
  q('#speechPace').select_option('custom')
  q('#speechRpm').fill('120')
  assert q('#speechRpm').evaluate('e=>e.checkValidity()')
  q('#transcribeKey').fill('test-speech')
  for invalid in ['121','0','2.5','']:
   q('#speechRpm').fill(invalid)
   q('#transcribeSave').click()
   assert p.evaluate("!store.transcribeKey")
  q('#speechRpm').fill('8')
  q('#transcribeSave').click()
  p.wait_for_function("store.speechRpm===8 && store.speechPace==='custom'")
  q('#speechPace').select_option('paid')
  assert q('#speechRpmRow').is_hidden() and '15 RPM' in q('#speechPaceHint').inner_text()
  q('.speech-budget summary').click()
  for width in [360,390,460]:
   p.set_viewport_size({'width':width,'height':900})
   assert p.evaluate('document.documentElement.scrollWidth')==width
  q('.speech-budget').evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
  p.wait_for_timeout(250)
  q('.speech-budget').screenshot(path='dist/pace-paid.png')
  q('.speech-budget summary').click()
  q('#transcribeDetect').click()
  p.wait_for_function("calls.length===1 && document.querySelector('#speechStatus').textContent.includes('2')")
  assert q('#transcribeModel option').count()==2
  assert q('#transcribeModel').input_value()=='gemini-3.5-transcribe'
  assert '0.38' in q('#speechCost').inner_text()
  q('#speechLive').uncheck()
  assert '0.30' in q('#speechCost').inner_text()
  q('#transcribeModel').select_option('gemini-transcribe-1')
  assert '0.19' in q('#speechCost').inner_text()
  q('#transcribeModel').select_option('gemini-3.5-transcribe')
  assert not q('#speechLive').is_checked()
  q('#speechLive').check()
  q('#transcribeSave').click()
  assert p.evaluate("store.speechLive===true && store.speechPace==='paid'")
  assert p.evaluate("store.voiceEngine==='gemini' && store.speechReview && !store.geminiApiKey")
  if len(sys.argv)>1:
   p.set_viewport_size({'width':390,'height':1040})
   q('#speechCloud').evaluate('(e)=>e.parentNode.scrollIntoView({block:"center"})')
   q('#speechCloud').locator('..').screenshot(path=sys.argv[1])
  for w in [360,390,460]:
   p.set_viewport_size({'width':w,'height':740})
   assert p.evaluate('document.documentElement.scrollWidth')==w
  assert p.evaluate("""async()=>{const r=await browser.runtime.sendMessage({type:'YTBBI_GEMINI_LIST_MODELS',apiKey:'test-text'});return r.models.length===2 && r.models.every(m=>!m.id.includes('transcribe'))}""")
  p.evaluate("""window.corrections=[];window.releases=0;
    window.YTBBI_QWEN={prepare:async()=>true,releaseCorrection:()=>releases++,
      correct:async arg=>{corrections.push(arg);return window.proposed??arg.original}}""")
  p.evaluate("""async()=>{
    const make=()=>{const ls=[];return {addListener:f=>ls.push(f),fire:async m=>Promise.all(ls.map(f=>f(m)))}};
    window.localPort={name:'ytbbi-review',sender:{tab:{id:1,title:'直播'},frameId:0,url:'https://www.youtube.com/watch?v=sample'},onMessage:make(),onDisconnect:make(),postMessage:m=>window.corrected=m,disconnect(){}};
    store.voiceEngine='local';
    await browser.runtime.onConnect.fire(localPort);
  }""")
  p.evaluate("""window.proposed='王小明回來了';localPort.onMessage.fire({
    id:1,original:'王曉名回來了',previous:['今天來賓王小明'],next:'歡迎王小明'
  })""")
  assert p.evaluate("corrected.result===proposed && corrections[0].next==='歡迎王小明' && calls.length===2")
  p.evaluate("localPort.onDisconnect.fire();corrections=[];proposed=undefined;store.voiceEngine='gemini'")
  p.evaluate("Object.assign(store,{translationProvider:'gemini',geminiApiKey:'test-text'});openPort()")
  assert p.evaluate('responses.at(-1).ready')
  p.evaluate("window.segment={languageCode:'zh-CN',text:'你好'};port.onMessage.fire({seq:1,pcm:'AAAAAA=='})")
  assert p.evaluate("responses.at(-1).single && calls.length===3 && calls.at(-1)[1]==='test-speech' && atob(JSON.parse(calls.at(-1)[2]).contents[0].parts[0].inlineData.data).startsWith('RIFF')")
  p.evaluate("window.segment={languageCode:'ja-JP',text:'こんにちは'};port.onMessage.fire({seq:2,pcm:'AAAAAA=='})")
  assert p.evaluate("responses.at(-1).translation==='測試' && calls.at(-1)[1]==='test-text' && calls.at(-1)[0].includes('3.5-flash-lite')"),p.evaluate('responses')
  assert p.evaluate('corrections.length===0')
  p.evaluate("window.segment={languageCode:'zh-TW',text:'測試明心在講話'};window.proposed='測試明星在講話';port.onMessage.fire({seq:5,pcm:'AAAAAA=='})")
  assert p.evaluate("responses.at(-1).original===proposed && corrections.at(-1).title==='測試明星直播' && Object.keys(corrections.at(-1)).length===2")
  for bad in ['多了一段字幕','測試明星在唱歌','測試明心在唱歌','測試明星在講1']:
   p.evaluate("v=>{window.proposed=v;return port.onMessage.fire({seq:6,pcm:'AAAAAA=='})}",bad)
   assert p.evaluate("responses.at(-1).original===segment.text")
  p.evaluate("YTBBI_QWEN.correct=async()=>{throw Error('GPU unavailable')};port.onMessage.fire({seq:7,pcm:'AAAAAA=='})")
  assert p.evaluate("responses.at(-1).reviewSkipped && responses.at(-1).original===segment.text")
  p.evaluate("YTBBI_QWEN.correct=()=>new Promise(()=>{});port.onMessage.fire({seq:8,pcm:'AAAAAA=='})")
  assert p.evaluate("responses.at(-1).reviewSkipped && responses.at(-1).seq===8")
  p.evaluate("port.onDisconnect.fire()")
  assert p.evaluate("releases>=1")
  p.evaluate("store.speechReview=false;openPort()")
  p.evaluate("port.onMessage.fire({seq:9,pcm:'AAAAAA=='})")
  assert p.evaluate("!responses.at(-1).reviewSkipped && responses.at(-1).original===segment.text")
  p.evaluate("window.code=429;window.mockError={details:[{violations:[{quotaId:'PerDay'}]}]};port.onMessage.fire({seq:3,pcm:'AAAAAA=='})")
  assert p.evaluate("responses.at(-1).error==='daily'")
  p.evaluate("mockError={details:[{retryDelay:'0.2s'}]};window.retrying=port.onMessage.fire({seq:30,timed:true,pcm:'AAAAAA=='});void 0")
  p.wait_for_function("responses.at(-1).waitMs>0")
  p.evaluate("window.code=200;retrying")
  assert p.evaluate("responses.at(-1).seq===30 && responses.at(-2).attempt===2")
  p.evaluate("""async()=>{
    window.sockets=[];
    window.WebSocket=class {
      constructor(){this.sent=[];sockets.push(this)}
      close(){this.closed=true}
      send(s){this.sent.push(JSON.parse(s))}
      recv(data){this.onmessage({data:JSON.stringify(data)})}
    };
    window.code=200;
    window.out=[];
    window.livePort={...port,onMessage:fakeEvent(),onDisconnect:fakeEvent(),postMessage:m=>out.push(m)};
    await browser.runtime.onConnect.fire(livePort);
    await livePort.onMessage.fire({model:'gemini-transcribe-live-1',source:'zh',target:'zh-TW',playerReview:true});
    await livePort.onMessage.fire({generation:0,pcm:'AAAAAA=='});
    window.ws=sockets[0];ws.onopen();ws.recv({setupComplete:{}});
    ws.recv({serverContent:{interimInputTranscription:{text:'你'}}});
    ws.recv({serverContent:{inputTranscription:{text:'你好'}}});
  }""")
  assert p.evaluate("ws.sent[0].setup.inputAudioTranscription.languageCodes[0]==='zh-CN' && ws.sent[1].realtimeInput.audio.data==='AAAAAA==' && out.at(-1).single && out.at(-1).final && !out.at(-2).final")
  p.evaluate("""async()=>{
    await livePort.onMessage.fire({generation:1,reset:true});
    ws.recv({serverContent:{inputTranscription:{text:'舊訊息'}}});
    await livePort.onMessage.fire({generation:1,pcm:'AAAAAA=='});
    await livePort.onDisconnect.fire();
  }""")
  assert p.evaluate("ws.closed && sockets[1].closed && out.at(-1).original==='你好'")
  p.evaluate('''async()=>{
    window.ab=new AbortController();
    window.testLive=createLiveASR({key:'fake',signal:ab.signal,emit(){},fail(){throw Error('unexpected')},waiting:n=>window.waited=n});
    testLive({generation:0,pcm:'AAAA'});
    sockets.at(-1).recv({error:{code:429,details:[{retryDelay:'0.1s'}]}});
    testLive({generation:0,pcm:'AAAA'});
  }''')
  assert p.evaluate("waited===100 && sockets.length===3 && sockets[2].closed")
  p.wait_for_timeout(160)
  assert p.evaluate("testLive({generation:0,pcm:'AAAA'});ab.abort();sockets.length===4 && sockets[3].closed")
  p.add_script_tag(path="voice.js")
  p.add_style_tag(path="caption-style.css")
  p.evaluate("""window.links=[];window.v=document.createElement('video');
    window.prepared=false;
    browser.runtime.connect=({name})=>{links.push(name);return {onMessage:{addListener(){}},onDisconnect:{addListener(){}},disconnect(){}}};
    window.voice=createYtbbiVoice({t:k=>k,id:()=>1,available:()=>true,video:()=>v,player:()=>document.body,
      reset(){},missing:()=>true,prepareCaptions:async()=>{prepared=true;return true},target:()=>'zh-TW'});
    voice.toggle()""")
  assert 'gemini-3.5-transcribe' in q('dialog small').inner_text()
  q('dialog button').first.click()
  assert p.evaluate('!prepared && !links.length')
  p.evaluate('voice.toggle()')
  q('dialog button.ytbbi-confirm').click()
  p.wait_for_function("prepared && links[0]==='ytbbi-transcribe'")
  p.evaluate('voice.stop()')
  p.evaluate("store.voiceEngine='local';store.localReview=true;voice.toggle()")
  p.wait_for_function("document.querySelector('dialog small')?.textContent.includes('voiceReviewOn')")
  q('dialog button.ytbbi-confirm').click()
  p.wait_for_function("links.slice(-2).join(',')==='ytbbi-review,ytbbi-voice'")
  p.evaluate("voice.stop();store.voiceEngine='gemini';links.splice(1)")
  p.evaluate("""window.realMock=fetch;window.fetch=(url,options)=>new Promise((resolve,reject)=>{
    window.pendingSignal=options.signal;
    options.signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')))
  });window.pending=port.onMessage.fire({seq:4,pcm:'AAAAAA=='});void 0""")
  p.wait_for_function('!!window.pendingSignal')
  q('#transcribeClear').click()
  p.wait_for_function('pendingSignal.aborted')
  p.evaluate("window.fetch=realMock;pending")
  assert p.evaluate("!responses.some(r=>r.seq===4)")
  assert p.evaluate("stopped && store.voiceEngine==='local' && !store.transcribeKey && store.geminiApiKey==='test-text'")
  assert q('#speechReview').is_checked()
  q('#speechReview').uncheck()
  p.wait_for_function("store.localReview===false")
  p.evaluate('voice.toggle()')
  assert q('dialog small').count()==0
  q('dialog button.ytbbi-confirm').click()
  p.wait_for_function("links[1]==='ytbbi-voice'")
  p.evaluate('voice.stop()')
  p.evaluate("window.code=200;browser.tabs.query=async()=>[{id:1,url:'https://www.youtube.com/watch?v=test'}];browser.tabs.sendMessage=async()=>({available:true,active:true,speechUsage:{model:'gemini-3.5-transcribe',seconds:600}});browser.storage.local.set({youtubeVoice:true})")
  p.wait_for_function("document.querySelector('#speechUsage').textContent.includes('US$0.0500')")
  p.evaluate("""window.fetch=async()=>new Response(JSON.stringify({models:['gemini-3.6-flash','gemini-3.5-flash-lite'].map(name=>({name,supportedGenerationMethods:['generateContent']}))}));
    document.querySelector('#geminiApiKey').value='test-text';
    document.querySelector('#loadGeminiModels').click()""")
  p.wait_for_function("!!document.querySelector('#geminiFallbackModel option[value=\"gemini-3.6-flash\"]')")
  assert q('#geminiFallbackModel').input_value()=='gemini-3.5-flash'
  assert '3.6 Flash' in q('#geminiFallbackModelInfo').text_content()
  assert not errors,errors
  print('PASS')
 finally:
  print(errors)
  b.close()
