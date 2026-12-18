'use strict';
const L = require('./_lib');

// Arranca la tarea "Movimientos al Sheet (botón)" de Claude para traer ya los movimientos de los correos.
exports.handler = async (event) => {
  if (!L.autenticado(event)) return L.json(401, {error: 'auth'});
  if (event.httpMethod !== 'POST') return L.json(405, {error: 'metodo'});
  const url = String(process.env.ROUTINE_FIRE_URL || '').trim();
  const token = String(process.env.ROUTINE_FIRE_TOKEN || '').trim();
  if (!url || !token) return L.json(500, {error: 'Faltan las variables ROUTINE_FIRE_URL o ROUTINE_FIRE_TOKEN en Netlify'});
  if (!/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[A-Za-z0-9]+\/fire$/.test(url)) {
    return L.json(500, {error: 'ROUTINE_FIRE_URL no tiene el formato esperado'});
  }
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: {'authorization': 'Bearer ' + token, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
      body: JSON.stringify({text: 'Actualización pedida desde el botón de la app Famparis.'})
    });
    if (r.ok) return L.json(200, {ok: true});
    const espera = r.headers.get('retry-after');
    const motivo = r.status === 401 ? 'El token no es válido. Revisa ROUTINE_FIRE_TOKEN en Netlify.'
      : r.status === 429 ? 'Se alcanzó el límite de actualizaciones por hora.' + (espera ? ' Intenta en unos ' + Math.ceil(Number(espera) / 60) + ' min.' : '')
      : r.status === 404 ? 'No encontré la tarea. Revisa ROUTINE_FIRE_URL en Netlify.'
      : r.status === 400 ? 'La tarea está pausada o la petición no es válida.'
      : 'Claude respondió con error ' + r.status + '.';
    console.error('actualizar', r.status);
    return L.json(502, {error: motivo});
  } catch (e) {
    console.error('actualizar', e && e.message);
    return L.json(502, {error: 'No pude conectar con Claude.'});
  }
};
