# Famparis

Tablero del presupuesto familiar. Lee y escribe el Google Sheet «Movimientos 2026» y la hoja «Budget - Famparis - 2026».

Hay dos versiones con el mismo código de pantalla (`public/app.js`, `public/calc.js`, `public/index.html`):

| Versión | Dónde | Acceso a los datos |
|---|---|---|
| prod | famparis.netlify.app | Funciones de Netlify (`netlify/functions/`) con una cuenta de servicio de Google y clave compartida |
| latest | Artefacto «Famparis movimientos» en Claude | Conectores de Claude (Google Sheets y Claude Code Remote) vía `tools/artefacto/adaptador.js` |

La lógica de datos (ítems del presupuesto, lectura de filas, saldos) vive en `lib/datos.js` y la usan las dos.

## Botón «Actualizar ahora»

- En Claude: pide a la tarea programada «Movimientos al Sheet (cada hora)» que pase ya los correos del banco a la hoja, y revisa la hoja varias veces durante unos 4 minutos. No la vuelve a pedir antes de 2 minutos.
- En Netlify: vuelve a leer la hoja sin caché. Netlify no puede lanzar la tarea de Claude.

## Comandos

```bash
npm test                          # pruebas (Netlify + artefacto)
node tools/artefacto/build.js     # genera dist/famparis-claude.html para actualizar el artefacto
```

Para que el artefacto quede igual a producción: después de cada cambio, `npm test`, `node tools/artefacto/build.js` y subir `dist/famparis-claude.html` como `index.html` del artefacto.

## Dónde vive cada cosa

- **GitHub** (este repo): código, documentación (`docs/`) y pruebas.
- **Claude**: la versión de uso diario (artefacto «Famparis movimientos») y las tareas programadas (movimientos cada hora, reporte del domingo).
- **Netlify** (plan gratis): solo sirve la app para entrar con clave desde el celular. Ver [docs/netlify-gratis.md](docs/netlify-gratis.md).

Más detalle: [docs/QA.md](docs/QA.md) (pruebas y hallazgos pendientes).
