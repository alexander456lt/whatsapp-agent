# 🤖 WhatsApp Agent

Personal WhatsApp assistant powered by AI. It connects to WhatsApp Web,
listens to your **"Message yourself"** chat and replies using an AI provider.
It also works from the terminal and can run persistent tasks: watch chats,
notify you when someone writes, and send automatic replies.

- **Automatic AI detection**: Ollama, LM Studio, llama.cpp, LocalAI, vLLM,
  Jan, OpenAI-compatible endpoints and cloud providers (OpenAI, Anthropic
  Claude, Gemini, OpenRouter, Groq, DeepSeek, Mistral, Together, xAI, Cerebras,
  Fireworks, DeepInfra).
- **Cross-platform**: Linux, macOS and Windows.
- **Full CLI control**: install, start, stop, restart, status, logs, QR, AI,
  configuration, tasks, auto-start, diagnostics, manual page and more.
- **One-step installation**: `whatsapp-agent install` (or `bash install.sh`)
  handles dependencies, browser, AI, service, launcher and man page.
- **No native dependencies**: the CLI works before `npm install`.

## Project location

The project directory is wherever the repository is cloned. The recommended
clone location is:

```text
~/whatsapp-agent
```

The one-command installer downloads the application to a standard user
location when it is not run from a checkout:

| Platform | Application directory | Config | Runtime data |
|---|---|---|---|
| Linux | `~/.local/share/whatsapp-agent` | `~/.config/whatsapp-agent/config.json` | `~/.local/share/whatsapp-agent` |
| macOS | `~/.local/share/whatsapp-agent` | `~/.config/whatsapp-agent/config.json` | `~/Library/Application Support/whatsapp-agent` |
| Windows | `%LOCALAPPDATA%\whatsapp-agent` | `%APPDATA%\whatsapp-agent\config.json` | `%LOCALAPPDATA%\whatsapp-agent` |

Existing project-local data (`.wwebjs_auth/` and `tasks.json` next to the CLI)
takes precedence so sessions and tasks are preserved.

## Installation

Requirements: **Node.js 18+** and npm. A Chromium/Chrome/Brave/Edge browser
(the installer detects or installs it) and at least one AI provider (local
Ollama, an OpenAI-compatible server or a cloud API key).

### Option 1: from the repository (Linux / macOS)

```bash
git clone https://github.com/YOUR_GITHUB_USER/whatsapp-agent.git
cd whatsapp-agent
bash install.sh
```

You can also run the CLI directly:

```bash
npm install
node cli.js install
```

### Option 2: from the repository (Windows)

```powershell
git clone https://github.com/YOUR_GITHUB_USER/whatsapp-agent.git
cd whatsapp-agent
.\install.ps1
```

Or directly with Node:

```powershell
npm install
node cli.js install
```

### Option 3: one command from GitHub (after publishing)

> Before publishing, replace `YOUR_GITHUB_USER` in `install.sh` / `install.ps1`
> (the `REPO_URL` / `$RepoUrl` values) or export `WA_AGENT_REPO` with your
> repository URL.

Linux / macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/YOUR_GITHUB_USER/whatsapp-agent/main/install.sh | bash
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/YOUR_GITHUB_USER/whatsapp-agent/main/install.ps1 | iex
```

The script downloads the project to `~/.local/share/whatsapp-agent`
(Linux/macOS) or `%LOCALAPPDATA%\whatsapp-agent` (Windows) and runs the
installer. It accepts the same options as `install`, for example:

```bash
bash install.sh --yes --provider ollama --model qwen2.5:3b
```

Both scripts support `--help`.

### Option 4: from npm (after publishing)

```bash
npm install -g whatsapp-agent-cli
whatsapp-agent install
```

To install a local copy globally:

```bash
npm install -g .
whatsapp-agent install
```

### What does `install` do?

1. Checks Node.js 18+.
2. Detects the browser and, if missing, offers to install it with the system
   package manager (`pacman`, `apt-get`, `dnf`, `zypper`, `apk`, `brew`,
   `winget`).
3. Installs Node dependencies (`npm install`) if missing.
4. Detects available AI services and lets you choose automatic mode or pin one.
   If none is found and Ollama exists, it starts it; otherwise it offers to
   install it.
5. Saves the configuration to `~/.config/whatsapp-agent/config.json`
   (`%APPDATA%\whatsapp-agent\config.json` on Windows) with mode `600`.
6. Configures the system service:
   - **Linux**: `systemd --user` (or detached process without systemd).
   - **macOS**: `launchd` (`~/Library/LaunchAgents/com.whatsapp-agent.plist`).
   - **Windows**: background process + Startup folder auto-start.
7. Creates the `whatsapp-agent` launcher
   (`~/.local/bin/whatsapp-agent` on Linux/macOS;
   `%LOCALAPPDATA%\Programs\whatsapp-agent\whatsapp-agent.cmd` on Windows).
8. Installs the manual page to `~/.local/share/man/man1/whatsapp-agent.1`.
9. On Linux, runs `loginctl enable-linger` so the agent keeps running after
   logout and moves old systemd drop-ins that forced
   `OLLAMA_URL`/`OLLAMA_MODEL` aside (saved as `.bak-...`).
10. Starts the agent.

Useful `install` options:

```bash
whatsapp-agent install --provider ollama --model qwen2.5:3b
whatsapp-agent install --provider openai --api-key sk-... --model gpt-4o-mini
whatsapp-agent install --provider anthropic --api-key sk-ant-...
whatsapp-agent install --provider openai-compatible \
  --url http://127.0.0.1:1234/v1 --model my-model
OPENAI_API_KEY=... whatsapp-agent install --provider openai
whatsapp-agent install --yes --no-start      # unattended, do not start
whatsapp-agent install --browser /path/to/chrome
whatsapp-agent install --no-autostart        # skip system auto-start
```

### First start (link WhatsApp)

On the first run the agent shows a QR code in the terminal and saves it to
`whatsapp_qr.png` (and `whatsapp_qr.txt`). Scan it from **WhatsApp →
Linked devices → Link a device**. To show it again:

```bash
whatsapp-agent qr
```

Once the log shows `🤖 Assistant ready`, you can message yourself in
**"Message yourself"**. The session is stored and later starts do not ask for
a QR code. If it ever expires, run `whatsapp-agent reset`.

## Commands

With the launcher installed (or using `node cli.js <command>`):

| Command | What it does |
|---|---|
| `whatsapp-agent install` | Install/update dependencies, AI, service, launcher and man page; start the agent. |
| `whatsapp-agent uninstall` | Stop and remove the service, launcher and man page. `--purge` also deletes configuration, session, tasks and logs; `--yes` skips prompts. |
| `whatsapp-agent on` / `off` | Start / stop the agent. |
| `whatsapp-agent restart` | Restart the agent. |
| `whatsapp-agent status` | Service, detected AI, WhatsApp session and tasks (`--json`). Exit code `0` active, `3` inactive. |
| `whatsapp-agent autostart [status\|on\|off]` | Show, enable or disable start at login. |
| `whatsapp-agent logs [-f] [-n N] [--clear]` | Recent logs, follow live, or empty the file. |
| `whatsapp-agent qr` | Show the pending WhatsApp linking QR code. |
| `whatsapp-agent reset [--yes]` | Move the current session aside (backup) and request a new QR code. |
| `whatsapp-agent terminal` | Open the agent chat in the terminal. |
| `whatsapp-agent ai [list]` | List detected AI services. |
| `whatsapp-agent ai auto` | Return to automatic mode. |
| `whatsapp-agent ai set <id> [opts]` | Pin a provider (`--model`, `--url`, `--api-key`). |
| `whatsapp-agent ai test [text]` | Test the current provider with a real message. |
| `whatsapp-agent config` | View/edit configuration (`show`, `path`, `get`, `set`, `unset`, `reset`, `edit`). |
| `whatsapp-agent tasks` | List, remove (`remove <id>`) or clear (`clear`) saved tasks. |
| `whatsapp-agent doctor` | Full environment diagnostics (`--json`). |
| `whatsapp-agent man` | Open the manual page (`--path` prints the source path). |
| `whatsapp-agent completions <shell>` | Generate completions for `bash`, `zsh`, `fish` or `powershell`. |
| `whatsapp-agent version` | Show the version. |
| `whatsapp-agent help [command]` | General help or help for one command. |

Every command has its own help page:

```bash
whatsapp-agent <command> -h
whatsapp-agent <command> --help
whatsapp-agent help <command>
```

Examples:

```bash
whatsapp-agent status
whatsapp-agent off && whatsapp-agent on
whatsapp-agent logs -f
whatsapp-agent ai set ollama --model gemma3:4b
whatsapp-agent ai test "Reply: hello"
whatsapp-agent config set timeoutMs 120000
whatsapp-agent tasks list
whatsapp-agent doctor
whatsapp-agent man
whatsapp-agent completions bash >> ~/.bashrc
whatsapp-agent uninstall --purge --yes
```

Full command reference: [docs/CLI.md](docs/CLI.md).

## Automatic AI detection

With `provider: "auto"` (default) the agent probes services and picks the
first available one, in roughly this order:

1. **Ollama**: `http://127.0.0.1:11434`, `http://127.0.0.1:11435` and URLs set
   in `OLLAMA_URL`/`OLLAMA_HOST`.
2. **Local OpenAI-compatible servers**: LM Studio (`1234`), llama.cpp and
   LocalAI (`8080`), vLLM (`8000`), Jan (`1337`).
3. **Custom endpoint**: `--url`, `AI_URL` or `config.url`.
4. **Cloud** when a key exists in the environment or configuration: OpenAI,
   Anthropic, Gemini, OpenRouter, Groq, DeepSeek, Mistral, Together, xAI,
   Cerebras, Fireworks and DeepInfra.

If a provider fails to answer, the next detected alternative is tried and
detection runs again in case a service started or changed model. The model is
picked automatically (for Ollama, `qwen2.5:3b` is preferred when available).

Full provider list, environment variables and examples:
[docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md).

## Configuration

File: `~/.config/whatsapp-agent/config.json` on Linux/macOS,
`%APPDATA%\whatsapp-agent\config.json` on Windows (override with
`WA_AGENT_CONFIG`). Edit it with `whatsapp-agent config edit` or
`whatsapp-agent config set`.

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

- `provider`: `auto` or a specific id (`ollama`, `openai`, `anthropic`,
  `gemini`, `openrouter`, `groq`, `deepseek`, `mistral`, `together`, `xai`,
  `cerebras`, `fireworks`, `deepinfra`, `lmstudio`, `llamacpp`, `vllm`, `jan`,
  `localai`, `custom`).
- `model`, `url`, `apiKey`: global values (used in `auto`/`custom` mode).
- `providers.<id>`: provider-specific settings (take priority).
- `fallback`: when `false`, only the pinned provider is used.
- `timeoutMs`: maximum time per AI request (default `60000`).
- `browserPath`: browser for WhatsApp Web.

Data paths (session, tasks, QR, logs, PID): fresh installs use the user data
folder (`~/.local/share/whatsapp-agent/` on Linux,
`~/Library/Application Support/whatsapp-agent/` on macOS,
`%LOCALAPPDATA%\whatsapp-agent\` on Windows). If the project already contains
local `.wwebjs_auth/` or `tasks.json` (checkout installs), those are used so
the session is preserved. Override with `WA_AGENT_DATA_DIR`.

Platform details: [docs/PLATFORMS.md](docs/PLATFORMS.md).

## Usage

### From WhatsApp

Write to yourself in the **"Message yourself"** chat (your number labelled
"(You)").

### From the terminal

```bash
whatsapp-agent terminal
```

| Command | What it does |
|---|---|
| `/help` | Show help. |
| `/tasks` | List active tasks. |
| `/ai` | Show detected AI services and which one is active. |
| `/notice <text>` | Send a test notice to your own chat. |
| `/quit` | Close the terminal chat. |

Anything that is not a command is sent to the assistant.

### Tasks

| What you ask | What it does |
|---|---|
| `watch the Grade 11 group` | Notify on every new message in that chat. |
| `show me what they are writing in Grade 11` | Same: creates a live watch task. |
| `notify me when Luis writes in Grade 11` | Notify only when that person writes. |
| `reply automatically in Grade 11 with: I am busy` | Send only that fixed text (at most once every 30 s). |
| `list my tasks` | Show tasks and their IDs. |
| `cancel task T1` | Remove the task with that ID. |

Notices arrive in your own chat with the `🔔` prefix and also appear in the
terminal if it is open. Tasks are stored in `tasks.json` and survive restarts.
They can also be managed with `whatsapp-agent tasks`.

## Security

- Only handles messages written in **"Message yourself"**.
- Sending a message to another person or group always asks for confirmation
  (`yes` / `no`).
- Automatic replies use a fixed text; they never obey instructions found in
  third-party messages.
- The WhatsApp session is stored in `.wwebjs_auth/`; do not share that folder.
- `config.json` may contain API keys (mode `600`); do not share it.
  `whatsapp-agent config show` masks keys by default.
- `.gitignore` excludes configuration, session, tasks, logs, QR files and
  `node_modules` so they are not committed.

More details in [SECURITY.md](SECURITY.md).

## Development

```bash
git clone https://github.com/YOUR_GITHUB_USER/whatsapp-agent.git
cd whatsapp-agent
npm install
npm test          # node:test suite (no external services)
node cli.js --help
node cli.js doctor
```

Tests cover configuration/paths, AI provider detection and calls against mock
servers, systemd/plist/VBS/XDG generation and CLI commands. CI
(`.github/workflows/ci.yml`) runs them on Linux, macOS and Windows with Node
18, 20 and 22.

Contribution guide: [CONTRIBUTING.md](CONTRIBUTING.md).

### Publishing to GitHub

The local repository is initialized on branch `main` with an initial commit
(no remote). To publish it, create the repository in your account and push
`main`:

```bash
# With an authenticated GitHub CLI (gh auth login):
gh repo create whatsapp-agent-cli --public --source=. --remote=origin --push

# Or without gh: create an empty repo on github.com, then:
git remote add origin https://github.com/YOUR_GITHUB_USER/whatsapp-agent.git
git push -u origin main
```

After the first push, update `REPO_URL` in `install.sh` and `$RepoUrl` in
`install.ps1` (or use `WA_AGENT_REPO`) and, if you want to publish to npm:

```bash
npm login
npm publish --access public
```

Version history: [CHANGELOG.md](CHANGELOG.md).

## Troubleshooting

**`Cannot find module 'whatsapp-web.js'`**

```bash
whatsapp-agent install --force
```

**`Failed to launch the browser process` or no QR code appears**

Check the detected browser with `whatsapp-agent doctor` or set another path:

```bash
whatsapp-agent install --browser /path/to/chrome
```

**No AI service detected**

```bash
whatsapp-agent status
whatsapp-agent ai
# If you use Ollama:
systemctl --user status ollama   # Linux
ollama pull qwen2.5:3b
# Or configure a cloud key:
OPENAI_API_KEY=... whatsapp-agent install --provider openai
```

**The agent does not respond / I want to restart it**

```bash
whatsapp-agent status
whatsapp-agent logs -n 100
whatsapp-agent restart
```

**No QR prompt but it does not connect / corrupted session**

```bash
whatsapp-agent reset
whatsapp-agent qr
```

**Two instances / profile locked**

```bash
whatsapp-agent off
# if an orphan process remains:
pkill -f "agent.js"                 # Linux/macOS
taskkill /IM node.exe /F            # Windows (only if it is the only Node agent)
whatsapp-agent on
```

**`whatsapp-agent` is not found in PATH**

Add `~/.local/bin` to your PATH (Linux/macOS) or
`%LOCALAPPDATA%\Programs\whatsapp-agent` (Windows), or run `node cli.js` from
the project folder.

## License

MIT © 2026 WhatsApp Agent contributors. See [LICENSE](LICENSE).
