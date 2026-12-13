"""Test cleanup only inside a temporary LOCALAPPDATA, with synthetic files."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

script = Path(__file__).resolve().parents[1] / 'voice/uninstall.py'
with tempfile.TemporaryDirectory() as temp:
    base = Path(temp).resolve()
    root = base / 'YTBI-Voice'
    root.mkdir()
    (root/'.ytbi-voice').write_text('ytbbi-voice-v1')
    (base/'outside').write_text('untouched')
    for folder in ['CohereLabs', 'pfnet', 'venv', 'hf', 'runtime', '.install']:
        (root/folder).mkdir()
        (root/folder/'fixture').write_bytes(bytes(1024))

    def run(answer):
        return subprocess.run([sys.executable, '-I', '-X', 'utf8', str(script)],
                              input=answer+'\n', text=True, capture_output=True, encoding='utf8',
                              env=dict(os.environ, LOCALAPPDATA=str(base)))

    assert run('').returncode == 0 and root.exists()
    extra = root/'unknown'
    extra.write_text('private')
    assert run('REMOVE').returncode != 0 and extra.exists()
    extra.unlink()
    result = run('REMOVE')
    assert result.returncode == 0 and not root.exists(), result.stderr
    assert (base/'outside').read_text() == 'untouched'
    assert run('REMOVE').returncode == 0
    print('PASS cancel, unknown file protection, scoped removal, repeat removal')
