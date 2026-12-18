# Use the upstream installer for registry detection, Authenticode validation
# and UAC handling. Keep this file ASCII for Windows PowerShell 5.1.
#Requires -Version 5.1
param([switch]$VerifyOnly)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$revision = 'aa6659cf86bb3e0e16625baa1d5785bbad0e38f5'
$expected = '79d03afb86802e0cb071d4cd42dddbc8f3cb61e26c529da89fb171ee0b40cd5a'
$url = "https://raw.githubusercontent.com/citrolabs/ego-lite/$revision/skills/ego-browser/scripts/install.ps1"
$work = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $work
try {
    $installer = Join-Path $work 'install.ps1'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $installer -TimeoutSec 60
    if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash -ne $expected) {
        throw 'Official ego script hash mismatch. Installation stopped.'
    }
    if ($VerifyOnly) {
        Write-Output 'Verified installer script only. No installation performed.'
        return
    }
    & $installer
    if ($LASTEXITCODE -ne 0) {
        [Console]::Error.WriteLine("ego installer failed: $LASTEXITCODE")
        exit $LASTEXITCODE
    }
    Write-Output 'Check onboarding and ego-browser before reporting readiness.'
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force
}
