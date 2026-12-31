# Compatibilidad por plataforma

El agente usa el gestor de servicios nativo de cada sistema cuando está
disponible y, si no, un proceso en segundo plano con archivo PID.

| | Linux | macOS | Windows |
|---|---|---|---|
| Servicio principal | `systemd --user` | `launchd` (`LaunchAgent`) | Proceso en segundo plano |
| Respaldo | Proceso desacoplado + autoarranque XDG | Proceso desacoplado | — |
| Autoarranque | `systemctl --user enable` / `.desktop` en `~/.config/autostart` | `RunAtLoad` + `launchctl enable` | Script `.vbs` en la carpeta Inicio del usuario |
| Configuración | `~/.config/agente-whatsapp/config.json` | `~/.config/agente-whatsapp/config.json` | `%APPDATA%\agente-whatsapp\config.json` |
| Datos (nuevo) | `~/.config/agente-whatsapp/datos/` | `~/.config/agente-whatsapp/datos/` | `%APPDATA%\agente-whatsapp\datos\` |
| Lanzador | `~/.local/bin/agente-whatsapp` | `~/.local/bin/agente-whatsapp` | `%LOCALAPPDATA%\Programs\agente-whatsapp\agente-whatsapp.cmd` |
| Socket del terminal | `/tmp/agente-whatsapp-<usuario>.sock` | `/tmp/agente-whatsapp-<usuario>.sock` | Named pipe `\\.\pipe\agente-whatsapp-<usuario>` |
| Unidad / plist | `~/.config/systemd/user/agente-whatsapp.service` | `~/Library/LaunchAgents/com.agente-whatsapp.plist` | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\agente-whatsapp.vbs` |
| Navegador detectado | Chromium, Chrome, Brave, Edge (PATH y rutas típicas, snap, Flatpak) | Chrome, Chromium, Brave, Edge en `/Applications` y `~/Applications` | Chrome, Chromium, Brave, Edge en `Program Files`, `LocalAppData` y PATH |

## Linux

- `systemd --user` se usa si `systemctl --user show-environment` funciona.
- El instalador intenta activar `loginctl enable-linger $USER` para que el
  agente siga funcionando al cerrar sesión (puede pedir `sudo`).
- Drop-ins antiguos en `agente-whatsapp.service.d/*.conf` que solo definen
  `OLLAMA_URL`/`OLLAMA_MODEL` se renombran a `.bak-<fecha>`; si contienen más
  directivas se avisa sin tocarlos.
- Sin systemd (contenedores, WSL sin systemd, etc.) se usa un proceso
  desacoplado con PID en `<datos>/agente.pid` y autoarranque XDG.
- Variables opcionales: `AGENTE_GESTOR_SERVICIO=detached` fuerza el modo sin
  systemd; `AGENTE_GESTOR_SERVICIO=systemd` lo fuerza.

## macOS

- Se instala un `LaunchAgent` en `~/Library/LaunchAgents/com.agente-whatsapp.plist`
  con `RunAtLoad` y `KeepAlive`; se carga con
  `launchctl bootstrap gui/<uid> <plist>` (respaldo `launchctl load -w`).
- `agente-whatsapp on/off/restart` usan `bootstrap`/`bootout`/`kickstart -k`.
- `autostart off` ejecuta `launchctl disable gui/<uid>/com.agente-whatsapp`.
- El navegador habitual es Google Chrome o Chromium en `/Applications`; si no
  está, se puede instalar con Homebrew (`brew install --cask chromium`).

## Windows

- El agente corre como proceso en segundo plano oculto (`windowsHide`) con PID
  en `<datos>\agente.pid`; se detiene con `taskkill /PID <pid> /T /F`.
- El autoarranque se registra con un script VBS en la carpeta Inicio del
  usuario que arranca Node sin ventana. No requiere permisos de administrador.
- `detener`/`reiniciar` funcionan sin consola visible. Los logs van al archivo
  de log (no hace falta `tail`).
- `LocalAuth` y la caché de versión usan rutas explícitas dentro de la carpeta
  de datos, no el directorio actual.
- El socket del chat de terminal es un named pipe
  (`\\.\pipe\agente-whatsapp-<usuario>`). En Linux y macOS es
  `/tmp/agente-whatsapp-<usuario>.sock`; la ruta es fija (no depende de
  `TMPDIR`) para que el servicio y la terminal siempre coincidan. Se puede
  sobrescribir con `AGENTE_SOCKET`.
- Carpetas con espacios se escapan correctamente en el `.cmd` del lanzador y
  en las rutas de datos.

## Compatibilidad con instalaciones anteriores

Si el proyecto contiene `.wwebjs_auth/` o `tareas.json` (instalaciones previas
a 1.2.0), el agente sigue usando la carpeta del proyecto como carpeta de datos
para no perder la sesión de WhatsApp ni las tareas. En instalaciones nuevas los
datos van a la carpeta de configuración del usuario, fuera del repositorio.

Puedes forzar la ubicación con `AGENTE_DATA_DIR=/ruta/a/datos`.

Para migrar manualmente una instalación antigua:

1. `agente-whatsapp off`
2. Mueve `.wwebjs_auth`, `tareas.json` y `logs/` a la nueva carpeta.
3. Exporta `AGENTE_DATA_DIR` o deja que el instalador use la carpeta nueva
   (`~/.config/agente-whatsapp/datos`).
4. `agente-whatsapp on`
