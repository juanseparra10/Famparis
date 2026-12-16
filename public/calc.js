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
      return {item: p.item, grupo: p.grupo, seccion: p.seccion, tc: p.tc || 0, paula: p.paula || 0, js: p.js || 0, presupuesto: p.presupuesto, gastado: g, pct, nivel, disponible: p.presupuesto - g, movimientos: cuenta[p.item] || 0};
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

  const api = {consumo, grupos, secciones, pagos, resumen};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Calc = api;
})(typeof window !== 'undefined' ? window : this);
