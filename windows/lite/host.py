"""Native-messaging interface for Windows AI, no registry writes."""
import base64, json, os, struct, sys
from lite import Engine, ROOT

LANGS=set('ar de el en es fr it ja ko nl pl pt vi zh'.split())
TARGETS=set('ja en zh-hans zh-hant ko ar az be bg bn ca ceb de es et eu fa fr gu he hi hr hu hy id it jv ka kk km lt lv ml mr ms my ne nl pa pl ru si sk sl sr sw ta te th tl ur uz vi'.split())

def send(i,result):
    data=json.dumps(dict(id=i,result=result)).encode()
    sys.stdout.buffer.write(struct.pack('<I',len(data))+data)
    sys.stdout.buffer.flush()

def run():
    engine=None
    try:
        while header:=sys.stdin.buffer.read(4):
            n,=struct.unpack('<I',header)
            if n>220000:return
            req=json.loads(sys.stdin.buffer.read(n))
            i=req['id']
            msg=req['message']
            try:
                if msg.get('action') in ('status','folder'):
                    if msg['action']=='folder':os.startfile(ROOT)
                    send(i,dict(installed=True,version=2,edition=(ROOT.parent/"edition").read_text().strip()))
                    continue
                target=msg['target'].lower()
                if target in ('zh-hant','zh-hk','zh-tw'):target='zh-hant'
                elif target.startswith('zh'):target='zh-hans'
                else:target=target.split('-')[0]
                if target not in TARGETS:
                    send(i,dict(error='language'))
                    continue
                source=msg.get('source','auto').lower().split('-')[0]
                if engine is None:engine=Engine()
                if 'pcm' not in msg:
                    send(i,dict(ready=True))
                    continue
                pcm=base64.b64decode(msg['pcm'],validate=True)
                if not 12800<=len(pcm)<=160000 or type(msg['seq']) is not int:raise ValueError()
                text=engine.asr(pcm,source if source in LANGS else None)
                send(i,dict(seq=msg['seq'],original=text,translation=engine.translate(text,target)))
            except Exception:
                send(i,dict(error='failed'))
    finally:
        if engine:engine.close()
if __name__=='__main__':run()
