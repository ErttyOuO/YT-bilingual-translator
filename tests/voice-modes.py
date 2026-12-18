"""Exercise local mode selection with synthetic 16 kHz samples and a stub recognizer."""
from pathlib import Path
from types import SimpleNamespace
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'windows/lite'))
import enhance


class ASR:
    limited = False
    confidence = -0.1

    def __init__(self):
        self.calls = []

    def __call__(self, data, lang):
        self.calls.append(lang)
        return '原音對話' if data == pcm else '分離人聲'


pcm = (1000).to_bytes(2, 'little') * 32000
asr = ASR()
engine = SimpleNamespace(asr=asr)
channel = enhance.Channel()


def check(mode, level):
    splitter = SimpleNamespace(apply=lambda data: level.to_bytes(2, 'little') * (len(data)//2))
    return channel.recognize(engine, pcm, None, mode, splitter)


assert channel.recognize(engine, bytes(32000), None, 'game', None) == ''
assert check('song', 0) == '' and not asr.calls
assert check('song', 500) == '分離人聲' and len(asr.calls) == 1
assert check('game', 500) == '原音對話' and len(asr.calls) == 2
asr.confidence = -0.45
assert check('game', 500) == '分離人聲' and len(asr.calls) == 4
asr.confidence = -0.1
assert check('game', 900) == '原音對話' and asr.calls[-2] == 'zh' and len(asr.calls) == 5
assert not asr.measure
assert check('adaptive', 950) == '原音對話' and len(asr.calls) == 6
assert not enhance.clean('壞字\ufffd')
assert not enhance.clean('一起，' * 6)
assert enhance.clean('一起，一起') == '一起，一起'
assert not enhance.Channel().history
print('PASS local modes, silence, language history and repetition')
