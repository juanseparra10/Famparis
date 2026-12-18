(function (root) {
  'use strict';
  const nivelDe = (pct) => (pct >= 100 ? 100 : pct >= 75 ? 75 : pct >= 50 ? 50 : 0);

  function consumo(presupuesto, movimientos) {
    const gastos = {}; const cuenta = {};
    for (const m of movimientos) {
      if (!m.categoria) continue;
      gastos[m.categoria] = (gastos[m.categoria] || 0) + m.monto;
      cuenta[m.categoria] = (cuenta[m.categoria] || 0) + 1;
    }
    return presupuesto.map((p) => {
      const g = gastos[p.item] || 0;
      const pct = p.presupuesto > 0 ? Math.round((g / p.presupuesto) * 1000) / 10 : null;
      const nivel = p.presupuesto > 0 ? nivelDe(pct) : (g > 0 ? 100 : 0);
      return {item: p.item, grupo: p.grupo, seccion: p.seccion, tipo: p.tipo || 'Variable', prioridad: p.prioridad || 'Want', tc: p.tc || 0, paula: p.paula || 0, js: p.js || 0, presupuesto: p.presupuesto, gastado: g, pct, nivel, disponible: p.presupuesto - g, movimientos: cuenta[p.item] || 0};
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
      const k = m.categoria; pag[k] = pag[k] || {tc: 0, paula: 0, js: 0}; pag[k][q] += m.monto;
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
     Responde "¿qué puedo gastar hoy sin afectar los compromisos?".
     - Compromiso: ítem Must o Fijo (no negociable o mismo valor cada mes). Lo que falta por pagar se aparta.
     - Gastable: ítem Variable y Need/Want, que no sea ahorro ni inversión.
     - Presupuesto libre de cada bolsa (Familia, JS, Paula) = lo que queda en sus ítems gastables menos lo que ya se pasaron sus ítems.
     - Caja hasta el sueldo = cuentas + efectivo − lo que hay que pagar de las tarjetas − compromisos pendientes del mes.
     - Lo que se puede gastar = el menor entre el presupuesto libre y la caja. */
  const BOLSAS = ['Familia', 'JS', 'Paula'];
  const esAhorro = (c) => /^(ahorro|inversiones)/i.test(c.grupo);
  const esCompromiso = (c) => c.prioridad === 'Must' || c.tipo === 'Fijo';
  const esGastable = (c) => !esAhorro(c) && !esCompromiso(c);
  const ordenRecorte = (c) => (c.prioridad === 'Want' ? 0 : 1);

  function asesor(cons, saldos, auto, hoy) {
    auto = auto || {}; saldos = saldos || [];
    const compromisos = cons.filter(esCompromiso).map((c) => ({item: c.item, grupo: c.grupo, seccion: c.seccion, tipo: c.tipo, prioridad: c.prioridad, pendiente: auto[c.item] ? 0 : Math.max(0, c.disponible)})).filter((c) => c.pendiente > 0).sort((a, b) => b.pendiente - a.pendiente);
    const compromisosPend = compromisos.reduce((a, c) => a + c.pendiente, 0);
    const cuentas = saldos.filter((x) => x.tipo !== 'Tarjeta').reduce((a, x) => a + x.actual, 0);
    const tarjetas = saldos.filter((x) => x.tipo === 'Tarjeta').map((x) => ({cuenta: x.cuenta, aPagar: x.proximo != null ? x.proximo : Math.max(0, -x.actual), deuda: Math.max(0, -x.actual), conProximo: x.proximo != null}));
    const tarjetasAPagar = tarjetas.reduce((a, x) => a + x.aPagar, 0);
    const hayCaja = saldos.length > 0;
    const caja = hayCaja ? cuentas - tarjetasAPagar - compromisosPend : null;
    // Sin «Próximo pago» de alguna tarjeta, la caja usa la deuda total (con diferidos): se muestra, pero no limita ni pide recortes.
    const cajaManda = hayCaja && tarjetas.every((t) => t.conProximo);
    const finMes = hoy ? new Date(Date.UTC(+hoy.slice(0, 4), +hoy.slice(5, 7), 0)).getUTCDate() : 30;
    const diasRestantes = hoy ? Math.max(1, finMes - Number(hoy.slice(8, 10)) + 1) : null;
    const bolsas = BOLSAS.map((b) => {
      const items = cons.filter((c) => c.seccion === b);
      const gastables = items.filter(esGastable).map((c) => ({item: c.item, grupo: c.grupo, prioridad: c.prioridad, presupuesto: c.presupuesto, gastado: c.gastado, queda: Math.max(0, c.disponible)}));
      const restante = gastables.reduce((a, c) => a + c.queda, 0);
      const pasados = items.filter((c) => c.disponible < 0 && !esAhorro(c)).map((c) => ({item: c.item, exceso: -c.disponible})).sort((a, b) => b.exceso - a.exceso);
      const exceso = pasados.reduce((a, c) => a + c.exceso, 0);
      const libre = restante - exceso;
      const puede = Math.max(0, cajaManda ? Math.min(libre, caja) : libre);
      return {bolsa: b, gastables, restante, pasados, exceso, libre, puede, limitaCaja: cajaManda && caja < libre};
    });
    // Qué recortar: primero lo variable "Want", luego lo variable "Need", hasta cubrir lo que falta.
    const faltaPres = bolsas.reduce((a, x) => a + Math.max(0, -x.libre), 0);
    const faltaCaja = cajaManda ? Math.max(0, -caja) : 0;
    const falta = faltaPres + faltaCaja;
    // Cada bolsa cubre lo suyo con sus propios variables; lo que falte en la caja se cubre con lo que sobre de todas.
    const orden = (arr) => arr.slice().sort((a, b) => ordenRecorte(a) - ordenRecorte(b) || b.queda - a.queda);
    const recortes = []; let cubierto = 0; const usados = new Set();
    for (const x of bolsas) {
      let necesita = Math.max(0, -x.libre);
      for (const g of orden(x.gastables.filter((g) => g.queda > 0))) {
        if (necesita <= 0) break; recortes.push(Object.assign({bolsa: x.bolsa}, g)); usados.add(g.item); cubierto += g.queda; necesita -= g.queda;
      }
    }
    let necesitaCaja = faltaCaja;
    for (const g of orden([].concat(...bolsas.map((x) => x.gastables.filter((g) => g.queda > 0 && !usados.has(g.item)).map((g) => Object.assign({bolsa: x.bolsa}, g)))))) {
      if (necesitaCaja <= 0) break; recortes.push(g); cubierto += g.queda; necesitaCaja -= g.queda;
    }
    return {bolsas, compromisos, compromisosPend, cuentas, tarjetas, tarjetasAPagar, caja, hayCaja, cajaManda, falta, faltaPres, faltaCaja, recortes, cubierto, diasRestantes,
      porDia: cajaManda && diasRestantes ? Math.max(0, caja) / diasRestantes : null};
  }

  /* "¿Puedo gastar X en tal ítem?" → {nivel: 'si'|'ojo'|'no', texto}. */
  function puedoGastar(A, cons, item, monto) {
    const c = cons.find((x) => x.item === item);
    if (!c || !(monto > 0)) return null;
    const b = A.bolsas.find((x) => x.bolsa === c.seccion) || {libre: 0};
    const queda = Math.max(0, c.disponible);
    if (A.cajaManda && monto > A.caja) {
      return {nivel: 'no', texto: A.caja > 0 ? 'No sin afectar compromisos: después de tarjetas y pagos fijos del mes solo quedan ' + fmt(A.caja) + ' hasta el sueldo.' : 'No: hoy la plata de las cuentas no alcanza para las tarjetas y los compromisos del mes. Cualquier gasto extra sale del próximo mes o del ahorro.'};
    }
    const avisoCaja = A.hayCaja && !A.cajaManda && monto > A.caja ? ' Ojo: con la deuda total de las tarjetas la caja no alcanza; llena «Próximo pago» en «Saldos» para saberlo con certeza.' : '';
    const libreBolsa = Math.max(0, b.libre);
    if (monto <= queda && monto > libreBolsa) {
      return libreBolsa <= 0
        ? {nivel: 'no', texto: 'Mejor no: aunque quedan ' + fmt(queda) + ' en ' + item + ', ' + c.seccion + ' ya se pasó en otros ítems y ese dinero hace falta para cubrirlo.'}
        : {nivel: 'ojo', texto: 'Solo hasta ' + fmt(libreBolsa) + ': quedan ' + fmt(queda) + ' en ' + item + ', pero ' + c.seccion + ' ya se pasó en otros ítems.' + avisoCaja};
    }
    if (monto <= queda) return {nivel: avisoCaja ? 'ojo' : 'si', texto: 'Sí según el presupuesto: te quedan ' + fmt(queda) + ' en ' + item + ' y no tocas ningún compromiso.' + avisoCaja};
    if (esCompromiso(c) && monto <= queda + Math.max(0, b.libre)) return {nivel: 'ojo', texto: 'Sí, pero ' + item + ' se pasa en ' + fmt(monto - queda) + '. Compénsalo gastando menos en los variables de ' + c.seccion + '.' + avisoCaja};
    if (monto <= Math.max(0, b.libre)) return {nivel: 'ojo', texto: 'Sí, pero ' + item + ' se pasa en ' + fmt(monto - queda) + '. Lo cubres dejando de gastar eso en otros variables de ' + c.seccion + ' (quedan ' + fmt(b.libre) + ' en total).' + avisoCaja};
    return {nivel: 'no', texto: 'No: te pasarías ' + fmt(monto - Math.max(0, b.libre)) + ' del presupuesto variable de ' + c.seccion + '. Solo puedes gastar hasta ' + fmt(Math.max(queda, Math.max(0, b.libre))) + '.'};
  }
  const fmt = (v) => '$' + new Intl.NumberFormat('es-CO', {maximumFractionDigits: 0}).format(Math.round(v));

  const api = {consumo, grupos, secciones, pagos, resumen, asesor, puedoGastar, esCompromiso, esGastable};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Calc = api;
})(typeof window !== 'undefined' ? window : this);
