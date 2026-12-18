param([switch]$QA)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
$fx="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
New-Item -ItemType Directory -Path dist -Force | Out-Null
# Wrap the original PNGs in an ICO for Explorer and the taskbar.
$images=@(48,96,128)
$writer=[System.IO.BinaryWriter]::new([System.IO.File]::Create((Join-Path (Get-Location) 'dist\voice.ico')))
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$images.Count)
    $offset=6+16*$images.Count
    foreach($size in $images) {
        $length=(Get-Item "icons/brand-cc-$size.png").Length
        $writer.Write([byte]$size)
        $writer.Write([byte]$size)
        $writer.Write([uint16]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([uint32]$length)
        $writer.Write([uint32]$offset)
        $offset+=$length
    }
    foreach($size in $images) {
        $writer.Write([System.IO.File]::ReadAllBytes((Resolve-Path "icons/brand-cc-$size.png").Path))
    }
} finally { $writer.Dispose() }
$argsList=@('/win32icon:dist\voice.ico','/nologo','/platform:x64','/codepage:65001','/optimize+',
  '/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/r:System.Xaml.dll',
  "/r:$fx\WPF\PresentationCore.dll","/r:$fx\WPF\PresentationFramework.dll","/r:$fx\WPF\WindowsBase.dll",
  '/r:System.Web.Extensions.dll',
  '/resource:windows\packages.json,packages.json',
  '/resource:icons\brand-cc-96.png,logo.png')
foreach($file in 'host.py','lite.py','cores.py','lifetime.py','speech.py','demo.wav','check.py','vocal_setup.py','vocal_worker.py','enhance.py') {
    $argsList+="/resource:windows\lite\$file,$file"
}
if($QA) { $argsList+=@('/define:QA','/target:exe','/out:dist\VoiceQA.exe') }
else { $argsList+=@('/target:winexe','/out:dist\YTBI-Voice-Setup.exe') }
$argsList+=@('windows\Window.cs','/resource:windows\Window.xaml,Window.xaml')
& "$fx\csc.exe" @argsList windows\Setup.cs
if($LASTEXITCODE) { throw 'Build failed' }
if(!$QA) {
    $hash=(Get-FileHash -Algorithm SHA256 -LiteralPath 'dist/YTBI-Voice-Setup.exe').Hash
    Write-Output "SHA256  $hash  dist/YTBI-Voice-Setup.exe"
}
} finally { Pop-Location }
