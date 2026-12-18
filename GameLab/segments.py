import numpy as np
import subprocess


def mono(file):
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(file),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "f32le",
            "-",
        ]
    )
    return np.frombuffer(raw, dtype="<f4")


def energy(x):
    a = x[: len(x) // 320 * 320].reshape(-1, 320)
    return np.sqrt(np.mean(a * a, axis=1) + 1e-10)


def segments(v, m, desired=3.6):
    # 20 ms frames. Detect vocals by relative strength and absolute floor.
    a = energy(v)
    b = energy(m)[: len(a)]
    level = np.convolve(a, np.ones(5) / 5, "same")
    ratio = level / np.maximum(np.convolve(b, np.ones(5) / 5, "same"), 0.001)
    voiced = (level > max(0.0015, 0.045 * np.percentile(a, 90))) & (ratio > 0.125)
    voiced = np.convolve(voiced.astype(float), np.ones(9), "same") >= 5
    on = np.flatnonzero(voiced)
    out = []
    for region in np.split(on, np.where(np.diff(on) > 20)[0] + 1):
        if len(region) < 12:
            continue
        i = max(0, region[0] - 4)
        end = min(len(a), region[-1] + 6)
        while end - i > int(desired * 1.4 * 50):
            indices = np.arange(
                i + int(desired * 31), min(i + int(desired * 69), end - 39)
            )
            if not len(indices):
                break
            cost = (
                np.log(0.002 + level[indices])
                + 5 * ((indices - i) / (50 * desired) - 1) ** 2
            )
            j = indices[np.argmin(cost)]
            out.append((i / 50, j / 50))
            i = j
        if end - i >= 20:
            out.append((i / 50, end / 50))
    return out
