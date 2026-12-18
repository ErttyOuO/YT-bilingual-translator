"""Shared, session-scoped audio preprocessing. No word lists or network access."""

from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
MODES = ("game", "song", "adaptive")
LOOP = re.compile(r"([一-鿿])\1{7,}|([一-鿿]{2,5})\2{4,}")
SCRIPTS = {"zh": r"[一-鿿]", "ja": r"[ぁ-ヿ]", "ko": r"[가-힣]", "en": r"[a-zA-Z]"}


def available():
    return all(
        (ROOT / name).is_file()
        for name in (
            "vocals/voc-ft.onnx",
            "vocals/dml/onnxruntime/__init__.py",
            "vocal_worker.py",
        )
    )


class Splitter:
    def __init__(self):
        from lifetime import supervise

        self.proc = subprocess.Popen(
            [sys.executable, "-I", "-B", str(ROOT / "vocal_worker.py")],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        try:
            self.release = supervise(self.proc)
        except Exception:
            self.proc.kill()
            self.proc.wait()
            raise

    def apply(self, pcm):
        self.proc.stdin.write(len(pcm).to_bytes(4, "little") + pcm)
        self.proc.stdin.flush()
        out = self.proc.stdout.read(len(pcm))
        if len(out) != len(pcm):
            raise RuntimeError("vocal worker stopped")
        return out

    def close(self):
        self.release()
        self.proc.wait()
        self.proc.stdout.close()
        self.proc.stdin.close()


def clean(text):
    return "" if "\ufffd" in text or LOOP.search(re.sub(r"[\s,，、。!！?？]", "", text)) else text


def script(text):
    for lang in ("ja", "ko", "zh", "en"):
        if len(re.findall(SCRIPTS[lang], text)) >= 2:
            return lang


class Channel:
    def __init__(self):
        self.history = []

    def recognize(self, engine, pcm, source, mode, splitter):
        import numpy as np

        def decode(data, lang):
            engine.asr.measure = mode == "game"
            try:
                text = engine.asr(data, lang)
            finally:
                engine.asr.measure = False
            return "" if engine.asr.limited else clean(text)

        # Auto follows sustained changes, never force a new language on one short guess.
        primary = source
        if not primary and len(self.history) >= 2:
            primary = next((k for k in SCRIPTS if self.history.count(k) >= 2), None)
        # Skip the GPU and second decode when the mix already gives a
        # confident transcript. Do not turn uncertainty into forced language.
        original = np.frombuffer(pcm, "<i2").astype("f")
        level = float(np.sqrt(np.mean(original * original)))
        if level < 1:
            return ""
        fast = mode == "game"
        if fast:
            raw = decode(pcm, source)
            score = engine.asr.confidence
            language = script(raw)
            if level >= 45 and raw and language and (not primary or language == primary) and score >= -.23:
                # A clipped Mandarin phrase may end mid-syllable. Recheck it
                # slightly slower, keeping the original cue clock and language.
                if language == "zh" and len(raw) >= 6 and raw[-1] not in "。！？!?.…":
                    x = np.frombuffer(pcm, "<i2")
                    slower = np.interp(np.arange(0, len(x), .96), np.arange(len(x)), x)
                    other = decode(slower.astype("<i2").tobytes(), source)
                    if (script(other) == language and abs(len(other)-len(raw)) <= 2
                            and engine.asr.confidence >= score - .03):
                        raw = other
                self.history = (self.history + [language])[-3:]
                return raw
        voice = splitter.apply(pcm)
        samples = np.frombuffer(voice, "<i2").astype("f")
        vocal_level = float(np.sqrt(np.mean(samples * samples)))
        ratio = vocal_level / level
        if vocal_level < 45 or ratio < 0.085:
            return ""
        if mode == "adaptive":
            mode = "song" if ratio < 0.3 else "game" if ratio < 0.82 else "normal"
        if mode == "song" and len(pcm) < 51200 and ratio < 0.26:
            return ""

        # Trim relative to isolated speech, not to the background game bed.
        frames = samples[:len(samples)//320*320].reshape(-1,320)
        power = np.sqrt(np.mean(frames*frames, axis=1))
        active = np.flatnonzero(power > max(60, .06*np.percentile(power,90)))
        if len(active):
            lo = max(0, int(active[0])-4)*640
            hi = min(len(voice), (int(active[-1])+7)*640)
            if hi-lo>=12800:
                voice = voice[lo:hi]

        isolated = decode(voice if mode != "normal" else pcm, primary if fast else source)
        quality = engine.asr.confidence
        # Only count an unconstrained pass as evidence of a language change.
        found = language if fast and not source else script(isolated)
        if found:
            self.history = (self.history + [found])[-3:]
        if mode == "game":
            if not fast:
                raw = decode(pcm, primary or found)
                score = engine.asr.confidence
            if raw and script(raw) == script(isolated) and score > quality + (.02 if ratio > .82 else .10):
                return raw
            if primary and script(raw) == primary and script(isolated) != primary:
                return raw
            if raw and not isolated:
                return raw
            if raw and len(raw) > 3 and len(isolated) < 2:
                return raw
        return isolated
