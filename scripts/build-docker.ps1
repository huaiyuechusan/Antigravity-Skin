[CmdletBinding()]
param(
    [string]$ImageTag = 'antigravity-skin-web:latest',
    [string]$Platform = 'linux/amd64',
    [switch]$SkipExport
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$outputDir = Join-Path $projectRoot 'dist\docker'
$tempDir = Join-Path $projectRoot '.build-env\tmp'
New-Item -ItemType Directory -Force -Path $outputDir, $tempDir | Out-Null

Write-Host "==> Building Docker image $ImageTag ($Platform)..."
& docker build --platform $Platform -t $ImageTag -f (Join-Path $projectRoot 'Dockerfile') $projectRoot
if ($LASTEXITCODE -ne 0) { throw "docker build failed with exit code $LASTEXITCODE." }

if (-not $SkipExport) {
    $tarPath = Join-Path $tempDir 'antigravity-skin-web.tar'
    $gzPath = Join-Path $outputDir 'antigravity-skin-web.tar.gz'
    if (Test-Path -LiteralPath $tarPath) { Remove-Item -LiteralPath $tarPath -Force }
    if (Test-Path -LiteralPath $gzPath) { Remove-Item -LiteralPath $gzPath -Force }

    Write-Host "==> Saving Docker image to $gzPath..."
    & docker save -o $tarPath $ImageTag
    if ($LASTEXITCODE -ne 0) { throw "docker save failed with exit code $LASTEXITCODE." }

    $inStream = [System.IO.File]::OpenRead($tarPath)
    try {
        $outStream = [System.IO.File]::Create($gzPath)
        try {
            $gzip = New-Object System.IO.Compression.GZipStream($outStream, [System.IO.Compression.CompressionLevel]::Optimal)
            try {
                $inStream.CopyTo($gzip)
            } finally {
                $gzip.Dispose()
            }
        } finally {
            $outStream.Dispose()
        }
    } finally {
        $inStream.Dispose()
    }
    Remove-Item -LiteralPath $tarPath -Force

    $sizeMB = [Math]::Round((Get-Item -LiteralPath $gzPath).Length / 1MB, 2)
    Write-Host "==> Exported $gzPath ($sizeMB MB)"
}
