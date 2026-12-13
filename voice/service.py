"""Local Firefox subtitle engine. No audio files or transcript logs are created."""
import struct
import base64
import json
import os
from pathlib import Path
import re
import sys
from threading import Lock, Timer
import time
import traceback

ROOT = (Path(__file__).parent if Path(__file__).name == 'voice-host.py' else
        Path(os.environ['LOCALAPPDATA']) / 'YTBI-Voice')
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['HF_HOME'] = str(ROOT / 'hf')
from websockets.sync.server import serve
from websockets.exceptions import ConnectionClosed

ASR = set('ar de el en es fr it ja ko nl pl pt vi zh'.split())
TARGETS = set(('ja en zh-hans zh-hant ko ar az be bg bn ca ceb de es et eu fa fr gu he hi hr hu hy '
               'id it jv ka kk km lt lv ml mr ms my ne nl pa pl ru si sk sl sr sw ta te th tl ur uz vi').split())


def languages(settings):
    target = settings['target'].lower()
    if target in ('zh-tw', 'zh-hk', 'zh-hant'):
        target = 'zh-hant'
    elif target.startswith('zh'):
        target = 'zh-hans'
    else:
        target = target.split('-')[0]
    source = settings.get('source', 'auto').lower().split('-')[0]
    return source if source in ASR else None, target


class Engine:
    def __init__(self):
        import torch
        from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor, AutoModelForCausalLM, AutoTokenizer
        if not torch.cuda.is_available():
            raise RuntimeError('This build requires CUDA.')
        self.torch = torch
        self.processor = AutoProcessor.from_pretrained(ROOT / 'CohereLabs')
        self.asr = AutoModelForSpeechSeq2Seq.from_pretrained(
            ROOT / 'CohereLabs', dtype=torch.bfloat16).to('cuda').eval()
        self.tokenizer = AutoTokenizer.from_pretrained(ROOT / 'pfnet', trust_remote_code=True)
        self.translator = AutoModelForCausalLM.from_pretrained(
            ROOT / 'pfnet', trust_remote_code=True, dtype=torch.bfloat16).to('cuda').eval()
        print('Ready:', torch.cuda.get_device_name(), flush=True)

    def run(self, audio, source, target):
        with self.torch.inference_mode():
            request = self.processor.apply_transcription_request(audio, language=source)
            request = request.to(self.asr.device, dtype=self.asr.dtype)
            tokens = self.asr.generate(**request)
            text = self.processor.decode(tokens, skip_special_tokens=True,
                                         audio_chunk_index=request['audio_chunk_index'])[0].strip()
            translation = ''
            if text:
                inputs = self.tokenizer.apply_chat_template(
                    [{'role': 'user', 'content': text}], target_lang=target,
                    add_generation_prompt=True, return_dict=True, return_tensors='pt'
                ).to(self.translator.device)
                # PLaMo's remote model code with Transformers 5.27 misdecodes cached
                # tokens. Keep full context for short captions to prevent repetition.
                output = self.translator.generate(**inputs, use_cache=False, do_sample=False, max_new_tokens=128)
                translation = self.tokenizer.decode(output[0, inputs['input_ids'].shape[1]:],
                                                    skip_special_tokens=True).strip()
            return dict(original=text, translation=translation)


engine = None
lock = Lock()
users = 0
idle = None


def release():
    global engine
    with lock:
        if not users and engine:
            import gc
            import torch
            engine = None
            gc.collect()
            torch.cuda.empty_cache()
            print('Idle: models unloaded', flush=True)


def handle(ws):
    global engine, users, idle
    if ws.request.path != '/voice' or ws.request.headers.get('Host') != '127.0.0.1:17863':
        ws.close(1008)
        return
    joined = False
    try:
        source, target = languages(json.loads(ws.recv(timeout=8)))
        if target not in TARGETS:
            ws.send('{"error":"language"}')
            return
        with lock:
            if idle:
                idle.cancel()
            users += 1
            joined = True
            if engine is None:
                engine = Engine()
        ws.send('{"ready":true}')
        for message in ws:
            packet = json.loads(message)
            with lock:
                result = transcribe(engine, packet, source, target)
            ws.send(json.dumps(dict(seq=packet['seq'], **result)))
    except (ConnectionClosed, TimeoutError):
        pass
    except Exception:
        traceback.print_exc()
        if ws.close_code is None:
            ws.send('{"error":"failed"}')
    finally:
        if joined:
            with lock:
                users -= 1
                if users == 0:
                    idle = Timer(30, release)
                    idle.daemon = True
                    idle.start()


def transcribe(model, packet, source, target):
    import numpy as np
    audio = np.frombuffer(base64.b64decode(packet['pcm'], validate=True), '<i2')
    if not 6400 <= audio.size <= 80000 or type(packet['seq']) is not int:
        raise ValueError('Invalid audio packet')
    return model.run(audio.astype(np.float32) / 32768, source, target)


def process_packet(packet, model):
    source, target = languages(packet)
    if target not in TARGETS:
        return dict(error='language'), model
    if model is None:
        model = Engine()
    if 'pcm' in packet:
        return dict(seq=packet['seq'], **transcribe(model, packet, source, target)), model
    return dict(ready=True), model


def native():
    # Firefox owns this process. Reserve stdout exclusively for framed JSON.
    output = os.fdopen(os.dup(sys.stdout.fileno()), 'wb')
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    stream = sys.stdin.buffer
    model = None
    while header := stream.read(4):
        size, = struct.unpack('<I', header)
        if size > 220000:
            return
        request = json.loads(stream.read(size))
        packet = request['message']
        try:
            if packet.get('action') in ('status', 'folder'):
                if packet['action'] == 'folder':
                    os.startfile(ROOT)
                result = dict(installed=all((ROOT/name/'model.safetensors').is_file()
                                            for name in ('CohereLabs', 'pfnet')), version=1)
            else:
                result, model = process_packet(packet, model)
        except Exception:
            traceback.print_exc()
            result = dict(error='failed')
        payload = json.dumps(dict(id=request['id'], result=result)).encode()
        output.write(struct.pack('<I', len(payload)) + payload)
        output.flush()


def benchmark():
    import soundfile
    start = time.perf_counter()
    model = Engine()
    print('load seconds', round(time.perf_counter() - start, 2))
    paths = sorted((ROOT / 'CohereLabs').glob('*.wav'))
    assert len(paths) >= 2, 'Missing model samples'
    for path in paths:
        data, rate = soundfile.read(path, dtype='float32')
        assert rate == 16000
        for audio in (data, data[:80000]):
            start = time.perf_counter()
            result = model.run(audio, None, 'zh-hant')
            print(path.name, len(audio)/rate, round(time.perf_counter()-start, 2), result, flush=True)
            assert result['original'] and result['translation']
            assert not re.search(r'(.{1,6})\1{5,}', result['translation']), 'Repetition in translation'
            assert re.search(r'[一-鿿]', result['translation']), 'Missing Chinese output'
    print('peak allocated MiB', model.torch.cuda.max_memory_allocated() // 2**20)


if __name__ == '__main__':
    if '--native' in sys.argv:
        native()
    elif '--test' in sys.argv:
        benchmark()
    else:
        with serve(handle, '127.0.0.1', 17863, origins=[re.compile(r'moz-extension://[a-f0-9-]{36}')],
                   compression=None, max_size=220000, max_queue=2) as server:
            print('YTBI Voice listening on 127.0.0.1:17863. Close this window to stop.', flush=True)
            server.serve_forever()
