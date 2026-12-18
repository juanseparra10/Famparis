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

// Asesor
{
  const P = [
    {item: 'Mercado', grupo: 'Casa', seccion: 'Familia', presupuesto: 1000, tipo: 'Variable', prioridad: 'Must'},
    {item: 'Fines de semana', grupo: 'Gastos variables', seccion: 'Familia', presupuesto: 500, tipo: 'Variable', prioridad: 'Need'},
    {item: 'Regalos', grupo: 'Gastos variables', seccion: 'Familia', presupuesto: 100, tipo: 'Variable', prioridad: 'Want'},
    {item: 'Netflix', grupo: 'Casa', seccion: 'Familia', presupuesto: 40, tipo: 'Fijo', prioridad: 'Need'},
    {item: 'Vacaciones', grupo: 'Ahorro familia', seccion: 'Familia', presupuesto: 300, tipo: 'Variable', prioridad: 'Want'},
    {item: 'Entretenimiento JS', grupo: 'Personal JS', seccion: 'JS', presupuesto: 200, tipo: 'Variable', prioridad: 'Want'}
  ];
  const C = Calc.consumo(P, [{categoria: 'Mercado', monto: 1200}, {categoria: 'Fines de semana', monto: 100}, {categoria: 'Entretenimiento JS', monto: 50}]);
  // Sin saldos: solo presupuesto. Familia: quedan 400 + 100 en variables, menos 200 que se pasó Mercado = 300.
  let A = Calc.asesor(C, [], {}, '2026-12-17');
  const fam = A.bolsas.find((b) => b.bolsa === 'Familia');
  assert.strictEqual(fam.restante, 500); assert.strictEqual(fam.exceso, 200); assert.strictEqual(fam.puede, 300);
  assert.strictEqual(A.compromisosPend, 40); // Netflix (Fijo); Mercado ya se pasó; Vacaciones es ahorro variable
  assert.strictEqual(A.bolsas.find((b) => b.bolsa === 'JS').puede, 150);
  assert.strictEqual(Calc.puedoGastar(A, C, 'Fines de semana', 300).nivel, 'si');
  assert.strictEqual(Calc.puedoGastar(A, C, 'Regalos', 250).nivel, 'ojo');
  assert.strictEqual(Calc.puedoGastar(A, C, 'Regalos', 400).nivel, 'no');
  // Quedan 400 en Fines de semana, pero la familia solo tiene 300 libres (Mercado se pasó 200).
  assert.strictEqual(Calc.puedoGastar(A, C, 'Fines de semana', 350).nivel, 'ojo');
  const C2 = Calc.consumo(P, [{categoria: 'Mercado', monto: 1750}]);
  assert.strictEqual(Calc.puedoGastar(Calc.asesor(C2, [], {}, '2026-12-17'), C2, 'Fines de semana', 100).nivel, 'no');
  assert.deepStrictEqual(Calc.asesor(C2, [], {}, '2026-12-17').recortes.map((r) => r.item), ['Regalos', 'Fines de semana']); // faltan 150: Regalos (Want, 100) y luego Fines de semana (Need)
  // Con saldos: 1.000 en cuentas, tarjeta con próximo pago 800, compromisos 40 → caja 160 limita.
  A = Calc.asesor(C, [{cuenta: 'Bancolombia JS', tipo: 'Cuenta', actual: 1000}, {cuenta: 'TC', tipo: 'Tarjeta', actual: -5000, proximo: 800}], {}, '2026-12-17');
  assert.strictEqual(A.caja, 160); assert.strictEqual(A.bolsas[0].puede, 160); assert.ok(A.bolsas[0].limitaCaja);
  assert.strictEqual(Calc.puedoGastar(A, C, 'Fines de semana', 300).nivel, 'no');
  // Caja negativa: recorta primero Want y luego Need.
  // Sin «Próximo pago» la caja se muestra pero no limita.
  A = Calc.asesor(C, [{cuenta: 'TC', tipo: 'Tarjeta', actual: -100}], {}, '2026-12-17');
  assert.ok(!A.cajaManda); assert.strictEqual(A.bolsas[0].puede, 300); assert.strictEqual(A.falta, 0);
  assert.strictEqual(Calc.puedoGastar(A, C, 'Fines de semana', 300).nivel, 'ojo');
  A = Calc.asesor(C, [{cuenta: 'TC', tipo: 'Tarjeta', actual: -100, proximo: 100}], {}, '2026-12-17');
  assert.strictEqual(A.caja, -140); assert.strictEqual(A.falta, 140); assert.deepStrictEqual(A.recortes.map((r) => r.item), ['Entretenimiento JS']);
  A = Calc.asesor(C, [{cuenta: 'TC', tipo: 'Tarjeta', actual: -400, proximo: 400}], {}, '2026-12-17');
  assert.deepStrictEqual(A.recortes.map((r) => r.item), ['Entretenimiento JS', 'Regalos', 'Fines de semana']);
  // Clasificación desde la hoja (columnas D y E) y por defecto para los personales.
  const nombres2 = {}; L.SEGUIR.forEach(([, its]) => its.forEach((i) => { nombres2[i] = ['-$100.000,00']; }));
  nombres2['Netflix'] = ['-$38.900,00', '', 'Fijo', 'Need'];
  const pp = L.parsePresupuesto([[], ...Object.entries(nombres2).map(([k, v]) => [k, v[0], v[2], v[3]])]);
  const nf = pp.find((x) => x.item === 'Netflix'); assert.strictEqual(nf.tipo, 'Fijo'); assert.strictEqual(nf.prioridad, 'Need');
  assert.strictEqual(pp.find((x) => x.item === 'Carro a Paula').prioridad, 'Must');
  assert.strictEqual(L.parseSaldos([['Cuenta', 'Saldo', 'Fecha', 'Hora', 'Tipo', 'Próximo pago'], ['TC', '-$9.000', '16/12/2026', '12:41', 'Tarjeta', '$2.500']])[0].proximo, 2500);
}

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
  console.log('Todas las pruebas pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
