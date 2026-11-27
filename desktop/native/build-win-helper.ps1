$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$srcFile = Join-Path $scriptDir "WinInputHelper.cs"
$outDir = Join-Path $scriptDir "bin"
$outExe = Join-Path $outDir "WinInputHelper.exe"

if (-not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

if ((Test-Path $outExe) -and ((Get-Item $outExe).LastWriteTimeUtc -ge (Get-Item $srcFile).LastWriteTimeUtc)) {
    Write-Host "[JustConnect] WinInputHelper.exe is already up-to-date."
    exit 0
}

$cscCandidates = @(
    "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
    "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)

$csc = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $csc) {
    Write-Error "Could not locate Windows .NET Framework csc.exe compiler."
    exit 1
}

Write-Host "[JustConnect] Compiling WinInputHelper.exe using $csc ..."
& $csc /nologo /optimize+ /platform:anycpu /target:exe /out:$outExe $srcFile

if ($LASTEXITCODE -ne 0) {
    Write-Error "Compilation failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}

Write-Host "[JustConnect] Built $outExe successfully!"
