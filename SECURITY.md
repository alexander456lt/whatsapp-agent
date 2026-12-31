# Security

## Sensitive data

The agent handles sensitive information that **must never** be shared or
committed to a repository:

- `.wwebjs_auth/` and `.wwebjs_auth.bak-*` copies: WhatsApp session
  credentials.
- `config.json`: may contain AI provider API keys.
- `tasks.json`: chats, people and messages configured by the user.
- `logs/`: conversations and operational data.
- `whatsapp_qr.*`: linking QR codes (they expire quickly, but should not be
  published).

The project `.gitignore` already excludes these files. Before pushing a
repository, check with:

```bash
git status --ignored
git ls-files | grep -E 'config\.json|wwebjs|tasks\.json|whatsapp_qr|logs|node_modules' || true
```

## Recommendations

- Use `whatsapp-agent config show` (masks keys) instead of printing
  `config.json` in public.
- The installer creates `config.json` with permission `600` on POSIX systems.
- Prefer environment variables or a local provider (Ollama) if you do not want
  to store keys on disk.
- `whatsapp-agent uninstall --purge` deletes configuration, session, tasks and
  logs; session backups created by `reset` are kept until you delete them
  manually.
- The agent only replies to messages in your own chat ("Message yourself") and
  asks for confirmation before sending messages to third parties.

## Reporting vulnerabilities

If you find a vulnerability, avoid opening a public issue with exploitable
details. Use the repository's private security channel (GitHub Security
Advisories) or contact the maintainer listed in the repository.
