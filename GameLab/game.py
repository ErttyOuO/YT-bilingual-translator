"""Short Mandarin gameplay clips. No subtitle or network input."""

import argparse
from collections import Counter
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from setup import CACHE

sys.path.insert(0, str(CACHE / "pinyin"))
os.environ["OPENBLAS_NUM_THREADS"] = "1"
from cores import prefer_fast_cores

prefer_fast_cores()
import numpy as np
from pypinyin import lazy_pinyin
from speech import Speech
from host import chinese
from segments import mono, segments

HAN = re.compile("[一-鿿]")
FOREIGN = re.compile("[ぁ-ヿ가-힣]")
LOOP = re.compile(r"([一-鿿])\1{7,}|([一-鿿]{2,5})\2{4,}")
clock = time.perf_counter


class Lexicon:
    def __init__(self, words):
        self.terms = {}
        for word in words:
            word = word.strip()
            if not word or word.startswith("#"):
                continue
            if not re.fullmatch("[一-鿿]{2,16}", word):
                raise ValueError("詞庫每行需要 2–16 個中文字")
            sounds = tuple(lazy_pinyin(word))
            if sounds in self.terms and self.terms[sounds] != word:
                raise ValueError("詞庫有相衝的同音詞：" + word)
            self.terms[sounds] = word
        self.sizes = sorted({len(x) for x in self.terms}, reverse=True)

    def apply(self, text):
        changes = []

        def edit(match):
            line = match.group()
            sounds = tuple(lazy_pinyin(line))
            result = ""
            i = 0
            while i < len(line):
                for n in self.sizes:
                    if i + n > len(line):
                        continue
                    term = self.terms.get(sounds[i : i + n])
                    if term:
                        before = line[i : i + n]
                        if term != before:
                            changes.append([before, term])
                        result += term
                        i += n
                        break
                else:
                    result += line[i]
                    i += 1
            return result

        return re.sub("[一-鿿]+", edit, text), changes


def score(text, lexicon):
    if not text or LOOP.search(text):
        return -100
    han = len(HAN.findall(text))
    value = 0
    if FOREIGN.search(text):
        value -= 6
    if han:
        value += 2
    corrected, _ = lexicon.apply(text)
    value += sum(1 for term in lexicon.terms.values() if term in corrected)
    return value


def choose(raw, voice, lexicon):
    # Prefer isolated speech on ties. Reject runaway loops, not brief exclamations.
    options = [s for s in (voice, raw) if s and not LOOP.search(s)]
    if not options:
        return ""
    return max(options, key=lambda s: score(s, lexicon))


def resolve(rows, lexicon):
    # Use recurring sentence endings only if the two tracks support the
    # same sound. Do not inject a catchphrase based on the game title.
    endings = Counter()

    def ending(text):
        return re.search(r"([一-鿿])([，。！？,.!?]*)$", text)

    for row in rows:
        seen = set()
        for text in (row["mix"], row["vocal"]):
            last = ending(text)
            if last and len(HAN.findall(text)) >= 3 and not LOOP.search(text):
                seen.add(last[1])
        endings.update(seen)
    for row in rows:
        raw, clean = row["mix"], row["vocal"]
        selected = choose(raw, clean, lexicon)
        if FOREIGN.search(selected) and not HAN.search(selected):
            selected = ""
        other = clean if selected == raw else raw
        a, b = ending(selected), ending(other)
        if (
            a
            and b
            and not LOOP.search(other)
            and a[1] != b[1]
            and b[1] in "啊呀吧呢嗎啦喔哦嘛囉喵欸哇耶唷"
            and endings[b[1]] >= 3
            and endings[b[1]] > endings[a[1]]
            and lazy_pinyin(a[1]) == lazy_pinyin(b[1])
            and len(set(HAN.findall(selected)) & set(HAN.findall(other))) >= 2
        ):
            selected = selected[: a.start()] + b[1] + a[2]
        final, changes = lexicon.apply(selected)
        row.update(selected=selected, text=final, changes=changes)


def transcribe(asr, x):
    pcm = np.clip(x * 32767, -32768, 32767).astype("<i2").tobytes()
    text = asr(pcm.ljust(12800, b"\0"), "zh")
    if asr.limited:
        return "", True
    return chinese(text, "zh-hant") or text, bool(LOOP.search(text))


def recognize(asr, mix, vocal, lexicon):
    rows = []
    for start, end in segments(vocal, mix):
        a, b = round(start * 16000), round(end * 16000)
        raw, bad1 = transcribe(asr, mix[a:b])
        clean, bad2 = transcribe(asr, vocal[a:b])
        rows.append(
            dict(
                start=float(start),
                end=float(end),
                mix=raw,
                vocal=clean,
                repeat=bad1 or bad2,
            )
        )
    resolve(rows, lexicon)
    return rows


def stamp(t):
    ms = round(t * 1000)
    return (
        f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"
    )


def export(folder, rows, timing):
    folder.mkdir(parents=True, exist_ok=False)
    lines = []
    for row in rows:
        if row["text"]:
            lines.append(
                f"{len(lines) + 1}\n{stamp(row['start'])} --> {stamp(row['end'])}\n{row['text']}"
            )
    (folder / "GameLab.srt").write_text("\n\n".join(lines) + "\n", encoding="utf-8-sig")
    (folder / "review.json").write_text(
        json.dumps(dict(seconds=timing, rows=rows), ensure_ascii=False, indent=2),
        encoding="utf8",
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("media", nargs="?")
    parser.add_argument("--terms", type=Path)
    args = parser.parse_args()
    if not args.media:
        return
    source = Path(args.media).resolve(strict=True)
    lexicon = Lexicon(
        args.terms.read_text(encoding="utf-8-sig").splitlines() if args.terms else []
    )
    start = clock()
    with tempfile.TemporaryDirectory(prefix="game-lab-") as tmp:
        mix = Path(tmp) / "mix.wav"
        voice = Path(tmp) / "voice.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-i",
                str(source),
                "-vn",
                "-ar",
                "44100",
                "-ac",
                "2",
                str(mix),
            ],
            check=True,
        )
        decoded = clock()
        subprocess.run(
            [
                sys.executable,
                "-I",
                "-B",
                str(ROOT / "separate.py"),
                str(mix),
                str(voice),
            ],
            check=True,
        )
        separated = clock()
        m, v = mono(mix), mono(voice)
        asr = Speech()
        ready = clock()
        rows = recognize(asr, m, v, lexicon)
        end = clock()
    timing = dict(
        decode=decoded - start,
        separation=separated - decoded,
        load=ready - separated,
        recognize=end - ready,
        total=end - start,
    )
    folder = ROOT / "results" / (source.stem + "-" + time.strftime("%Y%m%d-%H%M%S"))
    export(folder, rows, timing)
    print(folder, timing)


if __name__ == "__main__":
    main()
