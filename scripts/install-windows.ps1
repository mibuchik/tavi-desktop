$ErrorActionPreference = "Stop"

$Repo = "mibuchik/tavi-desktop"
$Release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "tavi-desktop-installer" }
$Tag = $Release.tag_name
$Ver = $Tag.TrimStart("v")
if ($Tag -notmatch '^v[0-9]+\.[0-9]+\.[0-9]+([-+][A-Za-z0-9._+-]+)?$') {
    throw "Invalid release tag: $Tag"
}
$Base = "https://github.com/$Repo/releases/download/$Tag"

$TmpDir = Join-Path $env:TEMP "tavi-desktop-install-$PID"
New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null

try {
    $SumsPath = Join-Path $TmpDir "SHA256SUMS.txt"
    Invoke-WebRequest -Uri "$Base/SHA256SUMS.txt" -OutFile $SumsPath -UseBasicParsing
    $Sums = Get-Content -LiteralPath $SumsPath
    $Expected = $null
    foreach ($Brand in @("Tavi", "XaLL")) {
        $Asset = "$Brand-Desktop-Setup-$Ver-win-x64.exe"
        foreach ($Line in $Sums) {
            if ($Line -cmatch "^([a-fA-F0-9]{64})\s+\*?$([regex]::Escape($Asset))$") {
                $Expected = $Matches[1].ToLowerInvariant()
                break
            }
        }
        if ($Expected) { break }
    }
    if (-not $Expected) { throw "No valid Windows installer checksum for $Tag." }
    Write-Host "[tavi-desktop] Downloading $Asset ($Tag)..."
    $ExePath = Join-Path $TmpDir $Asset
    Invoke-WebRequest -Uri "$Base/$Asset" -OutFile $ExePath -UseBasicParsing
    $Actual = (Get-FileHash -Path $ExePath -Algorithm SHA256).Hash.ToLower()
    if (-not $Expected -or $Expected -ne $Actual) {
        throw "SHA-256 verification failed! expected=$Expected actual=$Actual"
    }

    Write-Host "[tavi-desktop] SHA-256 verified ($($Actual.Substring(0, 12))...). Launching installer..."
    Start-Process -FilePath $ExePath -Wait
} finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $TmpDir
}
