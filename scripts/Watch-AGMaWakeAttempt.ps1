[CmdletBinding()]
param(
    [int]$TimeoutSeconds = 120,
    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

function Get-AdbPath {
    $candidates = @(
        "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe",
        "$env:ANDROID_HOME\platform-tools\adb.exe",
        "$env:ANDROID_SDK_ROOT\platform-tools\adb.exe"
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
    if (-not $candidates) { throw 'ADB_NOT_FOUND' }
    return $candidates[0]
}

function Parse-Fields([string]$line) {
    $result = @{}
    foreach ($part in ($line -split ';')) {
        if ($part -match '^\s*([^=;]+)=(.*?)\s*$') { $result[$matches[1].Trim()] = $matches[2].Trim() }
    }
    return $result
}

function Convert-Bool([string]$value) {
    return $value -eq 'true'
}

function Emit-Report($report) {
    $report | ConvertTo-Json -Depth 5
}

if ($SelfTest) {
    Write-Output 'NON-PHYSICAL / NOT CALIBRATION EVIDENCE'
    Write-Output 'Parser self-test only; no ADB command, audio capture, or physical attempt was performed.'
    $segment = Parse-Fields 'testType=LIVE; label=standby-utterance; appliedPreRollFrames=12; appliedPostRollFrames=16'
    $decision = Parse-Fields 'bestScore=0.61; threshold=0.55; expression=bestScore>=threshold; result=ACCEPT'
    if ($decision.threshold -ne '0.55' -or $decision.expression -ne 'bestScore>=threshold') { throw 'MATCHING_CONTRACT_MISMATCH' }
    Emit-Report ([ordered]@{
        kind='NON_PHYSICAL_PARSER_SELF_TEST'; threshold=0.55; scoreDirection='higher-is-better'
        segmentComplete=$true; preRollFrames=[int]$segment.appliedPreRollFrames
        postRollFrames=[int]$segment.appliedPostRollFrames; bestScore=[double]$decision.bestScore
        decision=$decision.result; physicalAttemptCounted=0
    })
    exit 0
}

if ($TimeoutSeconds -lt 1) { throw 'TIMEOUT_SECONDS_MUST_BE_POSITIVE' }
$adb = Get-AdbPath
$serial = 'RFCY70WDHXK'
$device = & $adb -s $serial get-state 2>$null
if ($device -ne 'device') { throw "DEVICE_NOT_READY: $device" }

Write-Output 'ONE-SHOT OBSERVER READY — no capture is armed by this script.'
Write-Output 'Speak one physical attempt only after the observer is running; it exits after the first matcher decision.'

$psi = [Diagnostics.ProcessStartInfo]::new()
$psi.FileName = $adb
$psi.Arguments = "-s $serial logcat -v threadtime AGMa-AcousticMatcher:I AgmaWakeForegroundService:I *:S"
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true
$process = [Diagnostics.Process]::new()
$process.StartInfo = $psi
[void]$process.Start()

$segment = $null
$decision = $null
$bestTemplate = $null
$standbySeen = $false
$started = [DateTime]::UtcNow
try {
    while (([DateTime]::UtcNow - $started).TotalSeconds -lt $TimeoutSeconds) {
        if (-not $process.StandardOutput.Peek() -and $process.HasExited) { break }
        if ($process.StandardOutput.Peek() -lt 0) { Start-Sleep -Milliseconds 100; continue }
        $line = $process.StandardOutput.ReadLine()
        if ($line -match 'STATE=STANDBY') { $standbySeen = $true }
        if ($line -match 'SEGMENT_BOUNDARY_DIAGNOSTIC=(.*)$') { $segment = Parse-Fields $matches[1] }
        if ($line -match 'LIVE_BEST_TEMPLATE=(.*)$') { $bestTemplate = Parse-Fields $matches[1] }
        if ($line -match 'MATCH_DECISION=(.*)$') {
            $decision = Parse-Fields $matches[1]
            break
        }
    }
}
finally {
    if (-not $process.HasExited) { $process.Kill() }
    $process.Dispose()
}

if ($null -eq $decision) {
    Write-Output 'NO RESULT — timeout/no matcher decision observed; not a physical negative and not calibration evidence.'
    exit 2
}
if ($decision.threshold -ne '0.55' -or $decision.expression -ne 'bestScore>=threshold') { throw 'MATCHING_CONTRACT_MISMATCH' }

$result = if ($decision.result -eq 'ACCEPT') { 'POSITIVE' } else { 'NEGATIVE' }
Emit-Report ([ordered]@{
    kind='PHYSICAL_ATTEMPT_RESULT'; attemptNumber=1; label=$result
    bestTemplate=if ($bestTemplate) { $bestTemplate.templateId } else { $null }
    bestScore=[double]$decision.bestScore; segmentComplete=if ($segment) { $segment.SEGMENT_COMPLETE } else { $null }
    preRollFrames=if ($segment) { $segment.appliedPreRollFrames } else { $null }
    postRollFrames=if ($segment) { $segment.appliedPostRollFrames } else { $null }
    threshold=0.55; decision=$decision.result; standbyObserved=$standbySeen
    physicalAttemptCounted=1; nextAttemptArmed=$false
})
