#Requires -Version 5.1
param([switch]$Open, [switch]$Check)
$ErrorActionPreference = 'Stop'
if ($Open -eq $Check -or $args.Count) { throw 'Specify -Open or -Check' }
# Use the active installation, including non-default installation directories.
$paths = @(Get-Process -Name 'ego' -ErrorAction SilentlyContinue |
    Where-Object { $_.Path } |
    Select-Object -ExpandProperty Path -Unique)
if ($paths.Count -ne 1) { throw 'EGO_WINDOW_NOT_IDENTIFIED' }
$exe = $paths[0]
$sig = Get-AuthenticodeSignature -LiteralPath $exe
if ($sig.Status -ne 'Valid' -or
    $sig.SignerCertificate.Subject -notmatch '(?:^|,\s*)O="?CITRO LABS PTE\. LIMITED"?(?:,|$)') {
    throw 'EGO_SIGNER_UNVERIFIED'
}
if ($Check) {
    Write-Output 'Verified ego application. No window requested.'
    return
}
Start-Process -FilePath $exe -ArgumentList @('--new-window', 'https://crm.wpglb.com/') -WindowStyle Normal
Write-Output 'CRM_WINDOW_REQUESTED'
