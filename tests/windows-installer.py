"""Offline package checks. No Windows host registration or user-folder access."""
from pathlib import Path
from unittest.mock import patch
import hashlib
import io
import json
import os
import runpy
import tempfile
import zipfile

project = Path(__file__).resolve().parents[1]
windows = project/'windows'
digest, filename = (windows/'SHA256.txt').read_text().split()
assert filename == 'YTBI-Voice-Setup.exe'
binary = (windows/filename).read_bytes()
assert binary[:2] == b'MZ' and hashlib.sha256(binary).hexdigest() == digest
url = 'https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/' + filename
for path in ('README.md', 'i18n.js', 'windows/README.md'):
    assert url in (project/path).read_text(encoding='utf8')
version = json.loads((project/'manifest.json').read_text(encoding='utf8'))['version']
with zipfile.ZipFile(project/'dist'/f'yt-bilingual-translator-{version}.xpi') as xpi:
    assert url.encode() in xpi.read('i18n.js')
    assert not any(p.endswith(('.exe','.py','.cmd','.safetensors')) for p in xpi.namelist())

# The compiled installer must contain the reviewed, exact runtime resources.
for f in ['windows/packages.json', 'windows/Window.xaml'] + ['windows/lite/'+name for name in
        ('cores.py','host.py','lifetime.py','lite.py','speech.py','check.py','demo.wav')]:
    assert (project/f).read_bytes().replace(b'\r\n',b'\n') in binary.replace(b'\r\n',b'\n'), f
assets=json.loads((windows/'packages.json').read_bytes())
for f in assets:
    assert f['url'].startswith('https://') and '..' not in f['name'] and len(f['sha'])==64 and f['size']>0
assert {a['kind'] for a in assets}=={'model','wheel','python','cpu','boost'}
assert sum(a['kind']=='boost' for a in assets)==2
# Keep the legacy downloader regression for older installations.
spec = json.loads((windows/'models.json').read_text())
assert set(spec) == {'CohereLabs/cohere-transcribe-2.0-nano', 'pfnet/plamo-3-translate-0.8b'}
for model in spec.values():
    assert model['revision'] in (project/'voice/setup.ps1').read_text()
    assert model['files']['model.safetensors'][1] in (project/'voice/setup.ps1').read_text()
    for name, (length, sha) in model['files'].items():
        assert '..' not in name and not name.startswith('/') and length > 0 and len(sha)==64

with tempfile.TemporaryDirectory() as temp:
    base = Path(temp)
    script = base/'models.py'
    script.write_bytes((windows/'models.py').read_bytes())
    good = b'verified contents'
    test_spec = {'test/model': {'revision':'test','files':{
        'model.safetensors':[len(good),hashlib.sha256(good).hexdigest()]}}}
    (base/'models.json').write_text(json.dumps(test_spec))
    dest = base/'YTBI-Voice/test/model.safetensors'
    dest.parent.mkdir(parents=True)
    dest.write_bytes(b'old')
    with patch.dict(os.environ, LOCALAPPDATA=temp), patch('urllib.request.urlopen') as fetch, patch('time.sleep'):
        fetch.side_effect = lambda *a,**k: io.BytesIO(b'x'*len(good))
        try:
            runpy.run_path(str(script))
            raise AssertionError('Corrupt download accepted')
        except OSError as err:
            assert 'SHA256' in str(err)
        assert dest.read_bytes()==b'old' and fetch.call_count==3
        fetch.side_effect = lambda *a,**k: io.BytesIO(good)
        runpy.run_path(str(script))
        assert dest.read_bytes()==good
        fetch.reset_mock()
        runpy.run_path(str(script))
        fetch.assert_not_called()
print('PASS installer checksum, resources, download target, XPI separation, corrupt retry, reuse')
