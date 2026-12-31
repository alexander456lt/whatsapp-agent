# 🤖 Agente de WhatsApp

Asistente personal para WhatsApp con inteligencia artificial. Se conecta a
WhatsApp Web, escucha tu chat **"Mensajes a mí mismo"** y responde usando IA.
También funciona desde la terminal y puede crear tareas: vigilar chats, avisar
cuando alguien escribe y responder automáticamente.

- **Detección automática de IA**: Ollama, LM Studio, llama.cpp, LocalAI, vLLM,
  Jan, endpoints OpenAI-compatible y proveedores en la nube (OpenAI, Anthropic
  Claude, Gemini, OpenRouter, Groq, DeepSeek, Mistral, Together, xAI, Cerebras,
  Fireworks, DeepInfra).
- **Multiplataforma**: Linux, macOS y Windows.
- **Control total por CLI**: instalar, encender, apagar, reiniciar, estado,
  logs, QR, IA, configuración, tareas, autoarranque, diagnóstico y más.
- **Instalación en un paso**: `node cli.js install` (o `bash install.sh`) se
  encarga de dependencias, navegador, IA, servicio y lanzador.
- **Sin dependencias nativas**: el CLI funciona antes de `npm install`.

## Instalación

Requisitos: **Node.js 18+** y npm. Un navegador Chromium/Chrome/Brave/Edge
(el instalador lo detecta o lo instala) y al menos un proveedor de IA
(Ollama local, un servidor compatible o una clave API en la nube).

### Opción 1: desde el repositorio (Linux / macOS)

```bash
git clone https://github.com/TU_USUARIO/agente-whatsapp.git
cd agente-whatsapp
bash install.sh
```

También puedes ejecutar el CLI directamente:

```bash
npm install
node cli.js install
```

### Opción 2: desde el repositorio (Windows)

```powershell
git clone https://github.com/TU_USUARIO/agente-whatsapp.git
cd agente-whatsapp
.\install.ps1
```

O directamente con Node:

```powershell
npm install
node cli.js install
```

### Opción 3: un solo comando desde GitHub (una vez publicado)

> Antes de publicar, sustituye `TU_USUARIO` en `install.sh` / `install.ps1`
> (variable `REPO_URL`) o exporta `AGENTE_REPO` con la URL de tu repositorio.

Linux / macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/TU_USUARIO/agente-whatsapp/main/install.sh | bash
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/TU_USUARIO/agente-whatsapp/main/install.ps1 | iex
```

El script descarga el proyecto en `~/.local/share/agente-whatsapp`
(Linux/macOS) o `%LOCALAPPDATA%\agente-whatsapp` (Windows) y ejecuta el
instalador. Acepta los mismos argumentos que `install`, por ejemplo:

```bash
bash install.sh --yes --provider ollama --model qwen2.5:3b
```

### Opción 4: desde npm (una vez publicado)

```bash
npm install -g agente-whatsapp
agente-whatsapp install
```

Para instalar la copia local como paquete global:

```bash
npm install -g .
agente-whatsapp install
```

### ¿Qué hace `install`?

1. Comprueba Node.js 18+.
2. Detecta el navegador y, si falta, ofrece instalarlo con el gestor de
   paquetes del sistema (`pacman`, `apt-get`, `dnf`, `zypper`, `apk`, `brew`,
   `winget`).
3. Instala las dependencias de Node (`npm install`) si faltan.
4. Detecta los servicios de IA disponibles y deja elegir entre modo automático
   o fijar uno. Si no hay ninguno y existe Ollama, lo arranca; si no, ofrece
   instalarlo.
5. Guarda la configuración en `~/.config/agente-whatsapp/config.json`
   (`%APPDATA%\agente-whatsapp\config.json` en Windows) con permisos `600`.
6. Configura el servicio del sistema:
   - **Linux**: `systemd --user` (o proceso desacoplado si no hay systemd).
   - **macOS**: `launchd` (`~/Library/LaunchAgents/com.agente-whatsapp.plist`).
   - **Windows**: proceso en segundo plano + autoarranque en la carpeta Inicio.
7. Crea el lanzador `agente-whatsapp` (`~/.local/bin/agente-whatsapp` en
   Linux/macOS; `%LOCALAPPDATA%\Programs\agente-whatsapp\agente-whatsapp.cmd`
   en Windows).
8. En Linux activa `loginctl enable-linger` para que el agente siga funcionando
   al cerrar sesión y aparta drop-ins antiguos de systemd que forzaban
   `OLLAMA_URL`/`OLLAMA_MODEL` (los guarda como `.bak-...`).
9. Arranca el agente.

Opciones útiles de `install`:

```bash
agente-whatsapp install --provider ollama --model qwen2.5:3b
agente-whatsapp install --provider openai --api-key sk-... --model gpt-4o-mini
agente-whatsapp install --provider anthropic --api-key sk-ant-...
agente-whatsapp install --provider openai-compatible \
  --url http://127.0.0.1:1234/v1 --model mi-modelo
OPENAI_API_KEY=... agente-whatsapp install --provider openai
agente-whatsapp install --yes --no-start      # desatendido, sin arrancar
agente-whatsapp install --browser /ruta/al/chrome
agente-whatsapp install --no-autostart        # sin autoarranque del sistema
```

### Primer arranque (vincular WhatsApp)

Si es la primera vez, el agente muestra un QR en la terminal y lo guarda en
`whatsapp_qr.png` (y `whatsapp_qr.txt`). Escanéalo desde **WhatsApp →
Dispositivos vinculados → Vincular un dispositivo**. Cuando quieras verlo de
nuevo:

```bash
agente-whatsapp qr
```

Cuando el log muestre `🤖 Asistente listo`, ya puedes escribirte en
**"Mensajes a mí mismo"**. La sesión queda guardada y los siguientes arranques
no piden QR. Si alguna vez caduca, usa `agente-whatsapp reset`.

## Comandos

Con el lanzador instalado (o usando `node cli.js <comando>`):

| Comando | Qué hace |
|---|---|
| `agente-whatsapp install` | Instala/actualiza dependencias, IA, servicio y lanzador; arranca el agente. |
| `agente-whatsapp uninstall` | Detiene y quita el servicio y el lanzador. `--purge` borra también configuración, sesión, tareas y logs; `--yes` no pregunta. |
| `agente-whatsapp on` / `off` | Enciende / apaga el agente. |
| `agente-whatsapp restart` | Reinicia el agente. |
| `agente-whatsapp status` | Servicio, IA detectada, sesión de WhatsApp y tareas (`--json`). Código de salida `0` activo, `3` inactivo. |
| `agente-whatsapp autostart [status\|on\|off]` | Ver, activar o desactivar el autoarranque con el sistema. |
| `agente-whatsapp logs [-f] [-n N] [--clear]` | Últimos logs, seguirlos en vivo o vaciarlos. |
| `agente-whatsapp qr` | Muestra el QR pendiente para vincular WhatsApp. |
| `agente-whatsapp reset [--yes]` | Aparta la sesión actual (la respalda) y pide un QR nuevo. |
| `agente-whatsapp terminal` | Abre el chat del agente en la terminal. |
| `agente-whatsapp ai [list]` | Lista los servicios de IA detectados. |
| `agente-whatsapp ai auto` | Vuelve al modo automático. |
| `agente-whatsapp ai set <id> [opts]` | Fija un proveedor (`--model`, `--url`, `--api-key`). |
| `agente-whatsapp ai test [texto]` | Prueba el proveedor actual con un mensaje real. |
| `agente-whatsapp config` | Ver/editar la configuración (`show`, `path`, `get`, `set`, `unset`, `reset`, `edit`). |
| `agente-whatsapp tasks` | Lista, elimina (`remove <id>`) o limpia (`clear`) las tareas guardadas. |
| `agente-whatsapp doctor` | Diagnóstico completo del entorno (`--json`). |
| `agente-whatsapp completions <shell>` | Genera autocompletado para `bash`, `zsh`, `fish` o `powershell`. |
| `agente-whatsapp version` | Muestra la versión. |
| `agente-whatsapp help [comando]` | Ayuda general o de un comando. |

Alias en español disponibles: `instalar`, `desinstalar`, `encender`, `apagar`,
`reiniciar`, `estado`, `registro`, `chat`, `ia`, `configuracion`, `tareas`,
`autoarranque`, `diagnostico`, `completar`.

Ejemplos:

```bash
agente-whatsapp status
agente-whatsapp off && agente-whatsapp on
agente-whatsapp logs -f
agente-whatsapp ai set ollama --model gemma3:4b
agente-whatsapp ai test "Responde: hola"
agente-whatsapp config set timeoutMs 120000
agente-whatsapp tasks list
agente-whatsapp doctor
agente-whatsapp completions bash >> ~/.bashrc
agente-whatsapp uninstall --purge --yes
```

Guía completa de comandos: [docs/CLI.md](docs/CLI.md).

## Detección automática de IA

Con `provider: "auto"` (por defecto) el agente sondea los servicios y elige el
primero disponible, con este orden aproximado:

1. **Ollama**: `http://127.0.0.1:11434`, `http://127.0.0.1:11435` y las
   URLs indicadas en `OLLAMA_URL`/`OLLAMA_HOST`.
2. **Servidores locales OpenAI-compatible**: LM Studio (`1234`), llama.cpp y
   LocalAI (`8080`), vLLM (`8000`), Jan (`1337`).
3. **Endpoint personalizado**: `--url`, `AI_URL` o `config.url`.
4. **Nube** si hay clave en el entorno o en la configuración: OpenAI,
   Anthropic, Gemini, OpenRouter, Groq, DeepSeek, Mistral, Together, xAI,
   Cerebras, Fireworks y DeepInfra.

Si un proveedor falla al responder, se prueba con las alternativas detectadas
y se vuelve a detectar por si el servicio arrancó o cambió de modelo. El modelo
se elige automáticamente (en Ollama prefiere `qwen2.5:3b` si está disponible).

Lista completa de proveedores, variables de entorno y ejemplos:
[docs/PROVEEDORES_IA.md](docs/PROVEEDORES_IA.md).

## Configuración

Archivo: `~/.config/agente-whatsapp/config.json` en Linux/macOS,
`%APPDATA%\agente-whatsapp\config.json` en Windows (se puede cambiar con
`AGENTE_CONFIG`). Se puede editar con `agente-whatsapp config edit` o
`agente-whatsapp config set`.

```json
{
  "provider": "auto",
  "model": "",
  "url": "",
  "apiKey": "",
  "browserPath": "/usr/bin/chromium",
  "fallback": true,
  "timeoutMs": 60000,
  "providers": {
    "ollama": { "url": "http://127.0.0.1:11434", "model": "qwen2.5:3b" },
    "openai": { "apiKey": "sk-..." }
  }
}
```

- `provider`: `auto` o un id concreto (`ollama`, `openai`, `anthropic`,
  `gemini`, `openrouter`, `groq`, `deepseek`, `mistral`, `together`, `xai`,
  `cerebras`, `fireworks`, `deepinfra`, `lmstudio`, `llamacpp`, `vllm`, `jan`,
  `localai`, `custom`).
- `model`, `url`, `apiKey`: valores globales (se usan en modo `auto`/`custom`).
- `providers.<id>`: ajustes específicos de cada proveedor (tienen prioridad).
- `fallback`: si es `false`, solo se usa el proveedor fijado.
- `timeoutMs`: tiempo máximo por petición a la IA (por defecto `60000`).
- `browserPath`: navegador para WhatsApp Web.

Rutas de datos (sesión, tareas, QR, logs, PID): en instalaciones nuevas viven
en la carpeta de datos del usuario (`~/.config/agente-whatsapp/datos/` o
`%APPDATA%\agente-whatsapp\datos\`). Si el proyecto ya tenía `.wwebjs_auth` o
`tareas.json` locales (instalaciones antiguas), se siguen usando para conservar
la sesión. Se puede forzar con `AGENTE_DATA_DIR`.

Detalles por sistemas operativos: [docs/PLATAFORMAS.md](docs/PLATAFORMAS.md).

## Uso

### Desde WhatsApp

Escríbete en el chat **"Mensajes a mí mismo"** (tu número con la etiqueta
"(Tú)").

### Desde el terminal

```bash
agente-whatsapp terminal
```

| Comando | Qué hace |
|---|---|
| `/ayuda` | Muestra la ayuda. |
| `/tareas` | Lista las tareas activas. |
| `/ia` | Muestra los servicios de IA detectados y cuál está activo. |
| `/aviso <texto>` | Envía un aviso de prueba al chat propio. |
| `/salir` | Cierra el chat de terminal. |

Todo lo que no sea un comando se le envía al asistente.

### Tareas

| Lo que pides | Qué hace |
|---|---|
| `vigila el grupo Grado 11` | Avisa de cada mensaje nuevo en ese chat. |
| `muéstrame qué están escribiendo en Grado 11` | Igual: crea una vigilancia en vivo. |
| `avísame cuando Luis escriba en Grado 11` | Avisa solo cuando esa persona escriba. |
| `responde automáticamente en Grado 11 con: estoy ocupado` | Responde solo con ese texto (máximo una vez cada 30 s). |
| `lista mis tareas` | Muestra las tareas y sus IDs. |
| `cancela la tarea T1` | Elimina la tarea con ese ID. |

Los avisos llegan al chat propio con el prefijo `🔔` y también aparecen en el
terminal si lo tienes abierto. Las tareas se guardan en `tareas.json` y
sobreviven a los reinicios. También se pueden gestionar con
`agente-whatsapp tasks`.

## Seguridad

- Solo atiende mensajes escritos en **"Mensajes a mí mismo"**.
- Para enviar un mensaje a otra persona o grupo siempre pide confirmación
  (`sí` / `no`).
- Las respuestas automáticas usan un texto fijo; no obedecen instrucciones
  que lleguen dentro de mensajes de terceros.
- La sesión de WhatsApp se guarda en `.wwebjs_auth/`; no compartas esa carpeta.
- `config.json` puede contener claves API (permisos `600`); no lo compartas.
  `agente-whatsapp config show` las enmascara por defecto.
- El archivo `.gitignore` excluye configuración, sesión, tareas, logs, QR y
  `node_modules` para que no se suban al repositorio.

Más detalles en [SECURITY.md](SECURITY.md).

## Desarrollo

```bash
git clone https://github.com/TU_USUARIO/agente-whatsapp.git
cd agente-whatsapp
npm install
npm test          # pruebas con node:test (sin servicios externos)
node cli.js --help
node cli.js doctor
```

Las pruebas cubren configuración/rutas, detección y llamadas a proveedores de
IA con servidores simulados, generación de unidades systemd/plist/VBS/XDG y
comandos del CLI. El CI (`.github/workflows/ci.yml`) las ejecuta en Linux,
macOS y Windows con Node 18, 20 y 22.

Guía de contribución: [CONTRIBUTING.md](CONTRIBUTING.md).

### Publicar en GitHub

El repositorio local ya está inicializado en la rama `main` con un commit
inicial (sin remoto). Para publicarlo, crea el repositorio en tu cuenta y sube
`main`:

```bash
# Con GitHub CLI autenticado (gh auth login):
gh repo create agente-whatsapp --public --source=. --remote=origin --push

# O sin gh: crea el repo vacío en github.com y luego:
git remote add origin https://github.com/TU_USUARIO/agente-whatsapp.git
git push -u origin main
```

Después del primer push, edita `REPO_URL` en `install.sh` e `install.ps1`
(o usa `AGENTE_REPO`) y, si quieres publicar en npm:

```bash
npm login
npm publish --access public
```

Cambios por versión: [CHANGELOG.md](CHANGELOG.md).

## Problemas comunes

**`Cannot find module 'whatsapp-web.js'`**

```bash
agente-whatsapp install --force
```

**`Failed to launch the browser process` o no aparece el QR**

Revisa el navegador detectado con `agente-whatsapp doctor` o indica otra ruta:

```bash
agente-whatsapp install --browser /ruta/al/chrome
```

**No hay ningún servicio de IA detectado**

```bash
agente-whatsapp status
agente-whatsapp ai
# Si usas Ollama:
systemctl --user status ollama   # Linux
ollama pull qwen2.5:3b
# O configura una clave en la nube:
OPENAI_API_KEY=... agente-whatsapp install --provider openai
```

**El agente no responde / quiero reiniciar**

```bash
agente-whatsapp status
agente-whatsapp logs -n 100
agente-whatsapp restart
```

**No pide QR pero no conecta / sesión corrupta**

```bash
agente-whatsapp reset
agente-whatsapp qr
```

**Dos instancias / perfil bloqueado**

```bash
agente-whatsapp off
# si quedó un proceso huérfano:
pkill -f "agente_whatsapp.js"       # Linux/macOS
taskkill /IM node.exe /F            # Windows (solo si es el único agente Node)
agente-whatsapp on
```

**`agente-whatsapp` no se encuentra en el PATH**

Añade `~/.local/bin` a tu PATH (Linux/macOS) o
`%LOCALAPPDATA%\Programs\agente-whatsapp` (Windows), o usa
`node cli.js` desde la carpeta del proyecto.

## Licencia

MIT © 2026 Agente WhatsApp contributors. Ver [LICENSE](LICENSE).
