# Run with PowerShell on Windows x64, Python 3.12 and a CUDA-capable NVIDIA GPU.
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'YTBI-Voice'
if (!(Test-Path -LiteralPath $root)) {
    New-Item -ItemType Directory -Path $root -Force | Out-Null
    Set-Content -LiteralPath "$root\.ytbi-voice" -Value 'ytbbi-voice-v1' -Encoding ASCII
}
$python = Join-Path $root 'venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) {
    python -m venv "$root\venv"
    if ($LASTEXITCODE) { throw 'Cannot create local virtual environment' }
}
& $python -m pip install --no-cache-dir torch==2.11.0 --index-url https://download.pytorch.org/whl/cu128
if ($LASTEXITCODE) { throw 'CUDA PyTorch installation failed' }
& $python -m pip install --no-cache-dir transformers==5.27.1 librosa==1.0.1 'websockets==17.4'
if ($LASTEXITCODE) { throw 'Dependency installation failed' }

function Save-VoiceModel($repo, $revision, $sha256) {
    $folder = Join-Path $root ($repo.Split('/')[0])
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    $meta = Invoke-RestMethod "https://huggingface.co/api/models/$repo/revision/$revision"
    foreach ($file in $meta.siblings.rfilename) {
        if ($file -notmatch '^(alignment_tokenizer/tokenizer(_config)?\.json|model\.safetensors|[^/]+\.(jsonl?|jinja)|modeling_plamo\.py|tokenization_plamo\.py|tests/audio/(en_us-1671|ja_jp-1744).*wav)$') { continue }
        $path = Join-Path $folder (Split-Path $file -Leaf)
        if ($file.StartsWith('alignment_tokenizer/')) {
            New-Item -ItemType Directory -Path "$folder\alignment_tokenizer" -Force | Out-Null
            $path = Join-Path $folder $file
        }
        if ($file -eq 'model.safetensors' -and (Test-Path -LiteralPath $path) -and (Get-FileHash -LiteralPath $path).Hash -eq $sha256) { continue }
        curl.exe --retry 3 -fLsS "https://huggingface.co/$repo/resolve/$revision/$file" -o "$path.part"
        if ($LASTEXITCODE) { throw "Download failed for $file" }
        if ($file -eq 'model.safetensors' -and (Get-FileHash -LiteralPath "$path.part").Hash -ne $sha256) { throw "Checksum mismatch for $repo" }
        Move-Item -LiteralPath "$path.part" -Destination $path -Force
    }
    Set-Content -LiteralPath "$folder\revision" -Value $revision
}

Save-VoiceModel 'CohereLabs/cohere-transcribe-2.0-nano' 'bb5db01cc62986c11ea68c7e141ca95a262cc35b' '4b59b6cec716eb988ac7e2e519293d42c5ddd6c615f58914849508f6d2bedc14'
Save-VoiceModel 'pfnet/plamo-3-translate-0.8b' '81cf269eda669a128657aae7337fe6518eda772a' '7c9f0066d166c075bdbe83ada3d444e08bd7a6ee3f345f47a1f3c442aa6898c5'
& $python -X utf8 "$PSScriptRoot\service.py" --test
if ($LASTEXITCODE) { throw 'Model test failed' }
& $python -I -X utf8 "$PSScriptRoot\uninstall.py" --register
if ($LASTEXITCODE) { throw 'Firefox registration failed' }
