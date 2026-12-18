(function (root) {
  'use strict';
  const nivelDe = (pct) => (pct >= 100 ? 100 : pct >= 75 ? 75 : pct >= 50 ? 50 : 0);
  // Una transferencia o pago RECIBIDO con un ítem del presupuesto es un reembolso: resta de ese ítem.
  // Ej.: Paula le pasa a Juanse $130.000 para EPM → en Juanse va como «Epm» y descuenta de lo que él pagó.
  const signo = (m) => (/recibid/i.test(m.tipo || '') ? -1 : 1);

  function consumo(presupuesto, movimientos) {
    const gastos = {}; const cuenta = {};
    for (const m of movimientos) {
      if (!m.categoria) continue;
      gastos[m.categoria] = (gastos[m.categoria] || 0) + signo(m) * m.monto;
      cuenta[m.categoria] = (cuenta[m.categoria] || 0) + 1;
    }
    return presupuesto.map((p) => {
      const g = gastos[p.item] || 0;
      const pct = p.presupuesto > 0 ? Math.round((g / p.presupuesto) * 1000) / 10 : null;
      const nivel = p.presupuesto > 0 ? nivelDe(pct) : (g > 0 ? 100 : 0);
      return {item: p.item, grupo: p.grupo, seccion: p.seccion, tipo: p.tipo || '', tc: p.tc || 0, paula: p.paula || 0, js: p.js || 0, presupuesto: p.presupuesto, gastado: g, pct, nivel, disponible: p.presupuesto - g, movimientos: cuenta[p.item] || 0};
    });
  }

  function grupos(cons) {
    const orden = []; const acc = {};
    for (const c of cons) {
      if (!acc[c.grupo]) { acc[c.grupo] = {grupo: c.grupo, seccion: c.seccion, presupuesto: 0, gastado: 0}; orden.push(c.grupo); }
      acc[c.grupo].presupuesto += c.presupuesto;
      acc[c.grupo].gastado += c.gastado;
    }
    return orden.map((g) => {
      const x = acc[g];
      const pct = x.presupuesto > 0 ? Math.round((x.gastado / x.presupuesto) * 1000) / 10 : null;
      return {grupo: x.grupo, seccion: x.seccion, presupuesto: x.presupuesto, gastado: x.gastado, pct, nivel: pct == null ? 0 : nivelDe(pct), disponible: x.presupuesto - x.gastado};
    });
  }

  function secciones(cons) {
    const orden = []; const acc = {};
    for (const c of cons) {
      if (!acc[c.seccion]) { acc[c.seccion] = {seccion: c.seccion, presupuesto: 0, gastado: 0}; orden.push(c.seccion); }
      acc[c.seccion].presupuesto += c.presupuesto;
      acc[c.seccion].gastado += c.gastado;
    }
    return orden.map((k) => {
      const x = acc[k];
      const pct = x.presupuesto > 0 ? Math.round((x.gastado / x.presupuesto) * 1000) / 10 : null;
      return {seccion: k, presupuesto: x.presupuesto, gastado: x.gastado, pct, nivel: pct == null ? 0 : nivelDe(pct), disponible: x.presupuesto - x.gastado};
    });
  }

  /* Pagos de la casa: lo asignado a cada pagador (TC DAVIbank, Paula, JS) menos lo ya pagado por él. */
  function pagos(cons, movs, venc, hoy, mes, auto) {
    const quien = (m) => {
      const b = String(m.banco || '');
      if (/davibank/i.test(b)) return 'tc';
      if (/bbva/i.test(b)) return null;
      return m.titular === 'Paula' ? 'paula' : 'js';
    };
    const pag = {};
    for (const m of movs) {
      const q = quien(m); if (!q || !m.categoria) continue;
      const k = m.categoria; pag[k] = pag[k] || {tc: 0, paula: 0, js: 0}; pag[k][q] += signo(m) * m.monto;
    }
    const mesHoy = hoy.slice(0, 7); const diaHoy = Number(hoy.slice(8, 10));
    const dias = (dia) => {
      if (!dia) return null;
      if (mes < mesHoy) return -1;
      if (mes > mesHoy) return 99;
      return dia - diaHoy;
    };
    const P = [{id: 'tc', nombre: 'TC DAVIbank'}, {id: 'paula', nombre: 'Paula'}, {id: 'js', nombre: 'JS'}].map((x) => Object.assign(x, {asignado: 0, pagado: 0, pendiente: 0, items: []}));
    for (const c of cons) {
      if (c.seccion !== 'Familia') continue;
      const dia = (venc || {})[c.item] || null; const d = dias(dia);
      for (const x of P) {
        const asignado = c[x.id] || 0; if (!asignado) continue;
        const pagado = (auto || {})[c.item] === x.id ? asignado : (pag[c.item] || {})[x.id] || 0;
        const pendiente = Math.max(0, asignado - pagado);
        x.asignado += asignado; x.pagado += Math.min(pagado, asignado); x.pendiente += pendiente;
        const estado = pendiente <= 0 ? 'pagado' : d == null ? 'sinfecha' : d < 0 ? 'vencido' : d <= 3 ? 'pronto' : 'ok';
        x.items.push({item: c.item, grupo: c.grupo, asignado, pagado, pendiente, dia, dias: d, estado});
      }
    }
    return {pagadores: P, pendiente: P.reduce((a, x) => a + x.pendiente, 0), asignado: P.reduce((a, x) => a + x.asignado, 0)};
  }

  function resumen(cons, movimientos, especiales) {
    const items = new Set(cons.map((c) => c.item));
    const suma = (arr) => arr.reduce((s, m) => s + m.monto, 0);
    const presupuesto = cons.reduce((s, c) => s + c.presupuesto, 0);
    const gastado = cons.reduce((s, c) => s + c.gastado, 0);
    const pct = presupuesto > 0 ? Math.round((gastado / presupuesto) * 1000) / 10 : null;
    const sin = movimientos.filter((m) => !items.has(m.categoria) && !especiales.includes(m.categoria) && !/recibid/i.test(m.tipo));
    const fechas = movimientos.map((m) => m.fecha).sort();
    const ultima = fechas.length ? fechas[fechas.length - 1] : null;
    const hhmm = (x) => { const p = String(x || '').split(':'); return p.length >= 2 && p[0] !== '' ? p[0].padStart(2, '0') + ':' + p[1].padStart(2, '0') : ''; };
    const ultima_hora = ultima ? movimientos.filter((m) => m.fecha === ultima).map((m) => hhmm(m.hora)).filter(Boolean).sort().pop() || '' : '';
    return {
      ultima, ultima_hora, presupuesto, gastado, pct, nivel: pct == null ? 0 : nivelDe(pct),
      disponible: presupuesto - gastado,
      ingresos: suma(movimientos.filter((m) => m.categoria === 'Ingreso')),
      efectivo: suma(movimientos.filter((m) => m.categoria === 'Efectivo')),
      pago_tarjeta: suma(movimientos.filter((m) => m.categoria === 'Pago tarjeta')),
      sin_clasificar_n: sin.length, sin_clasificar_monto: suma(sin),
      por_revisar: movimientos.filter((m) => m.revisar === 'Sí').length,
      alertas_50: cons.filter((c) => c.nivel === 50).length,
      alertas_75: cons.filter((c) => c.nivel === 75).length,
      alertas_100: cons.filter((c) => c.nivel === 100).length
    };
  }

  /* ---------- Asesor ----------
     Reglas de un asesor de finanzas familiares, sin inventar datos:
     1. Lo Must (y los ahorros Must) nunca se tocan: son compromisos.
     2. Si un ítem se pasó, el exceso se cubre recortando lo que aún queda en otros ítems del mismo bloque, en este orden:
        Want variable → Need variable → Want fijo (si aún no se pagó) → ahorro Want → ahorro Need (último recurso).
        En los bloques personales (sin etiqueta): variables primero, luego ahorros personales.
        Dentro de cada nivel se recorta primero donde más queda.
     3. En el mes en curso se mira el ritmo: si un Must variable (Mercado, Gasolina…) va a pasarse a este paso,
        esa plata también se reserva.
     4. Lo que sobra en los variables después de cubrir todo es lo que se puede gastar sin poner en riesgo nada. */
  function asesor(cons, movs, o) {
    const op = o || {};
    const nat = op.naturaleza || {}; const ahorros = new Set(op.ahorros || []);
    const hoy = op.hoy || ''; const mes = op.mes || hoy.slice(0, 7);
    const [y, mm] = mes.split('-').map(Number);
    const diasMes = new Date(Date.UTC(y, mm, 0)).getUTCDate();
    const avance = mes < hoy.slice(0, 7) ? 1 : mes > hoy.slice(0, 7) ? 0 : Math.min(1, Number(hoy.slice(8, 10)) / diasMes);
    const enCurso = avance > 0 && avance < 1;
    // El ritmo solo tiene sentido en gastos que se hacen muchas veces en el mes (mercado, gasolina, taxis),
    // no en facturas que se pagan una vez (EPM, guardería), aunque su valor cambie.
    const veces = {};
    (movs || []).forEach((m) => { if (m.categoria && !/recibid/i.test(m.tipo || '')) veces[m.categoria] = (veces[m.categoria] || 0) + 1; });
    const conFecha = op.venc || {};
    const items = cons.map((c) => {
      const n = nat[c.item] || {valor: 'Variable', origen: 'sin dato'};
      const esAhorro = ahorros.has(c.item);
      const tipo = c.tipo || (c.seccion === 'Familia' ? '' : 'Personal');
      const exceso = Math.max(0, c.gastado - c.presupuesto);
      const restante = Math.max(0, c.presupuesto - c.gastado);
      let proyeccion = null;
      if (enCurso && n.valor === 'Variable' && !esAhorro && c.gastado > 0 && avance >= 1 / 3 && (veces[c.item] || 0) >= 3 && !conFecha[c.item]) proyeccion = Math.round(c.gastado / avance);
      return Object.assign({}, c, {naturaleza: n.valor, origen: n.origen, esAhorro, tipo, exceso, restante, proyeccion});
    });
    const nivelDeFuente = (x, personal) => {
      if (x.restante <= 0) return null;
      if (personal) return x.esAhorro ? {n: 2, nombre: 'Ahorro personal'} : x.naturaleza === 'Variable' ? {n: 1, nombre: 'Variable'} : null;
      if (x.tipo === 'Must' || !x.tipo) return null;
      if (!x.esAhorro && x.naturaleza === 'Variable' && x.tipo === 'Want') return {n: 1, nombre: 'Want variable'};
      if (!x.esAhorro && x.naturaleza === 'Variable' && x.tipo === 'Need') return {n: 2, nombre: 'Need variable'};
      if (!x.esAhorro && x.naturaleza === 'Fijo' && x.tipo === 'Want') return {n: 3, nombre: 'Want fijo'};
      if (x.esAhorro && x.tipo === 'Want') return {n: 4, nombre: 'Ahorro Want'};
      if (x.esAhorro && x.tipo === 'Need') return {n: 5, nombre: 'Ahorro Need'};
      return null;
    };
    const orden = [];
    items.forEach((x) => { if (!orden.includes(x.seccion)) orden.push(x.seccion); });
    const secciones = orden.map((sec) => {
      const del = items.filter((x) => x.seccion === sec);
      const personal = sec !== 'Familia';
      const huecos = del.filter((x) => x.exceso > 0).sort((a, b) => b.exceso - a.exceso)
        .map((x) => ({item: x.item, tipo: x.tipo, naturaleza: x.naturaleza, exceso: x.exceso, presupuesto: x.presupuesto, gastado: x.gastado}));
      const riesgos = del.filter((x) => x.proyeccion != null && x.exceso === 0 && x.proyeccion > x.presupuesto * 1.05)
        .map((x) => ({item: x.item, tipo: x.tipo, gastado: x.gastado, presupuesto: x.presupuesto, proyeccion: x.proyeccion, extra: x.proyeccion - x.presupuesto}))
        .sort((a, b) => b.extra - a.extra);
      // Se reserva el ritmo de los Must (no se pueden dejar de pagar); el de los demás se avisa pero sale de su propio saldo.
      const reservaMust = riesgos.filter((r) => personal ? false : r.tipo === 'Must').reduce((a, r) => a + r.extra, 0);
      const deficit = huecos.reduce((a, x) => a + x.exceso, 0);
      let porCubrir = deficit + reservaMust;
      const saldo = new Map(del.map((x) => [x.item, x.restante]));
      const fuentes = del.map((x) => ({x, f: nivelDeFuente(x, personal)})).filter((z) => z.f)
        .sort((a, b) => a.f.n - b.f.n || b.x.restante - a.x.restante);
      const recortes = [];
      for (const {x, f} of fuentes) {
        if (porCubrir <= 0) break;
        const quita = Math.min(porCubrir, saldo.get(x.item));
        if (quita <= 0) continue;
        saldo.set(x.item, saldo.get(x.item) - quita); porCubrir -= quita;
        recortes.push({item: x.item, nivel: f.nombre, orden: f.n, antes: x.restante, quita, despues: x.restante - quita});
      }
      const libre = del.filter((x) => !x.esAhorro && x.naturaleza === 'Variable' && (personal || (x.tipo && x.tipo !== 'Must')))
        .map((x) => ({item: x.item, tipo: x.tipo, queda: saldo.get(x.item), presupuesto: x.presupuesto, gastado: x.gastado,
          porDia: enCurso ? Math.floor(saldo.get(x.item) / Math.max(1, Math.round(diasMes * (1 - avance)))) : null}))
        .sort((a, b) => b.queda - a.queda);
      const compromisos = del.filter((x) => (x.tipo === 'Must' || x.naturaleza === 'Fijo') && x.restante > 0);
      return {
        seccion: sec, deficit, reservaMust, huecos, riesgos, recortes, falta: Math.max(0, porCubrir),
        libre, libreTotal: libre.reduce((a, x) => a + x.queda, 0),
        protegido: compromisos.reduce((a, x) => a + x.restante, 0), protegidos: compromisos.length
      };
    });
    // Salud del presupuesto (sobre lo presupuestado del mes)
    const suma = (f) => items.filter(f).reduce((a, x) => a + x.presupuesto, 0);
    const ingresos = op.ingresos || 0;
    const ahorro = suma((x) => x.esAhorro);
    const fam = (t) => suma((x) => x.seccion === 'Familia' && !x.esAhorro && x.tipo === t);
    const must = fam('Must'); const need = fam('Need'); const want = fam('Want');
    const consejos = [];
    if (ingresos > 0) {
      const tasa = ahorro / ingresos;
      if (tasa >= 0.2) consejos.push({tipo: 'bien', texto: 'Ahorran e invierten el ' + Math.round(tasa * 100) + ' % de los ingresos. La meta sana es 20 % o más: van bien.'});
      else consejos.push({tipo: 'ojo', texto: 'Ahorran e invierten el ' + Math.round(tasa * 100) + ' % de los ingresos. Lo recomendable es llegar al 20 %.'});
      const base = must / ingresos;
      if (base > 0.5) consejos.push({tipo: 'ojo', texto: 'Los gastos Must de la familia son el ' + Math.round(base * 100) + ' % de los ingresos. Con más del 50 % queda poco margen para imprevistos: no sumen compromisos fijos nuevos sin quitar otro.'});
    }
    const fondo = items.find((x) => x.item === 'Fondo de Emergencia');
    if (fondo && must > 0) consejos.push({tipo: 'info', texto: 'Meta del fondo de emergencia: entre ' + fmt(must * 3) + ' y ' + fmt(must * 6) + ' (3 a 6 meses de gastos Must). Úsenlo solo para imprevistos reales, no para cubrir gustos.'});
    const repetidos = items.filter((x) => x.presupuesto > 0 && x.gastado > x.presupuesto * 1.5 && !x.esAhorro);
    if (repetidos.length) consejos.push({tipo: 'ojo', texto: 'Se pasaron más de 50 %: ' + repetidos.map((x) => x.item).join(', ') + '. Si pasa dos meses seguidos, el presupuesto está corto: súbanlo y bajen otro ítem, o pongan un tope.'});
    const wantFijos = items.filter((x) => x.tipo === 'Want' && x.naturaleza === 'Fijo' && !x.esAhorro && x.presupuesto > 0);
    if (wantFijos.length) consejos.push({tipo: 'info', texto: 'Gastos Want fijos (suscripciones y clases): ' + wantFijos.map((x) => x.item).join(', ') + '. Son los primeros a revisar si un mes viene apretado, porque se pagan solos.'});
    const sin = (movs || []).filter((m) => !m.categoria && !/recibid/i.test(m.tipo || ''));
    if (sin.length) consejos.push({tipo: 'ojo', texto: 'Hay ' + sin.length + ' movimientos sin clasificar (' + fmt(sin.reduce((a, m) => a + m.monto, 0)) + '). Clasifíquenlos para que este plan sea exacto.'});
    return {
      avance, enCurso, diasMes, secciones,
      salud: {ingresos, ahorro, must, need, want, consejos},
      supuestos: items.filter((x) => x.origen !== 'hoja').map((x) => ({item: x.item, naturaleza: x.naturaleza, origen: x.origen}))
    };
  }
  const nf = (typeof Intl !== 'undefined') ? new Intl.NumberFormat('es-CO', {maximumFractionDigits: 0}) : null;
  function fmt(v) { return '$' + (nf ? nf.format(Math.round(v)) : String(Math.round(v))); }

  const api = {consumo, grupos, secciones, pagos, resumen, asesor};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Calc = api;
})(typeof window !== 'undefined' ? window : this);
