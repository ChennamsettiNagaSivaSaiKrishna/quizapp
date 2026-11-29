# Updates the app: backup, stop, new code, build, start, check. Do not run it during an exam.
# Run in an administrator PowerShell:  powershell -ExecutionPolicy Bypass -File deploy\windows\update.ps1
$ErrorActionPreference = 'Stop'
$app = (Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location $app

function Invoke-Step($what, [scriptblock] $command) {
  Write-Host $what
  & $command
  if ($LASTEXITCODE -ne 0) { throw "UPDATE FAILED at: $what. If the app is stopped, fix the problem and run this again." }
}

Invoke-Step '1/5 Backup' { node deploy\backup.mjs }

Write-Host '2/5 Stop'
Disable-ScheduledTask -TaskName 'Quiz health' | Out-Null
Stop-ScheduledTask -TaskName 'Quiz app'

try {
  if (Test-Path "$app\.git") { Invoke-Step '3/5 New code' { git pull --ff-only } }
  else { Write-Host '3/5 No git folder: copy the new files here before running this.' }
  Invoke-Step '4/5 Install' { npm ci }
  Invoke-Step '4/5 Build' { npm run build }
  Invoke-Step '5/5 Database updates' { node server\src\db\migrate.js }
  Start-ScheduledTask -TaskName 'Quiz app'
  Start-Sleep -Seconds 5
  Invoke-Step '5/5 Check' { node deploy\healthcheck.mjs }
  Write-Host 'Updated.'
}
finally {
  Enable-ScheduledTask -TaskName 'Quiz health' | Out-Null
}
