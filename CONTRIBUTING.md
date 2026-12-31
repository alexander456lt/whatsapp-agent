# Contributing

Thanks for your interest in improving WhatsApp Agent!

## Environment

- Node.js 18 or newer (tested on 18/20/22 and current releases).
- Linux, macOS or Windows.
- No browser or AI provider is needed to run the tests: providers are mocked
  with local HTTP servers.

```bash
git clone https://github.com/YOUR_GITHUB_USER/whatsapp-agent.git
cd whatsapp-agent
npm install
npm test
```

## Project layout

| File | Responsibility |
|---|---|
| `agent.js` | Agent process: WhatsApp Web, AI, tasks, terminal chat. |
| `cli.js` | Command-line interface and all management commands. |
| `config.js` | Configuration, cross-platform paths and browser detection. |
| `ai.js` | AI provider catalog, detection and client with fallback. |
| `service.js` | Service by platform: systemd, launchd, Windows and detached process. |
| `util.js` | Process execution and wait helpers. |
| `chat_terminal.js` | Terminal chat client (socket/named pipe). |
| `man/whatsapp-agent.1` | Manual page source (roff). |
| `test/` | Tests with `node:test`. |

## Code rules

- CommonJS (`require`/`module.exports`) and plain JavaScript with no build step.
- Shared modules (`config.js`, `ai.js`, `service.js`, `cli.js`) use only Node
  built-ins so they work before `npm install`.
- No hardcoded OS-specific paths or Unix-only commands in cross-platform code.
- User-facing messages and documentation in clear English; identifiers in
  consistent English matching the file being edited.
- Keep compatibility with Node 18.

## Tests

```bash
npm test
```

- Add tests for new features or fixes.
- If you change generation of systemd units, launchd plists, Windows VBS or
  XDG entries, update `test/service.test.js`.
- If you touch the CLI, also test with temporary directories so your real
  configuration is not affected:

```bash
WA_AGENT_CONFIG=/tmp/wa-config.json WA_AGENT_DATA_DIR=/tmp/wa-data node cli.js config set provider ollama
```

## Pull requests

1. Create a branch from `main`.
2. Make small, focused changes.
3. Run `npm test` and, if possible, `node cli.js doctor`.
4. Describe what changed and how you tested it.

By submitting a contribution you agree that it is published under the
project's MIT license.
