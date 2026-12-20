#requires -Version 5.1
<#
  Verify a downloaded EXE or ZIP against the signed SHA256SUMS.txt.
  Get this script from the official source repository, independently of the
  download being checked. It does not install certificates or run the file.
#>
[CmdletBinding(DefaultParameterSetName='File')]
param(
  [Parameter(Mandatory, Position=0, ParameterSetName='File')][string]$Path,
  [Parameter(ParameterSetName='File')][string]$ManifestPath,
  [Parameter(Mandatory, ParameterSetName='Pin')][switch]$ShowSigner
)
$ErrorActionPreference = 'Stop'
# SHA-256 of the complete DER certificate, not the display name or store ID.
$pin = '280A1DFC8DB542017481FBA758FF806038B8192058BA8EF7D2BD56F1C19FC871'
if ($ShowSigner) { return $pin }

if ($PSVersionTable.PSVersion.Major -lt 6) { Add-Type -AssemblyName System.Security }
else { Add-Type -AssemblyName System.Security.Cryptography.Pkcs }
$file = Get-Item -LiteralPath $Path
if ($file -isnot [System.IO.FileInfo]) { throw 'Expected one release file.' }
if (!$ManifestPath) { $ManifestPath = Join-Path $file.DirectoryName 'SHA256SUMS.txt' }
$manifest = (Get-Item -LiteralPath $ManifestPath).FullName
$bytes = [IO.File]::ReadAllBytes($manifest)
$sig = [IO.File]::ReadAllBytes("$manifest.p7s")
$content = [Security.Cryptography.Pkcs.ContentInfo]::new($bytes)
$cms = [Security.Cryptography.Pkcs.SignedCms]::new($content, $true)
$cms.Decode($sig)
if ($cms.SignerInfos.Count -ne 1 -or !$cms.Detached) { throw 'Expected a single detached signature.' }
$info = $cms.SignerInfos[0]
if (!$info.Certificate -or $info.DigestAlgorithm.Value -ne '2.16.840.1.101.3.4.2.1') {
  throw 'Missing signing certificate or unexpected digest.'
}
$sha = [Security.Cryptography.SHA256]::Create()
try {
  $fingerprint = [BitConverter]::ToString($sha.ComputeHash($info.Certificate.RawData)).Replace('-', '')
} finally { $sha.Dispose() }
if ($fingerprint -cne $pin) { throw 'Not signed with the pinned PBIX Local certificate.' }
# The trust anchor for this detached signature is the exact certificate
# above. It does not confer trust on this publisher anywhere in Windows.
$cms.CheckSignature($true)
$lines = [Text.Encoding]::ASCII.GetString($bytes).TrimEnd([char]10).Split([char]10)
if ($lines.Count -ne 2) { throw 'Expected two signed release checksums.' }
$entry = @($lines | Where-Object { $_.Length -gt 66 -and $_.Substring(66) -ceq $file.Name })
if ($entry.Count -ne 1 -or $entry[0] -cnotmatch '^[a-f0-9]{64}  PBIX-Local-[0-9]+\.[0-9]+\.[0-9]+-(portable\.exe|Offline\.zip)$') {
  throw 'File name is missing or ambiguous in the signed release checksums.'
}
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $file.FullName).Hash
if ($hash -ne $entry[0].Substring(0,64)) { throw 'File SHA-256 differs from the signed checksum.' }
[pscustomobject]@{
  File = $file.Name
  ProjectSignature = 'Verified'
  CertificateSHA256 = $fingerprint
  SHA256 = $hash
}
