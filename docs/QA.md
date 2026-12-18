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

## Pendiente de decisión

1. La tarea de cada hora usa «Almuerzos y otros JS» y «Motilada + Barba», que no están en la lista de ítems de la app (`lib/datos.js`): saldrían como «Por clasificar». Opción: contarlos dentro de «Entretenimiento JS».
2. EPM se cuenta doble en diciembre: la transferencia de Paula (130.000) está como EPM y el pago completo de Juanse (621.895) también.
3. La clave de Netlify solo tiene una espera de 0,8 s por intento fallido; usar una clave larga.
4. `netlify/functions/_lib.js` se publica también como función (no expone datos; responde error).
