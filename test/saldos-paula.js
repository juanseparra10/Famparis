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
