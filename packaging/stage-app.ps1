param(
  [Parameter(Mandatory)][string]$Repo,
  [Parameter(Mandatory)][string]$AppFolder
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Path $AppFolder -Force | Out-Null
Copy-Item -LiteralPath "$Repo\out", "$Repo\native-bin" -Destination $AppFolder -Recurse
Copy-Item -LiteralPath "$Repo\package.json", "$Repo\pnpm-lock.yaml" -Destination $AppFolder
Push-Location -LiteralPath $AppFolder
try {
  # Hoist dependencies into a self-contained tree for both Windows packages.
  & npx.cmd --yes pnpm@12.21.0 install --ignore-workspace --prod --frozen-lockfile --ignore-scripts --node-linker=hoisted --prefer-offline
  if ($LASTEXITCODE -ne 0) {
    throw 'Falha ao incluir dependências de produção.'
  }
  & node -e "for (const name of Object.keys(require('./package.json').dependencies)) require.resolve(name)"
  if ($LASTEXITCODE -ne 0) {
    throw 'Dependência de produção ausente.'
  }
} finally {
  Pop-Location
}
