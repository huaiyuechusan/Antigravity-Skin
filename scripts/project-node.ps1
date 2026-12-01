function Get-ProjectNode([string]$ProjectRoot) {
    $buildRoot = Join-Path $ProjectRoot '.build-env'
    $nodeDistribution = 'node-v24.11.1-win-x64'
    $nodeChecksum = '5355ae6d7c49eddcfde7d34ac3486820600a831bf81dc3bdca5c8db6a9bb0e76'
    $tools = Join-Path $buildRoot 'tools'
    $downloads = Join-Path $buildRoot 'cache\downloads'
    $nodeRoot = Join-Path $tools $nodeDistribution
    $executable = Join-Path $nodeRoot 'node.exe'
    $npmCli = Join-Path $nodeRoot 'node_modules\npm\bin\npm-cli.js'
    if (-not (Test-Path -LiteralPath $executable) -or -not (Test-Path -LiteralPath $npmCli)) {
        New-Item -ItemType Directory -Force -Path $tools, $downloads | Out-Null
        $nodeZip = Join-Path $downloads "$nodeDistribution.zip"
        if (-not (Test-Path -LiteralPath $nodeZip)) {
            $partialZip = "$nodeZip.partial"
            & curl.exe --fail --silent --show-error --retry 2 --max-time 180 "https://nodejs.org/dist/v24.11.1/$nodeDistribution.zip" --output $partialZip
            if ($LASTEXITCODE -ne 0) { throw 'Node.js download failed.' }
            if ((Get-FileHash -LiteralPath $partialZip -Algorithm SHA256).Hash -ne $nodeChecksum) {
                throw 'Node.js download checksum did not match.'
            }
            Move-Item -LiteralPath $partialZip -Destination $nodeZip -Force
        }
        if ((Get-FileHash -LiteralPath $nodeZip -Algorithm SHA256).Hash -ne $nodeChecksum) {
            throw 'Cached Node.js archive checksum did not match.'
        }
        Expand-Archive -LiteralPath $nodeZip -DestinationPath $tools -Force
    }
    return @{ Root = $nodeRoot; Executable = $executable; Npm = $npmCli }
}
