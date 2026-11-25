$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$env:CODEX_USAGE_CLI = (Get-Command codex.exe).Source
npm.cmd run build
if ($LASTEXITCODE) { exit $LASTEXITCODE }
codex plugin marketplace add (Resolve-Path 'build/marketplace').Path
if ($LASTEXITCODE) { exit $LASTEXITCODE }
codex plugin add codex-usage@local-usage
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$startup = [Environment]::GetFolderPath('Startup')
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $startup 'CodexUsage.lnk'))
$shortcut.TargetPath = (Get-Command wscript.exe).Source
$shortcut.Arguments = '"' + (Resolve-Path 'scripts/startup.vbs').Path + '" "' + (Get-Command node.exe).Source + '" "' + (Resolve-Path 'scripts/startup.ts').Path + '"'
$shortcut.Save()
Write-Host '安装完成。重新打开 Codex，在「用量统计」的采集设置中启用。'
