import sys, time, wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from setup import CACHE, MODEL_SHA, digest

sys.path.insert(0, str(CACHE / "dml"))
import numpy as np
import onnxruntime as ort


def read(name):
    with wave.open(str(name), "rb") as w:
        assert (w.getnchannels(), w.getframerate(), w.getsampwidth()) == (2, 44100, 2)
        return (
            np.frombuffer(w.readframes(w.getnframes()), "<i2")
            .reshape(-1, 2)
            .T.astype("f")
            / 32768
        )


def save(name, x):
    with wave.open(str(name), "wb") as w:
        w.setparams((2, 2, 44100, 0, "NONE", ""))
        w.writeframes(np.clip(x.T * 32767, -32768, 32767).astype("<i2").tobytes())


def vocals(x, model):
    t = time.perf_counter()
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
    print(inp.name, inp.shape, flush=True)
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
        print(i // 44100, round(time.perf_counter() - t, 2), flush=True)
    return out[:, : x.shape[1]]


if __name__ == "__main__":
    save(sys.argv[2], vocals(read(sys.argv[1]), CACHE / "voc-ft.onnx"))
