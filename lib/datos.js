/* Lógica de datos compartida: la usan las funciones de Netlify y la versión en Claude (artefacto). Sin dependencias. */
(function (root) {
'use strict';
const ESPECIALES = ['Ingreso', 'Efectivo', 'Pago tarjeta', 'Interno', 'Fuera del presupuesto'];
/* Sub-ítems de la hoja de presupuesto que se cuentan dentro de su ítem padre.
   Así lo que la tarea de correos o Wallet llamen «Almuerzos y otros JS» suma en «Entretenimiento JS». */
const ALIAS = {
  'Almuerzos y otros JS': 'Entretenimiento JS',
  'Motilada + Barba': 'Entretenimiento JS',
  'Almuerzos y otros Paula': 'Entretenimiento Paula',
  'Clases de tenis Paula': 'Deporte Paula',
  'Torneos de tenis Paula': 'Deporte Paula'
};
/* Fijo o variable de cada ítem. Los de la tarjeta familiar salen de la pestaña «TC Familia» del presupuesto;
   el resto es una propuesta que se puede cambiar en la pestaña «Vencimientos» (columna «Fijo o variable»). */
const NATURALEZA = {
  'Icloud familia': 'Fijo', 'Internet': 'Fijo', 'Mercado': 'Variable', 'Netflix': 'Fijo', 'Celulares': 'Fijo',
  'Fines de semana': 'Variable', 'Regalos': 'Variable', 'Compras Casa': 'Variable', 'Comida Lilo': 'Fijo',
  'Compras Miguel': 'Variable', 'Guarderia Miguel': 'Variable', 'Cuota de manejo TC JS': 'Fijo', 'Gasolina': 'Variable',
  'Seguro carro': 'Fijo', 'Taxis , parking y peajes': 'Variable'
};
const NATURALEZA_PROPUESTA = {
  'Cuota Castropol': 'Fijo', 'Aporte capital extra castropol': 'Fijo', 'Administración Castropol': 'Fijo',
  'Empleada quincena 1': 'Fijo', 'Empleada quincena 2': 'Fijo', 'Prestaciones sociales Empleada': 'Fijo', 'Epm (1132128)': 'Variable',
  'Salud': 'Variable', 'Peluquería Lilo': 'Variable', 'Natación Miguel': 'Fijo', 'Motilada Miguel': 'Variable',
  'Cuota de manejo TC Paula': 'Fijo', 'Cuota de manejo Tdebito Paula': 'Fijo', 'Lavada': 'Variable',
  'Ahorro Hijos': 'Fijo', 'Fondo de Emergencia': 'Fijo', 'Vacaciones': 'Fijo', 'Impuesto Carro, soat y MTTO': 'Fijo',
  'Ahorro declaración renta': 'Fijo', 'Predial Castropol': 'Fijo', 'Jaya': 'Fijo', 'Acabados Jaya': 'Fijo',
  'Entretenimiento Paula': 'Variable', 'Deporte Paula': 'Variable', 'Seguridad Social Paula': 'Fijo',
  'Ahorro extra castropol': 'Fijo', 'Ahorro extra Jaya': 'Fijo', 'Ahorro Personal': 'Fijo',
  'Carro a Paula': 'Fijo', 'Entretenimiento JS': 'Variable', 'Deporte JS': 'Variable', 'Ahorro personal JS': 'Fijo'
};
const AHORROS = ['Ahorro Hijos', 'Fondo de Emergencia', 'Vacaciones', 'Impuesto Carro, soat y MTTO', 'Ahorro declaración renta', 'Predial Castropol', 'Jaya', 'Acabados Jaya', 'Aporte capital extra castropol', 'Ahorro extra castropol', 'Ahorro extra Jaya', 'Ahorro Personal', 'Ahorro personal JS'];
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


/* Fecha de Sheets → AAAA-MM-DD. Acepta dd/mm/aaaa, aaaa-mm-dd y el número serial (como número o como texto, p. ej. "46373"). */
function fechaDe(s) {
  if (typeof s === 'number' && isFinite(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(s) * 86400000).toISOString().slice(0, 10);
  const t = String(s == null ? '' : s).trim();
  if (/^\d{5}$/.test(t)) return fechaDe(Number(t));
  let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : null;
}

/* ---------- Conversión de filas (igual que el tablero) ---------- */
function parsePresupuesto(values) {
  if (!values || !values.length) throw new Error('La hoja de presupuesto no devolvió filas');
  const num = (s) => {
    const t = String(s == null ? '' : s).replace(/[^0-9,]/g, '').replace(',', '.');
    return t === '' ? NaN : Math.abs(parseFloat(t));
  };
  const hallado = {}; const asig = {}; const tipos = {};
  for (const r of values) {
    const nombre = String(r[0] == null ? '' : r[0]).trim();
    if (nombre && !(nombre in hallado)) {
      hallado[nombre] = num(r[1]); asig[nombre] = [num(r[4]) || 0, num(r[5]) || 0, num(r[6]) || 0];
      const t = String(r[3] == null ? '' : r[3]).trim().toLowerCase();
      tipos[nombre] = t === 'must' ? 'Must' : t === 'need' ? 'Need' : t === 'want' ? 'Want' : '';
    }
  }
  const faltan = []; const rows = [];
  for (const [grupo, items, seccion] of SEGUIR) {
    for (const item of items) {
      if (!(item in hallado) || isNaN(hallado[item])) { faltan.push(item); continue; }
      rows.push({item, grupo, seccion, presupuesto: hallado[item], tc: asig[item][0], paula: asig[item][1], js: asig[item][2], tipo: tipos[item] || ''});
    }
  }
  if (faltan.length) throw new Error('No encontré estos ítems en la hoja de presupuesto: ' + faltan.join(', '));
  return rows;
}
/* Reparto de los gastos de familia entre Paula y Juanse (fila con dos porcentajes en las columnas Paula y Juanse, p. ej. 54 % / 46 %). */
function parseReparto(values) {
  for (const r of values || []) {
    const p = String(r[5] == null ? '' : r[5]); const j = String(r[6] == null ? '' : r[6]);
    if (/^\s*\d+([.,]\d+)?\s*%\s*$/.test(p) && /^\s*\d+([.,]\d+)?\s*%\s*$/.test(j)) {
      const a = parseFloat(p.replace(',', '.')) / 100; const b = parseFloat(j.replace(',', '.')) / 100;
      if (a > 0 && b > 0) return {Paula: a / (a + b), JS: b / (a + b)};
    }
  }
  return {Paula: 0.5, JS: 0.5};
}
/* Colchón: mínimo que se deja siempre en cuentas (fila opcional «Colchón» en la hoja de presupuesto). */
function parseColchon(values) {
  for (const r of values || []) if (/^colch[oó]n$/i.test(String(r[0] == null ? '' : r[0]).trim())) { const n = Number(String(r[1] == null ? '' : r[1]).replace(/[^0-9,]/g, '').replace(',', '.')); return isFinite(n) ? n : 0; }
  return 0;
}
/* Ingresos del mes (fila «Ingresos» de la hoja de presupuesto). */
function parseIngresos(values) {
  for (const r of values || []) {
    if (String(r[0] == null ? '' : r[0]).trim() === 'Ingresos') {
      const n = Number(String(r[1] == null ? '' : r[1]).replace(/[^0-9,]/g, '').replace(',', '.'));
      return isFinite(n) ? n : 0;
    }
  }
  return 0;
}
/* Fijo o variable: lo que diga la columna «Fijo o variable» de Vencimientos; si no, la tabla de arriba. */
function parseNaturaleza(v, presupuesto) {
  const out = {};
  for (const [k, x] of Object.entries(NATURALEZA_PROPUESTA)) out[k] = {valor: x, origen: 'propuesta'};
  for (const [k, x] of Object.entries(NATURALEZA)) out[k] = {valor: x, origen: 'hoja'};
  // La hoja de presupuesto manda: columna D («Fijo» o «Variable») de cada ítem.
  for (const r of presupuesto || []) {
    const item = String(r[0] == null ? '' : r[0]).trim(); const t = String(r[2] == null ? '' : r[2]).trim().toLowerCase();
    if (item && (t === 'fijo' || t === 'variable') && !(out[item] && out[item].origen === 'presupuesto')) out[item] = {valor: t === 'fijo' ? 'Fijo' : 'Variable', origen: 'presupuesto'};
  }
  const head = ((v || [])[0] || []).map((h) => String(h).trim().toLowerCase());
  const c = head.findIndex((h) => /fijo/.test(h) && /variable/.test(h));
  if (c >= 0) {
    for (const r of v.slice(1)) {
      const item = String(r[0] == null ? '' : r[0]).trim(); const t = String(r[c] == null ? '' : r[c]).trim().toLowerCase();
      if (item && (t === 'fijo' || t === 'variable') && !(out[item] && out[item].origen === 'presupuesto')) out[item] = {valor: t === 'fijo' ? 'Fijo' : 'Variable', origen: 'hoja'};
    }
  }
  return out;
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
  const fecha = fechaDe;
  const monto = (x) => (typeof x === 'number' ? x : Number(String(x == null ? '' : x).replace(/[^0-9,\-]/g, '').replace(',', '.')));
  const cel = (r, n) => { const i = col(n); return i < 0 || r[i] == null ? '' : String(r[i]).trim(); };
  const rows = [];
  for (let k = 1; k < v.length; k++) {
    const r = v[k];
    const f = fecha(r[col('Fecha')]);
    const m = monto(r[col('Monto')]);
    if (!f || !isFinite(m)) continue;
    rows.push({fila: k + 1, fecha: f, banco: cel(r, 'Banco'), cuenta: cel(r, 'Tarjeta/Cuenta'), descripcion: cel(r, 'Descripción'), monto: m, tipo: cel(r, 'Tipo'), categoria: ALIAS[cel(r, 'Categoría')] || cel(r, 'Categoría'), hora: cel(r, 'Hora'), revisar: cel(r, 'Revisar'), titular: /paula/i.test(cel(r, 'Titular') + ' ' + cel(r, 'Tarjeta/Cuenta')) ? 'Paula' : 'JS'});
  }
  return rows;
}

/* ---------- Saldos de cuentas y tarjetas ---------- */
const hhmm = (x) => { const p = String(x == null ? '' : x).split(':'); return p.length >= 2 && p[0].trim() !== '' ? p[0].trim().padStart(2, '0') + ':' + p[1].trim().padStart(2, '0') : ''; };
function parseSaldos(v) {
  if (!v || v.length < 2) return [];
  const head = v[0].map((h) => String(h).trim());
  const col = (n) => head.indexOf(n);
  const fecha = fechaDe;
  const num = (x) => (typeof x === 'number' ? x : Number(String(x == null ? '' : x).replace(/[^0-9,\-]/g, '').replace(',', '.')));
  const out = [];
  for (let k = 1; k < v.length; k++) {
    const r = v[k]; const get = (n) => (col(n) < 0 || r[col(n)] == null ? '' : r[col(n)]);
    const cuenta = String(get('Cuenta')).trim(); const saldo = num(get('Saldo')); const f = fecha(get('Fecha'));
    if (!cuenta || !isFinite(saldo) || !f) continue;
    // «Ahorro» o «Cajita»: plata guardada para algo (cajitas de Nu). Se muestra, pero no cuenta como disponible.
    const tipo = /tarjeta/i.test(String(get('Tipo'))) ? 'Tarjeta' : /efectivo/i.test(String(get('Tipo'))) ? 'Efectivo' : /ahorro|cajita/i.test(String(get('Tipo'))) ? 'Ahorro' : 'Cuenta';
    // Tarjetas con compras diferidas: «Próximo pago» = lo que toca pagar en el próximo extracto (columna opcional).
    const cp = head.findIndex((h) => /pr[oó]ximo pago/i.test(h));
    const prox = cp >= 0 && r[cp] != null && String(r[cp]).trim() !== '' ? Math.abs(num(r[cp])) : null;
    out.push({cuenta, saldo, fecha: f, hora: hhmm(get('Hora')), tipo, proximo: tipo === 'Tarjeta' && isFinite(prox) ? prox : null});
  }
  return out;
}
function cuentaDe(m) {
  const b = String(m.banco || '');
  if (/bancolombia/i.test(b)) return m.titular === 'Paula' ? 'Bancolombia Paula' : 'Bancolombia JS';
  if (/davibank/i.test(b)) return 'TC DAVIbank';
  if (/davivienda/i.test(b)) return 'TC Davivienda Paula'; // tarjeta personal de Paula
  if (/^deel$/i.test(b.trim())) return 'Deel Paula';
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
      // En Deel un «Retiro» es plata que sale de Deel hacia el banco, aunque el correo diga «recibido».
      const entrada = c === 'Deel Paula' ? !/retiro/i.test(m.tipo + ' ' + m.descripcion) && (/recibid|pago/i.test(m.tipo) || m.categoria === 'Ingreso')
        : /recibid/i.test(m.tipo) || m.categoria === 'Ingreso';
      let d = 0;
      if (b.tipo === 'Ahorro') {
        // Las cajitas no llegan por correo: su saldo es el que se anota en la hoja.
      } else if (b.tipo === 'Efectivo') {
        const quien = /paula/i.test(b.cuenta) ? 'Paula' : 'JS';
        if (/^efectivo$/i.test(String(m.banco || '')) && m.titular === quien) d = -m.monto;            // gasto manual en efectivo
        else if (c && /bancolombia/i.test(c) && m.categoria === 'Efectivo' && m.titular === quien) d = m.monto; // retiro
      } else if (b.tipo === 'Cuenta') {
        if (c === b.cuenta) d = entrada ? m.monto : -m.monto;
        // Un retiro de Deel marcado «Interno» es plata que Deel manda a la cuenta Bancolombia de Paula:
        // sale de Deel y entra a Bancolombia (el banco no manda alerta de esa llegada).
        else if (b.cuenta === 'Bancolombia Paula' && c === 'Deel Paula' && m.categoria === 'Interno' && /retiro/i.test(m.tipo + ' ' + m.descripcion)) d = m.monto;
      } else {
        if (c === b.cuenta && m.categoria !== 'Pago tarjeta') d = -m.monto;
        else if (m.categoria === 'Pago tarjeta' && !/davibank|davivienda|bbva/i.test(String(m.banco || ''))) {
          const objetivo = /bbva/i.test(m.descripcion) ? 'TC BBVA' : /davibank/i.test(m.descripcion) ? 'TC DAVIbank' : /davivienda/i.test(m.descripcion) ? 'TC Davivienda Paula' : null;
          if (objetivo === b.cuenta) d = m.monto;
        }
      }
      if (d) { delta += d; n++; }
    }
    // Lo que toca pagar de una tarjeta: el próximo pago anotado más lo comprado después (y menos lo pagado después).
    const porPagar = b.tipo !== 'Tarjeta' ? null : b.proximo != null ? Math.max(0, b.proximo - delta) : Math.max(0, -(b.saldo + delta));
    return {cuenta: b.cuenta, tipo: b.tipo, base: b.saldo, fecha: b.fecha, hora: b.hora, movimientos: n, delta, actual: b.saldo + delta, porPagar, conProximo: b.tipo === 'Tarjeta' && b.proximo != null};
  });
}
const itemsPermitidos = () => SEGUIR.reduce((a, [, its]) => a.concat(its), []).concat(ESPECIALES);

const api = {SEGUIR, ESPECIALES, ALIAS, AHORROS, parseIngresos, parseNaturaleza, parseReparto, parseColchon, parsePresupuesto, parseVencimientos, parseAuto, parseMovimientos, parseSaldos, calcularSaldos, itemsPermitidos, fechaDe, hhmm};
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Datos = api;
})(typeof window !== 'undefined' ? window : this);
