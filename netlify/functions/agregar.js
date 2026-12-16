'use strict';
const L = require('./_lib');

exports.handler = async (event) => {
  if (!L.autenticado(event)) return L.json(401, {error: 'auth'});
  if (event.httpMethod !== 'POST') return L.json(405, {error: 'metodo'});
  let b;
  try { b = JSON.parse(event.body || '{}'); } catch (e) { return L.json(400, {error: 'JSON inválido'}); }
  const fecha = String(b.fecha || ''); const hora = String(b.hora || '');
  const quien = b.titular === 'Paula' ? 'Paula' : b.titular === 'JS' ? 'JS' : null;
  const descripcion = String(b.descripcion || '').replace(/\s+/g, ' ').trim();
  const monto = Number(b.monto); const categoria = String(b.categoria == null ? '' : b.categoria);
  const f = fecha.match(/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
  if (!f) return L.json(400, {error: 'Fecha inválida'});
  if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return L.json(400, {error: 'Hora inválida'});
  if (!quien) return L.json(400, {error: 'Elige de quién es el efectivo'});
  if (!descripcion || descripcion.length > 120) return L.json(400, {error: 'Escribe una descripción de hasta 120 caracteres'});
  if (!Number.isFinite(monto) || monto <= 0 || monto > 1e9 || Math.round(monto) !== monto) return L.json(400, {error: 'El monto debe ser un número entero positivo'});
  if (categoria !== '' && !L.itemsPermitidos().includes(categoria)) return L.json(400, {error: 'Ítem desconocido'});
  const mes = f[1] + '-' + f[2];
  try {
    const meses = await L.listarMeses();
    if (!meses.includes(mes)) return L.json(409, {error: 'No existe la pestaña ' + mes + ' en la hoja de movimientos'});
    const serial = Math.round((Date.UTC(+f[1], +f[2] - 1, +f[3]) - Date.UTC(1899, 11, 30)) / 86400000);
    const fila = [serial, 'Efectivo', 'Efectivo ' + quien, descripcion, monto, 'Gasto en efectivo', categoria, hora, '', categoria ? '' : 'Sí', quien === 'Paula' ? 'Paula' : 'Juanse'];
    await L.hojas(L.MOV_ID + '/values/' + encodeURIComponent(mes + '!A:K') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', {method: 'POST', data: {values: [fila]}});
    require('./data').limpiar(mes);
    return L.json(200, {ok: true});
  } catch (e) {
    console.error('agregar', e && e.message);
    return L.json(502, {error: 'No pude escribir en Google Sheets: ' + (e && e.message ? e.message : 'error')});
  }
};
