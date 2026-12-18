# QA de Famparis

## Cómo probar antes de subir a `main`

1. `npm test`: datos, sesión, funciones de Netlify (con Google simulado), adaptador del artefacto y página generada.
2. `node tools/artefacto/build.js` y subir `dist/famparis-claude.html` como `index.html` del artefacto «Famparis movimientos».
3. Abrir el artefacto en Claude y revisar: Métricas, Movimientos (clasificar uno), Pagos, Presupuestos y «Actualizar ahora».
4. Subir a una rama, revisar y luego pasar a `main` (una sola publicación en Netlify).

Las pruebas de navegador de esta ronda se hicieron con un servidor local y una copia de los datos de diciembre; esos datos no se guardan en el repo porque es público.

## Corregido (diciembre 2026)

- Lecturas a Google: ~60/min por pestaña (el límite de la cuenta de servicio) → ~2 por actualización.
- Transferencias internas enviadas se mostraban como entrada (+).
- Barra de pestañas en dos filas y flotando a media pantalla; casillas de alertas en 4 columnas para 3.
- Gasto en efectivo invisible si la fecha llegaba como número serial en texto.
- «Diciembre De 2026» → «Diciembre de 2026».
- Recarga perdida si se pedía mientras otra estaba en curso.

## Decidido (17-dic-2026)

1. «Almuerzos y otros JS» y «Motilada + Barba» suman en Entretenimiento JS (alias en `lib/datos.js`; el prompt de la tarea también los manda a Entretenimiento JS).
2. EPM: lo recibido con un ítem resta de ese ítem. Paula: $130.000 como Epm; Juanse: la transferencia recibida de $130.000 como Epm y su pago de $621.895 como Epm. Total EPM = $621.895; Pagos de la casa: Paula $130.000, JS $491.895.
3. La clave de Netlify se queda como está (app interna familiar, simple).
4. «Actualizar ahora» en Netlify lanza la tarea de correos (función `sincronizar`).

## Pendiente

- `netlify/functions/_lib.js` se publica también como función (no expone datos; responde error).
- «Fijo o variable» es una propuesta para los ítems que no están en «TC Familia»: confirmarla en Vencimientos.
