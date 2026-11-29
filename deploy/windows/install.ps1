# Sets the app up to run by itself on Windows Server: start with the computer, check health, back up nightly.
# Run once in an administrator PowerShell, after .env is filled in and "npm run build" has worked.
#   powershell -ExecutionPolicy Bypass -File deploy\windows\install.ps1 -Data C:\quiz\data -Backups D:\quiz-backups
param(
  [Parameter(Mandatory)] [string] $Data,
  [Parameter(Mandatory)] [string] $Backups,
  [switch] $OpenFirewall
)
$ErrorActionPreference = 'Stop'
$app = (Resolve-Path "$PSScriptRoot\..\..").Path
$node = (Get-Command node.exe).Source
if (-not (Test-Path "$app\.env")) { throw "Fill in $app\.env first" }
New-Item -ItemType Directory -Force $Data, $Backups | Out-Null

# The app runs as Local Service, which may read the program and write only the data folder.
& icacls $app /grant '*S-1-5-19:(OI)(CI)RX' /T /Q | Out-Null
& icacls $Data /grant '*S-1-5-19:(OI)(CI)M' /T /Q | Out-Null

function Register-Quiz($name, $argument, $trigger, $user) {
  $action = New-ScheduledTaskAction -Execute $node -Argument $argument -WorkingDirectory $app
  $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType ServiceAccount
  Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
}

& $node "$app\server\src\db\migrate.js"
if ($LASTEXITCODE -ne 0) { throw 'The database could not be set up. Check DATABASE_URL in .env.' }

Register-Quiz 'Quiz app' 'server\src\server.js' (New-ScheduledTaskTrigger -AtStartup) 'NT AUTHORITY\LOCALSERVICE'
Register-Quiz 'Quiz backup' 'deploy\backup.mjs' (New-ScheduledTaskTrigger -Daily -At '02:00') 'SYSTEM'

# Every two minutes: restart the app if it stops answering.
$check = "-NoProfile -ExecutionPolicy Bypass -File `"$app\deploy\windows\healthcheck.ps1`""
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $check -WorkingDirectory $app
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(3) -RepetitionInterval (New-TimeSpan -Minutes 2)
Register-ScheduledTask -TaskName 'Quiz health' -Action $action -Trigger $trigger -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount) -Force | Out-Null

if ($OpenFirewall) {
  New-NetFirewallRule -DisplayName 'Quiz web (80, 443)' -Direction Inbound -Protocol TCP -LocalPort 80, 443 -Action Allow | Out-Null
}

Start-ScheduledTask -TaskName 'Quiz app'
Start-Sleep -Seconds 5
& $node "$app\deploy\healthcheck.mjs"
if ($LASTEXITCODE -ne 0) { throw 'The app did not start. See the log file named by LOG_FILE in .env.' }
Write-Host "Installed. Put BACKUP_DIR=$Backups in .env if it is not there yet."
