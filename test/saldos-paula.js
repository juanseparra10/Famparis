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
