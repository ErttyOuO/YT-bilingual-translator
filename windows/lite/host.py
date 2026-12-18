"""Native-messaging interface for Windows AI, no registry writes."""
import base64, json, os, struct, sys
from lite import Engine, ROOT

LANGS=set('ar de el en es fr it ja ko nl pl pt vi zh'.split())
TARGETS=set('ja en zh-hans zh-hant ko ar az be bg bn ca ceb de es et eu fa fr gu he hi hr hu hy id it jv ka kk km lt lv ml mr ms my ne nl pa pl ru si sk sl sr sw ta te th tl ur uz vi'.split())

def chinese(text,target):
    import re, ctypes
    if not target.startswith('zh-') or not re.search(r'[\u3400-\u9fff]',text):return None
    if re.search(r'[\u3040-\u30ff\uac00-\ud7af]',text):return None
    if len(re.findall('[a-zA-Z]',text))>2*len(re.findall(r'[\u3400-\u9fff]',text)):return None
    # Windows NLS script conversion, no translation or paraphrasing.
    buf=ctypes.create_unicode_buffer(4*len(text)+8)
    flag=0x04000000 if target=='zh-hant' else 0x02000000
    if ctypes.windll.kernel32.LCMapStringW(0x804,flag,text,-1,buf,len(buf)):
        result=buf.value
        if target=='zh-hant':
            # NLS leaves ambiguous characters unchanged. Preserve titles and distances.
            result=re.sub(r'(?<=[最然前以之今往稍落背事退日午過面來身])后','後',result)
            result=re.sub(r'(?<=[什怎那這多要幹為])么','麼',result)
            result=re.sub(r'(?<=[那這哪家心手屋房城水])里','裡',result)
        return result
    return text

def caption(engine,text,target):
    single=chinese(text,target)
    return dict(original=text,single=single is not None,
                translation=single if single is not None else engine.translate(text,target))

def pair_captions(engine,left,right,target):
    """Translate adjacent VOD clips together, keeping independent cue times at stops."""
    import re
    def separate():
        return [caption(engine,t,target) for t in (left,right)]

    if (not left or not right or len(left)+len(right)>112 or
        any('\n' in t or '\r' in t or chinese(t,target) is not None for t in (left,right))):
        return separate()
    japanese=all(re.search(r'[ぁ-ヿ]',t) for t in (left,right))
    latin=all(re.search('[a-zA-Z]',t) and not re.search(r'[ぁ-ヿ一-鿿가-힣]',t) for t in (left,right))
    if not (japanese or latin):
        return separate()

    boundary=(re.search(r'[.!?。！？…」』]["”’]?$',left) or
              re.match(r'[-–—「『【(\[]|[^:：]{1,12}[:：]',right))
    if japanese:
        # Casual speech often lacks punctuation. Require positive evidence
        # of a continuation rather than assuming the same speaker.
        boundary=boundary or not re.search(r'(は|が|を|に|の|で|と|って|から|ので|ながら|、)$',left)
        boundary=boundary or re.match(r'^(はい|いや|うん|そうそう|えっ|あの|えー|でも|じゃあ)',right)
    elif not (re.search(r'[a-zA-Z,]$',left) and re.match(r'[a-z]',right)):
        boundary=True

    try:
        if not boundary:
            joined=left+('' if japanese else ' ')+right
            result=caption(engine,joined,target)
            if result['translation'].strip():
                return [result]
        elif target in ('zh-hant','zh-hans'):
            # A model may collapse or skip lines. Reject ambiguous alignments.
            lines=engine.translate(left+'\n'+right,target).splitlines()
            if len(lines)==2 and all(re.search(r'[一-鿿]',t) and not re.search(r'[ぁ-ヿ]',t) for t in lines):
                return [dict(original=src,translation=dst.strip(),single=False)
                        for src,dst in zip((left,right),lines)]
    except (RuntimeError,OSError):
        pass
    return separate()

def recognize(engine,data,source,channel=None,mode=None,splitter=None):
    pcm=base64.b64decode(data,validate=True)
    if not 12800<=len(pcm)<=160000:raise ValueError()
    lang=source if source in LANGS else None
    if channel:return channel.recognize(engine,pcm,lang,mode,splitter)
    return engine.asr(pcm,lang)

def send(i,result):
    data=json.dumps(dict(id=i,result=result)).encode()
    sys.stdout.buffer.write(struct.pack('<I',len(data))+data)
    sys.stdout.buffer.flush()

def run():
    import enhance
    engine=splitter=None
    channels={}
    try:
        while header:=sys.stdin.buffer.read(4):
            n,=struct.unpack('<I',header)
            if n>435000:return
            req=json.loads(sys.stdin.buffer.read(n))
            i=req['id']
            msg=req['message']
            try:
                if msg.get('action') in ('status','folder'):
                    if msg['action']=='folder':os.startfile(ROOT)
                    send(i,dict(installed=True,version=3,vocals=enhance.available(),edition=(ROOT.parent/"edition").read_text().strip()))
                    continue
                mode=msg.get('mode','normal')
                if msg.get('action')=='release' or mode not in enhance.MODES:
                    channels.pop(i,None)
                    if not channels and splitter:
                        splitter.close()
                        splitter=None
                    if msg.get('action')=='release':continue
                else:
                    if not enhance.available():
                        send(i,dict(error='vocals'))
                        continue
                    if i not in channels or 'pcm' not in msg:channels[i]=enhance.Channel()
                    if splitter is None:splitter=enhance.Splitter()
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
                    send(i,dict(ready=True,mode=mode,phrasePairs=mode=="normal"))
                    continue
                if type(msg['seq']) is not int:raise ValueError()
                text=recognize(engine,msg['pcm'],source,channels.get(i),mode,splitter)
                if 'nextPcm' in msg:
                    right=recognize(engine,msg['nextPcm'],source)
                    send(i,dict(seq=msg['seq'],parts=pair_captions(engine,text,right,target)))
                else:
                    send(i,dict(seq=msg['seq'],**caption(engine,text,target)))
            except Exception:
                send(i,dict(error='failed'))
    finally:
        if splitter:splitter.close()
        if engine:engine.close()
if __name__=='__main__':run()
