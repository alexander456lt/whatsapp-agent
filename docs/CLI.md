# Referencia del CLI

Todos los comandos funcionan con el lanzador instalado
(`agente-whatsapp <comando>`) o directamente con `node cli.js <comando>`.

## Códigos de salida

| Código | Significado |
|---|---|
| `0` | Éxito. |
| `1` | Error (comando inválido, archivo inválido, fallo de operación, `doctor` con errores críticos). |
| `3` | `status`: el servicio no está activo (o no está instalado). |

La salida respeta `NO_COLOR=1` y la opción `--no-color`. En modo no
interactivo (sin TTY) los comandos que preguntan requieren `--yes` o fallan.

## Servicio

### `install`

```
agente-whatsapp install [opciones]
```

| Opción | Descripción |
|---|---|
| `--provider <id>` | Proveedor de IA: `auto`, `ollama`, `lmstudio`, `llamacpp`, `vllm`, `jan`, `localai`, `custom`, `openai`, `anthropic`, `gemini`, `openrouter`, `groq`, `deepseek`, `mistral`, `together`, `xai`, `cerebras`, `fireworks`, `deepinfra` (alias: `claude`, `google`, `grok`, `openai-compatible`). |
| `--model <nombre>` | Modelo a usar. |
| `--url <url>` | Endpoint personalizado (Ollama u OpenAI-compatible). |
| `--api-key <clave>` | Clave API del proveedor. |
| `--browser <ruta>` | Navegador para WhatsApp Web. |
| `--no-start` | Configura el servicio sin arrancarlo. |
| `--no-autostart` | No registra el autoarranque del sistema. |
| `--force` | Reinstala dependencias de Node con `npm install`. |
| `-y`, `--yes` | No pregunta (instala navegador/Ollama/modelo si hace falta). |

El instalador conserva proveedores y claves ya guardados en `config.json`,
detecta servicios de IA y guarda las claves encontradas en variables de
entorno dentro de `providers.<id>.apiKey` para que el servicio del sistema las
tenga disponibles. En Linux aparta drop-ins antiguos de systemd que fijan
`OLLAMA_URL`/`OLLAMA_MODEL` renombrándolos a `.bak-<fecha>`.

### `uninstall`

```
agente-whatsapp uninstall [--yes] [--purge]
```

Detiene y elimina el servicio y el lanzador. `--purge` borra además
configuración, sesión de WhatsApp, tareas, QR, logs y PID (y las copias
`.wwebjs_auth.bak-*`). Nunca borra la carpeta del proyecto.

### `on`, `off`, `restart`

Encienden, apagan o reinician el agente con el gestor de la plataforma. `on`
indica el PID si ya estaba encendido.

### `status`

```
agente-whatsapp status [--json]
```

Muestra servicio (estado, PID, desde, gestor, autoarranque, lingering), IA
detectada y alternativa, última línea de IA del log, ruta de configuración,
estado de la sesión de WhatsApp, tareas activas y ruta del log. Devuelve `0` si
está activo y `3` si no.

### `autostart`

```
agente-whatsapp autostart [status|on|off]
```

- Linux systemd: `systemctl --user enable/disable`.
- macOS launchd: `launchctl enable/disable`.
- Windows: crea/borra el script de autoarranque en la carpeta Inicio.
- Linux sin systemd: crea/borra la entrada XDG en `~/.config/autostart`.

### `logs`

```
agente-whatsapp logs [-n <líneas>] [-f] [--clear]
```

Lee el final del log sin cargarlo completo. `-f` sigue el archivo en vivo
(implementado en Node, funciona en Windows sin `tail`). `--clear` lo vacía.

### `qr`

Muestra el QR pendiente en la terminal (con `qrcode-terminal`) y la ruta de la
imagen PNG. Si no hay QR pendiente indica si la sesión ya está vinculada.

### `reset`

```
agente-whatsapp reset [--yes]
```

Detiene el agente, renombra la carpeta de sesión a
`.wwebjs_auth.bak-<fecha>` (respaldo), borra el QR anterior y vuelve a
arrancar. Después usa `agente-whatsapp qr` para escanear uno nuevo.

### `terminal`

Abre `chat_terminal.js` conectado al socket (o named pipe en Windows) del
agente. Comandos dentro del chat: `/ayuda`, `/tareas`, `/ia`,
`/aviso <texto>`, `/salir`.

## Inteligencia artificial

### `ai`

```
agente-whatsapp ai [list]
```

Muestra el modo configurado y todos los proveedores detectados ahora mismo.

### `ai auto`

```
agente-whatsapp ai auto
```

Pone `provider: "auto"` (detección y respaldo automáticos).

### `ai set`

```
agente-whatsapp ai set <proveedor> [--model <modelo>] [--url <url>] [--api-key <clave>]
```

Fija un proveedor. Los valores se guardan en `providers.<id>` para no afectar a
otros proveedores. Si el proveedor es `custom` con `--url` y `--model` puedes
apuntar a cualquier endpoint OpenAI-compatible.

### `ai test`

```
agente-whatsapp ai test [texto de prueba]
```

Envía un mensaje real al proveedor detectado (sin JSON) y muestra la respuesta.
Código `1` si no hay proveedor o falla.

## Configuración

```
agente-whatsapp config [show|path|get <clave>|set <clave> <valor>|unset <clave>|reset|edit]
```

| Acción | Descripción |
|---|---|
| `show [--raw]` | Muestra la configuración; por defecto enmascara claves (`apiKey`, `token`, `secret`). `--raw` o `--secrets` las muestra. |
| `path` | Imprime la ruta del archivo de configuración. |
| `get <clave>` | Lee una clave con notación de puntos (`providers.openai.model`). |
| `set <clave> <valor>` | Escribe un valor. `true`/`false`/números/JSON se convierten; las claves sensibles se guardan como texto. |
| `unset <clave>` | Elimina una clave. |
| `reset [--yes]` | Restablece valores por defecto. |
| `edit` | Abre el archivo con `$VISUAL`, `$EDITOR`, `nano` (Linux/macOS), `open -t` (macOS) o `notepad` (Windows) y valida el JSON al cerrar. |

Claves principales: `provider`, `model`, `url`, `apiKey`, `browserPath`,
`fallback`, `timeoutMs`, `providers.<id>.model`, `providers.<id>.url`,
`providers.<id>.apiKey`.

## Tareas

```
agente-whatsapp tasks [list|remove <id>|clear [--yes]]
```

Lista las tareas guardadas en `tareas.json`, elimina una por ID (sin distinguir
mayúsculas) o las borra todas.

## Diagnóstico

```
agente-whatsapp doctor [--json]
```

Comprueba Node, sistema y gestor de servicio, dependencias de Node
(`whatsapp-web.js`, `qrcode-terminal`, `qrcode`), navegador, validez y permisos
de la configuración, IA detectada, servicio instalado/activo, sesión de
WhatsApp/QR pendiente, escritura en la carpeta de datos, lanzador en PATH y log.
Devuelve `1` solo si hay errores críticos (Node antiguo, dependencias faltantes,
configuración inválida o carpeta de datos no escribible).

## Utilidades

### `completions`

```
agente-whatsapp completions <bash|zsh|fish|powershell>
```

Imprime el script de autocompletado. Ejemplos:

```bash
agente-whatsapp completions bash >> ~/.bashrc
agente-whatsapp completions zsh > ~/.zfunc/_agente-whatsapp
agente-whatsapp completions fish > ~/.config/fish/completions/agente-whatsapp.fish
agente-whatsapp completions powershell | Out-File -Append $PROFILE
```

### `version` y `help`

`agente-whatsapp --version` / `agente-whatsapp version` y
`agente-whatsapp help [install|ai|config|doctor]`.

## Variables de entorno

| Variable | Descripción |
|---|---|
| `AGENTE_CONFIG` | Ruta del archivo de configuración. |
| `AGENTE_CONFIG_DIR` | Carpeta base de configuración (por defecto `~/.config/agente-whatsapp` o `%APPDATA%\agente-whatsapp`). |
| `AGENTE_DATA_DIR` | Carpeta de datos (sesión, tareas, QR, logs, PID). |
| `AGENTE_GESTOR_SERVICIO` | Fuerza `systemd`, `launchd` o `detached`/`proceso`. |
| `AGENTE_LOG`, `AGENTE_AUTH_DIR`, `AGENTE_CACHE_DIR`, `TAREAS_FILE`, `QR_FILE`, `QR_IMAGE`, `AGENTE_PID_FILE`, `AGENTE_SOCKET` | Sobrescriben rutas individuales. |
| `CHROME_PATH` | Navegador para WhatsApp Web. |
| `NO_COLOR` | Desactiva colores (`--no-color` también). |
| `AI_PROVIDER`, `AI_MODEL`, `AI_URL`, `AI_API_KEY`, `AI_TIMEOUT_MS` | Proveedor de IA forzado o endpoint personalizado. |
| `OLLAMA_URL`, `OLLAMA_HOST`, `OLLAMA_MODEL` | Ollama específico. |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, ... | Claves de proveedores en la nube (ver [PROVEEDORES_IA.md](PROVEEDORES_IA.md)). |
