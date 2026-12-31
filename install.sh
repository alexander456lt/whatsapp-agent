#!/usr/bin/env bash
# WhatsApp Agent installer for Linux and macOS.
#
# Local usage (from a repository checkout):
#   bash install.sh [install options]
#
# Remote usage (after publishing the repository):
#   curl -fsSL https://raw.githubusercontent.com/YOUR_GITHUB_USER/whatsapp-agent/main/install.sh | bash
#
# If your repository is not at YOUR_GITHUB_USER/whatsapp-agent, export
# WA_AGENT_REPO or edit REPO_URL before publishing:
#   WA_AGENT_REPO=https://github.com/my-user/my-repo.git bash install.sh

set -euo pipefail

usage() {
  cat <<'EOF'
WhatsApp Agent installer for Linux and macOS

Usage:
  bash install.sh [options]

Downloads the project into ~/.local/share/whatsapp-agent when run outside a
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
  --no-autostart    Skip system auto-start registration
  --force           Reinstall Node dependencies
  -y, --yes         Unattended mode (do not ask questions)

Environment:
  WA_AGENT_REPO     Git repository URL (default below)
  WA_AGENT_DIR      Installation directory when downloading
                    (default: ~/.local/share/whatsapp-agent)

Examples:
  bash install.sh --yes --provider ollama --model qwen2.5:3b
  WA_AGENT_REPO=https://github.com/me/whatsapp-agent.git bash install.sh
EOF
}

for arg in "$@"; do
  case "$arg" in
    -h|--help)
      usage
      exit 0
      ;;
  esac
done

REPO_URL="${WA_AGENT_REPO:-https://github.com/YOUR_GITHUB_USER/whatsapp-agent.git}"
DESTINATION="${WA_AGENT_DIR:-$HOME/.local/share/whatsapp-agent}"

if ! command -v node >/dev/null 2>&1; then
  echo "❌ Node.js 18+ is required. Install it from https://nodejs.org" >&2
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "❌ Node.js 18 or newer is required (you have $(node -v))." >&2
  exit 1
fi

# Detect whether this script is running from a local repository checkout.
SOURCE=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if [ -f "$SCRIPT_DIR/cli.js" ] && [ -f "$SCRIPT_DIR/package.json" ]; then
    SOURCE="$SCRIPT_DIR"
  fi
fi

PROJECT="$SOURCE"
if [ -z "$PROJECT" ]; then
  echo "📥 Downloading WhatsApp Agent to $DESTINATION..."
  mkdir -p "$(dirname "$DESTINATION")"
  if command -v git >/dev/null 2>&1; then
    if [ -d "$DESTINATION/.git" ]; then
      git -C "$DESTINATION" pull --ff-only || {
        rm -rf "$DESTINATION"
        git clone --depth 1 "$REPO_URL" "$DESTINATION"
      }
    else
      rm -rf "$DESTINATION"
      git clone --depth 1 "$REPO_URL" "$DESTINATION"
    fi
  else
    TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/whatsapp-agent.XXXXXX")"
    trap 'rm -rf "$TMP_DIR"' EXIT
    ZIP_URL="${REPO_URL%.git}/archive/refs/heads/main.tar.gz"
    echo "📥 Downloading $ZIP_URL..."
    curl -fsSL "$ZIP_URL" | tar -xz -C "$TMP_DIR"
    rm -rf "$DESTINATION"
    mkdir -p "$DESTINATION"
    cp -R "$TMP_DIR"/*/. "$DESTINATION"/
  fi
  PROJECT="$DESTINATION"
fi

cd "$PROJECT"
exec node cli.js install "$@"
