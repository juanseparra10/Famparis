'use strict';
const crypto = require('crypto');
const L = require('./_lib');

const cache = new Map(); // mes -> {t, payload}
const TTL = 3000;
let mesesCache = {t: 0, v: []};

async function cargar(mes) {
  const hit = cache.get(mes);
  if (hit && Date.now() - hit.t < TTL) return hit.payload;
  const [pres, mov] = await Promise.all([
    L.leerValores(L.BUD_ID, `'${L.BUD_TAB}'!B1:C140`),
    L.leerValores(L.MOV_ID, `${mes}!A1:K800`)
  ]);
  const payload = {presupuesto: L.parsePresupuesto(pres), movimientos: L.parseMovimientos(mov)};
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
    const d = await cargar(mes);
    const v = crypto.createHash('sha1').update(JSON.stringify([mes, meses, d])).digest('hex').slice(0, 16);
    if (p.v && p.v === v) return L.json(200, {unchanged: true, v});
    return L.json(200, {mes, meses, v, presupuesto: d.presupuesto, movimientos: d.movimientos, items: L.SEGUIR, especiales: L.ESPECIALES, actualizado: new Date().toISOString()});
  } catch (e) {
    console.error('data', e && e.message);
    return L.json(502, {error: 'No pude leer Google Sheets: ' + (e && e.message ? e.message : 'error')});
  }
};
exports._cache = cache;
