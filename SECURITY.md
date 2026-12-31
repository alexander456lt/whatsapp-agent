# Seguridad

## Datos sensibles

El agente maneja información sensible que **nunca** debe compartirse ni subirse
a un repositorio:

- `.wwebjs_auth/` y copias `.wwebjs_auth.bak-*`: credenciales de la sesión de
  WhatsApp.
- `config.json`: puede contener claves API de proveedores de IA.
- `tareas.json`: chats, personas y textos configurados por el usuario.
- `logs/`: conversaciones y datos operativos.
- `whatsapp_qr.*`: códigos QR de vinculación (caducan pronto, pero no deben
  publicarse).

El archivo `.gitignore` del proyecto ya excluye estos archivos. Antes de subir
un repositorio, comprueba con:

```bash
git status --ignored
git ls-files | grep -E 'config\.json|wwebjs|tareas|whatsapp_qr|logs|node_modules' || true
```

## Recomendaciones

- Usa `agente-whatsapp config show` (enmascara claves) en lugar de leer
  `config.json` en público.
- El instalador crea `config.json` con permisos `600` en sistemas POSIX.
- Prefiere variables de entorno o un proveedor local (Ollama) si no quieres
  guardar claves en disco.
- `agente-whatsapp uninstall --purge` elimina configuración, sesión, tareas y
  logs; las copias de sesión creadas con `reset` se conservan hasta que las
  borres manualmente.
- El agente solo responde a mensajes del chat propio ("Mensajes a mí mismo") y
  pide confirmación antes de enviar mensajes a terceros.

## Reportar vulnerabilidades

Si encuentras una vulnerabilidad, evita abrir un issue público con detalles
explotables. Usa el canal privado de seguridad del repositorio (Security
Advisories de GitHub) o contacta al mantenedor indicado en el repositorio.
