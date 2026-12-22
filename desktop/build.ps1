param(
    [string]$WebViewSdk = "$env:USERPROFILE\.nuget\packages\microsoft.web.webview2\1.0.2365.46",
    [string]$MakeNsis = 'makensis.exe',
    [switch]$ReuseService
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stage = Join-Path $root '.work\desktop'
$app = Join-Path $stage 'app'
$python = Join-Path $root '.venv\Scripts\python.exe'

function Invoke-BuildTool([string]$tool, [string[]]$arguments) {
    & $tool @arguments
    if ($LASTEXITCODE) { throw "$tool failed ($LASTEXITCODE)" }
}

Push-Location $root
try {
    New-Item -ItemType Directory -Path $app,'release\windows' -Force | Out-Null
    # Earlier builds used a different executable name in this staging folder.
    $legacyExe = Join-Path $app 'ChaoShiYuJi.exe'
    if (Test-Path -LiteralPath $legacyExe -PathType Leaf) { Remove-Item -LiteralPath $legacyExe }
    Push-Location frontend
    try {
        Invoke-BuildTool node @('node_modules/vite/bin/vite.js','build','--mode','desktop','--outDir','../.work/desktop/web','--emptyOutDir')
    } finally { Pop-Location }
    $web = Join-Path $stage 'web'
    $pack = Join-Path $stage 'web.pack'
    foreach ($file in (Get-ChildItem -LiteralPath $web -Recurse -Force -File)) {
        $relative = $file.FullName.Substring($web.Length + 1).Replace('\', '/')
        if ($relative -notmatch '^(index\.html|manifest\.json|favicon\.(ico|svg)|icons\.svg|apple-touch-icon\.png|icon-\d+\.png|fonts/[\w-]+\.(woff2|md)|assets/[\w-]+\.(css|js|png|webp|svg))$') {
            throw "Unexpected web asset: $relative"
        }
    }
    if (Test-Path -LiteralPath $pack) { Remove-Item -LiteralPath $pack }
    [System.IO.Compression.ZipFile]::CreateFromDirectory($web, $pack)
    if (!$ReuseService) {
        Invoke-BuildTool $python @('-m','PyInstaller','--noconfirm','--distpath',$app,'--workpath',"$stage\pyi",'desktop/RainService.spec')
    }
    if (!(Test-Path -LiteralPath "$app\service\RainService.exe")) { throw 'Missing service' }
    foreach ($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll') {
        $src = Join-Path $WebViewSdk $dll
        if (!(Test-Path -LiteralPath $src)) {
            $subdir = if ($dll -eq 'WebView2Loader.dll') { 'runtimes\win-x64\native' } else { 'lib\net462' }
            $src = Join-Path $WebViewSdk "$subdir\$dll"
        }
        $sig = Get-AuthenticodeSignature -LiteralPath $src
        if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*') {
            throw "Invalid Microsoft SDK signature: $dll"
        }
        Copy-Item -LiteralPath $src -Destination $app -Force
    }
    Invoke-BuildTool "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" @(
        '/nologo','/target:winexe','/platform:x64','/codepage:65001','/optimize+',
        '/win32icon:frontend\public\favicon.ico','/win32manifest:desktop\desktop.manifest',
        "/out:$app\ZiLiHangJian.exe","/r:$app\Microsoft.Web.WebView2.Core.dll",
        "/r:$app\Microsoft.Web.WebView2.WinForms.dll",'/r:System.IO.Compression.dll',
        "/resource:$pack,Rain.Web",'.\desktop\Desktop.cs','.\desktop\WindowFrame.cs','.\desktop\WebAssets.cs'
    )
    $files = Get-ChildItem -LiteralPath $app -Recurse -File -Force
    $unexpected = $files | Where-Object {
        $relative = $_.FullName.Substring($app.Length + 1).Replace('\', '/')
        $_.Name -match '^\.env|\.db($|-)|\.sqlite|\.(log|pid|py|html?|js|css|map|tsx?|jsx|woff2|pack|pdb)$' -or
        $relative -match '^service/_internal/(frontend/|backend/(prompts|plugins)/)' -or
        ($_.Extension -eq '.pyc' -and $relative -notmatch '^service/_internal/backend/migrations/(env|versions/[a-f0-9]{12}_\w+)\.pyc$') -or
        ($_.DirectoryName -eq $app -and $_.Name -notin 'ZiLiHangJian.exe','WebView2Loader.dll',
            'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll')
    }
    if ($unexpected) { throw "Unexpected files: $unexpected" }
    # Remove only known files on uninstall.
    $remove = foreach ($item in $files) { 'Delete "$INSTDIR\' + $item.FullName.Substring($app.Length+1) + '"' }
    $remove += foreach ($item in (Get-ChildItem -LiteralPath $app -Recurse -Directory | Sort-Object FullName -Descending)) {
        'RMDir "$INSTDIR\' + $item.FullName.Substring($app.Length+1) + '"'
    }
    $remove | Set-Content "$stage\remove-files.nsh" -Encoding UTF8BOM
    Invoke-BuildTool $MakeNsis @('/V2','/INPUTCHARSET','UTF8',"$PSScriptRoot\installer.nsi")
    $hash = Get-FileHash 'release\windows\ZiLiHangJian-Setup-x64.exe'
    ($hash.Hash.ToLowerInvariant() + '  ZiLiHangJian-Setup-x64.exe') | Set-Content -LiteralPath "$($hash.Path).sha256" -Encoding ascii
    $hash
} finally { Pop-Location }
