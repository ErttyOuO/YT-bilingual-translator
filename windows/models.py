"""Fetch the exact files used by the two local models. No repository discovery."""
import hashlib
import json
import os
from pathlib import Path
import time
from urllib.request import urlopen

ROOT = Path(os.environ['LOCALAPPDATA']) / 'YTBI-Voice'


def valid(path, size, sha):
    if not path.is_file() or path.stat().st_size != size:
        return False
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest() == sha


def download(url, path, size, sha):
    if valid(path, size, sha):
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + '.part')
    for attempt in range(3):
        try:
            with urlopen(url, timeout=75) as source, part.open('wb') as stream:
                while chunk := source.read(1024 * 1024):
                    stream.write(chunk)
                    if stream.tell() > size:
                        raise ValueError('Unexpected size for ' + path.name)
                    if size > 10000000:
                        print('Progress', stream.tell(), 'of', size)
            if not valid(part, size, sha):
                raise OSError('SHA256 mismatch: ' + path.name)
            part.replace(path)
            return
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


for repo, spec in json.loads(Path(__file__).with_suffix('.json').read_text()).items():
    folder = ROOT / repo.split('/')[0]
    revision = spec['revision']
    print('Stage', repo)
    for name, (size, sha) in spec['files'].items():
        dest = folder / (Path(name).name if name.startswith('tests/audio/') else name)
        print('File', name)
        download(f'https://huggingface.co/{repo}/resolve/{revision}/{name}', dest, size, sha)
    (folder/'revision').write_text(revision, encoding='ascii')
