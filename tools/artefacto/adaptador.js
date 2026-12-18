/* Versión en Claude (artefacto "Famparis movimientos").
   Reemplaza las funciones de Netlify (/api/*) por los conectores del usuario en Claude:
   - Google Sheets: get_spreadsheet, get_values, update_values, append_values
   - Claude Code Remote: fire_trigger (botón "Actualizar ahora": trae los correos al momento)
   Devuelve la misma forma que la versión de Netlify ({status, ok, data}), así app.js es idéntico en los dos lados. */
(function (root) {
  'use strict';
  const CFG = {
    MOV_ID: '1f52iUZs9tK6QzvZbtgm10Z_lvMCXOOIzDG0LeZVH9oU',
    BUD_ID: '11V5eaRgw1JsZgDE0FC0E4QQ6J3t28AatC3md3iolziE',
    BUD_TAB: 'Presupuesto famparis',
    TRIGGER_ID: 'trig_01DgNygpZVXxGDYBzk3c4Qnt', // tarea programada "Movimientos al Sheet (cada hora)"
    SHEETS: 'Google Sheets',
    CCR: 'Claude Code Remote',
    ESPERA_SYNC_MS: 2 * 60 * 1000, // no volver a lanzar la tarea antes de 2 minutos
    TTL: 8000
  };

  function crearAPI(dep) {
    const D = dep.Datos;
    const ahora = dep.ahora || (() => Date.now());
    let mcpP = null;
    const conectores = () => { if (!mcpP) mcpP = Promise.resolve().then(dep.mcp).catch(() => null); return mcpP; };
    const res = (status, data) => ({status, ok: status >= 200 && status < 300, data});
    const fallo = (msg, status) => Object.assign(new Error(msg), {status: status || 502});

    function payload(r) {
      let p = r && (r.payload !== undefined ? r.payload : r);
      if (p == null && r && Array.isArray(r.content)) {
        const t = r.content.find((c) => c && c.type === 'text');
        if (t) p = t.text;
      }
      if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { /* texto plano */ } }
      if (p && p.content && typeof p.content === 'object' && !Array.isArray(p.content)) p = p.content;
      return p;
    }
    async function herramienta(servidor, nombre, entrada) {
      const m = await conectores();
      if (!m) throw fallo('Abre esta página desde Claude con los conectores de Google Sheets y Claude Code Remote activos.', 503);
      try { return payload(await m.callTool(servidor, nombre, entrada)); } catch (e) {
        const t = String((e && (e.message || e.code)) || e);
        if (/429|quota|rate/i.test(t)) throw fallo('Google pidió esperar un momento', 429);
        if (/not_connected|server_not_connected|denied|consent|permission/i.test(t)) throw fallo('Falta permiso para el conector ' + servidor + '.', 503);
        throw fallo('No pude usar ' + servidor + ': ' + t.slice(0, 120));
      }
    }
    const valores = async (id, rango) => ((await herramienta(CFG.SHEETS, 'get_values', {spreadsheetId: id, range: rango})) || {}).values || [];

    /* ---------- data (igual que netlify/functions/data.js) ---------- */
    let mesesCache = {t: 0, v: []};
    const cache = new Map(); const movCache = new Map();
    async function listarMeses() {
      const p = await herramienta(CFG.SHEETS, 'get_spreadsheet', {spreadsheetId: CFG.MOV_ID, fields: ['sheets.properties.title']});
      return ((p && p.sheets) || []).map((s) => s.properties && s.properties.title).filter((t) => /^\d{4}-(0[1-9]|1[0-2])$/.test(t || '')).sort();
    }
    async function movimientosDe(mes) {
      const hit = movCache.get(mes);
      if (hit && ahora() - hit.t < 60000) return hit.v;
      const v = D.parseMovimientos(await valores(CFG.MOV_ID, mes + '!A1:K800'));
      movCache.set(mes, {t: ahora(), v});
      return v;
    }
    async function cargar(mes, meses) {
      const hit = cache.get(mes);
      if (hit && ahora() - hit.t < CFG.TTL) return hit.payload;
      const [pres, mov, venc, sal] = await Promise.all([
        valores(CFG.BUD_ID, "'" + CFG.BUD_TAB + "'!B1:H140"),
        valores(CFG.MOV_ID, mes + '!A1:K800'),
        valores(CFG.MOV_ID, 'Vencimientos!A1:D60').catch(() => []),
        valores(CFG.MOV_ID, 'Saldos!A1:F20').catch(() => [])
      ]);
      const movimientos = D.parseMovimientos(mov);
      movCache.set(mes, {t: ahora(), v: movimientos});
      let saldos = []; let base = [];
      try { base = D.parseSaldos(sal); } catch (e) { base = []; }
      if (base.length) {
        const desde = base.map((b) => b.fecha.slice(0, 7)).sort()[0];
        const otros = meses.filter((m) => m >= desde && m !== mes);
        saldos = D.calcularSaldos(base, [].concat(movimientos, ...(await Promise.all(otros.map(movimientosDe)))));
      }
      const payloadDatos = {presupuesto: D.parsePresupuesto(pres), movimientos, venc: D.parseVencimientos(venc), auto: D.parseAuto(venc), naturaleza: D.parseNaturaleza(venc, pres), ingresos: D.parseIngresos(pres), reparto: D.parseReparto(pres), colchon: D.parseColchon(pres), saldos};
      cache.set(mes, {t: ahora(), payload: payloadDatos});
      return payloadDatos;
    }
    const huella = (x) => { const t = JSON.stringify(x); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(16) + '-' + t.length; };
    function limpiar(mes) { cache.delete(mes); movCache.delete(mes); }

    async function data(q) {
      if (ahora() - mesesCache.t > 60000 || !mesesCache.v.length) mesesCache = {t: ahora(), v: await listarMeses()};
      const meses = mesesCache.v;
      const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.mes || '') && meses.includes(q.mes) ? q.mes : meses[meses.length - 1];
      if (!mes) return res(500, {error: 'No encontré pestañas mensuales en la hoja de movimientos'});
      if (q.forzar === '1') { limpiar(mes); mesesCache.t = 0; }
      const d = await cargar(mes, meses);
      const v = huella([mes, meses, d]);
      if (q.v && q.v === v) return res(200, {unchanged: true, v});
      return res(200, {mes, meses, v, presupuesto: d.presupuesto, movimientos: d.movimientos, venc: d.venc, auto: d.auto, naturaleza: d.naturaleza, ingresos: d.ingresos, reparto: d.reparto, colchon: d.colchon, ahorros: D.AHORROS, saldos: d.saldos, items: D.SEGUIR, especiales: D.ESPECIALES, actualizado: new Date(ahora()).toISOString()});
    }

    /* ---------- categorizar (igual que netlify/functions/categorizar.js) ---------- */
    async function categorizar(b) {
      const mes = String(b.mes || ''); const fila = Number(b.fila); const categoria = String(b.categoria == null ? '' : b.categoria);
      const descripcion = String(b.descripcion || '');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res(400, {error: 'Mes inválido'});
      if (!Number.isInteger(fila) || fila < 2 || fila > 5000) return res(400, {error: 'Fila inválida'});
      if (categoria !== '' && !D.itemsPermitidos().includes(categoria)) return res(400, {error: 'Ítem desconocido'});
      const actual = await valores(CFG.MOV_ID, mes + '!D' + fila + ':E' + fila);
      if (!actual[0] || String(actual[0][0]).trim() !== descripcion.trim()) return res(409, {error: 'La fila cambió en la hoja. Actualiza e inténtalo de nuevo.'});
      await herramienta(CFG.SHEETS, 'update_values', {spreadsheetId: CFG.MOV_ID, range: mes + '!G' + fila, values: [[categoria]]});
      await herramienta(CFG.SHEETS, 'update_values', {spreadsheetId: CFG.MOV_ID, range: mes + '!J' + fila, values: [['']]});
      limpiar(mes);
      return res(200, {ok: true});
    }

    /* ---------- agregar gasto en efectivo (igual que netlify/functions/agregar.js) ---------- */
    async function agregar(b) {
      const fecha = String(b.fecha || ''); const hora = String(b.hora || '');
      const quien = b.titular === 'Paula' ? 'Paula' : b.titular === 'JS' ? 'JS' : null;
      // Sin "=", "+", "-" o "@" al inicio: el conector podría interpretar el texto como fórmula.
      const descripcion = String(b.descripcion || '').replace(/\s+/g, ' ').trim().replace(/^[=+\-@]+\s*/, '');
      const monto = Number(b.monto); const categoria = String(b.categoria == null ? '' : b.categoria);
      const f = fecha.match(/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
      if (!f) return res(400, {error: 'Fecha inválida'});
      if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return res(400, {error: 'Hora inválida'});
      if (!quien) return res(400, {error: 'Elige de quién es el efectivo'});
      if (!descripcion || descripcion.length > 120) return res(400, {error: 'Escribe una descripción de hasta 120 caracteres'});
      if (!Number.isFinite(monto) || monto <= 0 || monto > 1e9 || Math.round(monto) !== monto) return res(400, {error: 'El monto debe ser un número entero positivo'});
      if (categoria !== '' && !D.itemsPermitidos().includes(categoria)) return res(400, {error: 'Ítem desconocido'});
      const mes = f[1] + '-' + f[2];
      const meses = await listarMeses(); mesesCache = {t: ahora(), v: meses};
      if (!meses.includes(mes)) return res(409, {error: 'No existe la pestaña ' + mes + ' en la hoja de movimientos'});
      const serial = Math.round((Date.UTC(+f[1], +f[2] - 1, +f[3]) - Date.UTC(1899, 11, 30)) / 86400000);
      const fila = [serial, 'Efectivo', 'Efectivo ' + quien, descripcion, monto, 'Gasto en efectivo', categoria, hora, '', categoria ? '' : 'Sí', quien === 'Paula' ? 'Paula' : 'Juanse'];
      await herramienta(CFG.SHEETS, 'append_values', {spreadsheetId: CFG.MOV_ID, range: mes + '!A:K', values: [fila]});
      limpiar(mes);
      return res(200, {ok: true});
    }

    /* ---------- Actualizar ahora: lanza la tarea que pasa los correos a la hoja ---------- */
    let ultimaSync = 0;
    try { ultimaSync = Number(dep.almacen && dep.almacen.getItem('famparis_sync')) || 0; } catch (e) { ultimaSync = 0; }
    async function sincronizar() {
      const seguirMs = [30000, 60000, 90000, 120000, 180000, 240000];
      const pasaron = ahora() - ultimaSync;
      if (pasaron < CFG.ESPERA_SYNC_MS) {
        return {ok: true, seguirMs, mensaje: 'Ya pedí traer los correos hace ' + Math.max(1, Math.round(pasaron / 1000)) + ' s. Sigo revisando la hoja; los movimientos nuevos aparecen solos.'};
      }
      try {
        await herramienta(CFG.CCR, 'fire_trigger', {trigger_id: CFG.TRIGGER_ID});
      } catch (e) {
        return {ok: false, mensaje: 'No pude pedir que se traigan los correos (' + e.message + '). Recargué la hoja.'};
      }
      ultimaSync = ahora();
      try { if (dep.almacen) dep.almacen.setItem('famparis_sync', String(ultimaSync)); } catch (e) { /* sin almacenamiento */ }
      return {ok: true, seguirMs, mensaje: 'Pedí traer los correos del banco. Tarda entre 1 y 3 minutos; los movimientos nuevos aparecen solos.'};
    }

    const RUTAS = {data, categorizar, agregar};
    return {
      sondeoMs: 30000, // menos lecturas: el conector usa el mismo cupo de Google que la tarea de cada hora
      sincronizar,
      async llamar(ruta, opts) {
        const o = opts || {};
        if (ruta === 'login') return res(200, {ok: true});
        const fn = RUTAS[ruta]; if (!fn) return res(404, {error: 'ruta'});
        try { return await fn(o.body !== undefined ? o.body : (o.query || {})); } catch (e) {
          return res(e && e.status ? e.status : 502, {error: (e && e.message) || 'Error'});
        }
      },
      _cfg: CFG
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {crearAPI};
  else {
    let almacen = null; try { almacen = root.localStorage; } catch (e) { almacen = null; }
    root.FAMPARIS_API = crearAPI({Datos: root.Datos, almacen, mcp: () => (root.claude && root.claude.use ? root.claude.use('mcp') : null)});
  }
})(typeof window !== 'undefined' ? window : this);
