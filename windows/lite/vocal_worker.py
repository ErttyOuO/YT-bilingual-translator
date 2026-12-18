import sys, struct
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vocal_setup import CACHE, MODEL_SHA, digest

sys.path.insert(0, str(CACHE / "dml"))
import numpy as np
import onnxruntime as ort


def load(model):
    if digest(model) != MODEL_SHA:
        raise RuntimeError("Model checksum mismatch")
    o = ort.SessionOptions()
    o.intra_op_num_threads = 5
    o.add_session_config_entry("session.intra_op.allow_spinning", "0")
    o.enable_mem_pattern = False
    o.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    o.add_free_dimension_override_by_name("batch_size", 1)
    sess = ort.InferenceSession(
        str(model), o, providers=["DmlExecutionProvider", "CPUExecutionProvider"]
    )
    if "DmlExecutionProvider" not in sess.get_providers():
        raise RuntimeError("DirectML unavailable")
    inp = sess.get_inputs()[0]
    return sess, inp


def vocals(x, session):
    sess, inp = session
    n = 7680
    h = 1024
    L = h * 255
    trim = n // 2
    step = L - 2 * trim
    win = np.hanning(n + 1)[:-1].astype("f")
    y = np.pad(x, ((0, 0), (trim, L)))
    out = np.zeros_like(y)
    for i in range(0, x.shape[1], step):
        chunk = np.pad(y[:, i : i + L], ((0, 0), (trim, trim)), mode="reflect")
        f = np.fft.rfft(
            np.lib.stride_tricks.sliding_window_view(chunk, n, axis=1)[:, ::h] * win,
            axis=-1,
        )
        z = (
            np.stack((f.real, f.imag), axis=1)
            .reshape(1, 4, 256, -1)
            .transpose(0, 1, 3, 2)[:, :, :3072]
            .astype("f")
        )
        z[:, :, :3] = 0
        p = sess.run(None, {inp.name: z})[0].reshape(2, 2, 3072, 256)
        wav = (
            np.fft.irfft(
                np.pad(
                    (p[:, 0] + 1j * p[:, 1]).transpose(0, 2, 1),
                    ((0, 0), (0, 0), (0, n // 2 + 1 - 3072)),
                ),
                n=n,
            )
            * win
        )
        total = np.zeros_like(chunk)
        norm = np.zeros(chunk.shape[1], dtype="f")
        for k in range(256):
            total[:, k * h : k * h + n] += wav[:, k]
            norm[k * h : k * h + n] += win * win
        out[:, i : i + step] = total[:, n:L] / norm[n:L] * 1.021
    return out[:, : x.shape[1]]


def process(pcm, session):
    # The browser supplies 16 kHz mono. MDX expects 44.1 kHz stereo.
    x = np.frombuffer(pcm, "<i2").astype("f") / 32768
    n = round(len(x) * 44100 / 16000)
    up = np.interp(np.arange(n) * 16000 / 44100, np.arange(len(x)), x).astype("f")
    split = vocals(np.stack((up, up)), session).mean(axis=0)
    t = np.arange(-32, 33)
    h = np.sinc(t * 15000 / 44100) * np.hanning(65)
    split = np.convolve(split, h / h.sum(), "same")
    v = np.interp(np.arange(len(x)) * 44100 / 16000, np.arange(n), split)
    return np.clip(v * 32768, -32768, 32767).astype("<i2").tobytes()


if __name__ == "__main__":
    session = load(CACHE / "voc-ft.onnx")
    if "--check" in sys.argv:
        process(bytes(32000), session)
    else:
        while header := sys.stdin.buffer.read(4):
            (size,) = struct.unpack("<I", header)
            if not 12800 <= size <= 160000 or size % 2:
                break
            data = sys.stdin.buffer.read(size)
            if len(data) != size:
                break
            sys.stdout.buffer.write(process(data, session))
            sys.stdout.buffer.flush()
