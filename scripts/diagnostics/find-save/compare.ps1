param([Parameter(Mandatory)][ValidateSet('before','after')][string]$Phase)
$ErrorActionPreference = 'Stop'
$old = '8710c0b770669548e908b41fb16083ff63fccdc7'
$new = 'a9105423b9f664a56af66410cbbf2be922c286da'
$revision = if ($Phase -eq 'before') { $old } else { $new }
$tree = if ($Phase -eq 'before') { '4380b28b2270e8e8ee9c1dc4780498817d62c9b3' } else { '8b56ce87bbec7c3eb6160e0f8465d3aa75355922' }
# The diagnostic modifications and the installer live only in this runner.
git restore --worktree -- scripts electron src
git checkout --detach $revision
if ($LASTEXITCODE -ne 0 -or (git rev-parse 'HEAD^{tree}') -ne $tree) { throw 'Unexpected product tree' }
git apply "$env:RUNNER_TEMP/find-save-probe/observer.patch"
if ($LASTEXITCODE -ne 0) { throw 'Observer failed to apply' }
python -X utf8 "$env:RUNNER_TEMP/find-save-probe/install-probe.py"
if ($LASTEXITCODE -ne 0) { throw 'Probe failed to install' }
pnpm run e2e:prepare
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
pnpm exec electron-builder --win nsis --x64 --publish never
if ($LASTEXITCODE -ne 0) { throw 'Installer failed' }
$log = Join-Path $env:RUNNER_TEMP "find-save-$Phase.log"
pwsh -NoProfile -File ./scripts/windows/test-installed-app.ps1 *> $log
$exitCode = $LASTEXITCODE
$lines = Get-Content $log
$lines | Select-String 'FIND_SAVE_OBSERVATION|Installed distribution evidence|Find: all 120|AssertionError|Installed Find save observation failed' | ForEach-Object { $_.Line.Substring(0,[Math]::Min(310,$_.Line.Length)) }
$observed = @($lines | Select-String 'OBSERVATION renderer \d+ 120 (\d+:\d+) (\d+:\d+) false reference true')
$stale = @($observed | Where-Object { $_.Matches[0].Groups[1].Value -ne $_.Matches[0].Groups[2].Value })
if (!$stale -or !($lines -match 'OBSERVATION global \d+ BODY false save') -or !($lines -match 'OBSERVATION binding \d+ true')) { throw 'Expected real overwrite at a pending revision' }
if ($Phase -eq 'before') {
  if ($exitCode -eq 0 -or !($lines -match 'OBSERVATION disk \d+ 0 120') -or ($lines -match 'OBSERVATION ipc \d+ 120 true')) { throw 'Expected lost save on prior product' }
} else {
  if ($exitCode -ne 0 -or @($lines -match 'OBSERVATION committed \d+ 120 true').Count -ne 1 -or !($lines -match 'Find: all 120 matching scene IDs and ranges saved')) { throw 'Expected exactly one verified current-document commit' }
}
exit 0
