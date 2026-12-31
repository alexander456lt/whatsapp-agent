# WhatsApp Agent installer for Windows.
#
# Local usage (PowerShell 5+):
#   .\install.ps1 [install options]
#
# Remote usage (after publishing the repository):
#   irm https://raw.githubusercontent.com/YOUR_GITHUB_USER/whatsapp-agent/main/install.ps1 | iex
#
# If your repository is not at YOUR_GITHUB_USER/whatsapp-agent, export
# WA_AGENT_REPO or edit $RepoUrl before publishing:
#   $env:WA_AGENT_REPO = 'https://github.com/my-user/my-repo.git'; .\install.ps1

param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$InstallArgs
)

$ErrorActionPreference = 'Stop'

function Show-Usage {
  @'
WhatsApp Agent installer for Windows

Usage:
  .\install.ps1 [options]

Downloads the project into %LOCALAPPDATA%\whatsapp-agent when run outside a
repository checkout, or uses the current checkout in place, then runs
"node cli.js install" with the remaining options.

Options:
  -h, --help        Show this help and exit

All other options are passed to "whatsapp-agent install":
  --provider <id>   AI provider (auto, ollama, openai, anthropic, ...)
  --model <name>    Model to use
  --url <url>       Custom Ollama or OpenAI-compatible endpoint
  --api-key <key>   API key for the provider
  --browser <path>  Browser executable for WhatsApp Web
  --no-start        Configure without starting the service
  --no-autostart    Skip system startup registration
  --force           Reinstall Node dependencies
  -y, --yes         Unattended mode (do not ask questions)

Environment:
  WA_AGENT_REPO     Git repository URL (default below)
  WA_AGENT_DIR      Installation directory when downloading
                    (default: %LOCALAPPDATA%\whatsapp-agent)
'@ | Write-Host
}

if ($InstallArgs -contains '-h' -or $InstallArgs -contains '--help' -or $InstallArgs -contains '-Help') {
  Show-Usage
  exit 0
}
$InstallArgs = @($InstallArgs | Where-Object { $_ -ne '--help' -and $_ -ne '-h' })

$RepoUrl = if ($env:WA_AGENT_REPO) { $env:WA_AGENT_REPO } else { 'https://github.com/YOUR_GITHUB_USER/whatsapp-agent.git' }
$Destination = if ($env:WA_AGENT_DIR) { $env:WA_AGENT_DIR } else { Join-Path $env:LOCALAPPDATA 'whatsapp-agent' }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error 'Node.js 18+ is required. Install it from https://nodejs.org'
  exit 1
}

$NodeMajor = [int](node -p 'process.versions.node.split(".")[0]')
if ($NodeMajor -lt 18) {
  Write-Error "Node.js 18 or newer is required (you have $(node -v))."
  exit 1
}

$Project = $null
$ScriptRoot = $null
if ($PSScriptRoot) {
  $ScriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
  if ((Test-Path (Join-Path $ScriptRoot 'cli.js')) -and (Test-Path (Join-Path $ScriptRoot 'package.json'))) {
    $Project = $ScriptRoot
  }
}

if (-not $Project) {
  Write-Host "Downloading WhatsApp Agent to $Destination ..."
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Destination) | Out-Null

  if ((Test-Path (Join-Path $Destination 'cli.js')) -and (Test-Path (Join-Path $Destination '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) {
    Push-Location $Destination
    git pull --ff-only *> $null
    $PullOk = ($LASTEXITCODE -eq 0)
    Pop-Location
    if ($PullOk) {
      $Project = $Destination
    } else {
      Remove-Item -Recurse -Force $Destination
    }
  }

  if (-not $Project) {
    if (Test-Path $Destination) { Remove-Item -Recurse -Force $Destination }
    if (Get-Command git -ErrorAction SilentlyContinue) {
      git clone --depth 1 $RepoUrl $Destination
      if ($LASTEXITCODE -ne 0) {
        Write-Error "Could not clone $RepoUrl"
        exit 1
      }
    } else {
      $Tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("whatsapp-agent-" + [guid]::NewGuid().ToString('N'))
      $Zip = "$Tmp.zip"
      $ZipUrl = ($RepoUrl -replace '\.git$', '') + '/archive/refs/heads/main.zip'
      Write-Host "Downloading $ZipUrl ..."
      Invoke-WebRequest -Uri $ZipUrl -OutFile $Zip -UseBasicParsing
      Expand-Archive -Path $Zip -DestinationPath $Tmp -Force
      $Extracted = Get-ChildItem -Path $Tmp -Directory | Select-Object -First 1
      if (-not $Extracted) {
        Write-Error 'Could not extract the downloaded archive.'
        exit 1
      }
      Move-Item -Path $Extracted.FullName -Destination $Destination
      Remove-Item -Recurse -Force $Tmp, $Zip -ErrorAction SilentlyContinue
    }
    $Project = $Destination
  }
}

Set-Location $Project
& node cli.js install @InstallArgs
exit $LASTEXITCODE
