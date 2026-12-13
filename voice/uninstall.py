"""Interactive removal of the standalone Windows voice installation only."""
import os
from pathlib import Path
import json
import shutil
import socket
import stat
import sys

HOST = 'com.ytbbi.voice'
KEY = rf'Software\Mozilla\NativeMessagingHosts\{HOST}'
FILES = {'voice-host.bat', 'voice-host.json', 'voice-host.py'}
ALLOWED = FILES | {'runtime', '.install', 'CohereLabs', 'pfnet', 'hf', 'venv', 'deps.log', 'torch.log', 'preflight.log', '.ytbi-voice'}
REVISIONS = {
    'CohereLabs': 'bb5db01cc62986c11ea68c7e141ca95a262cc35b',
    'pfnet': '81cf269eda669a128657aae7337fe6518eda772a',
}


def check_folder(base):
    if not base.is_absolute():
        raise ValueError('LOCALAPPDATA 必須是絕對路徑')
    target = base.resolve(strict=True) / 'YTBI-Voice'
    if not target.exists():
        return None, 0
    if not target.is_dir() or target.resolve(strict=True) != target or target.is_junction():
        raise ValueError('拒絕清除重新導向的資料夾')
    unknown = {file.name for file in target.iterdir()} - ALLOWED
    if unknown:
        raise ValueError('目錄含其他檔案，請先檢查 ' + ', '.join(sorted(unknown)))
    size = 0
    for folder, dirs, files in target.walk(on_error=raise_error):
        for name in dirs + files:
            info = (folder / name).lstat()
            if info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                raise ValueError('目錄含連結，停止清理')
            size += info.st_size
    marker = target / '.ytbi-voice'
    if not (marker.is_file() and marker.read_text(encoding='utf-8-sig').strip() == 'ytbbi-voice-v1'):
        for name, revision in REVISIONS.items():
            if (target/name/'revision').read_text(encoding='utf-8-sig').strip() != revision:
                raise ValueError('無法辨識模型版本')
        if not (target/'venv/pyvenv.cfg').is_file():
            raise ValueError('無法確認安裝來源')
    return target, size


def raise_error(error):
    raise error


def registration(root, remove=False):
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY) as key:
            if (winreg.QueryInfoKey(key)[:2] != (0, 1) or
                    winreg.QueryValueEx(key, '') != (str(root/'voice-host.json'), winreg.REG_SZ)):
                raise ValueError('Native host registration belongs to another installation')
    except FileNotFoundError:
        return False
    if remove:
        winreg.DeleteKey(winreg.HKEY_CURRENT_USER, KEY)
    return True


def register(root):
    import winreg
    if not root or not all((root/path).is_file() for path in (
            'venv/Scripts/python.exe', 'CohereLabs/model.safetensors', 'pfnet/model.safetensors')):
        raise ValueError('Run voice/setup.ps1 first')
    if not registration(root) and any((root/f).exists() for f in FILES):
        raise ValueError('Existing voice-host files found without registration')
    manifest = dict(name=HOST, description='YT Bilingual Translator Voice',
                    type='stdio', path=str(root/'voice-host.bat'),
                    allowed_extensions=['yt-bilingual-subtitle-translator@github-ErttyOuO'])
    shutil.copyfile(Path(__file__).with_name('service.py'), root/'voice-host.py')
    (root/'voice-host.bat').write_text(
        '@echo off\n"%~dp0venv\\Scripts\\python.exe" -I -u -X utf8 "%~dp0voice-host.py" --native\n',
        encoding='ascii')
    (root/'voice-host.json').write_text(json.dumps(manifest), encoding='utf8')
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, KEY) as key:
        winreg.SetValueEx(key, '', 0, winreg.REG_SZ, str(root/'voice-host.json'))
    print('Firefox native voice host registered.')


def main():
    base = Path(os.environ['LOCALAPPDATA'])
    target, size = check_folder(base)
    if sys.argv[1:] == ['--register']:
        return register(target)
    if target is None:
        print('找不到已安裝的 Windows 語音服務。')
        return
    print(f'將永久移除 {target}（{size / 2**30:.2f} GiB）')
    print('包括 Cohere Nano、PLaMo、專用 Python 環境與本機快取。請先關閉語音服務及安裝程式。')
    if input('輸入 REMOVE 確認，按 Enter 取消。 ').strip() != 'REMOVE':
        print('已取消，沒有刪除檔案。')
        return
    with socket.socket() as guard:
        guard.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            guard.bind(('127.0.0.1', 17863))
        except OSError as exc:
            raise ValueError('請先關閉語音服務，稍後再試。') from exc
        if check_folder(base) != (target, size):
            raise ValueError('目錄已變動，請重新確認。')
        if (target/'voice-host.json').is_file():
            registration(target, remove=True)
        shutil.rmtree(target)
        if target.exists():
            raise OSError('目錄仍存在，請檢查是否有檔案正在使用中。')
    print('已移除 Windows 語音服務及其模型。Firefox 內的模型請在外掛的「進階」管理。')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError) as error:
        sys.exit(f'清理未完成。{error}')
