'use strict';
const crypto = require('crypto');
const L = require('./_lib');

const cache = new Map(); // mes -> {t, payload}
const TTL = 3000;
let mesesCache = {t: 0, v: []};
const movCache = new Map();
let saldosCache = {t: 0, v: null};

async function movimientosDe(mes) {
  const hit = movCache.get(mes);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const v = L.parseMovimientos(await L.leerValores(L.MOV_ID, `${mes}!A1:K800`));
  movCache.set(mes, {t: Date.now(), v});
  return v;
}
async function saldos(meses) {
  if (saldosCache.v && Date.now() - saldosCache.t < TTL) return saldosCache.v;
  let base = [];
  try { base = L.parseSaldos(await L.leerValores(L.MOV_ID, 'Saldos!A1:F20')); } catch (e) { console.error('saldos', e && e.message); }
  let cuentas = [];
  if (base.length) {
    const desde = base.map((b) => b.fecha.slice(0, 7)).sort()[0];
    const lista = meses.filter((m) => m >= desde);
    const movs = [].concat(...(await Promise.all(lista.map(movimientosDe))));
    cuentas = L.calcularSaldos(base, movs);
  }
  saldosCache = {t: Date.now(), v: cuentas};
  return cuentas;
}

async function cargar(mes) {
  const hit = cache.get(mes);
  if (hit && Date.now() - hit.t < TTL) return hit.payload;
  const [pres, mov, venc] = await Promise.all([
    L.leerValores(L.BUD_ID, `'${L.BUD_TAB}'!B1:H140`),
    L.leerValores(L.MOV_ID, `${mes}!A1:K800`),
    L.leerValores(L.MOV_ID, 'Vencimientos!A1:C60').catch(() => [])
  ]);
  const payload = {presupuesto: L.parsePresupuesto(pres), movimientos: L.parseMovimientos(mov), venc: L.parseVencimientos(venc), auto: L.parseAuto(venc)};
  cache.set(mes, {t: Date.now(), payload});
  return payload;
}

exports.handler = async (event) => {
  if (!L.autenticado(event)) return L.json(401, {error: 'auth'});
  try {
    if (Date.now() - mesesCache.t > 60000) mesesCache = {t: Date.now(), v: await L.listarMeses()};
    const meses = mesesCache.v;
    const p = event.queryStringParameters || {};
    const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(p.mes || '') && meses.includes(p.mes) ? p.mes : meses[meses.length - 1];
    if (!mes) return L.json(500, {error: 'No encontré pestañas mensuales en la hoja de movimientos'});
    const [d, cuentas] = await Promise.all([cargar(mes), saldos(meses)]);
    const v = crypto.createHash('sha1').update(JSON.stringify([mes, meses, d, cuentas])).digest('hex').slice(0, 16);
    if (p.v && p.v === v) return L.json(200, {unchanged: true, v});
    return L.json(200, {mes, meses, v, presupuesto: d.presupuesto, movimientos: d.movimientos, venc: d.venc, auto: d.auto, saldos: cuentas, items: L.SEGUIR, especiales: L.ESPECIALES, actualizado: new Date().toISOString()});
  } catch (e) {
    console.error('data', e && e.message);
    return L.json(502, {error: 'No pude leer Google Sheets: ' + (e && e.message ? e.message : 'error')});
  }
};
exports._cache = cache;
exports.limpiar = (mes) => { cache.delete(mes); movCache.delete(mes); saldosCache = {t: 0, v: null}; };
