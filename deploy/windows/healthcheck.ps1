# Run by the "Quiz health" task: restart the app if it stops answering.
$app = (Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location $app
& node.exe deploy\healthcheck.mjs
if ($LASTEXITCODE -ne 0) {
  Stop-ScheduledTask -TaskName 'Quiz app'
  Start-ScheduledTask -TaskName 'Quiz app'
}
