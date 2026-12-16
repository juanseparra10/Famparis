'use strict';
const L = require('./_lib');
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return L.json(405, {error: 'metodo'});
  if (!process.env.APP_PASSWORD || !process.env.SESSION_SECRET) return L.json(500, {error: 'Falta configurar APP_PASSWORD y SESSION_SECRET en Netlify'});
  let clave = '';
  try { clave = String(JSON.parse(event.body || '{}').password || ''); } catch (e) {}
  if (!L.iguales(clave, process.env.APP_PASSWORD)) {
    await new Promise((r) => setTimeout(r, 800));
    return L.json(401, {error: 'Clave incorrecta'});
  }
  return L.json(200, {ok: true}, {'set-cookie': L.crearCookie()});
};
