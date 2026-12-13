import os,time,json,struct,base64,wave,winreg,subprocess,sys
from pathlib import Path
from pywinauto import Application
if not __debug__ or '--run-isolated' not in sys.argv:
 raise SystemExit('Build windows/build.ps1 -QA first. Pass --run-isolated for live downloads and isolated install/removal.')
os.chdir(Path(__file__).resolve().parents[1])
home=Path(os.environ['LOCALAPPDATA'])/'YTBI-Setup-LiteQA'
root=home/'YTBI-Voice'
key=r'Software\Mozilla\NativeMessagingHosts\com.ytbbi.voice'
def reg(s=''):
 try:
  with winreg.OpenKey(winreg.HKEY_CURRENT_USER,key+s) as k:return winreg.QueryValue(k,None)
 except FileNotFoundError:return None
stable=reg()
assert not home.exists() and reg('.liteqa') is None
app=Application(backend='uia').start(str(Path('dist/VoiceQA.exe').resolve()),wait_for_idle=False)
win=app.window(title_re='YT Bilingual Translator.*Windows AI')
win.wait('visible',timeout=30)
def el(k):return win.child_window(auto_id=k).wrapper_object()
def title(k):return el(k).window_text()
def waitfor(fn,n=50):
 t=time.monotonic()
 while time.monotonic()-t<n:
  if fn():return
  time.sleep(.25)
 raise TimeoutError(title('Phase')+' '+title('Detail'))
def logs():print(title('Phase'),title('Detail'),flush=True)
def confirm(name):
 import win32gui,win32process,win32con
 for _ in range(100):
  dlg=win32gui.FindWindow('#32770',name)
  if dlg and win32process.GetWindowThreadProcessId(dlg)[1]==app.process:
   print('confirm',name)
   win32gui.PostMessage(win32gui.GetDlgItem(dlg,6),win32con.BM_CLICK,0,0)
   return
  time.sleep(.1)
 print([(x.window_text(),x.class_name()) for x in app.windows()])
 logs()
 raise RuntimeError('missing dialog')
def select(edition):
 el(edition).select()
 time.sleep(.4)
 print(title('Disk'),title('Start'),title('Recommendation'),flush=True)
def launch(fn):el(fn).invoke()
def exercise(edition):
 assert (root/'edition').read_text()==edition
 assert reg('.liteqa')==str(root/'voice-host.json') and reg()==stable
 assert bool(list(root.rglob('ggml-cuda.dll')))==(edition=='Boost')
 assert not list(home.glob('*.stage-*'))
 assert not list(root.rglob('download.zip'))
 conf=json.loads((root/'voice-host.json').read_bytes())
 assert conf['name']=='com.ytbbi.voice.liteqa'
 p=subprocess.Popen([conf['path']],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 def send(m):
  b=json.dumps(dict(id=7,message=m)).encode()
  p.stdin.write(struct.pack('<I',len(b))+b);p.stdin.flush()
  size=p.stdout.read(4)
  if not size:raise ValueError(p.stderr.read().decode(errors='replace'))
  return json.loads(p.stdout.read(struct.unpack('<I',size)[0]))['result']
 try:
  assert send({'action':'status'})['edition']==edition
  with wave.open(str(root/'engine/demo.wav')) as f:audio=f.readframes(80000)
  out=send(dict(target='zh-TW',source='auto',pcm=base64.b64encode(audio).decode(),seq=1))
  print(out)
  assert 'meeting' in out['original'].lower() and '會議' in out['translation']
 finally:
  p.stdin.close();p.wait(20)
 log=p.stderr.read().decode(errors='replace')
 print(log[-220:])
 assert ('PLaMo: CUDA0' if edition=='Boost' else 'PLaMo: none') in log
 print('Installed bytes',sum(f.stat().st_size for f in root.rglob('*') if f.is_file()))
def done():
 waitfor(lambda:el('Lite').is_enabled(),90)
 logs()
try:
 done()
 print('hardware',title('Gpu'),title('Recommendation'))
 assert el('Boost').is_selected(), 'Full GPU test requires a supported NVIDIA system'
 first,other=('Boost','Lite') if '--boost-first' in sys.argv else ('Lite','Boost')
 for i,edition in enumerate([first,other,first]):
  select(edition)
  launch('Start')
  if i:confirm('切換 Windows AI 版本')
  time.sleep(1)
  t=time.monotonic()
  last=''
  while not el('Lite').is_enabled():
   ph=title('Phase')
   if ph!=last or time.monotonic()-t>20:
    logs();t=time.monotonic();last=ph
   time.sleep(1)
  logs()
  assert title('Badge')=='已安裝'
  exercise(edition)
  if '--firefox' in sys.argv and i<2:
   subprocess.run([sys.executable,'-B','-X','utf8','tests/voice-firefox.py','--liteqa','--multi','--popup'],check=True,timeout=260)
 select(other);launch('Start');confirm('切換 Windows AI 版本');time.sleep(3);launch('Exit');time.sleep(1);done()
 exercise(first)
 launch('Delete');confirm('完整移除 Windows AI 元件');time.sleep(1);done()
 assert not home.exists() and reg('.liteqa') is None and reg()==stable
 import psutil
 assert not any((p.info.get('exe') or '').casefold().startswith(str(home).casefold()+os.sep) for p in psutil.process_iter(['exe']))
 print('CLEAN')
finally:
 if win.exists():win.close()
 app.wait_for_process_exit(timeout=45)

