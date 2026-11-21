param([string]$SdkBin = "$PSScriptRoot\..\.tools\sdk\bin\10.0.28000.0\x64")
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..").Path
$build = Join-Path $repo ('dist\windows-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$stage = Join-Path $build 'stage'
$appFolder = Join-Path $stage 'resources\app'
New-Item -ItemType Directory -Force $stage | Out-Null
Copy-Item -Path "$repo\node_modules\electron\dist\*" -Destination $stage -Recurse
New-Item -ItemType Directory -Force $appFolder | Out-Null
Copy-Item -LiteralPath "$repo\out" -Destination $appFolder -Recurse
Copy-Item -LiteralPath "$repo\native-bin" -Destination $appFolder -Recurse
Copy-Item -LiteralPath "$repo\package.json" -Destination $appFolder
New-Item -ItemType Directory -Force "$appFolder\node_modules\zod" | Out-Null
Copy-Item -Path "$repo\node_modules\zod\*" -Destination "$appFolder\node_modules\zod" -Recurse
Copy-Item -LiteralPath "$PSScriptRoot\AppxManifest.xml" -Destination $stage
New-Item -ItemType Directory -Force "$stage\Assets" | Out-Null
Add-Type -AssemblyName System.Drawing
foreach ($size in @(44,150,50)) {
 $bitmap = New-Object Drawing.Bitmap($size,$size)
 $graphics = [Drawing.Graphics]::FromImage($bitmap)
 $graphics.Clear([Drawing.Color]::FromArgb(10,10,10))
 $brush = New-Object Drawing.SolidBrush([Drawing.Color]::FromArgb(184,164,255))
 $graphics.FillEllipse($brush, $size * 0.2, $size * 0.2, $size * 0.6, $size * 0.6)
 $bitmap.Save("$stage\Assets\Icon$size.png",[Drawing.Imaging.ImageFormat]::Png)
 $brush.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}
$package = Join-Path $build 'Island.msix'
& "$SdkBin\makeappx.exe" pack /d $stage /p $package /o
if ($LASTEXITCODE -ne 0) { throw 'MSIX build failed' }
$cert = New-SelfSignedCertificate -Type Custom -Subject 'CN=Island Local Development' -KeyUsage DigitalSignature -FriendlyName 'Island local package signing' -CertStoreLocation 'Cert:\CurrentUser\My' -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3','2.5.29.19={text}') -NotAfter (Get-Date).AddYears(1)
try {
 Export-Certificate -Cert $cert -FilePath "$build\Island.cer" | Out-Null
 & "$SdkBin\signtool.exe" sign /fd SHA256 /sha1 $cert.Thumbprint $package
 if ($LASTEXITCODE -ne 0) { throw 'MSIX signing failed' }
} finally { Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey }
Write-Output "Package: $package"
Write-Output "Certificate: $build\Island.cer"
