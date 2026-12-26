$ErrorActionPreference = 'Stop'
$installers = @(Get-ChildItem dist/*Setup*x64.exe)
if ($installers.Count -ne 1) { throw 'Expected exactly one Windows installer' }
$installer = $installers[0]
$target = Join-Path $env:TEMP 'SporTagLytics 日本語 #50%'
$result = Start-Process -FilePath $installer.FullName -ArgumentList @('/S', "/D=$target") -Wait -PassThru
if ($result.ExitCode -ne 0) { throw "Installer failed: $($result.ExitCode)" }
try {
  $env:E2E_APP_PATH = Join-Path $target 'SporTagLytics.exe'
  if (-not (Test-Path $env:E2E_APP_PATH)) { throw 'Installed application is missing' }
  ./scripts/windows/inspect-distribution-signatures.ps1 -Installation $target -Installer $installer.FullName -Output 'output/distribution/windows-signatures.json'
  node scripts/windows/report-installed-distribution.mjs "$target" "$($installer.FullName)" output/distribution/windows-signatures.json output/distribution/windows-installed.json
  if ($LASTEXITCODE -ne 0) { throw 'Installed distribution byte verification failed' }
  node scripts/windows/verify-native-dependencies.mjs "$target/resources/media-tools/ffmpeg.exe" "$target/resources/media-tools/ffprobe.exe" "$target/resources/llama/win32/llama-completion.exe"
  if ($LASTEXITCODE -ne 0) { throw 'Native runtime has missing dependencies' }
  node scripts/windows/verify-h264.mjs "$target/resources/media-tools"
  if ($LASTEXITCODE -ne 0) { throw 'Installed CPU H.264 encoder failed' }
  node scripts/e2e-sportscode-content-clock.mjs --require-installed
  if ($LASTEXITCODE -ne 0) { throw 'Installed split SCVideo content-date workflow failed' }
  node scripts/e2e-sportscode-content-clock.mjs --require-installed --muted-pair
  if ($LASTEXITCODE -ne 0) { throw 'Installed SCVideo mute and timeline workflow failed' }
  node scripts/e2e-sportscode-content-clock.mjs --require-installed --movie-edits
  if ($LASTEXITCODE -ne 0) { throw 'Installed SCVideo movie-edit workflow failed' }
  foreach ($scenario in @('synthetic-first-run', 'ux-review', 'ux-density', 'package-safety', 'timeline-close', 'sportscode-import', 'legacy-external', 'live-capture', 'capture-reopen', 'capture-gaps', 'unified-open', 'clip-sync', 'new-package-audio-sync', 'multi-clip-playback', 'held-reverse', 'playback-buffering', 'code-window-menu', 'code-window-report', 'window-security', 'export-progress', 'export-menu', 'export-text-geometry', 'export-fast', 'paint-export', 'angle-sync-multi', 'angle-sync-gaps', 'native-shortcut-display', 'timeline-rows', 'paint', 'tactical-board', 'package-reopen', 'playlist-open-menu', 'playlist-references-angles', 'event-detection')) {
    node "scripts/e2e-$scenario.mjs"
    if ($LASTEXITCODE -ne 0) { throw "Installed application failed: $scenario" }
  }
  node scripts/e2e-held-reverse.mjs --long-gop
  if ($LASTEXITCODE -ne 0) { throw 'Installed application failed: held-reverse --long-gop' }
  Write-Output 'Installed long-GOP held reverse passed'
  node scripts/e2e-label-mode-removal.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Installed application failed: label-mode-removal' }
  # Exercise actual second launches of the installed binary, not simulated events.
  $env:E2E_WINDOWS_REAL_HANDOFF = '1'
  try {
    foreach ($scenario in @('sportscode-window-editable', 'sportscode-native-import')) {
      node "scripts/e2e-$scenario.mjs"
      if ($LASTEXITCODE -ne 0) { throw "Installed Windows vendor handoff failed: $scenario" }
    }
    node scripts/e2e-sportscode-native-import.mjs --retain-timelines
    if ($LASTEXITCODE -ne 0) { throw "Installed Windows selected timeline export failed" }
    node scripts/e2e-sportscode-window-editable.mjs --expanded-keys
    if ($LASTEXITCODE -ne 0) { throw "Installed Windows expanded native shortcuts failed" }
    node scripts/e2e-sportscode-window-editable.mjs --expanded-keys --state-text
    if ($LASTEXITCODE -ne 0) { throw "Installed Windows state-dependent native labels failed" }
    Write-Output 'Installed Windows state-dependent native labels passed'
  } finally {
    Remove-Item Env:E2E_WINDOWS_REAL_HANDOFF -ErrorAction SilentlyContinue
  }
  node scripts/e2e-live-capture.mjs --native-recording-fields --state-text --capture-clock
  if ($LASTEXITCODE -ne 0) { throw 'Installed Windows native delayed review and Capture clock failed' }
  Write-Output 'Installed Windows native delayed review and Capture clock passed'
  $association = Get-ItemPropertyValue 'HKCU:\Software\Classes\Directory\shell\SporTagLytics\command' '(default)'
  if (-not $association.Contains($target)) { throw 'Explorer package opening is not registered' }
} finally {
  Remove-Item Env:E2E_APP_PATH -ErrorAction SilentlyContinue
  $uninstaller = Join-Path $target 'Uninstall SporTagLytics.exe'
  if (Test-Path $uninstaller) {
    $removed = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
    if ($removed.ExitCode -ne 0) { throw "Uninstaller failed: $($removed.ExitCode)" }
  }
}
