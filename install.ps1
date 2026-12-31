# Instalador del Agente de WhatsApp para Windows.
#
# Uso local (PowerShell 5+):
#   .\install.ps1 [opciones de install]
# Uso remoto (una vez publicado el repo):
#   irm https://raw.githubusercontent.com/TU_USUARIO/agente-whatsapp/main/install.ps1 | iex
#
# Si el repositorio no está en TU_USUARIO/agente-whatsapp, exporta AGENTE_REPO
# o edita $RepoUrl antes de publicar:
#   $env:AGENTE_REPO = 'https://github.com/mi-usuario/mi-repo.git'; .\install.ps1

param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$InstallArgs
)

$ErrorActionPreference = 'Stop'

$RepoUrl = if ($env:AGENTE_REPO) { $env:AGENTE_REPO } else { 'https://github.com/TU_USUARIO/agente-whatsapp.git' }
$Destino = if ($env:AGENTE_DIR) { $env:AGENTE_DIR } else { Join-Path $env:LOCALAPPDATA 'agente-whatsapp' }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error 'Node.js 18+ es necesario. Instálalo desde https://nodejs.org'
  exit 1
}

$NodeMajor = [int](node -p 'process.versions.node.split(".")[0]')
if ($NodeMajor -lt 18) {
  Write-Error "Se requiere Node.js 18 o superior (tienes $(node -v))."
  exit 1
}

$Proyecto = $null
$RaizScript = $null
if ($PSScriptRoot) {
  $RaizScript = Split-Path -Parent $MyInvocation.MyCommand.Path
  if ((Test-Path (Join-Path $RaizScript 'cli.js')) -and (Test-Path (Join-Path $RaizScript 'package.json'))) {
    $Proyecto = $RaizScript
  }
}

if (-not $Proyecto) {
  Write-Host "Descargando Agente de WhatsApp en $Destino ..."
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Destino) | Out-Null

  if ((Test-Path (Join-Path $Destino 'cli.js')) -and (Test-Path (Join-Path $Destino '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) {
    Push-Location $Destino
    git pull --ff-only *> $null
    $PullOk = ($LASTEXITCODE -eq 0)
    Pop-Location
    if ($PullOk) {
      $Proyecto = $Destino
    } else {
      Remove-Item -Recurse -Force $Destino
    }
  }

  if (-not $Proyecto) {
    if (Test-Path $Destino) { Remove-Item -Recurse -Force $Destino }
    if (Get-Command git -ErrorAction SilentlyContinue) {
      git clone --depth 1 $RepoUrl $Destino
      if ($LASTEXITCODE -ne 0) {
        Write-Error "No se pudo clonar $RepoUrl"
        exit 1
      }
    } else {
      $Tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("agente-whatsapp-" + [guid]::NewGuid().ToString('N'))
      $Zip = "$Tmp.zip"
      $ZipUrl = ($RepoUrl -replace '\.git$', '') + '/archive/refs/heads/main.zip'
      Write-Host "Descargando $ZipUrl ..."
      Invoke-WebRequest -Uri $ZipUrl -OutFile $Zip -UseBasicParsing
      Expand-Archive -Path $Zip -DestinationPath $Tmp -Force
      $Extraido = Get-ChildItem -Path $Tmp -Directory | Select-Object -First 1
      if (-not $Extraido) {
        Write-Error 'No se pudo extraer el archivo descargado.'
        exit 1
      }
      Move-Item -Path $Extraido.FullName -Destination $Destino
      Remove-Item -Recurse -Force $Tmp, $Zip -ErrorAction SilentlyContinue
    }
    $Proyecto = $Destino
  }
}

Set-Location $Proyecto
& node cli.js install @InstallArgs
exit $LASTEXITCODE
