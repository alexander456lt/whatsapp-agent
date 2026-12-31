# Platform Support

The agent uses the native service manager of each system when available and
falls back to a background process with a PID file otherwise.

| | Linux | macOS | Windows |
|---|---|---|---|
| Primary service | `systemd --user` | `launchd` (`LaunchAgent`) | Background process |
| Fallback | Detached process + XDG auto-start | Detached process | — |
| Auto-start | `systemctl --user enable` / `.desktop` in `~/.config/autostart` | `RunAtLoad` + `launchctl enable` | `.vbs` script in the user's Startup folder |
| Configuration | `~/.config/whatsapp-agent/config.json` | `~/.config/whatsapp-agent/config.json` | `%APPDATA%\whatsapp-agent\config.json` |
| Data (new installs) | `~/.local/share/whatsapp-agent/` | `~/Library/Application Support/whatsapp-agent/` | `%LOCALAPPDATA%\whatsapp-agent\` |
| Launcher | `~/.local/bin/whatsapp-agent` | `~/.local/bin/whatsapp-agent` | `%LOCALAPPDATA%\Programs\whatsapp-agent\whatsapp-agent.cmd` |
| Terminal socket | `/tmp/whatsapp-agent-<user>.sock` | `/tmp/whatsapp-agent-<user>.sock` | Named pipe `\\.\pipe\whatsapp-agent-<user>` |
| Unit / plist | `~/.config/systemd/user/whatsapp-agent.service` | `~/Library/LaunchAgents/com.whatsapp-agent.plist` | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\whatsapp-agent.vbs` |
| Man page | `~/.local/share/man/man1/whatsapp-agent.1` | `~/.local/share/man/man1/whatsapp-agent.1` | — |
| Detected browsers | Chromium, Chrome, Brave, Edge (PATH and typical paths, snap, Flatpak) | Chrome, Chromium, Brave, Edge in `/Applications` and `~/Applications` | Chrome, Chromium, Brave, Edge in `Program Files`, `LocalAppData` and PATH |

## Linux

- `systemd --user` is used when `systemctl --user show-environment` works.
- The installer tries to enable `loginctl enable-linger $USER` so the agent
  keeps running after logout (it may ask for `sudo`).
- Old drop-ins in `whatsapp-agent.service.d/*.conf` that only set
  `OLLAMA_URL`/`OLLAMA_MODEL` are renamed to `.bak-<timestamp>`; if they
  contain other directives a warning is shown and they are left untouched.
- Without systemd (containers, WSL without systemd, etc.) a detached process
  is used with its PID in `<data>/agent.pid` and XDG auto-start.
- Optional variables: `WA_AGENT_SERVICE_MANAGER=detached` forces the no-systemd
  mode; `WA_AGENT_SERVICE_MANAGER=systemd` forces systemd.

## macOS

- A `LaunchAgent` is installed at
  `~/Library/LaunchAgents/com.whatsapp-agent.plist` with `RunAtLoad` and
  `KeepAlive`; it is loaded with `launchctl bootstrap gui/<uid> <plist>`
  (fallback `launchctl load -w`).
- `whatsapp-agent on/off/restart` use `bootstrap`/`bootout`/`kickstart -k`.
- `autostart off` runs `launchctl disable gui/<uid>/com.whatsapp-agent`.
- The usual browser is Google Chrome or Chromium in `/Applications`; if
  missing, it can be installed with Homebrew (`brew install --cask chromium`).

## Windows

- The agent runs as a hidden background process (`windowsHide`) with its PID in
  `<data>\agent.pid`; it is stopped with `taskkill /PID <pid> /T /F`.
- Auto-start is registered with a VBS script in the user's Startup folder that
  launches Node without a window. It does not require administrator rights.
- `off`/`restart` work without a visible console. Logs go to the log file (no
  `tail` needed).
- `LocalAuth` and the version cache use explicit paths inside the data folder,
  not the current directory.
- The terminal chat socket is a named pipe
  (`\\.\pipe\whatsapp-agent-<user>`). On Linux and macOS it is
  `/tmp/whatsapp-agent-<user>.sock`; the path is fixed (independent of
  `TMPDIR`) so the service and the terminal always match. Override with
  `WA_AGENT_SOCKET`.
- Paths with spaces are escaped correctly in the launcher `.cmd` and in data
  paths.

## Compatibility with existing checkouts

If the project contains `.wwebjs_auth/` or `tasks.json` next to the CLI, the
agent keeps using the project folder as its data folder to preserve the
WhatsApp session and tasks. Fresh installs keep data in the user's data
directory outside the repository.

Force the location with `WA_AGENT_DATA_DIR=/path/to/data`.

To migrate manually from a project-local layout:

1. `whatsapp-agent off`
2. Move `.wwebjs_auth/` and `tasks.json` to the new folder.
3. Export `WA_AGENT_DATA_DIR` or let the installer use the new folder
   (`~/.local/share/whatsapp-agent`).
4. `whatsapp-agent on`
