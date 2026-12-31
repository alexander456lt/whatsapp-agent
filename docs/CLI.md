# CLI Reference

Every command works through the installed launcher
(`whatsapp-agent <command>`) or directly with `node cli.js <command>`.
Each command supports `-h` / `--help` for its own help page, and
`whatsapp-agent help <command>` shows the same page.

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Success. |
| `1` | Error (invalid command, invalid file, failed operation, or `doctor` with critical errors). |
| `3` | `status` only: the service is not active (or not installed). |

Output respects `NO_COLOR=1` and the `--no-color` option. In non-interactive
mode (no TTY) commands that ask questions require `--yes` or fail.

## Service

### `install`

```
whatsapp-agent install [options]
```

| Option | Description |
|---|---|
| `--provider <id>` | AI provider: `auto`, `ollama`, `lmstudio`, `llamacpp`, `vllm`, `jan`, `localai`, `custom`, `openai`, `anthropic`, `gemini`, `openrouter`, `groq`, `deepseek`, `mistral`, `together`, `xai`, `cerebras`, `fireworks`, `deepinfra` (aliases: `claude`, `google`, `grok`, `openai-compatible`). |
| `--model <name>` | Model to use. |
| `--url <url>` | Custom endpoint (Ollama or OpenAI-compatible). |
| `--api-key <key>` | Provider API key. |
| `--browser <path>` | Browser for WhatsApp Web. |
| `--no-start` | Configure the service without starting it. |
| `--no-autostart` | Skip system auto-start registration. |
| `--force` | Reinstall Node dependencies with `npm install`. |
| `-y`, `--yes` | Do not ask questions (installs browser/Ollama/model if needed). |

The installer keeps existing providers and keys in `config.json`, detects AI
services and saves keys found in environment variables into
`providers.<id>.apiKey` so the system service can use them. On Linux it moves
old systemd drop-ins that set `OLLAMA_URL`/`OLLAMA_MODEL` aside by renaming
them to `.bak-<timestamp>`. It also installs the terminal launcher and the
man page (`~/.local/share/man/man1/whatsapp-agent.1`).

### `uninstall`

```
whatsapp-agent uninstall [--yes] [--purge]
```

Stops and removes the service, launcher and man page. `--purge` also deletes
the configuration, WhatsApp session, tasks, QR codes, logs and PID (including
`.wwebjs_auth.bak-*` backups). It never deletes the project folder itself.

### `on`, `off`, `restart`

Start, stop or restart the agent with the platform service manager. `on`
prints the PID if it was already running.

### `status`

```
whatsapp-agent status [--json]
```

Shows the service (state, PID, since, manager, auto-start, lingering), the
detected AI provider and alternatives, the last AI line in the log, the
configuration path, WhatsApp session state, active tasks and the log path.
Returns `0` when active and `3` when not.

### `autostart`

```
whatsapp-agent autostart [status|on|off]
```

- Linux systemd: `systemctl --user enable/disable`.
- macOS launchd: `launchctl enable/disable`.
- Windows: creates/removes the startup script in the Startup folder.
- Linux without systemd: creates/removes the XDG entry in `~/.config/autostart`.

### `logs`

```
whatsapp-agent logs [-n <lines>] [-f] [--clear]
```

Reads the end of the log without loading the whole file. `-f` follows the file
live (implemented in Node, so it works on Windows without `tail`). `--clear`
empties it.

### `qr`

Shows the pending QR code in the terminal (with `qrcode-terminal`) and the PNG
image path. If no QR is pending, it reports whether the session is already
linked.

### `reset`

```
whatsapp-agent reset [--yes]
```

Stops the agent, renames the session folder to `.wwebjs_auth.bak-<timestamp>`
(backup), removes the previous QR and starts again. Then use
`whatsapp-agent qr` to scan a new code.

### `terminal`

Opens `chat_terminal.js` connected to the agent's local socket (or named pipe
on Windows). Commands inside the chat: `/help`, `/tasks`, `/ai`,
`/notice <text>`, `/quit`.

## Artificial intelligence

### `ai`

```
whatsapp-agent ai [list|detect]
```

Shows the configured mode and every provider detected right now.

### `ai auto`

```
whatsapp-agent ai auto
```

Sets `provider: "auto"` (automatic detection and fallback).

### `ai set`

```
whatsapp-agent ai set <provider> [--model <model>] [--url <url>] [--api-key <key>]
```

Pins a provider. Values are stored under `providers.<id>` so other providers
are unaffected. For `custom` with `--url` and `--model` you can point to any
OpenAI-compatible endpoint.

### `ai test`

```
whatsapp-agent ai test [test text]
```

Sends a real message to the detected provider (without JSON) and prints the
response. Exit code `1` when no provider is available or the call fails.

## Configuration

```
whatsapp-agent config [show|path|get <key>|set <key> <value>|unset <key>|reset|edit]
```

| Action | Description |
|---|---|
| `show [--raw]` | Show the configuration; masks keys (`apiKey`, `token`, `secret`) by default. `--raw` or `--secrets` shows them. |
| `path` | Print the configuration file path. |
| `get <key>` | Read a key using dot notation (`providers.openai.model`). |
| `set <key> <value>` | Write a value. `true`/`false`/numbers/JSON are parsed; sensitive keys are stored as text. |
| `unset <key>` | Remove a key. |
| `reset [--yes]` | Restore default values. |
| `edit` | Open the file with `$VISUAL`, `$EDITOR`, `nano` (Linux/macOS), `open -t` (macOS) or `notepad` (Windows), then validate the JSON. |

Main keys: `provider`, `model`, `url`, `apiKey`, `browserPath`, `fallback`,
`timeoutMs`, `providers.<id>.model`, `providers.<id>.url`,
`providers.<id>.apiKey`.

## Tasks

```
whatsapp-agent tasks [list|remove <id>|clear [--yes]]
```

Lists tasks stored in `tasks.json`, removes one by ID (case-insensitive) or
deletes all of them. Task types are `watch_chat`, `notify_person` and
`auto_reply`.

## Diagnostics

```
whatsapp-agent doctor [--json]
```

Checks Node, system and service manager, Node dependencies
(`whatsapp-web.js`, `qrcode-terminal`, `qrcode`), browser, configuration
validity and permissions, detected AI, installed/active service, WhatsApp
session/pending QR, data folder write access, launcher in PATH and log.
Returns `1` only when there are critical errors (old Node, missing
dependencies, invalid configuration or unwritable data folder).

## Utilities

### `man`

```
whatsapp-agent man [--path]
```

Opens the manual page with `man(1)`. `--path` prints the source file path
(`man/whatsapp-agent.1`). If `man` is unavailable, it falls back to CLI help.

### `completions`

```
whatsapp-agent completions <bash|zsh|fish|powershell>
```

Prints the completion script. Examples:

```bash
whatsapp-agent completions bash >> ~/.bashrc
whatsapp-agent completions zsh > ~/.zfunc/_whatsapp-agent
whatsapp-agent completions fish > ~/.config/fish/completions/whatsapp-agent.fish
whatsapp-agent completions powershell | Out-File -Append $PROFILE
```

### `version` and `help`

`whatsapp-agent --version` / `whatsapp-agent version`,
`whatsapp-agent --help`, `whatsapp-agent <command> -h` and
`whatsapp-agent help [command]`.

## Environment variables

| Variable | Description |
|---|---|
| `WA_AGENT_CONFIG` | Configuration file path. |
| `WA_AGENT_CONFIG_DIR` | Base configuration directory (default `~/.config/whatsapp-agent` or `%APPDATA%\whatsapp-agent`). |
| `WA_AGENT_DATA_DIR` | Data directory (session, tasks, QR, logs, PID). |
| `WA_AGENT_SERVICE_MANAGER` | Force `systemd`, `launchd` or `detached`. |
| `WA_AGENT_LOG`, `WA_AGENT_AUTH_DIR`, `WA_AGENT_CACHE_DIR`, `WA_TASKS_FILE`, `WA_QR_FILE`, `WA_QR_IMAGE`, `WA_AGENT_PID_FILE`, `WA_AGENT_SOCKET` | Override individual paths. |
| `CHROME_PATH` | Browser for WhatsApp Web. |
| `NO_COLOR` | Disable colors (`--no-color` also works). |
| `AI_PROVIDER`, `AI_MODEL`, `AI_URL`, `AI_API_KEY`, `AI_TIMEOUT_MS` | Forced AI provider or custom endpoint. |
| `OLLAMA_URL`, `OLLAMA_HOST`, `OLLAMA_MODEL` | Ollama-specific settings. |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, ... | Cloud provider keys (see [AI_PROVIDERS.md](AI_PROVIDERS.md)). |
