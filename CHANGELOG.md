# Changelog

The format follows a simplified version of
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[SemVer](https://semver.org/).

## [2.0.0] - 2026-12-30

### Changed

- **Full English project**: package `whatsapp-agent-cli`, command
  `whatsapp-agent`, modules `agent.js`, `ai.js`, `service.js`, `cli.js`,
  `config.js`, `util.js` and `chat_terminal.js`, configuration directory
  `~/.config/whatsapp-agent`, systemd unit `whatsapp-agent.service`, launchd
  label `com.whatsapp-agent`, Windows launcher `whatsapp-agent.vbs` and
  environment variables with the `WA_AGENT_*` prefix (`WA_AGENT_CONFIG`,
  `WA_AGENT_CONFIG_DIR`, `WA_AGENT_DATA_DIR`, `WA_AGENT_SERVICE_MANAGER`,
  `WA_AGENT_SOCKET`, etc.).
- Task schema in `tasks.json`: `{ "nextId": N, "tasks": [...] }` with types
  `watch_chat`, `notify_person` and `auto_reply`.
- Terminal protocol uses English message keys (`type`, `text`) and commands
  (`/help`, `/tasks`, `/notice <text>`, `/ai`, `/quit`).
- Fresh installs store runtime data in the user data directory
  (`~/.local/share/whatsapp-agent` on Linux,
  `~/Library/Application Support/whatsapp-agent` on macOS,
  `%LOCALAPPDATA%\whatsapp-agent` on Windows). Project-local data
  (`.wwebjs_auth/`, `tasks.json`) is still used when present so existing
  sessions are preserved.
- Documentation, tests, installers, examples, issue templates and package
  metadata translated to English.
- `install` command replaced by `update`, with `upgrade` as an alias.
- Removed the `man` and `help` CLI commands. Command help remains available
  through `<command> -h` / `--help`; the manual page is still installed and
  can be opened with `man whatsapp-agent`.
- Help output uses `DESCRIPTION`, `USAGE`, `GLOBAL FLAGS` and `COMMANDS`
  sections.

### Added

- Per-command help: `whatsapp-agent <command> -h` / `--help`.
- A roff manual page (`man/whatsapp-agent.1`), installed to
  `~/.local/share/man/man1/whatsapp-agent.1` by `update` and removed by
  `uninstall`.
- Replies now follow the user's language: the assistant detects the message
  language (Latin languages, Cyrillic, Arabic, Hebrew, Greek, Devanagari, Thai,
  Japanese, Chinese and Korean), tells the AI which language to use and
  localizes deterministic replies. Small talk and capability answers are
  localized directly, replies to questions keep the user's language, and
  quoted chat names, ids and emojis are preserved.
- Ready-to-publish GitHub project files: README, `docs/CLI.md`,
  `docs/PLATFORMS.md`, `docs/AI_PROVIDERS.md`, CONTRIBUTING, SECURITY,
  LICENSE, issue templates, CI workflow and `.gitignore`.

### Fixed

- Fresh installs skip Puppeteer's browser download when a system browser is
  available, avoiding post-install failures from incomplete browser caches.
- Greetings and small talk now get a direct reply instead of hallucinated
  WhatsApp actions, and placeholder or unrequested task ids are rejected.
  Intent hints also recognize Spanish requests.

## [1.2.0] - 2026-12-30

### Added

- **Cross-platform support** (Linux, macOS and Windows):
  - Linux: `systemd --user`, with a detached process fallback and XDG
    auto-start when systemd is unavailable.
  - macOS: `launchd` (`LaunchAgent` in `~/Library/LaunchAgents`).
  - Windows: background process + auto-start in the Startup folder.
- New modules for service management by platform and process helpers, with no
  external dependencies.
- New CLI commands: `doctor` (`--json`), `config`
  (`show|path|get|set|unset|reset|edit`), `tasks` (`list|remove|clear`),
  `autostart` (`status|on|off`), `reset`, `ai test`, `completions`
  (`bash|zsh|fish|powershell`).
- Installation scripts `install.sh` (Linux/macOS) and `install.ps1` (Windows).
- QR PNG generation with the `qrcode` library (no longer requires `qrencode`).
- Automated tests with `node:test` and CI for Linux/macOS/Windows.
- GitHub documentation: README, `docs/CLI.md`, `docs/PLATFORMS.md`,
  `docs/AI_PROVIDERS.md`, CONTRIBUTING, SECURITY, LICENSE, issue templates and
  `.gitignore`.

### Changed

- `config.js`: cross-platform paths (`XDG_CONFIG_HOME`, `APPDATA`), browser
  detection on Windows/macOS/Linux, and a per-user data folder by default
  (keeping local data from older installs).
- `agent.js`: cross-platform terminal socket (named pipe on Windows),
  `LocalAuth` and cache with explicit paths, graceful shutdown on Windows
  (`SIGBREAK`), no hardcoded Linux paths.
- `chat_terminal.js`: uses the shared socket path and OS-independent help
  messages.
- `cli.js`: log following (`logs -f`) implemented in Node (no `tail`),
  efficient reading of the end of the log, launcher and uninstall per platform.
- `package.json`: version 1.2.0, MIT license, `files`, `prepublishOnly` script
  and `npm test` with `node --test`.

### Fixed

- `install` in `auto` mode respects `config.url`/`config.apiKey` for custom
  endpoints.
- `--version` and `--help` work as options without a command.
- `ai set` stores provider-specific values in `providers.<id>` without
  overwriting the global settings of other providers.

## [1.1.0] - 2026-12-30

### Added

- CLI with `install`, `uninstall`, `on`, `off`, `restart`, `status`, `logs`,
  `qr`, `terminal` and `ai`.
- Automatic AI detection with fallback and live re-detection: Ollama, local
  OpenAI-compatible servers and cloud providers.
- Configuration in `~/.config/whatsapp-agent/config.json`.
- Installer that prepares dependencies, browser, systemd service, launcher and
  lingering, and migrates old `OLLAMA_URL`/`OLLAMA_MODEL` drop-ins.
- `/ai` command in the terminal chat and QR cleanup after linking the session.

## [1.0.0]

- Initial version: WhatsApp agent with Ollama, tasks and terminal chat.
