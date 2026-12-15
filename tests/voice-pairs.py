"""Offline host contract tests. Windows NLS is stubbed for portability."""
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'windows/lite'))
import host

class Translator:
    def __init__(self, reply):
        self.calls = []
        self.reply = reply

    def translate(self, text, target):
        self.calls.append(text)
        return self.reply if '\n' in text else '單句'

def run(a,b,reply='甲\n乙'):
    model = Translator(reply)
    rows = host.pair_captions(model,a,b,'zh-hant')
    return rows, model.calls

with patch.object(host, 'chinese', lambda text,target: '中文' if text=='中文' else None):
    assert run('She went','to school.')[1] == ['She went to school.']
    assert run('昨日買ったのは','このゲームです。')[1] == ['昨日買ったのはこのゲームです。']
    assert [r['translation'] for r in run('One.','Two.')[0]] == ['甲','乙']
    for bad in ('甲','甲\n','甲\n乙\n丙','甲\nあ','abc\n乙'):
        assert run('One.','Two.',bad)[1] == ['One.\nTwo.','One.','Two.']
    assert run('One.','中文')[1] == ['One.']
    assert run('','Hi')[1] == ['', 'Hi']
    assert len(run('そうです','はい')[0]) == 2
    assert len(run('再生しかされません','あの始まってるんですけど。')[0]) == 2
    assert len(run('Hello','- thanks')[0]) == 2
    assert len(run('a'*110,'world')[1]) == 2
print('PASS paired ASR context, boundaries, single-language bypass, fallback')
