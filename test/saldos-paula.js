const D=require('../lib/datos.js'), assert=require('assert');
const base=[{cuenta:'Deel Paula',saldo:7538538.46,fecha:'2026-12-20',hora:'08:30',tipo:'Cuenta'},{cuenta:'TC Davivienda Paula',saldo:-241875,fecha:'2026-12-20',hora:'08:30',tipo:'Tarjeta',proximo:null},{cuenta:'TC DAVIbank',saldo:-100,fecha:'2026-12-20',hora:'08:30',tipo:'Tarjeta',proximo:null}];
const mv=[{fecha:'2026-12-21',hora:'09:00',banco:'Deel',tipo:'Retiro recibido',descripcion:'Retiro Deel a cuenta bancaria',monto:1000,categoria:'Interno'},
{fecha:'2026-12-21',hora:'09:00',banco:'Deel',tipo:'Pago recibido',descripcion:'Pago de cliente',monto:500,categoria:'Ingreso'},
{fecha:'2026-12-21',hora:'09:00',banco:'Davivienda',tipo:'Compra',descripcion:'WOMPI',monto:5000,categoria:'Mercado',titular:'Paula'},
{fecha:'2026-12-22',hora:'09:00',banco:'Bancolombia',tipo:'Pago',descripcion:'Pago tarjeta Davivienda',monto:241875,categoria:'Pago tarjeta',titular:'Paula'},
{fecha:'2026-12-19',hora:'09:00',banco:'Davivienda',tipo:'Compra',descripcion:'antes',monto:9,categoria:'Mercado'}];
const r=D.calcularSaldos(base,mv);
assert.strictEqual(r[0].actual,7538038.46); assert.strictEqual(r[1].actual,-5000); assert.strictEqual(r[1].porPagar,5000); assert.strictEqual(r[2].actual,-100);
console.log('ok saldos Paula');
// Cajitas de ahorro: se leen como «Ahorro», no cambian con movimientos y no cuentan como plata disponible.
const Calc = require('../public/calc.js');
const sv = D.parseSaldos([['Cuenta','Saldo','Fecha','Hora','Tipo'],['Cuenta X Paula','$1.000','20/12/2026','8:30','Cuenta'],['Cajita Nu · Prueba','$5.000,50','20/12/2026','8:30','Ahorro']]);
assert.strictEqual(sv[1].tipo, 'Ahorro'); assert.strictEqual(sv[1].saldo, 5000.5);
const cs = D.calcularSaldos(sv, [{fecha:'2026-12-21',hora:'09:00',banco:'Bancolombia',titular:'Paula',tipo:'Pago',monto:10,categoria:'Mercado',descripcion:'x'}]);
assert.strictEqual(cs[1].actual, 5000.5);
const cj = Calc.caja([], cs, {pagadores: []}, {reparto: {Paula: 0.5, JS: 0.5}});
assert.strictEqual(cj.personas.find((p) => p.persona === 'Paula').cuentas, 1000);
console.log('ok cajitas');
// Débitos automáticos (cuota Castropol por nómina) y desglose de lo que queda
{
  const pres = [{item: 'Cuota Castropol', presupuesto: 6095000, tc: 0, paula: 3050000, js: 3045000, tipo: 'Must'}, {item: 'Regalos', presupuesto: 50000, tc: 0, paula: 0, js: 0, tipo: 'Want'}];
  const movs = [{fecha: '2026-12-10', banco: 'DAVIbank', titular: 'Juanse', monto: 100000, categoria: 'Regalos', tipo: 'Compra'}];
  const m2 = Calc.automaticos(pres, movs, {'Cuota Castropol': 'js'}, '2026-12');
  assert.strictEqual(m2.length, 2); assert.strictEqual(m2[1].monto, 3045000); assert.ok(m2[1].virtual);
  // si ya hay un pago real de JS para el ítem, no se agrega
  const real = movs.concat([{fecha: '2026-12-01', banco: 'Bancolombia', titular: 'Juanse', monto: 3045000, categoria: 'Cuota Castropol', tipo: 'Pago'}]);
  assert.strictEqual(Calc.automaticos(pres, real, {'Cuota Castropol': 'js'}, '2026-12').length, 2);
  // el pago de Paula no cuenta como el de JS
  const pau = movs.concat([{fecha: '2026-12-01', banco: 'Bancolombia', titular: 'Paula', monto: 3050000, categoria: 'Cuota Castropol', tipo: 'Pago'}]);
  assert.strictEqual(Calc.automaticos(pres, pau, {'Cuota Castropol': 'js'}, '2026-12').length, 3);
  const cons = Calc.consumo(pres, m2);
  assert.strictEqual(cons[0].gastado, 3045000);
  const P = Calc.pagos(cons, m2, {}, '2026-12-20', '2026-12', {'Cuota Castropol': 'js'});
  assert.strictEqual(P.pagadores.find((x) => x.id === 'js').pendiente, 0);
  const Q = Calc.queda(cons, {}, []);
  assert.deepStrictEqual(Q, {comprometido: 3050000, variables: 0, pasado: 50000});
  console.log('ok automáticos y desglose');
}
// Retiro de Deel a la cuenta: baja Deel y sube Bancolombia Paula; si va a un ítem (fondo de inversión), solo baja Deel
{
  const base = [{cuenta: 'Bancolombia Paula', saldo: 1000, fecha: '2026-12-20', hora: '08:30', tipo: 'Cuenta'}, {cuenta: 'Deel Paula', saldo: 9000, fecha: '2026-12-20', hora: '08:30', tipo: 'Cuenta'}];
  const mv = [{fecha: '2026-12-21', hora: '', banco: 'Deel', titular: 'Paula', tipo: 'Retiro recibido', descripcion: 'Retiro Deel a cuenta bancaria', monto: 3500, categoria: 'Interno'},
    {fecha: '2026-12-22', hora: '0:21', banco: 'Deel', titular: 'Paula', tipo: 'Retiro', descripcion: 'Retiro Deel a fondo de inversión', monto: 2500, categoria: 'Acabados Jaya'}];
  const r = D.calcularSaldos(base, mv);
  assert.strictEqual(r[0].actual, 4500); assert.strictEqual(r[1].actual, 3000);
  console.log('ok retiros de Deel');
}
