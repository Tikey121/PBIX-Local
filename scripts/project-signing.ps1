#requires -Version 7.2
using namespace System.Security.Cryptography
using namespace System.Security.Cryptography.Pkcs
using namespace System.Security.Cryptography.X509Certificates

function Get-ProjectSigningCertificate {
  $pin = & "$PSScriptRoot/verify-release.ps1" -ShowSigner
  $matchesByPin = @(Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Where-Object {
    $_.GetCertHashString([HashAlgorithmName]::SHA256) -ceq $pin
  })
  if ($matchesByPin.Count -ne 1) { throw 'The pinned project certificate is missing in CurrentUser\My.' }
  $cert = $matchesByPin[0]
  if (!$cert.HasPrivateKey -or $cert.NotBefore -gt (Get-Date) -or $cert.NotAfter -le (Get-Date)) {
    throw 'The project signing certificate is not usable.'
  }
  $rsa = [RSACertificateExtensions]::GetRSAPrivateKey($cert)
  try {
    if ($rsa -isnot [RSACng] -or $rsa.Key.ExportPolicy -ne [CngExportPolicies]::None) {
      throw 'Expected the non-exportable Windows project key.'
    }
  } finally { if ($rsa) { $rsa.Dispose() } }
  return $cert
}

function Get-ProjectSignTool {
  $candidate = if ($env:SIGNTOOL_PATH) { $env:SIGNTOOL_PATH } else {
    Join-Path $PSScriptRoot '../app/node_modules/@electron/windows-sign/vendor/signtool.exe'
  }
  $path = (Resolve-Path -LiteralPath $candidate).Path
  $signature = Get-AuthenticodeSignature -LiteralPath $path
  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.GetNameInfo([X509NameType]::SimpleName, $false) -ne 'Microsoft Corporation') {
    throw 'Expected a valid Microsoft signature on SignTool.'
  }
  return $path
}

function Test-ProjectExecutable {
  param([string]$Python, [string]$File)
  $pin = & "$PSScriptRoot/verify-release.ps1" -ShowSigner
  $raw = & $Python (Join-Path $PSScriptRoot '../app/scripts/verify-authenticode.py') (Resolve-Path -LiteralPath $File).Path
  if ($LASTEXITCODE -or !$raw) { throw "PE verification failed for $File" }
  $cms = [SignedCms]::new()
  $cms.Decode([Convert]::FromBase64String($raw))
  if ($cms.SignerInfos.Count -ne 1 -or $cms.ContentInfo.ContentType.Value -ne '1.3.6.1.4.1.311.2.1.4') {
    throw "Unexpected Authenticode payload in $File"
  }
  $signer = $cms.SignerInfos[0]
  $cert = $signer.Certificate
  if (!$cert -or $cert.GetCertHashString([HashAlgorithmName]::SHA256) -cne $pin) { throw "Unexpected signer for $File" }
  $cms.CheckSignature($true)

  # Validate the RFC 3161 token against this exact signature, then check the
  # timestamp authority with Windows' normal trust and revocation policy.
  $stamps = @($signer.UnsignedAttributes | Where-Object { $_.Oid.Value -eq '1.3.6.1.4.1.311.3.3.1' })
  if ($stamps.Count -ne 1 -or $stamps[0].Values.Count -ne 1) { throw "Expected one timestamp on $File" }
  $value = [ReadOnlyMemory[byte]]::new($stamps[0].Values[0].RawData)
  $token = $tsa = $null
  $read = 0
  if (![Rfc3161TimestampToken]::TryDecode($value, [ref]$token, [ref]$read) -or $read -ne $value.Length -or
      $token.TokenInfo.HashAlgorithmId.Value -ne '2.16.840.1.101.3.4.2.1' -or
      !$token.VerifySignatureForSignerInfo($signer, [ref]$tsa, $null)) {
    throw "Invalid RFC 3161 timestamp on $File"
  }
  $at = $token.TokenInfo.Timestamp.UtcDateTime
  if ($at -lt $cert.NotBefore.ToUniversalTime() -or $at -gt $cert.NotAfter.ToUniversalTime()) {
    throw "Signing certificate was outside its validity period for $File"
  }
  $chain = [X509Chain]::new()
  try {
    [void]$chain.ChainPolicy.ApplicationPolicy.Add([Oid]::new('1.3.6.1.5.5.7.3.8'))
    $chain.ChainPolicy.ExtraStore.AddRange($token.AsSignedCms().Certificates)
    $chain.ChainPolicy.VerificationTime = $at
    $chain.ChainPolicy.UrlRetrievalTimeout = [TimeSpan]::FromSeconds(20)
    if (!$chain.Build($tsa)) { throw "Timestamp authority verification failed for $File ($($chain.ChainStatus.Status -join ', '))" }
  } finally { $chain.Dispose() }
  [pscustomobject]@{
    file = Split-Path -Leaf $File
    sha256 = (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash
    publisher = $cert.Subject
    certificateSHA256 = $pin
    timestampUTC = $at.ToString('o')
    timestampAuthority = $tsa.Subject
    windowsStatus = (Get-AuthenticodeSignature -LiteralPath $File).Status.ToString()
  }
}

function New-ProjectChecksumSignature {
  param([string]$ManifestPath, [X509Certificate2]$Certificate)
  $path = (Resolve-Path -LiteralPath $ManifestPath).Path
  $content = [ContentInfo]::new([IO.File]::ReadAllBytes($path))
  $cms = [SignedCms]::new($content, $true)
  $signer = [CmsSigner]::new($Certificate)
  $signer.IncludeOption = [X509IncludeOption]::EndCertOnly
  $signer.DigestAlgorithm = [Oid]::new('2.16.840.1.101.3.4.2.1')
  $cms.ComputeSignature($signer, $true)
  [IO.File]::WriteAllBytes("$path.p7s", $cms.Encode())
}
