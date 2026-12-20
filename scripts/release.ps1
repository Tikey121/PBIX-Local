#requires -Version 7.2
[CmdletBinding()]
param(
  [string]$Python = 'python',
  [switch]$RequireSigned,
  [switch]$ProjectSigned,
  [switch]$Publish,
  [string]$Notes
)
$ErrorActionPreference = 'Stop'
function Invoke-ReleaseStep([string]$Program, [string[]]$Arguments) {
  & $Program @Arguments
  if ($LASTEXITCODE -ne 0) { throw "Release step failed ($LASTEXITCODE): $Program" }
}
Push-Location (Join-Path $PSScriptRoot '..')
$previousMode = $env:PBIX_OFFLINE_ONLY
$previousSign = $env:PBIX_REQUIRE_SIGNED
$previousOutput = $env:PBIX_BUILD_OUTPUT
$previousSelector = $env:PBIX_SIGN_CERT_SHA1
$previousTool = $env:SIGNTOOL_PATH
try {
  $version = (Get-Content -Raw app/package.json | ConvertFrom-Json).version
  if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Unexpected version' }
  $tag = "v$version-offline"
  $commit = git rev-parse HEAD
  if ($LASTEXITCODE) { throw 'Cannot resolve Git revision' }
  $dirty = [bool](git status --porcelain)
  if ($Publish) {
    if ($dirty) { throw 'Commit the release sources before publishing' }
    if (!$Notes -or !(Test-Path -LiteralPath $Notes -PathType Leaf)) { throw 'Supply a Markdown file with -Notes' }
    $Notes = (Resolve-Path -LiteralPath $Notes).Path
    $repo = 'Tikey121/PBIX-Local'
    $remote = gh api "repos/$repo/branches/main" --jq '.commit.sha'
    if ($LASTEXITCODE -or $remote -ne $commit) { throw 'Publish only the current GitHub main commit' }
  }
  $samples = if ($env:PBIX_SAMPLES) { (Resolve-Path $env:PBIX_SAMPLES).Path } else { (Resolve-Path samples).Path }
  foreach ($sample in 'supply-chain.pbix','store-sales.pbix','adventure-works.pbix') {
    if (!(Test-Path -LiteralPath (Join-Path $samples $sample))) { throw "Missing sample $sample" }
  }
  $env:PBIX_SAMPLES = $samples
  $env:PBIX_BUILD_OUTPUT = "release-$version"
  $out = Join-Path 'app' $env:PBIX_BUILD_OUTPUT
  $exe = Join-Path $out "PBIX-Local-$version-portable.exe"
  $zip = Join-Path $out "PBIX-Local-$version-Offline.zip"
  $inner = Join-Path $out 'win-unpacked/PBIX Local.exe'
  $sums = Join-Path $out 'SHA256SUMS.txt'
  $projectChecks = @()
  if ($ProjectSigned) {
    if ($RequireSigned -or $previousSign -eq '1') { throw 'Project signing cannot replace mandatory Windows publisher trust.' }
    . "$PSScriptRoot/project-signing.ps1"
    $certificate = Get-ProjectSigningCertificate
    $env:SIGNTOOL_PATH = Get-ProjectSignTool
    $env:PBIX_SIGN_CERT_SHA1 = $certificate.Thumbprint
    Invoke-ReleaseStep $Python @('-c', 'import lief')
  } else {
    if ($previousSelector) { throw 'Use -ProjectSigned to select a project certificate.' }
    if (Test-Path -LiteralPath "$sums.p7s") { throw 'Choose a new version to avoid overwriting an existing project signature.' }
    if ($RequireSigned -or $Publish) { $env:PBIX_REQUIRE_SIGNED = '1' }
  }
  Invoke-ReleaseStep npm.cmd @('test')
  Invoke-ReleaseStep npm.cmd @('--prefix','app','run','lint')
  Invoke-ReleaseStep npm.cmd @('run','dist:win')
  $signature = (Get-AuthenticodeSignature -LiteralPath $exe).Status.ToString()
  if ($ProjectSigned) {
    $binaries = @($exe,$inner)
    $helper = Join-Path $out 'win-unpacked/resources/elevate.exe'
    if (Test-Path -LiteralPath $helper -PathType Leaf) { $binaries += $helper }
    foreach ($binary in $binaries) {
      $check = Test-ProjectExecutable -Python $Python -File $binary
      $projectChecks += $check
      Write-Output "Project signature and timestamp verified for $($check.file), Windows status $($check.windowsStatus)"
    }
  } elseif ($env:PBIX_REQUIRE_SIGNED -eq '1') {
    if ($signature -ne 'Valid' -or (Get-AuthenticodeSignature -LiteralPath $inner).Status -ne 'Valid') {
      throw 'Expected Windows-trusted signatures on the portable and inner EXEs.'
    }
  }
  $verified = (Get-FileHash -LiteralPath $exe).Hash
  Invoke-ReleaseStep npm.cmd @('--prefix','app','run','test:e2e')
  foreach ($mode in '0','1') {
    $env:PBIX_OFFLINE_ONLY = $mode
    Invoke-ReleaseStep npm.cmd @('--prefix','app','run','test:portable')
  }
  Invoke-ReleaseStep $Python @('app/scripts/package_delivery.py')
  if ($verified -ne (Get-FileHash -LiteralPath $exe).Hash) { throw 'Executable changed after tests' }
  $manifest = Join-Path $out 'build.json'
  $artifacts = @($exe,$zip,$sums)
  if ($ProjectSigned) {
    for ($i = 0; $i -lt $binaries.Count; $i++) {
      if ((Get-FileHash -LiteralPath $binaries[$i]).Hash -ne $projectChecks[$i].sha256) {
        throw "Executable changed after signature verification: $($binaries[$i])"
      }
    }
    New-ProjectChecksumSignature -ManifestPath $sums -Certificate $certificate
    foreach ($artifact in $exe,$zip) {
      & "$PSScriptRoot/verify-release.ps1" -Path $artifact -ManifestPath $sums
    }
    $artifacts += "$sums.p7s"
  }
  [ordered]@{version=$version; revision=$commit; dirty=$dirty; node=(node -v); signature=$signature;
    projectSignatures=$projectChecks;
    exe=$verified; zip=(Get-FileHash -LiteralPath $zip).Hash} | ConvertTo-Json | Set-Content $manifest -Encoding utf8
  if ($Publish) {
    if ((git rev-parse HEAD) -ne $commit -or (git status --porcelain)) { throw 'Sources changed during build' }
    $artifacts += $manifest
    Invoke-ReleaseStep gh (@('release','create',$tag,'--repo',$repo,'--draft','--target',$commit,'--title',"PBIX Local $version-offline",'--notes-file',$Notes) + $artifacts)
    $assets = gh release view $tag --repo $repo --json assets | ConvertFrom-Json
    if ($LASTEXITCODE) { throw 'Could not read draft' }
    foreach ($asset in $artifacts) {
      $name = Split-Path $asset -Leaf
      $published = $assets.assets | Where-Object name -eq $name
      if ($published.digest -ne ('sha256:' + (Get-FileHash $asset).Hash)) { throw "SHA-256 mismatch $name" }
    }
    Invoke-ReleaseStep gh @('release','edit',$tag,'--repo',$repo,'--draft=false','--latest')
  }
} finally {
  $env:PBIX_OFFLINE_ONLY = $previousMode
  $env:PBIX_REQUIRE_SIGNED = $previousSign
  $env:PBIX_BUILD_OUTPUT = $previousOutput
  $env:PBIX_SIGN_CERT_SHA1 = $previousSelector
  $env:SIGNTOOL_PATH = $previousTool
  Pop-Location
}
