[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$buildRoot = Join-Path $projectRoot '.build-env'
$toolRoot = Join-Path $buildRoot 'tools'
$cacheRoot = Join-Path $buildRoot 'cache'
$tempRoot = Join-Path $buildRoot 'tmp'
$downloadRoot = Join-Path $cacheRoot 'downloads'
$npmCache = Join-Path $cacheRoot 'npm'
$desktopTools = Join-Path $toolRoot 'desktop'
$desktopSource = Join-Path $projectRoot 'desktop'
$sourceAssets = Join-Path $projectRoot 'assets'
$outputRoot = Join-Path $projectRoot 'dist'

$nodeVersion = '24.11.1'
$nodeDistribution = "node-v$nodeVersion-win-x64"
$nodeChecksum = '5355ae6d7c49eddcfde7d34ac3486820600a831bf81dc3bdca5c8db6a9bb0e76'
$nodeRoot = Join-Path $toolRoot $nodeDistribution
$nodeExe = Join-Path $nodeRoot 'node.exe'
$npmCli = Join-Path $nodeRoot 'node_modules\npm\bin\npm-cli.js'

function Get-WebpDecoder($stageRoot) {
    $distribution = 'libwebp-1.6.0-windows-x64'
    $archiveHash = '48886f506b21f62e4661f0f4cbfca19800897c385128e8902542d29a950c93f1'
    $decoderHash = '17c1488bf84b7834e9aa908bb40afd0be2e55d57567d210e96336c56bb6ae993'
    $decoderRoot = Join-Path $toolRoot $distribution
    $decoder = Join-Path $decoderRoot 'dwebp.exe'
    if ((Test-Path -LiteralPath $decoder) -and
        (Get-FileHash -LiteralPath $decoder -Algorithm SHA256).Hash -eq $decoderHash) {
        return $decoder
    }

    $archivePath = Join-Path $downloadRoot "$distribution.zip"
    if (-not (Test-Path -LiteralPath $archivePath) -or
        (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash -ne $archiveHash) {
        $partialPath = Join-Path $stageRoot "$distribution.partial"
        & curl.exe --fail --silent --show-error --retry 2 --max-time 90 `
            "https://storage.googleapis.com/downloads.webmproject.org/releases/webp/$distribution.zip" --output $partialPath
        if ($LASTEXITCODE -ne 0) { throw 'The WebP decoder download failed.' }
        if ((Get-FileHash -LiteralPath $partialPath -Algorithm SHA256).Hash -ne $archiveHash) {
            throw 'The WebP decoder archive checksum did not match.'
        }
        Move-Item -LiteralPath $partialPath -Destination $archivePath -Force
    }
    $archive = [IO.Compression.ZipFile]::OpenRead($archivePath)
    try {
        $entry = $archive.GetEntry("$distribution/bin/dwebp.exe")
        if ($null -eq $entry) { throw 'The WebP decoder is missing from the archive.' }
        New-Item -ItemType Directory -Force -Path $decoderRoot | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $decoder, $true)
    } finally {
        $archive.Dispose()
    }
    return $decoder
}

function Copy-DreamSkinAssets($theme, $destination, $stageRoot) {
    $versionId = $theme.versionId
    if ($versionId -cnotmatch '^ver_[a-f0-9]{20}$' -or $theme.packageSha256 -cnotmatch '^[a-f0-9]{64}$') {
        throw "Invalid package information for $($theme.id)."
    }
    $archivePath = Join-Path $downloadRoot "$versionId.zip"
    if (-not (Test-Path -LiteralPath $archivePath) -or
        (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash -ne $theme.packageSha256) {
        $partialPath = Join-Path $stageRoot "$versionId.partial"
        & curl.exe --fail --location --silent --show-error --retry 2 --max-time 35 `
            "https://api.dreamskin.cc/v1/themes/$versionId/download" --output $partialPath
        if ($LASTEXITCODE -ne 0) { throw "DreamSkin download failed for $($theme.id)." }
        if ((Get-FileHash -LiteralPath $partialPath -Algorithm SHA256).Hash -ne $theme.packageSha256) {
            throw "DreamSkin package checksum did not match for $($theme.id)."
        }
        Move-Item -LiteralPath $partialPath -Destination $archivePath -Force
    }
    $zip = [IO.Compression.ZipFile]::OpenRead($archivePath)
    $usesWebp = $theme.image -ceq 'background.webp'
    $webpPath = Join-Path $stageRoot "$versionId.webp"
    try {
        foreach ($fileName in @('manifest.json', 'theme.json', $theme.image)) {
            $asset = $zip.GetEntry($fileName)
            if ($null -eq $asset) { throw "DreamSkin package is missing $fileName for $($theme.id)." }
            $filePath = if ($fileName -ceq 'background.webp') { $webpPath } else { Join-Path $destination $fileName }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($asset, $filePath)
        }
    } finally {
        $zip.Dispose()
    }
    if ($usesWebp) {
        $pngPath = Join-Path $destination 'background.png'
        & (Get-WebpDecoder $stageRoot) -quiet $webpPath -o $pngPath
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $pngPath)) {
            throw "Could not decode the DreamSkin wallpaper for $($theme.id)."
        }
        return $pngPath
    }
    return (Join-Path $destination $theme.image)
}

function New-ThemePreview($artPath, $previewPath) {
    $image = [Drawing.Image]::FromFile($artPath)
    try {
        $scale = [Math]::Min(1.0, [Math]::Min(480.0 / $image.Width, 320.0 / $image.Height))
        $width = [Math]::Max(1, [int]($image.Width * $scale))
        $height = [Math]::Max(1, [int]($image.Height * $scale))
        $preview = [Drawing.Bitmap]::new($image, $width, $height)
        try {
            $preview.Save($previewPath, [Drawing.Imaging.ImageFormat]::Jpeg)
        } finally {
            $preview.Dispose()
        }
    } finally {
        $image.Dispose()
    }
}

New-Item -ItemType Directory -Force -Path $downloadRoot, $npmCache, $tempRoot, $desktopTools, $outputRoot | Out-Null
$savedTemp = $env:TEMP
$savedTmp = $env:TMP
$env:TEMP = $tempRoot
$env:TMP = $tempRoot

try {
    if (-not (Test-Path -LiteralPath $nodeExe) -or -not (Test-Path -LiteralPath $npmCli)) {
        $nodeZip = Join-Path $downloadRoot "$nodeDistribution.zip"
        if (-not (Test-Path -LiteralPath $nodeZip)) {
            $partialZip = "$nodeZip.partial"
            & curl.exe --fail --silent --show-error --retry 2 --max-time 180 "https://nodejs.org/dist/v$nodeVersion/$nodeDistribution.zip" --output $partialZip
            if ($LASTEXITCODE -ne 0) { throw 'Node.js download failed.' }
            if ((Get-FileHash -LiteralPath $partialZip -Algorithm SHA256).Hash -ne $nodeChecksum) {
                throw 'Node.js download checksum did not match.'
            }
            Move-Item -LiteralPath $partialZip -Destination $nodeZip
        }
        if ((Get-FileHash -LiteralPath $nodeZip -Algorithm SHA256).Hash -ne $nodeChecksum) {
            throw 'Cached Node.js archive checksum did not match.'
        }
        Expand-Archive -LiteralPath $nodeZip -DestinationPath $toolRoot -Force
    }

    foreach ($fileName in @('package.json', 'package-lock.json')) {
        Copy-Item -LiteralPath (Join-Path $desktopSource $fileName) -Destination (Join-Path $desktopTools $fileName)
    }
    Push-Location -LiteralPath $desktopTools
    try {
        $npmUserConfig = Join-Path $desktopTools 'build-user.npmrc'
        $npmGlobalConfig = Join-Path $desktopTools 'build-global.npmrc'
        & $nodeExe $npmCli ci --ignore-scripts --no-fund --no-audit --update-notifier=false `
            --cache $npmCache --registry 'https://registry.npmjs.org' --userconfig $npmUserConfig --globalconfig $npmGlobalConfig
        if ($LASTEXITCODE -ne 0) { throw 'Desktop build dependencies failed to install.' }
    } finally {
        Pop-Location
    }

    $stageRoot = Join-Path $tempRoot "package-$([guid]::NewGuid().ToString('N'))"
    $packageName = 'Antigravity-Skin-Plugin'
    $stagedPackage = Join-Path $stageRoot $packageName
    $stagedPlugin = Join-Path $stagedPackage 'plugin'
    $stagedApp = Join-Path $stagedPlugin 'app'
    $stagedRuntime = Join-Path $stagedPlugin 'runtime'
    $stagedAssets = Join-Path $stagedPlugin 'assets'
    New-Item -ItemType Directory -Force -Path $stagedApp, $stagedRuntime, $stagedAssets | Out-Null

    $compiler = Join-Path $desktopTools 'node_modules\typescript\bin\tsc'
    $tsconfig = Join-Path $desktopSource 'tsconfig.json'
    & $nodeExe $compiler --project $tsconfig --noEmit
    if ($LASTEXITCODE -ne 0) { throw 'Desktop type check failed.' }
    & $nodeExe $compiler --project $tsconfig --outDir $stagedApp
    if ($LASTEXITCODE -ne 0) { throw 'Desktop compilation failed.' }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    Add-Type -AssemblyName System.Drawing
    foreach ($fileName in @('catalog.json', 'gallery.css', 'picker.css')) {
        Copy-Item -LiteralPath (Join-Path $sourceAssets $fileName) -Destination $stagedAssets
    }
    $catalog = Get-Content -LiteralPath (Join-Path $sourceAssets 'catalog.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($theme in $catalog) {
        $directory = if ($theme.directory) { $theme.directory } else { $theme.id }
        if ($directory -cnotmatch '^[a-z0-9][a-z0-9._-]{0,63}$' -or $theme.image -cnotmatch '^background\.(jpg|png|webp)$') {
            throw 'Invalid theme directory or wallpaper name.'
        }
        $destination = Join-Path $stagedAssets $directory
        New-Item -ItemType Directory -Path $destination | Out-Null
        if ($theme.versionId) {
            $wallpaperPath = Copy-DreamSkinAssets $theme $destination $stageRoot
        } else {
            $whaleAssets = Join-Path $sourceAssets $directory
            $artPath = Join-Path $whaleAssets $theme.image
            if ((Get-FileHash -LiteralPath $artPath -Algorithm SHA256).Hash -ne 'b670cddace3c84a6b7f6b9327304c17b661a85f3656ae84f5a7eb7d8b26b4a4d') {
                throw 'The DeepSeek wallpaper does not match the published theme asset.'
            }
            foreach ($fileName in @('theme.json', $theme.image, 'antigravity.css')) {
                Copy-Item -LiteralPath (Join-Path $whaleAssets $fileName) -Destination $destination
            }
            $wallpaperPath = Join-Path $destination $theme.image
        }
        New-ThemePreview $wallpaperPath (Join-Path $destination 'preview.jpg')
    }
    Copy-Item -LiteralPath $nodeExe, (Join-Path $nodeRoot 'LICENSE') -Destination $stagedRuntime
    Copy-Item -LiteralPath (Join-Path $projectRoot 'README.md') -Destination $stagedPackage

    $version = (Get-Content -LiteralPath (Join-Path $desktopSource 'package.json') -Raw | ConvertFrom-Json).version
    $manifest = @{
        name = 'antigravity-skin'
        displayName = 'Antigravity Skin'
        version = $version
        description = 'Switch themes from the Antigravity sidebar.'
    } | ConvertTo-Json
    [IO.File]::WriteAllText((Join-Path $stagedPlugin 'plugin.json'), $manifest, [Text.UTF8Encoding]::new($false))

    $windowsCompiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (-not (Test-Path -LiteralPath $windowsCompiler)) { throw 'The Windows .NET Framework compiler is required.' }
    $setupName = 'Antigravity Skin Setup.exe'
    $setupExe = Join-Path $stagedPackage $setupName
    & $windowsCompiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
        /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll `
        "/out:$setupExe" (Join-Path $projectRoot 'windows\Setup.cs') (Join-Path $projectRoot 'windows\StartupSplash.cs')
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $setupExe)) { throw 'Windows installer compilation failed.' }

    $portableName = "$packageName-$version-win-x64"
    $zipPath = Join-Path $outputRoot "$portableName.zip"
    $portableRoot = Join-Path $outputRoot $portableName
    $stageZip = Join-Path $stageRoot 'portable.zip'
    Compress-Archive -LiteralPath $stagedPackage -DestinationPath $stageZip

    $releaseName = "Antigravity-Skin-Setup-$version-win-x64.exe"
    $stagedRelease = Join-Path $stageRoot $releaseName
    & $windowsCompiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
        /reference:System.Windows.Forms.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll `
        "/resource:$stageZip,AntigravitySkinPackage" "/out:$stagedRelease" `
        (Join-Path $projectRoot 'windows\StandaloneSetup.cs')
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $stagedRelease)) { throw 'Standalone installer compilation failed.' }

    New-Item -ItemType Directory -Force -Path $portableRoot | Out-Null
    foreach ($item in Get-ChildItem -LiteralPath $stagedPackage) {
        Copy-Item -LiteralPath $item.FullName -Destination $portableRoot -Recurse -Force
    }
    $releasePath = Join-Path $outputRoot $releaseName
    Move-Item -LiteralPath $stageZip -Destination $zipPath -Force
    Move-Item -LiteralPath $stagedRelease -Destination $releasePath -Force
    Write-Output "Plugin installer: $(Join-Path $portableRoot $setupName)"
    Write-Output "Plugin archive: $zipPath"
    Write-Output "Standalone installer: $releasePath"
} finally {
    $env:TEMP = $savedTemp
    $env:TMP = $savedTmp
}
