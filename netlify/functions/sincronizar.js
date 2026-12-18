'use strict';
const L = require('./_lib');

// Dispara la tarea programada "Movimientos al Sheet" (rutina de Claude Code) a través de su
// activador de API, para que lea los correos nuevos y agregue los movimientos al Sheet ya mismo.
// La app luego recarga la hoja sola. Variables en Netlify:
//   ROUTINE_FIRE_URL   URL completa que da claude.ai/code/routines al agregar el activador API
//   ROUTINE_FIRE_TOKEN token sk-ant-oat01-... que se genera en esa misma pantalla
const ESPERA_MS = 3 * 60 * 1000; // no disparar dos veces seguidas (cada disparo es una ejecución)
let ultimo = 0;

// La tarea automática corre cada hora en el minuto 15 (hora de Bogotá). Si alguien toca el botón
// justo mientras corre, dos ejecuciones podrían agregar la misma fila dos veces.
function corriendoAutomatica(ahora) {
  const min = new Date(ahora).getUTCMinutes();
  return min >= 14 && min <= 19;
}

exports.handler = async (event) => {
  if (!L.autenticado(event)) return L.json(401, {error: 'auth'});
  if (event.httpMethod !== 'POST') return L.json(405, {error: 'metodo'});
  const url = process.env.ROUTINE_FIRE_URL; const token = process.env.ROUTINE_FIRE_TOKEN;
  if (!url || !token || !/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[\w-]+\/fire$/.test(url)) {
    return L.json(503, {error: 'config', mensaje: 'La sincronización con el correo aún no está configurada en Netlify.'});
  }
  const ahora = Date.now();
  if (corriendoAutomatica(ahora)) {
    return L.json(409, {error: 'automatica', mensaje: 'La sincronización automática está corriendo en este momento; los movimientos nuevos van a aparecer solos en unos minutos.'});
  }
  if (ahora - ultimo < ESPERA_MS) {
    return L.json(429, {error: 'espera', mensaje: 'Ya hay una sincronización en curso. Espera un par de minutos.', segundos: Math.ceil((ESPERA_MS - (ahora - ultimo)) / 1000)});
  }
  ultimo = ahora;
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        'authorization': 'Bearer ' + token,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'experimental-cc-routine-2026-04-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({text: 'Sincronización manual pedida desde la app Famparis (botón «Actualizar ahora»).'})
    });
    if (!r.ok) {
      ultimo = 0;
      const t = await r.text().catch(() => '');
      console.error('sincronizar', r.status, t.slice(0, 300));
      const mensaje = r.status === 401 || r.status === 403 ? 'El token de la sincronización no es válido. Genera uno nuevo en claude.ai/code/routines.'
        : r.status === 429 ? 'Se alcanzó el límite de ejecuciones de la tarea por hoy.'
        : 'No pude iniciar la sincronización (' + r.status + ').';
      return L.json(502, {error: 'fire', mensaje});
    }
    return L.json(200, {ok: true, iniciado: new Date(ahora).toISOString()});
  } catch (e) {
    ultimo = 0;
    console.error('sincronizar', e && e.message);
    return L.json(502, {error: 'fire', mensaje: 'No pude contactar el servicio de sincronización.'});
  }
};
exports._reiniciar = () => { ultimo = 0; };
exports._corriendoAutomatica = corriendoAutomatica;
