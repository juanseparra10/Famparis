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
     Responde con lo que pasa HOY (sin pronósticos): «¿puedo gastar esto sin afectar los compromisos?» y «¿qué hago?».
     Reglas de un asesor de finanzas familiares:
     1. Lo Must y lo fijo son compromisos: su plata no se usa para otra cosa.
     2. Lo que ya se pasó se cubre con lo que aún queda en otros ítems del mismo bloque, en este orden:
        Want variable → Need variable → Want fijo (si aún no se pagó) → ahorro Want → ahorro Need (último recurso).
        En los bloques personales (sin etiqueta): variables primero, luego ahorros personales. Dentro de cada nivel, primero donde más queda.
     3. Un gasto nuevo sale de su propio ítem; si no alcanza, solo puede moverse plata de otros Want/Need variables
        (de ahorros únicamente si el gasto es Must). Nunca de compromisos. */
  function asesor(cons, movs, o) {
    const op = o || {};
    const nat = op.naturaleza || {}; const ahorros = new Set(op.ahorros || []);
    const items = cons.map((c) => {
      const n = nat[c.item] || {valor: 'Variable', origen: 'sin dato'};
      const esAhorro = ahorros.has(c.item);
      return Object.assign({}, c, {
        naturaleza: n.valor, origen: n.origen, esAhorro, tipo: c.tipo || (c.seccion === 'Familia' ? '' : 'Personal'),
        exceso: Math.max(0, c.gastado - c.presupuesto), restante: Math.max(0, c.presupuesto - c.gastado)
      });
    });
    const nivelDe = (x, personal) => {
      if (personal) return x.esAhorro ? {n: 4, nombre: 'Ahorro personal'} : x.naturaleza === 'Variable' ? {n: 1, nombre: 'Variable'} : null;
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
      const deficit = huecos.reduce((a, x) => a + x.exceso, 0);
      let porCubrir = deficit;
      const saldo = {}; const nivel = {};
      del.forEach((x) => { saldo[x.item] = x.restante; const f = nivelDe(x, personal); if (f) nivel[x.item] = f; });
      const recortes = [];
      del.filter((x) => nivel[x.item] && x.restante > 0)
        .sort((a, b) => nivel[a.item].n - nivel[b.item].n || b.restante - a.restante)
        .forEach((x) => {
          if (porCubrir <= 0) return;
          const quita = Math.min(porCubrir, saldo[x.item]);
          saldo[x.item] -= quita; porCubrir -= quita;
          recortes.push({item: x.item, nivel: nivel[x.item].nombre, antes: x.restante, quita, despues: saldo[x.item]});
        });
      const gastables = del.filter((x) => !x.esAhorro && x.presupuesto > 0)
        .map((x) => ({item: x.item, tipo: x.tipo, naturaleza: x.naturaleza, presupuesto: x.presupuesto, gastado: x.gastado, queda: saldo[x.item], nivel: nivel[x.item] ? nivel[x.item].n : 0}));
      const compromisos = del.filter((x) => (x.tipo === 'Must' || x.naturaleza === 'Fijo') && x.restante > 0);
      return {
        seccion: sec, personal, deficit, huecos, recortes, falta: Math.max(0, porCubrir), saldo, nivel: Object.fromEntries(Object.entries(nivel).map(([k, v]) => [k, v.n])),
        gastables, libreTotal: gastables.filter((x) => x.naturaleza === 'Variable' && x.tipo !== 'Must').reduce((a, x) => a + x.queda, 0),
        protegido: compromisos.reduce((a, x) => a + x.restante, 0), protegidos: compromisos.length
      };
    });
    // Salud del presupuesto (sobre lo presupuestado)
    const suma = (f) => items.filter(f).reduce((a, x) => a + x.presupuesto, 0);
    const ingresos = op.ingresos || 0;
    const ahorro = suma((x) => x.esAhorro);
    const must = suma((x) => x.seccion === 'Familia' && !x.esAhorro && x.tipo === 'Must');
    const consejos = [];
    if (ingresos > 0) {
      const tasa = ahorro / ingresos;
      consejos.push(tasa >= 0.2
        ? {tipo: 'bien', texto: 'Ahorran e invierten el ' + Math.round(tasa * 100) + ' % de los ingresos. La meta sana es 20 % o más: van bien.'}
        : {tipo: 'ojo', texto: 'Ahorran e invierten el ' + Math.round(tasa * 100) + ' % de los ingresos. Lo recomendable es llegar al 20 %.'});
      if (must / ingresos > 0.5) consejos.push({tipo: 'ojo', texto: 'Los gastos Must de la familia son el ' + Math.round(must / ingresos * 100) + ' % de los ingresos. Con más del 50 % queda poco margen: no sumen compromisos fijos nuevos sin quitar otro.'});
    }
    if (must > 0 && items.some((x) => x.item === 'Fondo de Emergencia')) consejos.push({tipo: 'info', texto: 'Meta del fondo de emergencia: entre ' + fmt(must * 3) + ' y ' + fmt(must * 6) + ' (3 a 6 meses de gastos Must). Es para imprevistos reales, no para gustos.'});
    const muyPasados = items.filter((x) => x.presupuesto > 0 && x.gastado > x.presupuesto * 1.5 && !x.esAhorro);
    if (muyPasados.length) consejos.push({tipo: 'ojo', texto: 'Se pasaron más de 50 %: ' + muyPasados.map((x) => x.item).join(', ') + '. Si se repite el próximo mes, el presupuesto está corto: súbanlo y bajen otro ítem.'});
    const wantFijos = items.filter((x) => x.tipo === 'Want' && x.naturaleza === 'Fijo' && !x.esAhorro && x.presupuesto > 0);
    if (wantFijos.length) consejos.push({tipo: 'info', texto: 'Want fijos (se pagan solos): ' + wantFijos.map((x) => x.item).join(', ') + '. Son los primeros a revisar si un mes viene apretado.'});
    return {
      secciones,
      salud: {ingresos, ahorro, must, consejos},
      supuestos: items.filter((x) => x.origen !== 'hoja' && x.origen !== 'presupuesto').map((x) => ({item: x.item, naturaleza: x.naturaleza, origen: x.origen}))
    };
  }

  /* ---------- Pagos dobles ----------
     Un gasto fijo (internet, celulares, cuotas…) que aparece pagado dos o más veces en el mes por casi el mismo valor
     (±2 %) y por al menos el 60 % de su presupuesto. Ej.: internet cobrado en la tarjeta y además pagado desde la cuenta. */
  function dobles(cons, movs, naturaleza) {
    const nat = naturaleza || {}; const out = [];
    for (const c of cons) {
      if (!(nat[c.item] && nat[c.item].valor === 'Fijo') || !(c.presupuesto > 0)) continue;
      const pagos = (movs || []).filter((m) => m.categoria === c.item && !/recibid/i.test(m.tipo || '') && m.monto >= c.presupuesto * 0.6)
        .sort((a, b) => a.monto - b.monto);
      const usados = new Set();
      for (let i = 0; i < pagos.length; i++) {
        if (usados.has(i)) continue;
        const grupo = [i];
        for (let j = i + 1; j < pagos.length; j++) if (!usados.has(j) && Math.abs(pagos[j].monto - pagos[i].monto) <= pagos[i].monto * 0.02) grupo.push(j);
        if (grupo.length > 1) {
          grupo.forEach((k) => usados.add(k));
          const ms = grupo.map((k) => pagos[k]).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
          out.push({item: c.item, monto: ms[0].monto, veces: ms.length, demas: ms.slice(1).reduce((a, m) => a + m.monto, 0), movimientos: ms});
        }
      }
    }
    return out;
  }

  /* ---------- Plata real ----------
     Cuánta plata hay HOY para gastos variables sin tocar compromisos ni el flujo del próximo mes.
     Por persona (los sueldos llegan a fin de mes, así que la plata de hoy debe alcanzar para todo lo pendiente):
       plata en sus cuentas y efectivo
       − lo que toca pagar de sus tarjetas personales (próximo pago + compras posteriores)
       − su parte de la tarjeta familiar y de lo que aún se cargará a ella (Must, fijos)
       − pagos de la casa que le tocan y aún no ha hecho (Must, fijos y ahorros)
       − sus fijos y ahorros personales que faltan
       − su parte del colchón
     Lo que se puede gastar en variables es lo menor entre esa plata y lo que queda del presupuesto. */
  function caja(cons, saldos, pagosRes, o) {
    const op = o || {}; const nat = op.naturaleza || {}; const ahorros = new Set(op.ahorros || []);
    const reparto = op.reparto || {Paula: 0.5, JS: 0.5}; const colchon = op.colchon || 0;
    const comprometido = (c) => c.tipo === 'Must' || (nat[c.item] && nat[c.item].valor === 'Fijo') || ahorros.has(c.item);
    const porItem = new Map(cons.map((c) => [c.item, c]));
    const duenio = (s) => (/paula/i.test(s.cuenta) ? 'Paula' : /\bjs\b|juanse|bbva/i.test(s.cuenta) ? 'JS' : 'Familia');
    const ss = saldos || [];
    const tcFamilia = ss.filter((s) => s.tipo === 'Tarjeta' && duenio(s) === 'Familia');
    const pendTc = ((pagosRes && pagosRes.pagadores) || []).filter((p) => p.id === 'tc')
      .reduce((a, p) => a + p.items.filter((i) => porItem.get(i.item) && comprometido(porItem.get(i.item))).reduce((b, i) => b + i.pendiente, 0), 0);
    const totalTcFam = tcFamilia.reduce((a, s) => a + (s.porPagar || 0), 0) + pendTc;
    const personas = ['JS', 'Paula'].map((p) => {
      const mias = ss.filter((s) => duenio(s) === p);
      const cuentas = mias.filter((s) => s.tipo === 'Cuenta' || s.tipo === 'Efectivo').reduce((a, s) => a + s.actual, 0);
      const tarjetas = mias.filter((s) => s.tipo === 'Tarjeta');
      const tarjetasPropias = tarjetas.reduce((a, s) => a + (s.porPagar || 0), 0);
      const parteTc = Math.round(totalTcFam * (reparto[p] || 0));
      const pag = ((pagosRes && pagosRes.pagadores) || []).find((x) => x.id === (p === 'JS' ? 'js' : 'paula'));
      const pendFamilia = pag ? pag.items.filter((i) => porItem.get(i.item) && comprometido(porItem.get(i.item))).reduce((a, i) => a + i.pendiente, 0) : 0;
      // Lo que se descuenta solo (columna «Se descuenta solo de» de Vencimientos) cuenta como pagado.
      const pendPersonal = cons.filter((c) => c.seccion === p && comprometido(c) && !(op.auto || {})[c.item]).reduce((a, c) => a + Math.max(0, c.presupuesto - c.gastado), 0);
      const colch = Math.round(colchon * (reparto[p] || 0));
      const libre = cuentas - tarjetasPropias - parteTc - pendFamilia - pendPersonal - colch;
      return {
        persona: p, cuentas, tarjetasPropias, parteTc, pendFamilia, pendPersonal, colchon: colch, libre,
        sinProximo: tarjetas.concat(tcFamilia).filter((s) => !s.conProximo).map((s) => s.cuenta),
        reparto: reparto[p] || 0, hayCuentas: mias.some((s) => s.tipo === 'Cuenta' || s.tipo === 'Efectivo')
      };
    });
    return {
      personas, totalTcFam, pendTc, colchon,
      // Para la familia cuenta la plata de los dos junta: si a uno le falta, lo cubre lo que le sobra al otro.
      familia: Math.max(0, personas.reduce((a, x) => a + x.libre, 0)),
      tarjetaFamilia: tcFamilia.map((s) => s.cuenta), hayDatos: ss.length > 0
    };
  }

  /* ¿Puedo gastar «monto» en «item» sin afectar compromisos? (sobre una sección del asesor)
     Sin monto: cuánto es lo máximo. */
  function puedoGastar(sec, item, monto, plata) {
    const propio = Math.max(0, sec.saldo[item] || 0);
    const real = plata == null ? Infinity : Math.max(0, plata); // plata real libre hoy (sin compromisos ni próximo mes)
    const g = sec.gastables.find((x) => x.item === item) || {tipo: '', naturaleza: 'Variable'};
    const tope = g.tipo === 'Must' ? 4 : 2; // un gasto Must puede usar hasta el ahorro Want; uno Want/Need solo otros variables
    const fuentes = Object.keys(sec.nivel).filter((k) => k !== item && sec.nivel[k] <= tope && (sec.saldo[k] || 0) > 0)
      .sort((a, b) => sec.nivel[a] - sec.nivel[b] || sec.saldo[b] - sec.saldo[a]);
    const maximoPres = propio + fuentes.reduce((a, k) => a + sec.saldo[k], 0);
    const maximo = Math.min(maximoPres, real);
    const base = {item, propio: Math.min(propio, real), propioPres: propio, maximo, maximoPres, real: plata == null ? null : real, falta: sec.falta};
    if (monto == null || !(monto > 0)) return Object.assign(base, {veredicto: 'tope', limita: maximoPres > real ? 'plata' : 'presupuesto'});
    if (sec.falta > 0) return Object.assign(base, {veredicto: 'no', motivo: 'deficit', faltaria: monto + sec.falta});
    if (monto > real && monto <= maximoPres) return Object.assign(base, {veredicto: 'no', motivo: 'plata', faltaria: monto - real});
    if (monto <= propio) return Object.assign(base, {veredicto: 'si', queda: propio - monto});
    let necesita = monto - propio; const mover = [];
    for (const k of fuentes) {
      if (necesita <= 0) break;
      const q = Math.min(necesita, sec.saldo[k]); mover.push({item: k, monto: q, queda: sec.saldo[k] - q}); necesita -= q;
    }
    if (necesita <= 0) return Object.assign(base, {veredicto: 'moviendo', mover});
    return Object.assign(base, {veredicto: 'no', motivo: 'no-alcanza', faltaria: necesita});
  }
  const nf = (typeof Intl !== 'undefined') ? new Intl.NumberFormat('es-CO', {maximumFractionDigits: 0}) : null;
  function fmt(v) { return '$' + (nf ? nf.format(Math.round(v)) : String(Math.round(v))); }

  /* Lo que se descuenta solo cada mes (columna «Se descuenta solo de» de Vencimientos, p. ej. la cuota de Castropol
     por nómina): si ese pagador no tiene un movimiento real del ítem en el mes, se cuenta como ya pagado con su parte del presupuesto. */
  function automaticos(pres, movs, auto, mes) {
    const extra = [];
    for (const p of pres || []) {
      const q = (auto || {})[p.item]; if (!q || q === 'tc' || !mes) continue;
      const monto = p[q] || 0; if (!monto) continue;
      const ya = movs.some((m) => !m.virtual && m.categoria === p.item && !/davibank|bbva/i.test(String(m.banco || '')) && (m.titular === 'Paula' ? 'paula' : 'js') === q);
      if (ya) continue;
      extra.push({fecha: mes + '-01', hora: '', banco: 'Débito automático', titular: q === 'paula' ? 'Paula' : 'Juanse', descripcion: p.item + ' · se descuenta solo cada mes', monto, tipo: 'Débito automático', categoria: p.item, revisar: '', virtual: true});
    }
    return movs.concat(extra);
  }
  /* Lo que queda del presupuesto, separado: lo apartado para fijos/Must/ahorros por pagar, lo que queda en variables y lo que ya se pasó. */
  function queda(cons, naturaleza, ahorros) {
    const nat = naturaleza || {}; const ah = new Set(ahorros || []);
    const comp = (c) => c.tipo === 'Must' || (nat[c.item] && nat[c.item].valor === 'Fijo') || ah.has(c.item);
    const libre = (c) => Math.max(0, c.disponible);
    return {
      comprometido: cons.filter(comp).reduce((a, c) => a + libre(c), 0),
      variables: cons.filter((c) => !comp(c)).reduce((a, c) => a + libre(c), 0),
      pasado: cons.reduce((a, c) => a + Math.max(0, -c.disponible), 0)
    };
  }

  const api = {consumo, grupos, secciones, pagos, resumen, asesor, puedoGastar, caja, dobles, automaticos, queda};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Calc = api;
})(typeof window !== 'undefined' ? window : this);
