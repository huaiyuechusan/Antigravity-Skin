[CmdletBinding()]
param(
    [ValidateSet('install', 'check', 'build', 'dev', 'start', 'db:migrate', 'sync:assets', 'publish:library')]
    [string]$Task = 'dev',
    [ValidateRange(1, 65535)]
    [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$buildRoot = Join-Path $projectRoot '.build-env'
$web = Join-Path $projectRoot 'web'
$cache = Join-Path $buildRoot 'cache\npm'
$temp = Join-Path $buildRoot 'tmp'
New-Item -ItemType Directory -Force -Path $cache, $temp | Out-Null
. (Join-Path $PSScriptRoot 'project-node.ps1')
$savedEnvironment = @{
    PATH = $env:PATH; TEMP = $env:TEMP; TMP = $env:TMP
    NEXT_TELEMETRY_DISABLED = $env:NEXT_TELEMETRY_DISABLED
}
$env:TEMP = $temp
$env:TMP = $temp
$env:NEXT_TELEMETRY_DISABLED = '1'
Push-Location -LiteralPath $web
try {
    $node = Get-ProjectNode $projectRoot
    $env:PATH = "$($node.Root);$env:PATH"
    if ($Task -eq 'install') {
        & $node.Executable $node.Npm ci --cache $cache --registry 'https://registry.npmjs.org' `
            --userconfig (Join-Path $cache 'web-user.npmrc') --globalconfig (Join-Path $cache 'web-global.npmrc') `
            --no-fund --no-audit --update-notifier=false
    } elseif ($Task -eq 'dev' -or $Task -eq 'start') {
        & $node.Executable $node.Npm run $Task -- --hostname localhost --port $Port
    } else {
        & $node.Executable $node.Npm run $Task
    }
    if ($LASTEXITCODE -ne 0) { throw "Web task '$Task' exited with $LASTEXITCODE." }
} finally {
    Pop-Location
    foreach ($name in $savedEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], 'Process')
    }
}
