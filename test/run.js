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

  // sincronizar: validaciones y disparo simulado
  const S = require('../netlify/functions/sincronizar.js');
  const sin = S.handler;
  assert.strictEqual((await sin({httpMethod: 'POST', headers: {}})).statusCode, 401);
  assert.strictEqual((await sin({httpMethod: 'GET', headers: h})).statusCode, 405);
  assert.strictEqual((await sin({httpMethod: 'POST', headers: h})).statusCode, 503);
  assert.ok(S._corriendoAutomatica(Date.UTC(2026, 11, 18, 3, 16)));
  assert.ok(!S._corriendoAutomatica(Date.UTC(2026, 11, 18, 3, 40)));
  process.env.ROUTINE_FIRE_URL = 'https://api.anthropic.com/v1/claude_code/routines/trig_abc/fire';
  process.env.ROUTINE_FIRE_TOKEN = 'sk-ant-oat01-prueba';
  const realNow = Date.now; Date.now = () => Date.UTC(2026, 11, 18, 3, 40);
  const disparos = [];
  global.fetch = async (u, o) => { disparos.push([u, o]); return {ok: true, status: 200, json: async () => ({type: 'routine_fire'})}; };
  assert.strictEqual((await sin({httpMethod: 'POST', headers: h})).statusCode, 200);
  assert.strictEqual(disparos[0][0], process.env.ROUTINE_FIRE_URL);
  assert.strictEqual(disparos[0][1].headers.authorization, 'Bearer sk-ant-oat01-prueba');
  assert.strictEqual(disparos[0][1].headers['anthropic-beta'], 'experimental-cc-routine-2026-04-01');
  assert.strictEqual((await sin({httpMethod: 'POST', headers: h})).statusCode, 429); // no dos seguidas
  assert.strictEqual(disparos.length, 1);
  Date.now = () => Date.UTC(2026, 11, 18, 3, 50);
  global.fetch = async () => ({ok: false, status: 401, text: async () => 'no'});
  const malTok = await sin({httpMethod: 'POST', headers: h});
  assert.strictEqual(malTok.statusCode, 502); assert.match(JSON.parse(malTok.body).mensaje, /token/);
  Date.now = () => Date.UTC(2026, 11, 18, 3, 17); S._reiniciar();
  assert.strictEqual((await sin({httpMethod: 'POST', headers: h})).statusCode, 409);
  Date.now = realNow;
  console.log('Todas las pruebas pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
