'use strict';
const crypto = require('crypto');
const L = require('./_lib');

// Google Sheets permite 60 lecturas por minuto a la cuenta de servicio (la comparten todos los que tengan la app abierta).
// Por eso cada actualización hace 2 lecturas (una por hoja, con batchGet) y se guarda unos segundos para todos.
const TTL = 20000;
const cache = new Map(); // mes -> {t, payload}
let mesesCache = {t: 0, v: []};
const movCache = new Map(); // meses anteriores que necesitan los saldos

async function leerMov(mes) {
  const rangos = [`${mes}!A1:K800`, 'Vencimientos!A1:D60', 'Saldos!A1:F20'];
  try { return await L.leerVarios(L.MOV_ID, rangos); } catch (e) {
    // Si falta una pestaña opcional (Vencimientos o Saldos), batchGet falla completo: se lee por partes.
    return Promise.all([L.leerValores(L.MOV_ID, rangos[0]), L.leerValores(L.MOV_ID, rangos[1]).catch(() => []), L.leerValores(L.MOV_ID, rangos[2]).catch(() => [])]);
  }
}
async function movimientosDe(mes) {
  const hit = movCache.get(mes);
  if (hit && Date.now() - hit.t < 60000) return hit.v;
  const v = L.parseMovimientos(await L.leerValores(L.MOV_ID, `${mes}!A1:K800`));
  movCache.set(mes, {t: Date.now(), v});
  return v;
}

async function cargar(mes, meses) {
  const hit = cache.get(mes);
  if (hit && Date.now() - hit.t < TTL) return hit.payload;
  const [pres, [mov, venc, sal]] = await Promise.all([L.leerValores(L.BUD_ID, `'${L.BUD_TAB}'!B1:H140`), leerMov(mes)]);
  const movimientos = L.parseMovimientos(mov);
  let saldos = [];
  let base = [];
  try { base = L.parseSaldos(sal); } catch (e) { console.error('saldos', e && e.message); }
  if (base.length) {
    const desde = base.map((b) => b.fecha.slice(0, 7)).sort()[0];
    const otros = meses.filter((m) => m >= desde && m !== mes);
    const movs = [].concat(movimientos, ...(await Promise.all(otros.map(movimientosDe))));
    saldos = L.calcularSaldos(base, movs);
  }
  const payload = {presupuesto: L.parsePresupuesto(pres), movimientos, venc: L.parseVencimientos(venc), auto: L.parseAuto(venc), naturaleza: L.parseNaturaleza(venc, pres), ingresos: L.parseIngresos(pres), reparto: L.parseReparto(pres), colchon: L.parseColchon(pres), saldos};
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
    if (p.forzar === '1') exports.limpiar(mes);
    const d = await cargar(mes, meses);
    const v = crypto.createHash('sha1').update(JSON.stringify([mes, meses, d])).digest('hex').slice(0, 16);
    if (p.v && p.v === v) return L.json(200, {unchanged: true, v});
    return L.json(200, {mes, meses, v, presupuesto: d.presupuesto, movimientos: d.movimientos, venc: d.venc, auto: d.auto, naturaleza: d.naturaleza, ingresos: d.ingresos, reparto: d.reparto, colchon: d.colchon, ahorros: L.AHORROS, saldos: d.saldos, items: L.SEGUIR, especiales: L.ESPECIALES, actualizado: new Date().toISOString()});
  } catch (e) {
    console.error('data', e && e.message);
    const limite = e && (e.code === 429 || (e.response && e.response.status === 429));
    return L.json(limite ? 429 : 502, {error: limite ? 'Google pidió esperar un momento' : 'No pude leer Google Sheets: ' + (e && e.message ? e.message : 'error')});
  }
};
exports._cache = cache;
exports.limpiar = (mes) => { cache.delete(mes); movCache.delete(mes); };
