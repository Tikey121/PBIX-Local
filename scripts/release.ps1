#requires -Version 7.2
[CmdletBinding()]
param(
  [string]$Python = 'python',
  [switch]$RequireSigned,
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
  if ($RequireSigned) { $env:PBIX_REQUIRE_SIGNED = '1' }
  Invoke-ReleaseStep npm.cmd @('test')
  Invoke-ReleaseStep npm.cmd @('--prefix','app','run','lint')
  Invoke-ReleaseStep npm.cmd @('run','dist:win')
  $signature = (Get-AuthenticodeSignature -LiteralPath $exe).Status.ToString()
  if ($env:PBIX_REQUIRE_SIGNED -eq '1' -and $signature -ne 'Valid') { throw 'Expected a valid Windows signature' }
  Invoke-ReleaseStep npm.cmd @('--prefix','app','run','test:e2e')
  foreach ($mode in '0','1') {
    $env:PBIX_OFFLINE_ONLY = $mode
    Invoke-ReleaseStep npm.cmd @('--prefix','app','run','test:portable')
  }
  $verified = (Get-FileHash -LiteralPath $exe).Hash
  Invoke-ReleaseStep $Python @('app/scripts/package_delivery.py')
  if ($verified -ne (Get-FileHash -LiteralPath $exe).Hash) { throw 'Executable changed after tests' }
  $manifest = Join-Path $out 'build.json'
  $sums = Join-Path $out 'SHA256SUMS.txt'
  [ordered]@{version=$version; revision=$commit; dirty=$dirty; node=(node -v); signature=$signature;
    exe=$verified; zip=(Get-FileHash -LiteralPath $zip).Hash} | ConvertTo-Json | Set-Content $manifest -Encoding utf8
  if ($Publish) {
    if ((git rev-parse HEAD) -ne $commit -or (git status --porcelain)) { throw 'Sources changed during build' }
    Invoke-ReleaseStep gh @('release','create',$tag,'--repo',$repo,'--draft','--target',$commit,'--title',"PBIX Local $version-offline",'--notes-file',$Notes,$exe,$zip,$manifest,$sums)
    $assets = gh release view $tag --repo $repo --json assets | ConvertFrom-Json
    if ($LASTEXITCODE) { throw 'Could not read draft' }
    foreach ($asset in @($exe,$zip,$manifest,$sums)) {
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
  Pop-Location
}
