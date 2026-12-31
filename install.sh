#!/usr/bin/env bash
# Instalador del Agente de WhatsApp para Linux y macOS.
#
# Uso local:
#   bash install.sh [opciones de install]
# Uso remoto (una vez publicado el repo):
#   curl -fsSL https://raw.githubusercontent.com/TU_USUARIO/agente-whatsapp/main/install.sh | bash
#
# Si el repositorio no está en TU_USUARIO/agente-whatsapp, exporta AGENTE_REPO
# o edita REPO_URL antes de publicar:
#   AGENTE_REPO=https://github.com/mi-usuario/mi-repo.git bash install.sh

set -euo pipefail

REPO_URL="${AGENTE_REPO:-https://github.com/TU_USUARIO/agente-whatsapp.git}"
DESTINO="${AGENTE_DIR:-$HOME/.local/share/agente-whatsapp}"

if ! command -v node >/dev/null 2>&1; then
  echo "❌ Node.js 18+ es necesario. Instálalo desde https://nodejs.org" >&2
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "❌ Se requiere Node.js 18 o superior (tienes $(node -v))." >&2
  exit 1
fi

# Detectar si se ejecuta desde una copia local del repositorio.
ORIGEN=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  DIR_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if [ -f "$DIR_SCRIPT/cli.js" ] && [ -f "$DIR_SCRIPT/package.json" ]; then
    ORIGEN="$DIR_SCRIPT"
  fi
fi

PROYECTO="$ORIGEN"
if [ -z "$PROYECTO" ]; then
  echo "📥 Descargando Agente de WhatsApp en $DESTINO..."
  mkdir -p "$(dirname "$DESTINO")"
  if command -v git >/dev/null 2>&1; then
    if [ -d "$DESTINO/.git" ]; then
      git -C "$DESTINO" pull --ff-only || {
        rm -rf "$DESTINO"
        git clone --depth 1 "$REPO_URL" "$DESTINO"
      }
    else
      rm -rf "$DESTINO"
      git clone --depth 1 "$REPO_URL" "$DESTINO"
    fi
  else
    TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/agente-whatsapp.XXXXXX")"
    trap 'rm -rf "$TMP_DIR"' EXIT
    URL_ZIP="${REPO_URL%.git}/archive/refs/heads/main.tar.gz"
    echo "📥 Descargando $URL_ZIP..."
    curl -fsSL "$URL_ZIP" | tar -xz -C "$TMP_DIR"
    rm -rf "$DESTINO"
    mkdir -p "$DESTINO"
    cp -R "$TMP_DIR"/*/. "$DESTINO"/
  fi
  PROYECTO="$DESTINO"
fi

cd "$PROYECTO"
exec node cli.js install "$@"
