"""On-demand local voice and translation worker."""
import os,json,secrets,socket,subprocess,sys,time,wave,http.client
from lifetime import supervise
from pathlib import Path
ROOT=Path(__file__).resolve().parent
class Engine:
 def __init__(self):
  from cores import prefer_fast_cores
  prefer_fast_cores()
  os.environ['OPENBLAS_NUM_THREADS']='1'
  self.children=[]
  for device in (['none'] if not (ROOT/'ggml-cuda.dll').is_file() or os.getenv('YTBI_CPU')=='1' else ['CUDA0','none']):
   self.device=device
   try:
    self.start()
    print('PLaMo:',device,file=sys.stderr,flush=True)
    return
   except (RuntimeError,TimeoutError,OSError):
    self.children=[]
    if device=='none':raise
 def start(self):
  self.release=None
  self.key=secrets.token_hex(32)
  try:
   self.translator=self.spawn('plamo',['--jinja','--no-prefill-assistant'])
   from speech import Speech
   self.asr=Speech()
   for port in [self.translator]:
    deadline=time.monotonic()+70
    while True:
     if any(p.poll() is not None for p in self.children): raise RuntimeError(str([p.poll() for p in self.children]))
     try:
      if self.call(port,'/health').get('status')=='ok':break
     except (OSError,RuntimeError):pass
     if time.monotonic()>deadline:raise TimeoutError('model load')
     time.sleep(.1)
  except BaseException:
   self.close();raise
 def spawn(self,prefix,extra):
  with socket.socket() as s:
   s.bind(('127.0.0.1',0));port=s.getsockname()[1]
  cmd=[str(ROOT/'llama-server.exe'),'-m',next(ROOT.glob(prefix+'*.gguf')).name,'--host','127.0.0.1','--port',str(port),'--api-key',self.key,'--no-ui','-lv','1','--fit','off','--device',self.device,'-ngl','99' if self.device!='none' else '0','-np','1','-c','2048','-t','4', '--no-warmup','--cache-ram','0']+extra
  self.children.append(subprocess.Popen(cmd,cwd=ROOT,creationflags=subprocess.CREATE_NO_WINDOW,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=sys.stderr))
  self.release=supervise(self.children[-1])
  return port
 def call(self,port,path,data=None,mime='application/json'):
  c=http.client.HTTPConnection('127.0.0.1',port,timeout=60)
  try:
   c.request('GET' if data is None else 'POST',path,data,{'Authorization':'Bearer '+self.key,'Content-Type':mime})
   r=c.getresponse();b=r.read()
   if r.status!=200: raise RuntimeError(str(r.status)+' '+b[:350].decode(errors='replace'))
   return json.loads(b)
  finally:c.close()
 def translate(self,text,target='zh-hant'):
  if not text:return ''
  obj=dict(model='plamo',messages=[dict(role='user',content=text)],temperature=0,max_tokens=128,chat_template_kwargs={'target_lang':target})
  return self.call(self.translator,'/v1/chat/completions',json.dumps(obj).encode())['choices'][0]['message']['content'].strip()
 def close(self):
  if self.release:self.release();self.release=None
  for p in self.children:
   if p.poll() is None:p.terminate()
  for p in self.children:p.wait(timeout=10)
def demo():
 started=time.perf_counter()
 engine=Engine()
 try:
  print(f'模型載入 {time.perf_counter()-started:.2f} 秒')
  for path in sys.argv[1:] or [str(ROOT/'demo.wav')]:
   with wave.open(path) as w:
    if (w.getframerate(),w.getnchannels(),w.getsampwidth())!=(16000,1,2):
     raise ValueError('請使用 16 kHz 單聲道、16 位元 PCM WAV')
    while pcm:=w.readframes(16000*20):
     pos=(w.tell()-len(pcm)//2)/16000
     if len(pcm)<12800:pcm+=bytes(12800-len(pcm))
     t=time.perf_counter()
     text=engine.asr(pcm)
     a=time.perf_counter()
     tr=engine.translate(text)
     print(f'\n[{pos:.1f}s]  辨識 {a-t:.2f} 秒  ·  翻譯 {time.perf_counter()-a:.2f} 秒')
     print(text)
     print(tr)
 finally:engine.close()

if __name__=='__main__':
 demo()




