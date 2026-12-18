'use strict';
// Pruebas de la versión en Claude: adaptador de conectores y página generada.
const assert = require('assert');
const D = require('../lib/datos.js');
const {crearAPI} = require('../tools/artefacto/adaptador.js');
const {construir} = require('../tools/artefacto/build.js');

const nombres = {};
D.SEGUIR.forEach(([, its]) => its.forEach((i) => { nombres[i] = '-$100.000,00'; }));
const PRES = [[], ...Object.entries(nombres)];
const MOV = [['Fecha', 'Banco', 'Tarjeta/Cuenta', 'Descripción', 'Monto', 'Tipo', 'Categoría', 'Hora', 'En Wallet', 'Revisar', 'Titular'],
  ['10/12/2026', 'DAVIbank', 'Visa', 'D1', '10.000', 'Compra', 'Mercado', '9:00'],
  ['11/12/2026', 'DAVIbank', 'Visa', 'AMAZON', '50.000', 'Compra', '', '10:00', '', 'Sí']];
const SAL = [['Cuenta', 'Saldo', 'Fecha', 'Hora', 'Tipo'], ['TC DAVIbank', '-$1.000', '01/12/2026', '08:00', 'Tarjeta']];

function falso(opts) {
  const o = opts || {}; const llamadas = [];
  const mcp = {
    async callTool(servidor, herramienta, entrada) {
      llamadas.push([servidor, herramienta, entrada]);
      if (o.falla && o.falla(servidor, herramienta, entrada)) throw Object.assign(new Error(o.mensaje || 'tool_error: boom'), {code: 'tool_error'});
      if (herramienta === 'get_spreadsheet') return {payload: {content: {sheets: ['2026-11', '2026-12', 'Saldos', 'Vencimientos'].map((title) => ({properties: {title}}))}}};
      if (herramienta === 'get_values') {
        const r = entrada.range;
        if (entrada.spreadsheetId === '11V5eaRgw1JsZgDE0FC0E4QQ6J3t28AatC3md3iolziE') return {payload: {values: PRES}};
        if (r.startsWith('Saldos')) return {payload: {values: SAL}};
        if (r.startsWith('Vencimientos')) return {payload: {values: [['Ítem', 'Día del mes', 'Se descuenta solo de'], ['Cuota Castropol', '', 'JS']]}};
        if (/!D3:E3$/.test(r)) return {payload: JSON.stringify({values: [['AMAZON', '50.000']]})}; // texto JSON, también debe entenderse
        return {payload: {range: r, values: MOV}};
      }
      return {payload: {}};
    }
  };
  let t = Date.UTC(2026, 11, 17, 20);
  const almacen = new Map();
  const api = crearAPI({Datos: D, mcp: () => (o.sinMcp ? null : mcp), ahora: () => t, almacen: {getItem: (k) => almacen.get(k), setItem: (k, v) => almacen.set(k, v)}});
  return {api, llamadas, avanzar: (ms) => { t += ms; }};
}

(async () => {
  // data
  let F = falso();
  let r = await F.api.llamar('data', {query: {mes: ''}});
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  assert.strictEqual(r.data.mes, '2026-12');
  assert.deepStrictEqual(r.data.meses, ['2026-11', '2026-12']);
  assert.strictEqual(r.data.movimientos.length, 2);
  assert.strictEqual(r.data.saldos[0].actual, -1000 - 10000 - 50000, 'compras de la TC después del saldo base');
  assert.strictEqual(r.data.especiales.length, 5);
  const lecturas1 = F.llamadas.length;
  assert.ok(F.llamadas.every(([s]) => s === 'Google Sheets'));
  assert.ok(F.llamadas.some(([, , e]) => e.range === "'Presupuesto famparis'!B1:H140"));
  const r2 = await F.api.llamar('data', {query: {mes: '2026-12', v: r.data.v}});
  assert.deepStrictEqual(r2.data, {unchanged: true, v: r.data.v});
  assert.strictEqual(F.llamadas.length, lecturas1, 'dentro de la caché no vuelve a leer');
  await F.api.llamar('data', {query: {mes: '2026-12', forzar: '1'}});
  assert.ok(F.llamadas.length > lecturas1, 'forzar vuelve a leer');
  assert.strictEqual((await F.api.llamar('login', {body: {password: 'x'}})).status, 200);

  // categorizar
  assert.strictEqual((await F.api.llamar('categorizar', {body: {mes: '2026-12', fila: 3, descripcion: 'AMAZON', categoria: '=HACK()'}})).status, 400);
  assert.strictEqual((await F.api.llamar('categorizar', {body: {mes: 'x', fila: 3}})).status, 400);
  assert.strictEqual((await F.api.llamar('categorizar', {body: {mes: '2026-12', fila: 3, descripcion: 'OTRA', categoria: 'Salud'}})).status, 409);
  F.llamadas.length = 0;
  r = await F.api.llamar('categorizar', {body: {mes: '2026-12', fila: 3, descripcion: 'AMAZON', categoria: 'Compras Casa'}});
  assert.strictEqual(r.status, 200);
  const esc = F.llamadas.filter(([, h]) => h === 'update_values').map(([, , e]) => [e.range, e.values[0][0]]);
  assert.deepStrictEqual(esc, [['2026-12!G3', 'Compras Casa'], ['2026-12!J3', '']]);

  // agregar efectivo
  F.llamadas.length = 0;
  const base = {titular: 'JS', monto: 12000, descripcion: '  =SUM(A1)  almuerzo ', categoria: 'Mercado', fecha: '2026-12-17', hora: '13:05'};
  r = await F.api.llamar('agregar', {body: base});
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  const ap = F.llamadas.find(([, h]) => h === 'append_values')[2];
  assert.strictEqual(ap.range, '2026-12!A:K');
  assert.deepStrictEqual(ap.values[0], [46373, 'Efectivo', 'Efectivo JS', 'SUM(A1) almuerzo', 12000, 'Gasto en efectivo', 'Mercado', '13:05', '', '', 'Juanse']);
  assert.strictEqual((await F.api.llamar('agregar', {body: Object.assign({}, base, {monto: 1.5})})).status, 400);
  assert.strictEqual((await F.api.llamar('agregar', {body: Object.assign({}, base, {titular: 'Otro'})})).status, 400);
  assert.strictEqual((await F.api.llamar('agregar', {body: Object.assign({}, base, {fecha: '2027-01-02'})})).status, 409);
  assert.strictEqual((await F.api.llamar('agregar', {body: Object.assign({}, base, {categoria: 'Inventado'})})).status, 400);

  // Actualizar ahora: lanza la tarea una vez y respeta la espera de 2 minutos
  F.llamadas.length = 0;
  let s = await F.api.sincronizar();
  assert.ok(s.ok && s.seguirMs.length, JSON.stringify(s));
  assert.deepStrictEqual(F.llamadas, [['Claude Code Remote', 'fire_trigger', {trigger_id: 'trig_01DgNygpZVXxGDYBzk3c4Qnt'}]]);
  F.avanzar(30000);
  s = await F.api.sincronizar();
  assert.strictEqual(F.llamadas.length, 1, 'no se lanza dos veces seguidas');
  assert.ok(/Ya pedí/.test(s.mensaje));
  F.avanzar(2 * 60000);
  await F.api.sincronizar();
  assert.strictEqual(F.llamadas.length, 2);

  // Errores de conectores
  F = falso({falla: (srv) => srv === 'Claude Code Remote', mensaje: 'server_not_connected'});
  s = await F.api.sincronizar();
  assert.ok(!s.ok && /Falta permiso/.test(s.mensaje), s.mensaje);
  F = falso({falla: () => true, mensaje: 'HTTP 429 quota exceeded'});
  r = await F.api.llamar('data', {query: {}});
  assert.strictEqual(r.status, 429);
  F = falso({sinMcp: true});
  r = await F.api.llamar('data', {query: {}});
  assert.strictEqual(r.status, 503); assert.ok(/conectores/.test(r.data.error));

  // Página generada
  const html = construir();
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('id="btnActualizar"'));
  assert.ok(!/(src|href)="\//.test(html));
  const orden = ['root.Datos = api', 'root.Calc = api', 'root.FAMPARIS_API', "const API = window.FAMPARIS_API"].map((t) => html.indexOf(t));
  assert.ok(orden.every((x, i) => x > 0 && (i === 0 || x > orden[i - 1])), 'orden de scripts ' + orden);
  // El código en línea debe ser idéntico al original (sin sustituciones de '$' de String.replace)
  for (const f of ['public/app.js', 'public/calc.js', 'lib/datos.js', 'tools/artefacto/adaptador.js']) {
    assert.ok(html.includes(require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8')), f + ' no quedó idéntico en la página');
  }
  const vm = require('vm'); const scripts = html.match(/<script>\n([\s\S]*?)\n<\/script>/g);
  assert.strictEqual(scripts.length, 4);
  scripts.forEach((x) => new vm.Script(x.slice(9, -10)));
  console.log('Pruebas del artefacto pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
