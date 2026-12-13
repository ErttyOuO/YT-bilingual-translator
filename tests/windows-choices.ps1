$ErrorActionPreference="Stop"
Add-Type -AssemblyName PresentationFramework
$asm=[Reflection.Assembly]::LoadFile((Resolve-Path 'windows/YTBI-Voice-Setup.exe').Path)
$t=$asm.GetType('Setup')
$o=[Activator]::CreateInstance($t,$true)
$flags=[Reflection.BindingFlags]'NonPublic,Instance'
function Set-TestField($n,$v){$t.GetField($n,$flags).SetValue($o,$v)}
function Invoke-TestMethod($n){$t.GetMethod($n,$flags).Invoke($o,@())}
Invoke-TestMethod Initialize
$win=$t.GetField('window',$flags).GetValue($o)
Set-TestField current ''
Set-TestField loaded $true
foreach($case in @(@($false,'Lite',4,$true),@($false,'Boost',6,$false),@($true,'Boost',3,$false),@($true,'Boost',4,$true),@($true,'Lite',2,$true),@($false,'Lite',1,$false))) {
 Set-TestField compatible $case[0]
 Set-TestField free ([long]($case[2]*1GB))
 $win.FindName($case[1]).IsChecked=$true
 Invoke-TestMethod Choice
 $valid=$win.FindName('Start').IsEnabled
 if($valid -ne $case[3]){throw 'policy mismatch'}
 Write-Output "compatible=$($case[0]), $($case[1]), $($case[2]) GiB, install=$valid"
}
$win.Close()

$assetType=$t.GetNestedType('Asset',[Reflection.BindingFlags]'NonPublic')
$asset=[Activator]::CreateInstance($assetType,$true)
$asset.size=3
$asset.sha='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
$verify=$t.GetMethod('Verified',[Reflection.BindingFlags]'NonPublic,Static')
$file=[IO.Path]::GetTempFileName()
try {
 [IO.File]::WriteAllText($file,'abc',[Text.Encoding]::ASCII)
 if(!$verify.Invoke($null,@($file,$asset))){throw 'known hash rejected'}
 [IO.File]::WriteAllText($file,'abd',[Text.Encoding]::ASCII)
 if($verify.Invoke($null,@($file,$asset))){throw 'corrupt data accepted'}
 Write-Output 'PASS SHA-256 positive and negative controls'
} finally {Remove-Item -LiteralPath $file}
