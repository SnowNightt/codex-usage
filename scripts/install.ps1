$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$env:CODEX_USAGE_CLI = (Get-Command codex.exe).Source
npm.cmd run build
if ($LASTEXITCODE) { exit $LASTEXITCODE }
codex plugin marketplace add (Resolve-Path 'build/marketplace').Path
if ($LASTEXITCODE) { exit $LASTEXITCODE }
codex plugin add codex-usage@local-usage
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'CodexUsage.lnk'
if (Test-Path -LiteralPath $startup -PathType Leaf) {
    Remove-Item -LiteralPath $startup
}
Write-Host '安装完成。重新打开 Codex，在左侧打开「用量统计」。'
