"""Use an isolated Firefox profile, never an installed user's profile."""
import json, time, zipfile, tempfile
from pathlib import Path
from selenium import webdriver
from selenium.common.exceptions import NoSuchWindowException
from selenium.webdriver.support.ui import WebDriverWait

root = Path(__file__).resolve().parents[1]
version = json.loads((root/'manifest.json').read_text(encoding='utf8'))['version']
options = webdriver.FirefoxOptions()
options.add_argument('-headless')
seed = """
(async()=>{
  for (const name of ['ytbbi-bergamot','webllm/model','webllm/config','webllm/wasm']) {
    const db=await new Promise((res,rej)=>{
      const req=indexedDB.open(name,1);
      req.onupgradeneeded=()=>req.result.createObjectStore('files');
      req.onsuccess=()=>res(req.result);
      req.onerror=()=>rej(req.error);
    });
    await new Promise((res,rej)=>{
      const tx=db.transaction('files','readwrite');
      const data=new Uint8Array(1024*1024);
      for(let i=0;i<data.length;i+=65536)crypto.getRandomValues(data.subarray(i,i+65536));
      tx.objectStore('files').put(data.buffer,'test');
      tx.oncomplete=res;tx.onerror=()=>rej(tx.error);
    });
    db.close();
  }
  await (await caches.open('ytbbi-qwen-1.5b-mlc-v1')).put('https://huggingface.co/.ytbbi-qwen-1.5b-mlc-ready',new Response('ready'));
  await browser.storage.local.set({ytbbiBergamotRecordsV1:{test:true},onboardingDone:true});
  return [await indexedDB.databases(),await caches.keys()];
})().then(async ()=>{
  if (location.search.includes('again')) { location.hash='seeded'; return; }
  await new Promise(r=>setTimeout(r,800));
  const click=id=>document.getElementById(id).click();
  click('clearBrowserModels'); click('cancelModels');
  if (!(await caches.keys()).length) throw Error('cancel');
  click('clearBrowserModels'); click('confirmModels');
  const result=document.getElementById('modelFeedback');
  for(let i=0;i<80 && result.hidden;++i) await new Promise(r=>setTimeout(r,100));
  const settings=await browser.storage.local.get(['ytbbiBergamotRecordsV1','onboardingDone']);
  if (result.hidden || !settings.onboardingDone || settings.ytbbiBergamotRecordsV1 ||
      (await caches.keys()).length || (await indexedDB.databases()).some(db=>db.name.startsWith('webllm/'))) throw Error('remaining cache');
  const req=indexedDB.open('ytbbi-bergamot');
  req.onsuccess=()=>{
    const count=req.result.transaction('files').objectStore('files').count();
    count.onsuccess=()=>{req.result.close(); if(count.result) location.hash='remaining'; else location.search='?storageTest&again';};
  };
}).catch(e=>location.hash='error-'+String(e));
"""
with tempfile.TemporaryDirectory() as folder, webdriver.Firefox(options=options) as d:
    xpi=Path(folder)/'test.xpi'
    with zipfile.ZipFile(root/f'dist/yt-bilingual-translator-{version}.xpi') as src, zipfile.ZipFile(xpi,'w') as out:
        for n in src.namelist():
            data=src.read(n)
            if n=='background.js':
                data+=b"\nbrowser.tabs.create({url:browser.runtime.getURL('popup/popup.html?storageTest')});"
            if n=='popup/popup.js':
                data+=("\nif (location.search.startsWith('?storageTest')) {"+seed+"}").encode()
            out.writestr(n,data)
    time.sleep(1)
    profile=Path(d.capabilities['moz:profile'])
    wait=WebDriverWait(d,15)
    def switch(driver):
        for h in driver.window_handles:
            try:
                driver.switch_to.window(h)
                if 'popup.html?storageTest' in driver.current_url: return True
            except NoSuchWindowException:
                continue
        return False
    addon=d.install_addon(str(xpi),temporary=True)
    wait.until(switch)
    uid=d.current_url.split('/')[2]
    def stores():
        return list((profile/'storage').glob('*/moz-extension+++'+uid+'*'))
    def size():
        return sum(f.stat().st_size for s in stores() for f in s.rglob('*') if f.is_file())
    wait.until(lambda _: '#' in d.current_url)
    print('Firefox',d.capabilities['browserVersion'], d.current_url.split('#')[1],flush=True)
    assert d.current_url.endswith('#seeded')
    print('before',size(),flush=True)
    assert size()>4_000_000
    assert '&again' in d.current_url
    print('manual clear, settings preserved and reseeded OK',flush=True)
    d.switch_to.window(d.window_handles[0])
    d.uninstall_addon(addon)
    wait.until(lambda _:not stores())
    print('after uninstall',size(),'bytes',flush=True)
