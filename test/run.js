'use strict';
const assert = require('assert');
const Calc = require('../public/calc.js');
process.env.SESSION_SECRET = 'prueba'; process.env.APP_PASSWORD = 'clave';
const L = require('../netlify/functions/_lib.js');

// Presupuesto
const nombres = {};
L.SEGUIR.forEach(([, its]) => its.forEach((i) => { nombres[i] = '-$100.000,00'; }));
nombres['Aporte capital extra castropol'] = '$0,00';
const pres = L.parsePresupuesto([[], ...Object.entries(nombres)]);
assert.strictEqual(pres.length, L.itemsPermitidos().length - L.ESPECIALES.length);
assert.throws(() => L.parsePresupuesto([['Mercado', '-$1,00']]), /No encontré/);

// Movimientos
const mov = L.parseMovimientos([
  ['Fecha', 'Banco', 'Tarjeta/Cuenta', 'Descripción', 'Monto', 'Tipo', 'Categoría', 'Hora', 'En Wallet', 'Revisar'],
  ['06/12/2026', 'DAVIbank', 'Visa', 'FLYPASS', '26.520', 'Compra', 'Taxis , parking y peajes', '9:08:10', '', 'Sí'],
  [46364, 'Bancolombia', 'x', 'Pago tarjeta', '2.726.830', 'Pago tarjeta', 'Pago tarjeta'],
  ['', '', '', '', '', '', ''],
  ['07/12/2026', 'Bancolombia', 'x', 'Transferencia recibida de Paula', '126.830', 'Transferencia recibida', 'Interno']
]);
assert.strictEqual(mov.length, 3);
assert.strictEqual(mov[0].fecha, '2026-12-06'); assert.strictEqual(mov[0].monto, 26520); assert.strictEqual(mov[0].fila, 2);
assert.strictEqual(mov[1].fecha, '2026-12-08'); assert.strictEqual(mov[1].monto, 2726830);

// Cálculos
const cons = Calc.consumo(pres, [{categoria: 'Salud', monto: 150000}, {categoria: 'Mercado', monto: 60000}, {categoria: 'Pago tarjeta', monto: 9e6}]);
const salud = cons.find((c) => c.item === 'Salud');
assert.strictEqual(salud.pct, 150); assert.strictEqual(salud.nivel, 100);
assert.strictEqual(cons.find((c) => c.item === 'Mercado').nivel, 50);
const res = Calc.resumen(cons, [{categoria: 'Salud', monto: 150000, tipo: 'Compra', fecha: '2026-12-01'}, {categoria: '', monto: 5000, tipo: 'Compra', fecha: '2026-12-02'}, {categoria: '', monto: 7, tipo: 'Transferencia recibida', fecha: '2026-12-03'}], L.ESPECIALES);
assert.strictEqual(res.sin_clasificar_n, 1); assert.strictEqual(res.alertas_100, 1); assert.strictEqual(res.ultima, '2026-12-03');

// Sesión
const cookie = L.crearCookie().split(';')[0];
assert.ok(L.autenticado({headers: {cookie}}));
assert.ok(!L.autenticado({headers: {cookie: cookie.slice(0, -2) + 'zz'}}));
assert.ok(!L.autenticado({headers: {}}));

// login
(async () => {
  const login = require('../netlify/functions/login.js').handler;
  const ok = await login({httpMethod: 'POST', body: JSON.stringify({password: 'clave'})});
  assert.strictEqual(ok.statusCode, 200); assert.ok(ok.headers['set-cookie'].includes('HttpOnly'));
  const mal = await login({httpMethod: 'POST', body: JSON.stringify({password: 'otra'})});
  assert.strictEqual(mal.statusCode, 401);

  // categorizar: validaciones sin tocar Google
  const cat = require('../netlify/functions/categorizar.js').handler;
  const h = {cookie};
  assert.strictEqual((await cat({httpMethod: 'POST', headers: {}, body: '{}'})).statusCode, 401);
  assert.strictEqual((await cat({httpMethod: 'POST', headers: h, body: JSON.stringify({mes: 'x', fila: 3})})).statusCode, 400);
  assert.strictEqual((await cat({httpMethod: 'POST', headers: h, body: JSON.stringify({mes: '2026-12', fila: 3, categoria: '=HYPERLINK()'})})).statusCode, 400);
  assert.strictEqual((await require('../netlify/functions/data.js').handler({headers: {}})).statusCode, 401);

  // categorizar con Google simulado
  const llamadas = [];
  L.leerValores = async () => [['FLYPASS', '26520']];
  L.hojas = async (u, o) => { llamadas.push([u, o]); return {}; };
  const r = await cat({httpMethod: 'POST', headers: h, body: JSON.stringify({mes: '2026-12', fila: 5, descripcion: 'FLYPASS', categoria: 'Salud'})});
  assert.strictEqual(r.statusCode, 200);
  assert.deepStrictEqual(llamadas[0][1].data.data.map((d) => d.range), ['2026-12!G5', '2026-12!J5']);
  const r2 = await cat({httpMethod: 'POST', headers: h, body: JSON.stringify({mes: '2026-12', fila: 5, descripcion: 'OTRA COSA', categoria: 'Salud'})});
  assert.strictEqual(r2.statusCode, 409);

  // Fecha serial escrita como texto (gasto en efectivo guardado en una celda sin formato de fecha)
  assert.strictEqual(L.fechaDe('46373'), '2026-12-17');
  assert.strictEqual(L.fechaDe(46373), '2026-12-17');
  assert.strictEqual(L.fechaDe('17/12/2026'), '2026-12-17');
  assert.strictEqual(L.fechaDe('123'), null);
  assert.strictEqual(L.parseMovimientos([['Fecha', 'Monto', 'Categoría'], ['46373', '5000', '']])[0].fecha, '2026-12-17');

  // data: 2 lecturas por actualización (presupuesto + batchGet de movimientos), caché compartida y respaldo si batchGet falla
  const data = require('../netlify/functions/data.js');
  const lect = [];
  const hojaMov = [['Fecha', 'Banco', 'Tarjeta/Cuenta', 'Descripción', 'Monto', 'Tipo', 'Categoría', 'Hora'], ['10/12/2026', 'DAVIbank', 'Visa', 'D1', '10.000', 'Compra', 'Mercado', '9:00']];
  const presVals = [[], ...Object.entries(nombres)];
  L.listarMeses = async () => { lect.push('meta'); return ['2026-11', '2026-12']; };
  L.leerValores = async (id, r) => { lect.push(r); return id === L.BUD_ID ? presVals : r.startsWith('Saldos') ? [] : r.startsWith('Vencimientos') ? [] : hojaMov; };
  L.leerVarios = async (id, rs) => { lect.push(rs.join('|')); return [hojaMov, [], []]; };
  const d1 = await data.handler({headers: h, queryStringParameters: {}});
  assert.strictEqual(d1.statusCode, 200);
  const b1 = JSON.parse(d1.body); assert.strictEqual(b1.mes, '2026-12'); assert.strictEqual(b1.movimientos.length, 1);
  assert.deepStrictEqual(lect.filter((x) => x !== 'meta').length, 2);
  const d2 = await data.handler({headers: h, queryStringParameters: {mes: '2026-12', v: b1.v}});
  assert.deepStrictEqual(JSON.parse(d2.body), {unchanged: true, v: b1.v});
  assert.strictEqual(lect.filter((x) => x !== 'meta').length, 2, 'la segunda consulta usa la caché');
  await data.handler({headers: h, queryStringParameters: {mes: '2026-12', forzar: '1'}});
  assert.strictEqual(lect.filter((x) => x !== 'meta').length, 4, 'forzar=1 vuelve a leer');
  L.leerVarios = async () => { throw new Error('Unable to parse range: Saldos!A1:F20'); };
  data.limpiar('2026-12');
  const d3 = await data.handler({headers: h, queryStringParameters: {mes: '2026-12'}});
  assert.strictEqual(d3.statusCode, 200, 'si falta una pestaña opcional, se lee por partes');
  L.leerValores = async () => { const e = new Error('Quota exceeded'); e.code = 429; throw e; };
  data.limpiar('2026-12');
  assert.strictEqual((await data.handler({headers: h, queryStringParameters: {mes: '2026-12'}})).statusCode, 429);

  // Artefacto: el adaptador y el HTML generado
  require('./artefacto.js');
  require('./asesor.js');
  require('./saldos-paula.js');
  console.log('Todas las pruebas pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
