param([switch]$Restart)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Instale Node.js 24 para executar o preview nativo.'
}
$nodeVersion = & node --version
$major = $nodeVersion.TrimStart('v').Split('.')[0]
if ($major -ne '24') {
  throw 'Este projeto requer Node.js 24.'
}

if (-not (Test-Path -LiteralPath 'node_modules/.bin/electron-vite.cmd')) {
  & npx --yes pnpm@12.21.0 install --frozen-lockfile
  if ($LASTEXITCODE -ne 0) {
    throw 'Falha ao preparar as dependências do projeto.'
  }
}
$electron = & node -p "require('electron')"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $electron)) {
  throw 'O runtime Electron não está disponível. Execute node node_modules/electron/install.js e tente novamente.'
}
$running = @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object {
  $_.ExecutablePath -eq $electron -and $_.CommandLine -notmatch '--type='
})
if ($running.Count -gt 0) {
  if (-not $Restart) {
    Write-Host 'O preview da Island já está aberto. Para atualizar: .\start.ps1 -Restart'
    exit 0
  }
  # Request the normal app.quit flow, which flushes notes and storage.
  Start-Process -FilePath $electron -ArgumentList '.', '--island-quit' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -Wait
  $deadline = (Get-Date).AddSeconds(20)
  do {
    $alive = @($running | Where-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue })
    if ($alive.Count -eq 0) {
      break
    }
    Start-Sleep -Milliseconds 200
  } while ((Get-Date) -lt $deadline)
  if ($alive.Count -gt 0) {
    throw 'A Island não confirmou o encerramento. Salve as notas e use Encerrar Island no menu da bandeja. Nenhum processo foi forçado a fechar.'
  }
}

Write-Host 'Compilando o preview nativo...'
& "$PSScriptRoot/node_modules/.bin/electron-vite.cmd" build
if ($LASTEXITCODE -ne 0) {
  throw 'O build falhou. O preview não foi iniciado.'
}

New-Item -ItemType Directory -Path "$PSScriptRoot/artifacts" -Force | Out-Null
Start-Process -FilePath $electron -ArgumentList '.' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden `
  -RedirectStandardOutput "$PSScriptRoot/artifacts/preview-native.log" `
  -RedirectStandardError "$PSScriptRoot/artifacts/preview-native-error.log"
Write-Host 'Preview iniciado. Para encerrar, use Encerrar Island no menu da bandeja.'
