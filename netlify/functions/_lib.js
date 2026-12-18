'use strict';
const crypto = require('crypto');

const MOV_ID = process.env.MOV_SHEET_ID || '1f52iUZs9tK6QzvZbtgm10Z_lvMCXOOIzDG0LeZVH9oU';
const BUD_ID = process.env.BUDGET_SHEET_ID || '11V5eaRgw1JsZgDE0FC0E4QQ6J3t28AatC3md3iolziE';
const BUD_TAB = 'Presupuesto famparis';
/* Tipo (Fijo/Variable) y prioridad (Must/Need/Want) para los ítems personales, que en la hoja no los tienen. */
const CLASE_DEFECTO = {
  'Entretenimiento Paula': ['Variable', 'Want'], 'Deporte Paula': ['Variable', 'Need'], 'Seguridad Social Paula': ['Fijo', 'Must'],
  'Ahorro extra castropol': ['Fijo', 'Must'], 'Ahorro extra Jaya': ['Fijo', 'Must'], 'Ahorro Personal': ['Fijo', 'Must'],
  'Carro a Paula': ['Fijo', 'Must'], 'Entretenimiento JS': ['Variable', 'Want'], 'Deporte JS': ['Variable', 'Need'], 'Ahorro personal JS': ['Fijo', 'Must']
};
const ESPECIALES = ['Ingreso', 'Efectivo', 'Pago tarjeta', 'Interno', 'Fuera del presupuesto'];
const SEGUIR = [
  ['Casa', ['Cuota Castropol', 'Aporte capital extra castropol', 'Administración Castropol', 'Empleada quincena 1', 'Empleada quincena 2', 'Prestaciones sociales Empleada', 'Epm (1132128)', 'Icloud familia', 'Internet', 'Mercado', 'Netflix', 'Celulares'], 'Familia'],
  ['Gastos variables', ['Fines de semana', 'Regalos', 'Salud', 'Compras Casa'], 'Familia'],
  ['Lilo', ['Comida Lilo', 'Peluquería Lilo'], 'Familia'],
  ['Miguel', ['Compras Miguel', 'Natación Miguel', 'Guarderia Miguel', 'Motilada Miguel'], 'Familia'],
  ['Financieros', ['Cuota de manejo TC Paula', 'Cuota de manejo Tdebito Paula', 'Cuota de manejo TC JS'], 'Familia'],
  ['Transporte', ['Gasolina', 'Lavada', 'Seguro carro', 'Taxis , parking y peajes'], 'Familia'],
  ['Ahorro familia', ['Ahorro Hijos', 'Fondo de Emergencia', 'Vacaciones'], 'Familia'],
  ['Ahorro gastos programados', ['Impuesto Carro, soat y MTTO', 'Ahorro declaración renta', 'Predial Castropol'], 'Familia'],
  ['Inversiones familia', ['Jaya', 'Acabados Jaya'], 'Familia'],
  ['Personal Paula', ['Entretenimiento Paula', 'Deporte Paula', 'Seguridad Social Paula'], 'Paula'],
  ['Ahorro Paula', ['Ahorro extra castropol', 'Ahorro extra Jaya', 'Ahorro Personal'], 'Paula'],
  ['Personal JS', ['Carro a Paula', 'Entretenimiento JS', 'Deporte JS'], 'JS'],
  ['Ahorro JS', ['Ahorro personal JS'], 'JS']
];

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

/* ---------- Conversión de filas (igual que el tablero) ---------- */
function parsePresupuesto(values) {
  if (!values || !values.length) throw new Error('La hoja de presupuesto no devolvió filas');
  const num = (s) => {
    const t = String(s == null ? '' : s).replace(/[^0-9,]/g, '').replace(',', '.');
    return t === '' ? NaN : Math.abs(parseFloat(t));
  };
  const hallado = {}; const asig = {}; const clase = {};
  for (const r of values) {
    const nombre = String(r[0] == null ? '' : r[0]).trim();
    if (nombre && !(nombre in hallado)) {
      hallado[nombre] = num(r[1]); asig[nombre] = [num(r[4]) || 0, num(r[5]) || 0, num(r[6]) || 0];
      const t = String(r[2] == null ? '' : r[2]).trim(); const pr = String(r[3] == null ? '' : r[3]).trim();
      const d = CLASE_DEFECTO[nombre] || ['Variable', 'Want'];
      clase[nombre] = [/^fijo$/i.test(t) ? 'Fijo' : /^variable$/i.test(t) ? 'Variable' : d[0], /^(must|need|want)$/i.test(pr) ? pr.charAt(0).toUpperCase() + pr.slice(1).toLowerCase() : d[1]];
    }
  }
  const faltan = []; const rows = [];
  for (const [grupo, items, seccion] of SEGUIR) {
    for (const item of items) {
      if (!(item in hallado) || isNaN(hallado[item])) { faltan.push(item); continue; }
      rows.push({item, grupo, seccion, presupuesto: hallado[item], tc: asig[item][0], paula: asig[item][1], js: asig[item][2], tipo: clase[item][0], prioridad: clase[item][1]});
    }
  }
  if (faltan.length) throw new Error('No encontré estos ítems en la hoja de presupuesto: ' + faltan.join(', '));
  return rows;
}
function parseVencimientos(v) {
  const out = {};
  for (const r of (v || []).slice(1)) {
    const item = String(r[0] == null ? '' : r[0]).trim(); const dia = parseInt(String(r[1] == null ? '' : r[1]).replace(/\D/g, ''), 10);
    if (item && dia >= 1 && dia <= 31) out[item] = dia;
  }
  return out;
}
function parseAuto(v) {
  const out = {};
  for (const r of (v || []).slice(1)) {
    const item = String(r[0] == null ? '' : r[0]).trim(); const t = String(r[2] == null ? '' : r[2]).toLowerCase();
    const quien = /tc|davi|tarjeta/.test(t) ? 'tc' : /paula/.test(t) ? 'paula' : /js|juanse/.test(t) ? 'js' : null;
    if (item && quien) out[item] = quien;
  }
  return out;
}
function parseMovimientos(v) {
  if (!v || !v.length) return [];
  const head = v[0].map((h) => String(h).trim());
  const col = (n) => head.indexOf(n);
  for (const n of ['Fecha', 'Monto', 'Categoría']) if (col(n) < 0) throw new Error('Falta la columna ' + n + ' en la hoja de movimientos');
  const fecha = (s) => {
    if (typeof s === 'number') return new Date(Date.UTC(1899, 11, 30) + s * 86400000).toISOString().slice(0, 10);
    const t = String(s == null ? '' : s).trim();
    let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[0] : null;
  };
  const monto = (x) => (typeof x === 'number' ? x : Number(String(x == null ? '' : x).replace(/[^0-9,\-]/g, '').replace(',', '.')));
  const cel = (r, n) => { const i = col(n); return i < 0 || r[i] == null ? '' : String(r[i]).trim(); };
  const rows = [];
  for (let k = 1; k < v.length; k++) {
    const r = v[k];
    const f = fecha(r[col('Fecha')]);
    const m = monto(r[col('Monto')]);
    if (!f || !isFinite(m)) continue;
    rows.push({fila: k + 1, fecha: f, banco: cel(r, 'Banco'), cuenta: cel(r, 'Tarjeta/Cuenta'), descripcion: cel(r, 'Descripción'), monto: m, tipo: cel(r, 'Tipo'), categoria: cel(r, 'Categoría'), hora: cel(r, 'Hora'), revisar: cel(r, 'Revisar'), titular: /paula/i.test(cel(r, 'Titular') + ' ' + cel(r, 'Tarjeta/Cuenta')) ? 'Paula' : 'JS'});
  }
  return rows;
}

/* ---------- Saldos de cuentas y tarjetas ---------- */
const hhmm = (x) => { const p = String(x == null ? '' : x).split(':'); return p.length >= 2 && p[0].trim() !== '' ? p[0].trim().padStart(2, '0') + ':' + p[1].trim().padStart(2, '0') : ''; };
function parseSaldos(v) {
  if (!v || v.length < 2) return [];
  const head = v[0].map((h) => String(h).trim());
  const col = (n) => head.indexOf(n);
  const fecha = (x) => {
    if (typeof x === 'number') return new Date(Date.UTC(1899, 11, 30) + x * 86400000).toISOString().slice(0, 10);
    const t = String(x == null ? '' : x).trim();
    let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[0] : null;
  };
  const num = (x) => (typeof x === 'number' ? x : Number(String(x == null ? '' : x).replace(/[^0-9,\-]/g, '').replace(',', '.')));
  const out = [];
  for (let k = 1; k < v.length; k++) {
    const r = v[k]; const get = (n) => (col(n) < 0 || r[col(n)] == null ? '' : r[col(n)]);
    const cuenta = String(get('Cuenta')).trim(); const saldo = num(get('Saldo')); const f = fecha(get('Fecha'));
    if (!cuenta || !isFinite(saldo) || !f) continue;
    const prox = String(get('Próximo pago')).trim() === '' ? null : Math.abs(num(get('Próximo pago')));
    out.push({cuenta, saldo, fecha: f, hora: hhmm(get('Hora')), proximo: isFinite(prox) ? prox : null, tipo: /tarjeta/i.test(String(get('Tipo'))) ? 'Tarjeta' : /efectivo/i.test(String(get('Tipo'))) ? 'Efectivo' : 'Cuenta'});
  }
  return out;
}
function cuentaDe(m) {
  const b = String(m.banco || '');
  if (/bancolombia/i.test(b)) return m.titular === 'Paula' ? 'Bancolombia Paula' : 'Bancolombia JS';
  if (/davibank/i.test(b)) return 'TC DAVIbank';
  if (/bbva/i.test(b)) return 'TC BBVA';
  return null;
}
function calcularSaldos(base, movs) {
  return base.map((b) => {
    let delta = 0; let n = 0;
    for (const m of movs) {
      const despues = m.fecha > b.fecha || (m.fecha === b.fecha && hhmm(m.hora) !== '' && hhmm(m.hora) > b.hora);
      if (!despues) continue;
      const c = cuentaDe(m);
      const entrada = /recibid/i.test(m.tipo) || m.categoria === 'Ingreso';
      let d = 0;
      if (b.tipo === 'Efectivo') {
        const quien = /paula/i.test(b.cuenta) ? 'Paula' : 'JS';
        if (/^efectivo$/i.test(String(m.banco || '')) && m.titular === quien) d = -m.monto;            // gasto manual en efectivo
        else if (c && /bancolombia/i.test(c) && m.categoria === 'Efectivo' && m.titular === quien) d = m.monto; // retiro
      } else if (b.tipo === 'Cuenta') {
        if (c === b.cuenta) d = entrada ? m.monto : -m.monto;
      } else {
        if (c === b.cuenta && m.categoria !== 'Pago tarjeta') d = -m.monto;
        else if (m.categoria === 'Pago tarjeta' && !/davibank|bbva/i.test(String(m.banco || ''))) {
          const objetivo = /bbva/i.test(m.descripcion) ? 'TC BBVA' : /davibank/i.test(m.descripcion) ? 'TC DAVIbank' : null;
          if (objetivo === b.cuenta) d = m.monto;
        }
      }
      if (d) { delta += d; n++; }
    }
    return {cuenta: b.cuenta, tipo: b.tipo, proximo: b.proximo == null ? null : b.proximo, base: b.saldo, fecha: b.fecha, hora: b.hora, movimientos: n, delta, actual: b.saldo + delta};
  });
}
const itemsPermitidos = () => SEGUIR.reduce((a, [, its]) => a.concat(its), []).concat(ESPECIALES);

module.exports = {MOV_ID, BUD_ID, BUD_TAB, SEGUIR, ESPECIALES, crearCookie, autenticado, iguales, json, hojas, q, listarMeses, leerValores, parsePresupuesto, parseVencimientos, parseAuto, parseMovimientos, parseSaldos, calcularSaldos, itemsPermitidos};
