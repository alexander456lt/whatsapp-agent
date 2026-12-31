# Changelog

El formato sigue una versión simplificada de [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto usa [SemVer](https://semver.org/lang/es/).

## [1.2.0] - 2026-12-30

### Añadido

- **Soporte multiplataforma** (Linux, macOS y Windows):
  - Linux: `systemd --user`, con respaldo de proceso desacoplado y
    autoarranque XDG si no hay systemd.
  - macOS: `launchd` (`LaunchAgent` en `~/Library/LaunchAgents`).
  - Windows: proceso en segundo plano + autoarranque en la carpeta Inicio.
- Nuevos módulos `servicio.js` (gestión del servicio por plataforma) y
  `util.js` (ejecución de procesos), sin dependencias externas.
- Nuevos comandos del CLI: `doctor` (`--json`), `config`
  (`show|path|get|set|unset|reset|edit`), `tasks` (`list|remove|clear`),
  `autostart` (`status|on|off`), `reset`, `ai test`, `completions`
  (`bash|zsh|fish|powershell`).
- Scripts de instalación `install.sh` (Linux/macOS) e `install.ps1` (Windows).
- Generación de QR PNG con la librería `qrcode` (ya no requiere `qrencode`).
- Pruebas automatizadas con `node:test` y CI para Linux/macOS/Windows.
- Documentación para GitHub: README, `docs/CLI.md`, `docs/PLATAFORMAS.md`,
  `docs/PROVEEDORES_IA.md`, CONTRIBUTING, SECURITY, LICENSE, plantillas de
  issues y `.gitignore`.

### Cambiado

- `config.js`: rutas multiplataforma (`XDG_CONFIG_HOME`, `APPDATA`), detección
  de navegador en Windows/macOS/Linux, y carpeta de datos del usuario por
  defecto (conservando datos locales de instalaciones antiguas).
- `agente_whatsapp.js`: socket de terminal multiplataforma (named pipe en
  Windows), `LocalAuth` y caché con rutas explícitas, cierre ordenado en
  Windows (`SIGBREAK`), sin rutas fijas de Linux.
- `chat_terminal.js`: usa la ruta de socket compartida y mensajes de ayuda
  independientes del sistema operativo.
- `cli.js`: seguimiento de logs (`logs -f`) implementado en Node (sin `tail`),
  lectura eficiente del final del log, lanzador y desinstalación por plataforma.
- `package.json`: versión 1.2.0, licencia MIT, `files`, script `prepublishOnly`
  y `npm test` con `node --test`.

### Corregido

- `install` en modo `auto` respeta `config.url`/`config.apiKey` para endpoints
  personalizados.
- `--version` y `--help` funcionan como opciones sin comando.
- `ai set` guarda los valores específicos en `providers.<id>` sin pisar la
  configuración global de otros proveedores.

## [1.1.0] - 2026-12-30

### Añadido

- CLI `cli.js` con `install`, `uninstall`, `on`, `off`, `restart`, `status`,
  `logs`, `qr`, `terminal` y `ai`.
- Detección automática de IA con respaldo y redetección en caliente (`ia.js`):
  Ollama, servidores locales OpenAI-compatible y proveedores en la nube.
- Configuración en `~/.config/agente-whatsapp/config.json` (`config.js`).
- Instalador que prepara dependencias, navegador, servicio systemd, lanzador y
  lingering, y migra drop-ins antiguos de `OLLAMA_URL`/`OLLAMA_MODEL`.
- Comando `/ia` en el chat de terminal y borrado del QR al vincular sesión.

## [1.0.0]

- Versión inicial: agente de WhatsApp con Ollama, tareas y chat de terminal.
