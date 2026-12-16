'use strict';
const L = require('./_lib');

exports.handler = async (event) => {
  if (!L.autenticado(event)) return L.json(401, {error: 'auth'});
  if (event.httpMethod !== 'POST') return L.json(405, {error: 'metodo'});
  let b;
  try { b = JSON.parse(event.body || '{}'); } catch (e) { return L.json(400, {error: 'JSON inválido'}); }
  const mes = String(b.mes || ''); const fila = Number(b.fila); const categoria = String(b.categoria == null ? '' : b.categoria);
  const descripcion = String(b.descripcion || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return L.json(400, {error: 'Mes inválido'});
  if (!Number.isInteger(fila) || fila < 2 || fila > 5000) return L.json(400, {error: 'Fila inválida'});
  if (categoria !== '' && !L.itemsPermitidos().includes(categoria)) return L.json(400, {error: 'Ítem desconocido'});
  try {
    const actual = await L.leerValores(L.MOV_ID, `${mes}!D${fila}:E${fila}`);
    if (!actual[0] || String(actual[0][0]).trim() !== descripcion.trim()) {
      return L.json(409, {error: 'La fila cambió en la hoja. Actualiza e inténtalo de nuevo.'});
    }
    await L.hojas(L.MOV_ID + '/values:batchUpdate', {
      method: 'POST',
      data: {valueInputOption: 'RAW', data: [
        {range: `${mes}!G${fila}`, values: [[categoria]]},
        {range: `${mes}!J${fila}`, values: [['']]}
      ]}
    });
    require('./data')._cache.delete(mes);
    return L.json(200, {ok: true});
  } catch (e) {
    console.error('categorizar', e && e.message);
    return L.json(502, {error: 'No pude escribir en Google Sheets: ' + (e && e.message ? e.message : 'error')});
  }
};
