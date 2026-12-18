'use strict';
// Botón «Actualizar ahora» en Netlify: lanza la tarea de Claude «Movimientos al Sheet (cada hora)»,
// que lee los correos del banco y agrega los movimientos nuevos a la hoja.
// Usa el disparador por API de la tarea (claude.ai/code/routines → la tarea → Add another trigger → API).
// Variables en Netlify: ROUTINE_FIRE_URL (la URL que muestra Claude) y ROUTINE_FIRE_TOKEN (el token sk-ant-oat01-…).
const L = require('./_lib');

const ESPERA_MS = 2 * 60 * 1000; // no lanzar la tarea más de una vez cada 2 minutos
const SEGUIR_MS = [30000, 60000, 90000, 120000, 180000, 240000];
let ultima = 0;

exports.handler = async (event) => {
  if (!L.autenticado(event)) return L.json(401, {error: 'auth'});
  if (event.httpMethod !== 'POST') return L.json(405, {error: 'metodo'});
  const url = process.env.ROUTINE_FIRE_URL || ''; const token = process.env.ROUTINE_FIRE_TOKEN || '';
  if (!/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[A-Za-z0-9_]+\/fire$/.test(url) || !token) {
    return L.json(200, {ok: false, mensaje: 'Recargué la hoja. Para traer los correos desde aquí falta configurar ROUTINE_FIRE_URL y ROUTINE_FIRE_TOKEN en Netlify.'});
  }
  const pasaron = Date.now() - ultima;
  if (pasaron < ESPERA_MS) {
    return L.json(200, {ok: true, seguirMs: SEGUIR_MS, mensaje: 'Ya pedí traer los correos hace ' + Math.max(1, Math.round(pasaron / 1000)) + ' s. Sigo revisando la hoja; los movimientos nuevos aparecen solos.'});
  }
  try {
    const r = await (exports._fetch || fetch)(url, {
      method: 'POST',
      headers: {'Authorization': 'Bearer ' + token, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
      body: JSON.stringify({text: 'Ejecución pedida con el botón «Actualizar ahora» de la app (famparis.netlify.app). Procesa solo lo nuevo, como siempre.'})
    });
    if (r.status === 429) {
      const espera = Number(r.headers.get('retry-after')) || 0;
      return L.json(200, {ok: false, mensaje: 'Claude pidió esperar' + (espera ? ' ' + Math.ceil(espera / 60) + ' min' : ' un momento') + ' antes de volver a traer los correos. Recargué la hoja.'});
    }
    if (!r.ok) {
      console.error('sincronizar', r.status, (await r.text().catch(() => '')).slice(0, 300));
      const msg = r.status === 401 ? 'el token no es válido (genera uno nuevo en Claude)' : r.status === 400 ? 'la tarea está pausada o la petición no es válida' : 'Claude respondió ' + r.status;
      return L.json(200, {ok: false, mensaje: 'No pude pedir que se traigan los correos: ' + msg + '. Recargué la hoja.'});
    }
    ultima = Date.now();
    return L.json(200, {ok: true, seguirMs: SEGUIR_MS, mensaje: 'Pedí traer los correos del banco. Tarda entre 1 y 3 minutos; los movimientos nuevos aparecen solos.'});
  } catch (e) {
    console.error('sincronizar', e && e.message);
    return L.json(200, {ok: false, mensaje: 'No pude conectarme con Claude para traer los correos. Recargué la hoja.'});
  }
};
exports._reiniciar = () => { ultima = 0; };
