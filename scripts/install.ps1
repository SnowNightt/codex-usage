$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
npm.cmd run build
if ($LASTEXITCODE) { exit $LASTEXITCODE }
Get-AppxPackage -Name OpenAI.Codex | ForEach-Object {
    $env:Path += ';' + (Join-Path $_.InstallLocation 'app\resources')
}
codex plugin marketplace add (Resolve-Path 'build/marketplace').Path
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$pluginId = 'codex-usage@local-usage'
$manifest = Get-Content -Raw -Encoding UTF8 'build/marketplace/plugins/codex-usage/.codex-plugin/plugin.json' | ConvertFrom-Json
$plugins = codex plugin list --marketplace local-usage --json
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$installed = ($plugins | ConvertFrom-Json).installed | Where-Object { $_.pluginId -eq $pluginId }
if ($installed.version -ne $manifest.version -or !$installed.enabled) {
    codex plugin add $pluginId
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
}
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'CodexUsage.lnk'
if (Test-Path -LiteralPath $startup -PathType Leaf) {
    Remove-Item -LiteralPath $startup
}
Write-Host '安装完成。重新打开 Codex，在左侧打开「用量统计」。'
