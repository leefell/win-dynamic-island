param()
$ErrorActionPreference = 'Stop'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_NOLOGO = '1'
$localSdk = Join-Path $env:LOCALAPPDATA 'IslandBuild\dotnet\dotnet.exe'
$dotnet = if (Test-Path $localSdk) { $localSdk } else { (Get-Command dotnet -ErrorAction Stop).Source }
& $dotnet publish "$PSScriptRoot\..\native\IslandBridge" -c Release -r win-x64 --self-contained true -o "$PSScriptRoot\..\native-bin"
if ($LASTEXITCODE -ne 0) {
  throw 'Native build failed'
}
