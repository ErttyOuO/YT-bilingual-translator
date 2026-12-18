"""Fetch verified optional components beside the portable tool."""

import hashlib
from pathlib import Path
import os
import sys
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / "runtime"
MODEL_SHA = "534b2070fcc7df514b13ef660dc8cbb328679c2374d04354a5c42bb14ecce111"
DML = "https://files.pythonhosted.org/packages/88/ea/33814eb0ec96775eda4c1d30b0d86e91d7d2cd0d84c66d3915aef0e06fa3/onnxruntime_directml-1.24.4-cp312-cp312-win_amd64.whl"
PINYIN = "https://files.pythonhosted.org/packages/b9/7b/4cabc76fcc21c3c7d5c671d8783984d30ac9d3bb387c4ba784fca3cdfa3a/pypinyin-0.55.0-py2.py3-none-any.whl"
MODELS = [
    "https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Voc_FT.onnx",
    "https://huggingface.co/aaatmy/uvr-mdx-net-onnx/resolve/main/UVR-MDX-NET-Voc_FT.onnx",
]


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def download(urls, path, size, sha):
    if path.exists() and digest(path) == sha:
        return
    tmp = path.with_suffix(".partial")
    for url in urls:
        try:
            print("Downloading", path.name, url.split("/")[2])
            with tmp.open("wb") as out:
                while out.tell() < size:
                    start = out.tell()
                    req = urllib.request.Request(
                        url,
                        headers={
                            "Range": f"bytes={start}-{min(size - 1, start + 1048575)}"
                        },
                    )
                    with urllib.request.urlopen(req, timeout=45) as r:
                        if r.status == 206:
                            if not r.headers.get("Content-Range", "").startswith(
                                f"bytes {start}-"
                            ):
                                raise ValueError("unexpected range")
                        elif start or r.status != 200:
                            raise ValueError("incomplete download")
                        data = r.read(size - start + 1)
                        if not data or len(data) > size - start:
                            raise ValueError("size mismatch")
                        out.write(data)
                        print(f"{out.tell() * 100 // size}%", end="\r", flush=True)
            if digest(tmp) != sha:
                raise ValueError("checksum mismatch")
            os.replace(tmp, path)
            return
        except (OSError, ValueError) as error:
            print(type(error).__name__, getattr(error, "code", ""))
    raise RuntimeError(f"Cannot verify {path.name}. Check network and retry.")


def setup():
    if sys.version_info[:2] != (3, 12) or sys.platform != "win32":
        raise RuntimeError("Use Windows AI Python 3.12 on Windows x64.")
    CACHE.mkdir(exist_ok=True)
    for url, name, size, sha in [
        (
            PINYIN,
            "pinyin",
            840203,
            "d53b1e8ad2cdb815fb2cb604ed3123372f5a28c6f447571244aca36fc62a286f",
        ),
        (
            DML,
            "dml",
            25111930,
            "f2ecb68b7b7b259d2ef3112ae760149f9b5a1e7c0fbb73d539da6250a648a614",
        ),
    ]:
        wheel = CACHE / (name + ".whl")
        download([url], wheel, size, sha)
        with zipfile.ZipFile(wheel) as z:
            z.extractall(CACHE / name)
        wheel.unlink()  # only the verified transient package in our cache
    download(MODELS, CACHE / "voc-ft.onnx", 66762490, MODEL_SHA)
    print("GameLab ready.")


if __name__ == "__main__":
    setup()
