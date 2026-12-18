'use strict';
// Genera la página de la versión en Claude (artefacto "Famparis movimientos") a partir del mismo código de Netlify.
// Uso: node tools/artefacto/build.js [salida]   (por defecto dist/famparis-claude.html)
// La página resultante es public/index.html con los scripts en línea y, antes de app.js,
// lib/datos.js + tools/artefacto/adaptador.js (conectores de Claude en lugar de /api/*).
const fs = require('fs');
const path = require('path');
const R = path.join(__dirname, '..', '..');
const leer = (p) => fs.readFileSync(path.join(R, p), 'utf8');
const enLinea = (js) => '<script>\n' + js.replace(/<\/script/gi, '<\\/script') + '\n</script>';

function construir() {
  let html = leer('public/index.html');
  const quitar = [
    /<link rel="manifest"[^>]*>\n/, /<link rel="apple-touch-icon"[^>]*>\n/, /<link rel="icon"[^>]*>\n/,
    /<meta name="robots"[^>]*>\n/
  ];
  for (const r of quitar) { if (!r.test(html)) throw new Error('No encontré ' + r + ' en public/index.html'); html = html.replace(r, ''); }
  html = html.replace('<title>Presupuesto Famparis</title>', '<title>Famparis movimientos</title>\n<meta name="claude:search" content="Presupuesto familiar Famparis: saldos, consumo del presupuesto con alertas al 50, 75 y 100 %, movimientos del mes de Juanse y Paula para clasificar, pagos de la casa y gastos en efectivo. Lee y escribe el Google Sheet de movimientos y tiene un botón Actualizar ahora que trae los correos del banco al momento.">');
  const scripts = '<script src="/calc.js"></script>\n<script src="/app.js"></script>';
  if (!html.includes(scripts)) throw new Error('Cambió la forma de cargar los scripts en public/index.html');
  // Con una función: el código trae '$' y String.replace interpreta "$'" y "$&" en un texto de reemplazo.
  const enLineaTodo = [
    enLinea(leer('lib/datos.js')),
    enLinea(leer('public/calc.js')),
    enLinea(leer('tools/artefacto/adaptador.js')),
    enLinea(leer('public/app.js'))
  ].join('\n');
  html = html.replace(scripts, () => enLineaTodo);
  // Si la página se actualiza mientras alguien llena el gasto en efectivo, se recupera lo escrito (solo en Claude).
  html = html.replace('</body>', () => leer('tools/artefacto/hot.html') + '</body>');
  if (/(src|href)="\//.test(html)) throw new Error('Quedó una ruta absoluta que no funciona en el artefacto');
  return html.replace(/^<!doctype html>\n?/i, '<!DOCTYPE html>\n<!-- Generado por tools/artefacto/build.js desde el repo Famparis. No editar a mano. -->\n');
}

if (require.main === module) {
  const salida = path.resolve(process.argv[2] || path.join(R, 'dist', 'famparis-claude.html'));
  fs.mkdirSync(path.dirname(salida), {recursive: true});
  fs.writeFileSync(salida, construir());
  console.log('Listo:', path.relative(process.cwd(), salida));
}
module.exports = {construir};
