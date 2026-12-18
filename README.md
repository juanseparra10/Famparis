# Famparis

Tablero del presupuesto familiar. Lee y escribe el Google Sheet «Movimientos 2026» y la hoja «Budget - Famparis - 2026».

Hay dos versiones con el mismo código de pantalla (`public/app.js`, `public/calc.js`, `public/index.html`):

| Versión | Dónde | Acceso a los datos |
|---|---|---|
| prod | famparis.netlify.app | Funciones de Netlify (`netlify/functions/`) con una cuenta de servicio de Google y clave compartida |
| latest | Artefacto «Famparis movimientos» en Claude | Conectores de Claude (Google Sheets y Claude Code Remote) vía `tools/artefacto/adaptador.js` |

La lógica de datos (ítems del presupuesto, lectura de filas, saldos) vive en `lib/datos.js` y la usan las dos.

## Botón «Actualizar ahora»

Pide a la tarea de Claude «Movimientos al Sheet (cada hora)» que lea ya los correos del banco y pase los movimientos nuevos a la hoja; luego la app revisa la hoja varias veces durante unos 4 minutos. No se vuelve a pedir antes de 2 minutos.

- En Claude: usa el conector Claude Code Remote.
- En Netlify: la función `sincronizar` usa el disparador por API de la tarea. Configuración (una vez):
  1. En claude.ai/code/routines abre «Movimientos al Sheet (cada hora)» → **Add another trigger** → **API** → **Generate token**. Copia la URL y el token (el token se muestra una sola vez).
  2. En Netlify → Project configuration → Environment variables, crea `ROUTINE_FIRE_URL` (la URL) y `ROUTINE_FIRE_TOKEN` (el token). Marca el token como secreto.
  3. Si un día falla con «el token no es válido», genera uno nuevo en Claude y reemplázalo en Netlify.

Cada toque del botón es una ejecución de Claude (cuenta en el uso de la suscripción); la tarea acepta hasta 30 ejecuciones por hora.

## Asesor

Responde con lo que pasa hoy, sin pronósticos (lógica en `public/calc.js`: `asesor` y `puedoGastar`):
- **Plata real para variables:** lo menor entre lo que queda del presupuesto de variables y la plata libre de hoy. Plata libre de cada uno = sus cuentas y efectivo − lo que toca pagar de sus tarjetas (columna «Próximo pago» de la pestaña Saldos + compras posteriores) − su parte de la tarjeta familiar (según el % de la hoja de presupuesto) − pagos de la casa que le faltan − sus fijos y ahorros que faltan − su parte del colchón (fila opcional «Colchón» en la hoja de presupuesto). Para la familia se suma la de los dos.
- **¿Puedo gastar…?** Eliges el ítem (p. ej. Fines de semana) y, si quieres, el monto. Responde Sí / Sí, si dejan de gastar en otra cosa (y dice en qué) / No, y por qué.
- **Qué hacer hoy:** pagos de la casa vencidos o por vencer, ítems donde no se debe gastar más, recortes para cubrir lo que se pasó y movimientos por clasificar.
- Lo **Must** y lo fijo nunca se usan para otra cosa. Lo que ya se pasó se cubre en este orden: Want variable → Need variable → Want fijo → ahorro Want → ahorro Need. Un gasto nuevo sale de su ítem y, si no alcanza, solo de otros Want/Need variables (de ahorros solo si el gasto es Must).
- Must/Need/Want sale de la hoja de presupuesto. Fijo/variable sale de la pestaña «TC Familia»; para el resto hay una propuesta en `lib/datos.js` que se cambia agregando la columna «Fijo o variable» en la pestaña «Vencimientos» de la hoja de movimientos.

## Clasificación

La tarea de cada hora clasifica con la pestaña «Reglas» de la hoja de movimientos (sacada del histórico de Wallet y de diciembre) y aprende sola: cuando alguien corrige un ítem en la app, agrega la regla. El prompt de la tarea vive solo en la tarea programada de Claude: no se guarda aquí porque el repo es público y el prompt tiene correos y números de cuenta.

Sub-ítems que suman en su ítem padre: «Almuerzos y otros JS» y «Motilada + Barba» → Entretenimiento JS; «Almuerzos y otros Paula» → Entretenimiento Paula; clases y torneos de tenis → Deporte Paula.

Una transferencia **recibida** con un ítem del presupuesto es un reembolso y resta de ese ítem (ej.: los $130.000 que Paula le pasa a Juanse para EPM).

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
