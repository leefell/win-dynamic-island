param()
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..").Path
$version = (Get-Content -LiteralPath "$repo\package.json" -Raw | ConvertFrom-Json).version
$release = Join-Path $repo ('dist\portable-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$stage = Join-Path $release "Island-$version-win-x64"
$appFolder = Join-Path $stage 'resources\app'

Push-Location -LiteralPath $repo
try {
  & npx.cmd --yes pnpm@12.21.0 check
  if ($LASTEXITCODE -ne 0) {
    throw 'As verificações falharam; pacote não gerado.'
  }
  & "$PSScriptRoot\build-native.ps1"
  New-Item -ItemType Directory -Path $stage -Force | Out-Null
  Copy-Item -Path "$repo\node_modules\electron\dist\*" -Destination $stage -Recurse
  Rename-Item -LiteralPath "$stage\electron.exe" -NewName 'Island.exe'
  if (Test-Path -LiteralPath "$stage\electron_wer.dll") {
    Rename-Item -LiteralPath "$stage\electron_wer.dll" -NewName 'Island_wer.dll'
  }
  # Remove only Electron's sample app copied into this new output directory.
  Remove-Item -LiteralPath "$stage\resources\default_app.asar" -ErrorAction SilentlyContinue
  & "$PSScriptRoot\stage-app.ps1" -Repo $repo -AppFolder $appFolder
  @'
ISLAND - PREVIEW PARA WINDOWS X64

1. Extraia TODO o ZIP em uma pasta local, como %LOCALAPPDATA%\Island.
2. Abra Island.exe. Mantenha as outras pastas e arquivos junto do executável.
3. Clique na ilha no topo da tela para abrir o painel.
4. Para encerrar, use Encerrar Island no menu da bandeja do Windows.

Não precisa instalar Node.js, pnpm ou .NET. Não execute dentro do ZIP.
Os dados são salvos no perfil do usuário do Windows, fora desta pasta.
Esta é uma versão de testes, sem instalador nem atualização automática.
O executável não tem assinatura digital própria; o Windows pode avisar.

Disponível: tarefas, notas, foco/Pomodoro, atalhos e busca rápida.
Integrações dependem do Windows e dos aplicativos/permissões disponíveis.
Leitura de notificações não está disponível nesta distribuição sem identidade MSIX.
A agenda está pausada nesta versão. Não há sincronização Google/Microsoft ativa.
Spotify precisa de uma sessão de mídia ativa. Nem toda integração foi homologada.

Código-fonte e atualizações: https://github.com/leefell/win-dynamic-island
'@ | Set-Content -LiteralPath "$stage\LEIA-ME.txt" -Encoding UTF8
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = Join-Path $release "Island-$version-win-x64.zip"
  [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)
  $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
  "$hash  $([IO.Path]::GetFileName($zip))" | Set-Content -LiteralPath "$zip.sha256" -Encoding ASCII
  Write-Output "ZIP: $zip"
  Write-Output "SHA256: $hash"
} finally {
  Pop-Location
}
