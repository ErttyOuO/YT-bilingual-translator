"""Offline smoke test run inside the staged installation before activation."""
import sys
import wave
from lite import Engine, ROOT

engine = Engine()
try:
    if sys.argv[1] == 'Boost' and engine.device != 'CUDA0':
        raise RuntimeError('無法使用 CUDA，請更新 NVIDIA 驅動或選擇 Lite。')
    with wave.open(str(ROOT / 'demo.wav')) as audio:
        text = engine.asr(audio.readframes(audio.getnframes()))
    if 'meeting' not in text.lower() or not any('\u4e00' <= c <= '\u9fff' for c in engine.translate(text)):
        raise RuntimeError('本機辨識或翻譯檢查未通過。')
finally:
    engine.close()
