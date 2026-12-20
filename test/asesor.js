'use strict';
// Pruebas de: alias de sub-ítems, reembolsos (EPM), naturaleza fijo/variable, Asesor y botón de Netlify.
const assert = require('assert');
const D = require('../lib/datos.js');
const Calc = require('../public/calc.js');

// Alias: lo que llegue como «Almuerzos y otros JS» o «Motilada + Barba» suma en Entretenimiento JS
const mv = D.parseMovimientos([['Fecha', 'Monto', 'Categoría'], ['01/12/2026', '10.000', 'Almuerzos y otros JS'], ['02/12/2026', '5.000', 'Motilada + Barba']]);
assert.deepStrictEqual(mv.map((m) => m.categoria), ['Entretenimiento JS', 'Entretenimiento JS']);

// Tipo Must/Need/Want e ingresos desde la hoja
const pres = D.parsePresupuesto([[], ['Ingresos', '$10.000.000,00'], ...D.SEGUIR.reduce((a, [, its]) => a.concat(its), []).map((i) => [i, '-$100.000,00', '', i === 'Regalos' ? 'Want' : i === 'Fines de semana' ? 'Need' : i === 'Seguro carro' ? 'Must' : ''])]);
assert.strictEqual(pres.find((p) => p.item === 'Regalos').tipo, 'Want');
assert.strictEqual(D.parseIngresos([['Ingresos', '$25.526.434,00']]), 25526434);

// Naturaleza: la hoja manda sobre la propuesta
const nat = D.parseNaturaleza([['Ítem', 'Día del mes', 'Se descuenta solo de', 'Fijo o variable'], ['Salud', '', '', 'Fijo']]);
assert.deepStrictEqual(nat.Salud, {valor: 'Fijo', origen: 'hoja'});
assert.strictEqual(nat.Mercado.origen, 'hoja');
assert.strictEqual(nat['Epm (1132128)'].origen, 'propuesta');
const nat2 = D.parseNaturaleza([], [['Epm (1132128)', '-$700.000,00', 'Fijo', 'Must'], ['Salud', '-$200.000,00', 'Variable', 'Need']]);
assert.deepStrictEqual(nat2['Epm (1132128)'], {valor: 'Fijo', origen: 'presupuesto'}, 'la columna D del presupuesto manda');

// EPM: Paula le pasa $130.000 a Juanse para EPM; Juanse paga $621.895
const epm = [{item: 'Epm (1132128)', grupo: 'Casa', seccion: 'Familia', presupuesto: 700000, tc: 0, paula: 130000, js: 570000, tipo: 'Must'}];
const movsEpm = [
  {categoria: 'Epm (1132128)', monto: 130000, tipo: 'Transferencia enviada', banco: 'Bancolombia', titular: 'Paula'},
  {categoria: 'Epm (1132128)', monto: 130000, tipo: 'Transferencia recibida', banco: 'Bancolombia', titular: 'JS'},
  {categoria: 'Epm (1132128)', monto: 621895, tipo: 'Pago QR', banco: 'Bancolombia', titular: 'JS'}
];
const cEpm = Calc.consumo(epm, movsEpm);
assert.strictEqual(cEpm[0].gastado, 621895, 'EPM cuenta lo que realmente se pagó');
const pg = Calc.pagos(cEpm, movsEpm, {}, '2026-12-17', '2026-12', {});
const it = (q) => pg.pagadores.find((x) => x.id === q).items[0];
assert.strictEqual(it('paula').pagado, 130000); assert.strictEqual(it('paula').pendiente, 0);
assert.strictEqual(it('js').pagado, 491895); assert.strictEqual(it('js').pendiente, 570000 - 491895);

// Asesor: Regalos se pasó; se cubre con Want variable primero, luego Need variable; Must intocable; sin pronósticos
const base = [
  {item: 'Regalos', grupo: 'G', seccion: 'Familia', presupuesto: 50000, tipo: 'Want'},
  {item: 'Compras Casa', grupo: 'G', seccion: 'Familia', presupuesto: 150000, tipo: 'Want'},
  {item: 'Fines de semana', grupo: 'G', seccion: 'Familia', presupuesto: 500000, tipo: 'Need'},
  {item: 'Seguro carro', grupo: 'T', seccion: 'Familia', presupuesto: 344054, tipo: 'Must'},
  {item: 'Mercado', grupo: 'C', seccion: 'Familia', presupuesto: 1000000, tipo: 'Must'},
  {item: 'Vacaciones', grupo: 'A', seccion: 'Familia', presupuesto: 300000, tipo: 'Want'},
  {item: 'Entretenimiento JS', grupo: 'P', seccion: 'JS', presupuesto: 225000, tipo: ''},
  {item: 'Ahorro personal JS', grupo: 'A', seccion: 'JS', presupuesto: 300000, tipo: ''}
];
const movs = [
  {categoria: 'Regalos', monto: 150000, tipo: 'Compra'},        // se pasó 100.000
  {categoria: 'Compras Casa', monto: 50000, tipo: 'Compra'},    // quedan 100.000 (Want variable)
  {categoria: 'Fines de semana', monto: 100000, tipo: 'Compra'},// quedan 400.000 (Need variable)
  {categoria: 'Mercado', monto: 900000, tipo: 'Compra'},        // quedan 100.000 (Must)
  {categoria: '', monto: 9000, tipo: 'Compra'}
];
const N = D.parseNaturaleza([]);
const A = Calc.asesor(Calc.consumo(base, movs), movs, {naturaleza: N, ingresos: 10000000, ahorros: D.AHORROS});
const F = A.secciones.find((x) => x.seccion === 'Familia');
assert.strictEqual(F.deficit, 100000);
assert.deepStrictEqual(F.recortes.map((r) => [r.item, r.quita]), [['Compras Casa', 100000]], 'primero Want variable');
assert.ok(!F.recortes.some((r) => r.item === 'Seguro carro' || r.item === 'Mercado'), 'Must nunca se recorta');
assert.strictEqual(F.falta, 0);
assert.strictEqual(F.saldo['Fines de semana'], 400000);
// ¿Puedo salir el fin de semana?
assert.deepStrictEqual(Calc.puedoGastar(F, 'Fines de semana', 300000).veredicto, 'si');
assert.strictEqual(Calc.puedoGastar(F, 'Fines de semana', 300000).queda, 100000);
assert.strictEqual(Calc.puedoGastar(F, 'Fines de semana', null).propio, 400000);
assert.strictEqual(Calc.puedoGastar(F, 'Fines de semana', null).maximo, 400000, 'Compras Casa ya quedó en cero');
const no = Calc.puedoGastar(F, 'Fines de semana', 500000);
assert.strictEqual(no.veredicto, 'no'); assert.strictEqual(no.faltaria, 100000);
// Un gasto Want puede moverse de un Need variable, pero nunca de Must ni de ahorros
const mov2 = Calc.puedoGastar(F, 'Regalos', 50000);
assert.strictEqual(mov2.veredicto, 'moviendo'); assert.deepStrictEqual(mov2.mover.map((m) => m.item), ['Fines de semana']);
// Un gasto Must (Mercado) puede usar ahorro Want si no alcanza con los variables
const mer = Calc.puedoGastar(F, 'Mercado', 700000);
assert.strictEqual(mer.veredicto, 'moviendo'); assert.deepStrictEqual(mer.mover.map((m) => m.item), ['Fines de semana', 'Vacaciones']);
// Si lo que se pasó no se alcanza a cubrir: no
const A2 = Calc.asesor(Calc.consumo(base, movs.concat([{categoria: 'Regalos', monto: 1000000, tipo: 'Compra'}])), movs, {naturaleza: N, ahorros: D.AHORROS});
const F2 = A2.secciones[0];
assert.ok(F2.falta > 0); assert.strictEqual(Calc.puedoGastar(F2, 'Fines de semana', 10000).veredicto, 'no');
assert.ok(F2.recortes.some((r) => r.item === 'Vacaciones'), 'para cubrir lo que ya se pasó sí se usa ahorro Want');
// Personal JS: libre = su variable
const J = A.secciones.find((x) => x.seccion === 'JS');
assert.strictEqual(J.libreTotal, 225000);
assert.strictEqual(Calc.puedoGastar(J, 'Entretenimiento JS', 300000).veredicto, 'no', 'un gasto personal no sale del ahorro');
assert.ok(A.supuestos.some((s) => s.item === 'Vacaciones'));

// Pagos dobles: Internet cobrado en la tarjeta y pagado desde la cuenta de Paula el mismo mes
{
  const P2 = [{item: 'Internet', grupo: 'Casa', seccion: 'Familia', presupuesto: 93648, tipo: 'Must'}, {item: 'Celulares', grupo: 'Casa', seccion: 'Familia', presupuesto: 82100, tipo: 'Must'},
    {item: 'Mercado', grupo: 'Casa', seccion: 'Familia', presupuesto: 1450000, tipo: 'Must'}];
  const M2 = [{fecha: '2026-12-05', categoria: 'Internet', monto: 96780, tipo: 'Compra', banco: 'DAVIbank'}, {fecha: '2026-12-17', categoria: 'Internet', monto: 96780, tipo: 'Pago', banco: 'Bancolombia', titular: 'Paula'},
    {fecha: '2026-12-03', categoria: 'Celulares', monto: 44900, tipo: 'Compra'}, {fecha: '2026-12-26', categoria: 'Celulares', monto: 35300, tipo: 'Compra'},
    {fecha: '2026-12-02', categoria: 'Mercado', monto: 100000, tipo: 'Compra'}, {fecha: '2026-12-09', categoria: 'Mercado', monto: 100000, tipo: 'Compra'}];
  const NAT = D.parseNaturaleza([], [['Internet', '', 'Fijo'], ['Celulares', '', 'Fijo'], ['Mercado', '', 'Variable']]);
  const dd = Calc.dobles(Calc.consumo(P2, M2), M2, NAT);
  assert.strictEqual(dd.length, 1, 'solo Internet: Celulares son dos líneas distintas y Mercado es variable');
  assert.strictEqual(dd[0].item, 'Internet'); assert.strictEqual(dd[0].veces, 2); assert.strictEqual(dd[0].demas, 96780);
  assert.deepStrictEqual(dd[0].movimientos.map((m) => m.fecha), ['2026-12-05', '2026-12-17']);
  M2.push({fecha: '2026-12-10', categoria: 'Internet', monto: 96780, tipo: 'Transferencia recibida'});
  assert.strictEqual(Calc.dobles(Calc.consumo(P2, M2), M2, NAT)[0].veces, 2, 'un reembolso recibido no cuenta como pago');
}

// Plata real: cuentas − tarjetas por pagar − parte de la tarjeta familiar − pagos de la casa − fijos/ahorros personales
assert.deepStrictEqual(D.parseReparto([['', '', '', '', '$271', '54%', '46%']]), {Paula: 0.54, JS: 0.46});
assert.strictEqual(D.parseColchon([['Colchón', '$1.500.000,00']]), 1500000);
const sal = D.parseSaldos([['Cuenta', 'Saldo', 'Fecha', 'Hora', 'Tipo', 'Próximo pago'],
  ['Bancolombia JS', '$3.000.000', '01/12/2026', '08:00', 'Cuenta'], ['Bancolombia Paula', '$2.000.000', '01/12/2026', '08:00', 'Cuenta'],
  ['TC DAVIbank', '-$4.000.000', '01/12/2026', '08:00', 'Tarjeta', '$1.000.000'], ['TC BBVA', '-$9.000.000', '01/12/2026', '08:00', 'Tarjeta', '$500.000']]);
assert.strictEqual(sal[2].proximo, 1000000);
const movC = [{fecha: '2026-12-05', hora: '10:00', banco: 'DAVIbank', categoria: 'Fines de semana', monto: 100000, tipo: 'Compra', titular: 'JS'}];
const saldosC = D.calcularSaldos(sal, movC);
assert.strictEqual(saldosC.find((x) => x.cuenta === 'TC DAVIbank').porPagar, 1100000, 'próximo pago + compras posteriores');
assert.strictEqual(saldosC.find((x) => x.cuenta === 'TC BBVA').porPagar, 500000);
const presC = [
  {item: 'Fines de semana', grupo: 'G', seccion: 'Familia', presupuesto: 500000, tipo: 'Need', tc: 500000, paula: 0, js: 0},
  {item: 'Cuota Castropol', grupo: 'C', seccion: 'Familia', presupuesto: 2000000, tipo: 'Must', tc: 0, paula: 1000000, js: 1000000},
  {item: 'Netflix', grupo: 'C', seccion: 'Familia', presupuesto: 40000, tipo: 'Want', tc: 40000, paula: 0, js: 0},
  {item: 'Ahorro personal JS', grupo: 'A', seccion: 'JS', presupuesto: 300000, tipo: '', tc: 0, paula: 0, js: 0},
  {item: 'Entretenimiento JS', grupo: 'P', seccion: 'JS', presupuesto: 200000, tipo: '', tc: 0, paula: 0, js: 0}
];
const consC = Calc.consumo(presC, movC);
const PC = Calc.pagos(consC, movC, {}, '2026-12-10', '2026-12', {});
const CC = Calc.caja(consC, saldosC, PC, {naturaleza: N, ahorros: D.AHORROS, reparto: {Paula: 0.54, JS: 0.46}, colchon: 1000000});
const js = CC.personas.find((x) => x.persona === 'JS'); const pa = CC.personas.find((x) => x.persona === 'Paula');
// TC familiar: 1.100.000 por pagar + Netflix (fijo) 40.000 aún por cargar = 1.140.000 → JS 46 %, Paula 54 %
assert.strictEqual(CC.totalTcFam, 1140000);
assert.strictEqual(js.parteTc, Math.round(1140000 * 0.46));
assert.strictEqual(js.tarjetasPropias, 500000);
assert.strictEqual(js.pendFamilia, 1000000, 'Castropol de JS');
assert.strictEqual(js.pendPersonal, 300000, 'solo su ahorro; Entretenimiento JS es variable');
assert.strictEqual(js.colchon, 460000);
assert.strictEqual(js.libre, 3000000 - 500000 - 524400 - 1000000 - 300000 - 460000);
assert.strictEqual(pa.libre, 2000000 - Math.round(1140000 * 0.54) - 1000000 - 540000);
assert.strictEqual(CC.familia, Math.max(0, js.libre + pa.libre));
// Con la plata real como tope: el presupuesto de Fines de semana deja 400.000, pero la plata no alcanza
const AC = Calc.asesor(consC, movC, {naturaleza: N, ahorros: D.AHORROS});
const FC = AC.secciones.find((x) => x.seccion === 'Familia');
const r1 = Calc.puedoGastar(FC, 'Fines de semana', 300000, 200000);
assert.strictEqual(r1.veredicto, 'no'); assert.strictEqual(r1.motivo, 'plata'); assert.strictEqual(r1.faltaria, 100000);
assert.strictEqual(Calc.puedoGastar(FC, 'Fines de semana', 150000, 200000).veredicto, 'si');
assert.strictEqual(Calc.puedoGastar(FC, 'Fines de semana', null, 200000).maximo, 200000);
assert.strictEqual(Calc.puedoGastar(FC, 'Fines de semana', null, 200000).limita, 'plata');

// Botón de Netlify: lanza la tarea de Claude por API, con espera de 2 minutos
(async () => {
  process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'prueba';
  const L = require('../netlify/functions/_lib.js');
  const S = require('../netlify/functions/sincronizar.js');
  const cookie = L.crearCookie().split(';')[0]; const h = {cookie};
  delete process.env.ROUTINE_FIRE_URL; delete process.env.ROUTINE_FIRE_TOKEN;
  let r = JSON.parse((await S.handler({httpMethod: 'POST', headers: h})).body);
  assert.ok(!r.ok && /ROUTINE_FIRE_URL/.test(r.mensaje));
  assert.strictEqual((await S.handler({httpMethod: 'POST', headers: {}})).statusCode, 401);
  process.env.ROUTINE_FIRE_URL = 'https://api.anthropic.com/v1/claude_code/routines/trig_01DgNygpZVXxGDYBzk3c4Qnt/fire';
  process.env.ROUTINE_FIRE_TOKEN = 'sk-ant-oat01-prueba';
  const llamadas = [];
  S._fetch = async (u, o) => { llamadas.push([u, o]); return {ok: true, status: 200, headers: {get: () => null}, text: async () => ''}; };
  r = JSON.parse((await S.handler({httpMethod: 'POST', headers: h})).body);
  assert.ok(r.ok && r.seguirMs.length);
  assert.strictEqual(llamadas[0][1].headers.Authorization, 'Bearer sk-ant-oat01-prueba');
  assert.strictEqual(llamadas[0][1].headers['anthropic-version'], '2023-06-01');
  r = JSON.parse((await S.handler({httpMethod: 'POST', headers: h})).body);
  assert.strictEqual(llamadas.length, 1, 'no se lanza dos veces seguidas'); assert.ok(/Ya pedí/.test(r.mensaje));
  S._reiniciar();
  S._fetch = async () => ({ok: false, status: 429, headers: {get: () => '600'}, text: async () => ''});
  r = JSON.parse((await S.handler({httpMethod: 'POST', headers: h})).body);
  assert.ok(!r.ok && /10 min/.test(r.mensaje));
  S._fetch = async () => ({ok: false, status: 401, headers: {get: () => null}, text: async () => ''});
  r = JSON.parse((await S.handler({httpMethod: 'POST', headers: h})).body);
  assert.ok(/token/.test(r.mensaje));
  process.env.ROUTINE_FIRE_URL = 'https://otro-sitio.com/robar';
  r = JSON.parse((await S.handler({httpMethod: 'POST', headers: h})).body);
  assert.ok(!r.ok, 'el token solo se envía a api.anthropic.com');
  console.log('Pruebas del asesor y del botón pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
