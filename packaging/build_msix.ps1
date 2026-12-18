<#
.SYNOPSIS
  Erstellt ein signierbares Microsoft-Store-MSIX-Paket fuer AETHER unter Windows 10/11.
.PARAMETER ExePath
  Pfad zur gebauten AETHER-Hygiene-Engine.exe (Standard: dist_exe\AETHER-Hygiene-Engine.exe).
.PARAMETER OutDir
  Zielverzeichnis fuer das fertige MSIX-Paket und SHA256SUMS.txt (Standard: dist_exe).
.PARAMETER Version
  4-stellige MSIX-Paketversion (Standard: 1.1.0.0).
#>
[CmdletBinding()]
param(
  [string]$ExePath = "dist_exe\AETHER-Hygiene-Engine.exe",
  [string]$OutDir = "dist_exe",
  [string]$Version = "1.1.0.0"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

trap {
  Write-Host "================ MSIX BUILD DIAGNOSTIC ================"
  Write-Host "Message  : $($_.Exception.Message)"
  Write-Host "Script   : $($_.InvocationInfo.ScriptName)"
  Write-Host "Line     : $($_.InvocationInfo.ScriptLineNumber)"
  Write-Host "Code     : $($_.InvocationInfo.Line.Trim())"
  Write-Host "Position : $($_.InvocationInfo.PositionMessage)"
  Write-Host "Stack    : $($_.ScriptStackTrace)"
  Write-Host "======================================================="
  exit 1
}

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$ManifestPath = Join-Path $PSScriptRoot "msix\AppxManifest.xml"
$AssetsDir = Join-Path $PSScriptRoot "msix\Assets"
$StagingDir = Join-Path $PSScriptRoot "msix\staging"
$ResolvedExe = if ([System.IO.Path]::IsPathRooted($ExePath)) { $ExePath } else { Join-Path $RepoRoot $ExePath }
$ResolvedOutDir = if ([System.IO.Path]::IsPathRooted($OutDir)) { $OutDir } else { Join-Path $RepoRoot $OutDir }

if (-not (Test-Path -LiteralPath $ResolvedExe)) {
  throw "AETHER-Hygiene-Engine.exe nicht gefunden unter '$ResolvedExe'. Bitte zuerst build_aether_exe.py ausfuehren."
}
if (-not (Test-Path -LiteralPath $ManifestPath)) {
  throw "AppxManifest.xml fehlt unter '$ManifestPath'."
}

$RequiredAssets = @(
  "Square44x44Logo.png",
  "StoreLogo.png",
  "Square150x150Logo.png",
  "Wide310x150Logo.png",
  "Square310x310Logo.png",
  "SplashScreen.png"
)

$MissingAssets = @($RequiredAssets | Where-Object { -not (Test-Path -LiteralPath (Join-Path $AssetsDir $_)) })
if (@($MissingAssets).Count -gt 0) {
  Write-Host "[MSIX] Erzeuge $(@($MissingAssets).Count) fehlende Store-Visual-Assets via generate_store_assets.py..."
  $AssetScript = Join-Path $PSScriptRoot "generate_store_assets.py"
  & python $AssetScript --out-dir $AssetsDir
  if ($LASTEXITCODE -ne 0) {
    throw "Store-Asset-Generierung fehlgeschlagen (ExitCode: $LASTEXITCODE)."
  }
  $StillMissing = @($RequiredAssets | Where-Object { -not (Test-Path -LiteralPath (Join-Path $AssetsDir $_)) })
  if (@($StillMissing).Count -gt 0) {
    throw "Folgende Store-Assets fehlen weiterhin nach Generierung: $($StillMissing -join ', ')"
  }
}

if (Test-Path -LiteralPath $StagingDir) {
  Remove-Item -LiteralPath $StagingDir -Recurse -Force
}
New-Item -ItemType Directory -Path $StagingDir -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $StagingDir "Assets") -Force | Out-Null
New-Item -ItemType Directory -Path $ResolvedOutDir -Force | Out-Null

Copy-Item -LiteralPath $ResolvedExe -Destination (Join-Path $StagingDir "AETHER-Hygiene-Engine.exe") -Force
Copy-Item -LiteralPath $ManifestPath -Destination (Join-Path $StagingDir "AppxManifest.xml") -Force
foreach ($Asset in $RequiredAssets) {
  Copy-Item -LiteralPath (Join-Path $AssetsDir $Asset) -Destination (Join-Path $StagingDir "Assets\$Asset") -Force
}

$StagedManifest = Join-Path $StagingDir "AppxManifest.xml"
$ManifestXml = [xml](Get-Content -LiteralPath $StagedManifest -Raw)
$ManifestXml.Package.Identity.Version = $Version
$ManifestXml.Save($StagedManifest)

function Find-MakeAppx {
  $Cmd = Get-Command "makeappx.exe" -ErrorAction SilentlyContinue
  if ($null -ne $Cmd -and -not [string]::IsNullOrWhiteSpace($Cmd.Source)) {
    return $Cmd.Source
  }
  $KitRoots = @(
    "${env:ProgramFiles(x86)}\Windows Kits\10\bin",
    "${env:ProgramFiles}\Windows Kits\10\bin"
  )
  foreach ($Root in $KitRoots) {
    if (-not [string]::IsNullOrWhiteSpace($Root) -and (Test-Path -LiteralPath $Root)) {
      $Candidates = @(
        Get-ChildItem -Path $Root -Filter "makeappx.exe" -Recurse -ErrorAction SilentlyContinue |
          Where-Object { $_.FullName -match "\\x64\\" } |
          Sort-Object FullName -Descending
      )
      if (@($Candidates).Count -gt 0) {
        return $Candidates[0].FullName
      }
    }
  }
  return $null
}

$MakeAppx = Find-MakeAppx
if ([string]::IsNullOrWhiteSpace($MakeAppx)) {
  throw "Windows SDK MakeAppx.exe nicht gefunden. Bitte Windows 10/11 SDK installieren."
}

$MsixOutput = Join-Path $ResolvedOutDir "AETHER-Hygiene-Engine.msix"
if (Test-Path -LiteralPath $MsixOutput) {
  Remove-Item -LiteralPath $MsixOutput -Force
}

Write-Host "[MSIX] Erstelle MSIX-Paket mit $MakeAppx ..."
& $MakeAppx pack /d $StagingDir /p $MsixOutput /o
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $MsixOutput)) {
  throw "MakeAppx pack fehlgeschlagen (ExitCode: $LASTEXITCODE)."
}

# SHA256SUMS.txt fuer alle Artefakte in OutDir generieren
$ChecksumPath = Join-Path $ResolvedOutDir "SHA256SUMS.txt"
$HashLines = @()
$OutputFiles = @(
  Get-ChildItem -LiteralPath $ResolvedOutDir -File |
    Where-Object { $_.Name -ne "SHA256SUMS.txt" } |
    Sort-Object Name
)
foreach ($File in $OutputFiles) {
  $Hash = (Get-FileHash -LiteralPath $File.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  $HashLines += "$Hash  $($File.Name)"
}
if (@($HashLines).Count -gt 0) {
  $HashLines | Set-Content -LiteralPath $ChecksumPath -Encoding UTF8
}

Write-Host "[MSIX] Erfolgreich erstellt: $MsixOutput"
Write-Host "[MSIX] Checksummen geschrieben: $ChecksumPath"
