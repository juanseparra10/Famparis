'use strict';
const crypto = require('crypto');

const MOV_ID = process.env.MOV_SHEET_ID || '1f52iUZs9tK6QzvZbtgm10Z_lvMCXOOIzDG0LeZVH9oU';
const BUD_ID = process.env.BUDGET_SHEET_ID || '11V5eaRgw1JsZgDE0FC0E4QQ6J3t28AatC3md3iolziE';
const BUD_TAB = 'Presupuesto famparis';
const D = require('../../lib/datos.js');
/* ---------- Sesión por contraseña (cookie firmada) ---------- */
const COOKIE = 'fam_sesion';
const DIAS = 30;
function firma(texto) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(texto).digest('hex');
}
function iguales(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function crearCookie() {
  const exp = String(Date.now() + DIAS * 86400000);
  const valor = exp + '.' + firma(exp);
  return `${COOKIE}=${valor}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${DIAS * 86400}`;
}
function autenticado(event) {
  if (!process.env.SESSION_SECRET) return false;
  const raw = (event.headers && (event.headers.cookie || event.headers.Cookie)) || '';
  const m = raw.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!m) return false;
  const [exp, sig] = m.slice(COOKIE.length + 1).split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return iguales(sig, firma(exp));
}
function json(status, cuerpo, extra) {
  return {statusCode: status, headers: Object.assign({'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}, extra || {}), body: JSON.stringify(cuerpo)};
}

/* ---------- Google Sheets (cuenta de servicio) ---------- */
let _jwt = null;
function cliente() {
  if (!_jwt) {
    const {JWT} = require('google-auth-library');
    const c = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    _jwt = new JWT({email: c.client_email, key: c.private_key, scopes: ['https://www.googleapis.com/auth/spreadsheets']});
  }
  return _jwt;
}
async function hojas(url, opts) {
  const r = await cliente().request(Object.assign({url: 'https://sheets.googleapis.com/v4/spreadsheets/' + url}, opts || {}));
  return r.data;
}
const q = (rangos) => rangos.map((r) => 'ranges=' + encodeURIComponent(r)).join('&');

async function listarMeses() {
  const d = await hojas(MOV_ID + '?fields=sheets.properties.title');
  return d.sheets.map((s) => s.properties.title).filter((t) => /^\d{4}-(0[1-9]|1[0-2])$/.test(t)).sort();
}
async function leerValores(id, rango) {
  const d = await hojas(id + '/values:batchGet?' + q([rango]) + '&valueRenderOption=FORMATTED_VALUE');
  return (d.valueRanges && d.valueRanges[0] && d.valueRanges[0].values) || [];
}
async function leerVarios(id, rangos) {
  const d = await hojas(id + '/values:batchGet?' + q(rangos) + '&valueRenderOption=FORMATTED_VALUE');
  return rangos.map((_, i) => (d.valueRanges && d.valueRanges[i] && d.valueRanges[i].values) || []);
}

module.exports = Object.assign({}, D, {MOV_ID, BUD_ID, BUD_TAB, crearCookie, autenticado, iguales, json, hojas, q, listarMeses, leerValores, leerVarios});
