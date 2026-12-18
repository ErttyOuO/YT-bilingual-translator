"""Run with the Windows AI interpreter after Setup.cmd."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from game import Lexicon, choose, resolve, stamp, LOOP, transcribe, np


class Tests(unittest.TestCase):
    def test_no_game_by_default(self):
        self.assertEqual(Lexicon([]).apply("獵手")[0], "獵手")
        self.assertEqual(Lexicon(["獵首"]).apply("獵手")[0], "獵首")
        self.assertEqual(Lexicon(["獵首"]).apply("獵人")[0], "獵人")
        with self.assertRaises(ValueError):
            Lexicon(["獵首", "獵手"])

    def test_repeats(self):
        self.assertTrue(LOOP.search("對" * 10))
        self.assertTrue(LOOP.search("謝謝你" * 8))
        self.assertFalse(LOOP.search("快快快快快"))
        self.assertEqual(choose("快跑", "對" * 10, Lexicon([])), "快跑")
        self.assertEqual(choose("", "對" * 10, Lexicon([])), "")

    def test_mandarin(self):
        class Fake:
            limited = False

            def __call__(self, pcm, lang):
                assert lang == "zh"
                return "測試"

        self.assertEqual(transcribe(Fake(), np.zeros(16000))[0], "測試")
        self.assertEqual(choose("開始", "こんにちは", Lexicon([])), "開始")
        self.assertEqual(choose("Hello", "Hello", Lexicon([])), "Hello")

    def test_endings(self):
        rows = [dict(mix="開始囉", vocal="開始囉") for _ in range(3)]
        rows.append(dict(mix="開門囉", vocal="開門羅！"))
        resolve(rows, Lexicon([]))
        self.assertEqual(rows[-1]["text"], "開門囉！")
        self.assertEqual(stamp(61.425), "00:01:01,425")


if __name__ == "__main__":
    unittest.main()
