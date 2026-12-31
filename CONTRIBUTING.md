# Contribuir

¡Gracias por tu interés en mejorar el Agente de WhatsApp!

## Entorno

- Node.js 18 o superior (probado en 18/20/22 y versiones actuales).
- Linux, macOS o Windows.
- No hace falta navegador ni proveedor de IA para ejecutar las pruebas: los
  proveedores se simulan con servidores HTTP locales.

```bash
git clone https://github.com/TU_USUARIO/agente-whatsapp.git
cd agente-whatsapp
npm install
npm test
```

## Estructura del proyecto

| Archivo | Responsabilidad |
|---|---|
| `agente_whatsapp.js` | Proceso del agente: WhatsApp Web, IA, tareas, chat de terminal. |
| `cli.js` | Interfaz de línea de comandos y todos los comandos de gestión. |
| `config.js` | Configuración, rutas multiplataforma y detección de navegador. |
| `ia.js` | Catálogo de proveedores de IA, detección y cliente con respaldo. |
| `servicio.js` | Servicio por plataforma: systemd, launchd, Windows y proceso desacoplado. |
| `util.js` | Utilidades de ejecución de procesos y esperas. |
| `chat_terminal.js` | Cliente del chat de terminal (socket/named pipe). |
| `test/` | Pruebas con `node:test`. |

## Reglas de código

- CommonJS (`require`/`module.exports`) y JavaScript sin paso de compilación.
- Módulos compartidos (`config.js`, `ia.js`, `servicio.js`, `cli.js`) usan solo
  módulos nativos de Node para funcionar antes de `npm install`.
- Sin rutas fijas de un sistema operativo ni comandos exclusivos de Unix en
  código multiplataforma.
- Mensajes de usuario y documentación en español claro; identificadores en
  español o inglés coherentes con el archivo que se edita.
- Mantén la compatibilidad con Node 18.

## Pruebas

```bash
npm test
```

- Añade pruebas para nuevas funciones o correcciones.
- Si tocas la generación de unidades systemd, plists de launchd, VBS de Windows
  o entradas XDG, actualiza `test/servicio.test.js`.
- Si tocas el CLI, prueba también con un directorio temporal para no afectar tu
  configuración real:

```bash
AGENTE_CONFIG=/tmp/agente-config.json AGENTE_DATA_DIR=/tmp/agente-datos node cli.js config set provider ollama
```

## Pull requests

1. Crea una rama desde `main`.
2. Haz cambios pequeños y enfocados.
3. Ejecuta `npm test` y, si puedes, `node cli.js doctor`.
4. Describe qué cambia y cómo lo probaste.

Al enviar una contribución aceptas que se publique bajo la licencia MIT del
proyecto.
