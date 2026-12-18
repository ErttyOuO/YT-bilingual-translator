import json
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

class Speech:
    def __init__(self):
        root=Path(__file__).resolve().parent/'asr'
        self.meta=json.loads((root/'manifest.json').read_bytes())
        self.tok=Tokenizer.from_file(str(root/'tokenizer.json'))
        weights=np.fromfile(root/'frontend.f32',dtype='<f4')
        self.hann=weights[:400]
        self.filters=weights[400:].reshape(128,257)
        opt=ort.SessionOptions()
        opt.intra_op_num_threads=4
        opt.add_session_config_entry('session.intra_op.allow_spinning','0')
        self.enc,self.init,self.dec=[ort.InferenceSession(str(root/name/'model.onnx'),opt,providers=['CPUExecutionProvider']) for name in ['encoder','cache_init','decoder']]
        self.keys=[n.name for n in self.init.get_outputs()]
        self.state=[n.name.replace('output.','input.',1) for n in self.dec.get_outputs()[1:]]

    def features(self,pcm):
        x=np.frombuffer(pcm,'<i2').astype('f')/32768
        if len(x)<6400 or len(x)>self.meta['max_chunk_samples']:raise ValueError('audio length')
        x+=np.random.default_rng(len(x)).standard_normal(len(x),dtype='f')*1e-5
        x[1:]-=.97*x[:-1]
        frames=np.lib.stride_tricks.sliding_window_view(np.pad(x,200),400)[::160]
        power=np.abs(np.fft.rfft(frames*self.hann,n=512))**2
        m=np.log(power@self.filters.T+2**-24)
        m[:-1]=(m[:-1]-m[:-1].mean(0))/(m[:-1].std(0,ddof=1)+1e-5)
        m[-1]=0
        mask=np.ones((1,len(m)),bool)
        mask[0,-1]=False
        return m[None].astype('f'),mask

    def __call__(self,pcm,source=None):
        features,mask=self.features(pcm)
        hidden,mask=self.enc.run(None,{'input_features':features,'input.attention_mask':mask})
        feed={'encoder_outputs.attention_mask':mask}
        cross=self.init.run(None,{**feed,'encoder_outputs.last_hidden_state':hidden})
        feed.update({'input.'+k:v for k,v in zip(self.keys,cross)})
        feed.update({k:np.empty((1,4,0,128),'f') for k in self.state})
        prefix=self.meta['prompts'][source or 'auto']['verbatim']
        output=[]
        loss=0.0
        self.confidence=0.0
        limit=min(self.meta['max_length'],max(96,32+len(pcm)//2000))
        self.limited=False
        for j in range(limit):
            token=prefix[j] if j<len(prefix) else output[-1]
            feed['decoder_input_ids']=np.array([[token]],np.int64)
            logits,*kv=self.dec.run(None,feed)
            feed.update(zip(self.state,kv))
            if j+1>=len(prefix):
                new=int(np.argmax(logits[0,-1]))
                if new==self.meta['eos_token_id']:break
                if getattr(self,'measure',False):
                    scores=logits[0,-1]
                    loss+=float(np.log(np.sum(np.exp(scores-scores[new]))))
                output.append(new)
                if len(output)>=48 and len(output)%4==0:
                    if any(output[-w:]*4==output[-4*w:] for w in range(4,min(25,len(output)//4+1))):
                        self.limited=True
                        break
        else:self.limited=True
        if output:self.confidence=-loss/len(output)
        return self.tok.decode(output,skip_special_tokens=True).strip()

