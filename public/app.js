(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = {venc: {}, auto: {}, saldos: [], mes: null, meses: [], pres: [], mov: [], items: [], especiales: [], v: null, tab: 'metricas', fMov: 'todos', fCuenta: '', fPres: 'todos', pendiente: false, guardando: 0};
  const nf = new Intl.NumberFormat('es-CO', {maximumFractionDigits: 0});
  const pf = new Intl.NumberFormat('es-CO', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  const money = (v) => (v == null || isNaN(v) ? '—' : (v < 0 ? '−' : '') + '$' + nf.format(Math.abs(v)));
  const pct = (v) => (v == null ? '—' : pf.format(v) + ' %');
  const ESTADO = {0: 'Dentro del presupuesto', 50: 'Pasaste la mitad', 75: 'Atención: pasaste el 75 %', 100: 'Presupuesto superado'};
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const msg = (t) => h('div', 'msg', t);
  const bar = (p, nivel) => {
    const b = h('div', 'bar n' + nivel); const i = document.createElement('i');
    i.style.setProperty('--w', Math.max(0, Math.min(100, p == null ? 0 : p)) + '%');
    b.append(i, h('b', 't50'), h('b', 't75'));
    return b;
  };
  const horaN = (x) => String(x || '').split(':').map((p) => p.padStart(2, '0')).join(':');
  const mesTxt = (m) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm - 1, 1)).toLocaleDateString('es-CO', {month: 'long', year: 'numeric', timeZone: 'UTC'}); };

  /* ---------- Datos ---------- */
  let timer = null; let cargando = false;
  async function cargar(forzar) {
    if (cargando) return; cargando = true;
    try {
      const url = '/api/data?mes=' + encodeURIComponent(S.mes || '') + (forzar || !S.v ? '' : '&v=' + S.v);
      const r = await fetch(url, {credentials: 'same-origin', cache: 'no-store'});
      if (r.status === 401) { mostrarLogin(); return; }
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Error');
      vivo(true);
      if (d.unchanged) return;
      S.mes = d.mes; S.meses = d.meses; S.pres = d.presupuesto; S.mov = d.movimientos; S.saldos = d.saldos || []; S.venc = d.venc || {}; S.auto = d.auto || {}; S.items = d.items; S.especiales = d.especiales; S.v = d.v;
      $('login').hidden = true; $('fam').hidden = false;
      revisarSync();
      if (document.activeElement && document.activeElement.classList.contains('catsel')) { S.pendiente = true; return; }
      render();
    } catch (e) {
      vivo(false, e && e.message);
    } finally { cargando = false; }
  }
  function vivo(ok, txt) {
    $('vivo').className = 'vivo' + (ok ? '' : ' off');
    $('vivoTxt').textContent = ok ? 'en vivo' : (txt && txt.length < 60 ? txt : 'sin conexión');
  }
  function iniciarSondeo() {
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) cargar(false); }, 5000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cargar(false); });

  /* ---------- Actualizar ahora: correo → Sheet → app ---------- */
  // Dispara la tarea que pasa los movimientos del correo al Sheet y recarga la hoja
  // con más frecuencia hasta que lleguen las filas nuevas (o pasen unos minutos).
  const SYNC_MAX = 4 * 60 * 1000;
  let sync = null; // {hasta, mes, ids, timer}
  const firmaMov = (m) => [m.fila, m.fecha, m.monto, m.descripcion].join('|');
  function syncUI(ocupado, txt) {
    const b = $('btnSync'); b.disabled = ocupado; b.classList.toggle('girando', ocupado);
    $('btnSyncTxt').textContent = ocupado ? 'Actualizando…' : 'Actualizar ahora';
    if (txt != null) $('syncEstado').textContent = txt;
  }
  function terminarSync(txt) {
    if (sync) clearInterval(sync.timer);
    sync = null; syncUI(false, txt);
  }
  function revisarSync() {
    if (!sync) return;
    if (S.mes !== sync.mes) { terminarSync('Cambiaste de mes; los movimientos nuevos aparecerán solos.'); return; }
    const nuevos = S.mov.filter((m) => !sync.ids.has(firmaMov(m))).length;
    if (nuevos) terminarSync(nuevos === 1 ? 'Llegó 1 movimiento nuevo.' : 'Llegaron ' + nuevos + ' movimientos nuevos.');
    else if (Date.now() > sync.hasta) terminarSync('Listo. No hay movimientos nuevos en el correo por ahora.');
  }
  async function actualizarAhora() {
    if (sync || $('btnSync').disabled) return;
    syncUI(true, 'Buscando movimientos nuevos en el correo…');
    let d = {}; let r = null;
    try {
      r = await fetch('/api/sincronizar', {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: '{}'});
      d = await r.json().catch(() => ({}));
    } catch (e) { r = null; }
    if (r && r.status === 401) { syncUI(false, ''); mostrarLogin(); return; }
    S.v = null; await cargar(true); // recargar la hoja en todo caso
    if (!r) { syncUI(false, 'Sin conexión. Inténtalo de nuevo.'); return; }
    if (!r.ok) { syncUI(false, (d.mensaje || 'No pude iniciar la sincronización.') + (d.error === 'config' ? ' Recargué la hoja.' : '')); return; }
    sync = {hasta: Date.now() + SYNC_MAX, mes: S.mes, ids: new Set(S.mov.map(firmaMov))};
    syncUI(true, 'Sincronizando con el correo… tarda uno o dos minutos.');
    sync.timer = setInterval(() => { if (sync) { if (Date.now() > sync.hasta) revisarSync(); else cargar(false); } }, 4000);
  }
  $('btnSync').addEventListener('click', actualizarAhora);

  /* ---------- Login ---------- */
  function mostrarLogin() { $('fam').hidden = true; $('login').hidden = false; $('clave').focus(); }
  $('formLogin').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('loginErr').textContent = '';
    try {
      const r = await fetch('/api/login', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({password: $('clave').value}), credentials: 'same-origin'});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { $('loginErr').textContent = d.error || 'No pude entrar'; return; }
      $('clave').value = '';
      S.v = null; cargar(true);
    } catch (e) { $('loginErr').textContent = 'Sin conexión'; }
  });

  /* ---------- Render ---------- */
  function render() {
    const cons = Calc.consumo(S.pres, S.mov);
    const grp = Calc.grupos(cons);
    const sec = Calc.secciones(cons);
    const res = Calc.resumen(cons, S.mov, S.especiales);
    const kind = (m) => {
      if (S.especiales.includes(m.categoria)) return 'esp';
      if (cons.some((c) => c.item === m.categoria)) return 'item';
      return /recibid/i.test(m.tipo) ? 'entrada' : 'pend';
    };

    $('mesTxt').textContent = mesTxt(S.mes);
    const sel = $('filtroMes');
    if (sel.options.length !== S.meses.length || Array.from(sel.options).some((o, i) => o.value !== S.meses[i])) {
      sel.replaceChildren(...S.meses.map((m) => { const o = new Option(mesTxt(m), m); return o; }));
    }
    sel.value = S.mes;
    $('leadGastado').textContent = money(res.gastado);
    $('leadPres').textContent = money(res.presupuesto);
    $('heroPct').textContent = pct(res.pct);
    const bt = $('barTotal'); bt.className = 'bar n' + res.nivel;
    const i = document.createElement('i'); i.style.setProperty('--w', Math.max(0, Math.min(100, res.pct || 0)) + '%');
    bt.replaceChildren(i, h('b', 't50'), h('b', 't75'));
    $('heroEstado').textContent = ESTADO[res.nivel];
    $('t50').textContent = res.alertas_50; $('t75').textContent = res.alertas_75; $('t100').textContent = res.alertas_100;
    $('sDisp').textContent = money(res.disponible);
    $('sIng').textContent = '+' + money(res.ingresos);
    $('sEfe').textContent = money(res.efectivo);
    $('sTar').textContent = money(res.pago_tarjeta);
    $('sSin').textContent = money(res.sin_clasificar_monto);
    $('sSinN').textContent = res.sin_clasificar_n;
    $('sRevN').textContent = res.por_revisar;
    $('ultima').textContent = res.ultima ? new Date(res.ultima + 'T00:00:00Z').toLocaleDateString('es-CO', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}) + (res.ultima_hora ? ' · ' + res.ultima_hora : '') : '—';

    renderSaldos();

    // Alertas
    const al = cons.filter((c) => c.nivel >= 50).sort((a, b) => (b.pct == null ? 1e9 : b.pct) - (a.pct == null ? 1e9 : a.pct));
    $('listaAlertas').replaceChildren(...(al.length ? al.map((c) => {
      const row = h('div', 'row n' + c.nivel);
      row.appendChild(h('span', 'dot'));
      const g = h('div', 'grow'); g.appendChild(h('div', 't1', c.item));
      g.appendChild(h('div', 't2 num', money(c.gastado) + ' de ' + money(c.presupuesto)));
      row.appendChild(g);
      row.appendChild(h('span', 'pill', c.pct == null ? 'Sin presupuesto' : pct(c.pct)));
      return row;
    }) : [msg('Ningún ítem llega al 50 % todavía.')]));

    // Bloques y capítulos
    const fila = (x, nombre, claseExtra) => {
      const row = h('div', 'rowv n' + x.nivel + (claseExtra || ''));
      const top = h('div', 'top'); top.append(h('span', 'name', nombre), h('span', 'p', pct(x.pct)));
      const sub = h('div', 'sub'); sub.append(h('span', null, money(x.gastado) + ' de ' + money(x.presupuesto)), h('span', null, (x.disponible < 0 ? 'Excedido en ' : 'Quedan ') + money(Math.abs(x.disponible))));
      row.append(top, bar(x.pct, x.nivel), sub);
      return row;
    };
    $('listaSecciones').replaceChildren(...sec.map((x) => fila(x, 'Gastos ' + x.seccion)));
    const alG = grp.map((g) => Object.assign({}, g, {nombre: g.grupo + ' · ' + g.seccion}))
      .concat(sec.map((x) => Object.assign({}, x, {nombre: 'Bloque ' + x.seccion})))
      .filter((x) => x.nivel >= 50).sort((a, b) => b.pct - a.pct);
    $('listaAlertasGrupo').replaceChildren(...(alG.length ? alG.map((x) => {
      const row = h('div', 'row n' + x.nivel);
      row.appendChild(h('span', 'dot'));
      const g = h('div', 'grow'); g.appendChild(h('div', 't1', x.nombre));
      g.appendChild(h('div', 't2 num', money(x.gastado) + ' de ' + money(x.presupuesto)));
      row.appendChild(g); row.appendChild(h('span', 'pill', pct(x.pct)));
      return row;
    }) : [msg('Ningún capítulo ni bloque llega al 50 % todavía.')]));
    const outG = []; let sg = null; let boxG = null;
    for (const g of grp) {
      if (g.seccion !== sg) { sg = g.seccion; outG.push(h('div', 'gh', sg)); boxG = h('div', 'list'); outG.push(boxG); }
      boxG.appendChild(fila(g, g.grupo));
    }
    $('listaGrupos').replaceChildren(...outG);

    renderMov(cons, kind);
    renderPres(cons, grp);
    renderPagos(cons);
  }

  function renderSaldos() {
    const lista = $('listaSaldos'); const c = S.saldos || [];
    if (!c.length) {
      $('sNeto').textContent = '—'; $('sCuentas').textContent = '—'; $('sTarjetas').textContent = '—';
      lista.replaceChildren(msg('Aún no hay saldos. Agrégalos en la pestaña «Saldos» de la hoja de movimientos.'));
      $('notaSaldos').textContent = ''; return;
    }
    const suma = (t) => c.filter((x) => x.tipo === t).reduce((a, x) => a + x.actual, 0);
    $('sCuentas').textContent = money(suma('Cuenta') + suma('Efectivo')); $('sTarjetas').textContent = money(suma('Tarjeta'));
    $('sNeto').textContent = money(suma('Cuenta') + suma('Efectivo') + suma('Tarjeta'));
    const fmtF = (f, hh) => new Date(f + 'T00:00:00Z').toLocaleDateString('es-CO', {day: 'numeric', month: 'short', timeZone: 'UTC'}) + (hh ? ' ' + hh : '');
    lista.replaceChildren(...c.map((x) => {
      const row = h('div', 'row'); const g = h('div', 'grow');
      g.appendChild(h('div', 't1', x.cuenta));
      g.appendChild(h('div', 't2', 'Saldo del ' + fmtF(x.fecha, x.hora) + ': ' + money(x.base) + (x.movimientos ? ' · ' + x.movimientos + ' mov. después' : '')));
      row.appendChild(g);
      row.appendChild(h('div', 'amt num' + (x.actual < 0 ? ' neg' : ''), money(x.actual)));
      return row;
    }));
    $('notaSaldos').textContent = 'Estimado: saldo que registraste más los movimientos que llegaron después. Si no ves un gasto, el saldo no lo descuenta. Para corregirlo, actualiza la pestaña «Saldos» de la hoja.';
  }

  function renderMov(cons, kind) {
    const gmap = new Map();
    cons.forEach((c) => { if (!gmap.has(c.grupo)) gmap.set(c.grupo, []); gmap.get(c.grupo).push(c.item); });
    const medio = (m) => [m.banco, m.titular].filter(Boolean).join(' ');
    const medios = Array.from(new Set(S.mov.map(medio))).sort();
    if (S.fCuenta && !medios.includes(S.fCuenta)) S.fCuenta = '';
    const fc = $('filtroCuenta');
    if (fc.options.length !== medios.length + 1 || Array.from(fc.options).slice(1).some((o, i) => o.value !== medios[i])) {
      fc.replaceChildren(new Option('Todas las cuentas y tarjetas', ''), ...medios.map((x) => new Option(x, x)));
    }
    fc.value = S.fCuenta;
    let list = S.mov.map((m) => ({m, k: kind(m)}));
    if (S.fCuenta) list = list.filter((x) => medio(x.m) === S.fCuenta);
    if (S.fMov === 'pend') list = list.filter((x) => x.k === 'pend');
    if (S.fMov === 'rev') list = list.filter((x) => x.m.revisar === 'Sí');
    list.sort((a, b) => (a.m.fecha < b.m.fecha ? 1 : a.m.fecha > b.m.fecha ? -1 : horaN(b.m.hora) < horaN(a.m.hora) ? -1 : 1));
    const cont = $('listaMov');
    if (!list.length) { cont.replaceChildren(msg(S.fMov === 'todos' && !S.fCuenta ? 'Todavía no hay movimientos este mes.' : 'Nada por aquí. Todo está clasificado.')); return; }
    const out = []; let box = null; let last = null;
    for (const {m, k} of list) {
      if (m.fecha !== last) {
        last = m.fecha;
        out.push(h('div', 'dh', new Date(m.fecha + 'T00:00:00Z').toLocaleDateString('es-CO', {weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC'})));
        box = h('div', 'list'); out.push(box);
      }
      const row = h('div', 'row'); const g = h('div', 'grow');
      g.appendChild(h('div', 't1', m.descripcion));
      g.appendChild(catSelect(m, k, gmap));
      const t2 = h('div', 't2');
      if (m.revisar === 'Sí') {
        if (m.categoria) {
          const ok = h('button', 'chip rev ok', 'Revisar · ✓ está bien');
          ok.type = 'button'; ok.title = 'Marcar como revisado';
          ok.addEventListener('click', () => confirmar(m, ok));
          t2.appendChild(ok);
        } else t2.appendChild(h('span', 'chip rev', 'Revisar'));
      }
      t2.appendChild(document.createTextNode([m.hora, [m.banco, m.titular].filter(Boolean).join(' ')].filter(Boolean).join(' · ')));
      g.appendChild(t2); row.appendChild(g);
      const entra = m.categoria === 'Ingreso' || m.categoria === 'Interno' || k === 'entrada';
      const mute = m.categoria === 'Pago tarjeta' || m.categoria === 'Interno';
      row.appendChild(h('div', 'amt num' + (entra ? ' in' : mute ? ' mute' : ''), (entra ? '+' : '') + money(m.monto)));
      box.appendChild(row);
    }
    cont.replaceChildren(...out);
  }

  function catSelect(m, k, gmap) {
    const sel = h('select', 'dash-select catsel' + (k === 'pend' ? ' pend' : ''));
    sel.setAttribute('aria-label', 'Ítem del presupuesto para ' + m.descripcion);
    const conocidos = new Set(S.especiales);
    sel.appendChild(new Option('Por clasificar', ''));
    for (const [g, its] of gmap) {
      const og = document.createElement('optgroup'); og.label = g;
      its.forEach((it) => { og.appendChild(new Option(it, it)); conocidos.add(it); });
      sel.appendChild(og);
    }
    const og2 = document.createElement('optgroup'); og2.label = 'Sin ítem';
    S.especiales.forEach((e) => og2.appendChild(new Option(e, e)));
    sel.appendChild(og2);
    if (m.categoria && !conocidos.has(m.categoria)) sel.appendChild(new Option(m.categoria, m.categoria));
    sel.value = m.categoria || '';
    sel.addEventListener('change', () => guardar(m, sel));
    sel.addEventListener('blur', () => { if (S.pendiente) { S.pendiente = false; setTimeout(render, 0); } });
    return sel;
  }

  async function guardar(m, sel) {
    const previo = m.categoria || ''; const nuevo = sel.value;
    sel.disabled = true; S.guardando++;
    $('estadoGuardar').textContent = 'Guardando…';
    try {
      const r = await fetch('/api/categorizar', {method: 'POST', headers: {'content-type': 'application/json'}, credentials: 'same-origin', body: JSON.stringify({mes: S.mes, fila: m.fila, descripcion: m.descripcion, categoria: nuevo})});
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { mostrarLogin(); return; }
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
      m.categoria = nuevo; m.revisar = '';
      $('estadoGuardar').textContent = 'Guardado en la hoja.';
      S.pendiente = false; render();
      cargar(true);
    } catch (e) {
      sel.value = previo; sel.disabled = false;
      $('estadoGuardar').textContent = e.message || 'No se pudo guardar el cambio.';
    } finally { S.guardando--; }
  }

  /* ---------- Gasto manual en efectivo ---------- */
  const hoyLocal = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return {f: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()), h: p(d.getHours()) + ':' + p(d.getMinutes())}; };
  function abrirManual() {
    const it = $('mItem'); it.replaceChildren(new Option('Elige el ítem del presupuesto', ''));
    (S.items || []).forEach(([g, its]) => { const og = document.createElement('optgroup'); og.label = g; its.forEach((x) => og.appendChild(new Option(x, x))); it.appendChild(og); });
    const og2 = document.createElement('optgroup'); og2.label = 'Sin ítem'; (S.especiales || []).filter((e) => e !== 'Efectivo').forEach((e) => og2.appendChild(new Option(e, e))); it.appendChild(og2);
    const t = hoyLocal(); $('mFecha').value = t.f; $('mHora').value = t.h; $('mDesc').value = ''; $('mMonto').value = '';
    $('formManual').hidden = false; $('btnManual').hidden = true; $('mMonto').focus();
  }
  function cerrarManual() { $('formManual').hidden = true; $('btnManual').hidden = false; }
  $('btnManual').addEventListener('click', abrirManual);
  $('mCancel').addEventListener('click', cerrarManual);
  $('formManual').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = $('mGuardar'); btn.disabled = true; $('estadoGuardar').textContent = 'Guardando…';
    try {
      const r = await fetch('/api/agregar', {method: 'POST', headers: {'content-type': 'application/json'}, credentials: 'same-origin', body: JSON.stringify({titular: $('mQuien').value, monto: Number($('mMonto').value), descripcion: $('mDesc').value, categoria: $('mItem').value, fecha: $('mFecha').value, hora: $('mHora').value})});
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { mostrarLogin(); return; }
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
      $('estadoGuardar').textContent = 'Gasto guardado en la hoja.';
      cerrarManual(); S.v = null; cargar(true);
    } catch (e) { $('estadoGuardar').textContent = e.message || 'No se pudo guardar el gasto.'; }
    finally { btn.disabled = false; }
  });

  async function confirmar(m, btn) {
    btn.disabled = true; $('estadoGuardar').textContent = 'Guardando…';
    try {
      const r = await fetch('/api/categorizar', {method: 'POST', headers: {'content-type': 'application/json'}, credentials: 'same-origin', body: JSON.stringify({mes: S.mes, fila: m.fila, descripcion: m.descripcion, categoria: m.categoria})});
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { mostrarLogin(); return; }
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
      m.revisar = ''; $('estadoGuardar').textContent = 'Marcado como revisado.';
      S.pendiente = false; render(); cargar(true);
    } catch (e) {
      btn.disabled = false; $('estadoGuardar').textContent = e.message || 'No se pudo guardar el cambio.';
    }
  }

  function renderPagos(cons) {
    const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10); // hora de Colombia
    const P = Calc.pagos(cons, S.mov, S.venc, hoy, S.mes, S.auto);
    $('pgTotal').textContent = money(P.pendiente);
    const pbar = (pagado, asignado, estado) => {
      const b = h('div', 'pbar ' + (estado || '')); const i = document.createElement('i');
      i.style.setProperty('--w', (asignado > 0 ? Math.max(0, Math.min(100, pagado / asignado * 100)) : 0) + '%'); b.appendChild(i); return b;
    };
    const peor = (its) => its.some((i) => i.estado === 'vencido') ? 'vencido' : its.some((i) => i.estado === 'pronto') ? 'pronto' : (its.every((i) => i.estado === 'pagado') ? 'pagado' : '');
    const pagadoTot = P.pagadores.reduce((a, x) => a + x.pagado, 0);
    const nb = $('pgBarra'); nb.className = 'pbar ' + peor([].concat(...P.pagadores.map((x) => x.items))); nb.replaceChildren(pbar(pagadoTot, P.asignado, '').firstChild);
    const todos = [].concat(...P.pagadores.map((x) => x.items.map((i) => Object.assign({}, i, {quien: x.nombre}))));
    const atras = todos.filter((i) => i.estado === 'vencido').length; const pronto = todos.filter((i) => i.estado === 'pronto').length;
    $('pgEstado').textContent = atras ? atras + ' pago(s) vencido(s)' : pronto ? pronto + ' por vencer en 3 días o menos' : 'Sin pagos urgentes';
    const txtDia = (i) => i.dia ? (i.estado === 'vencido' ? 'Venció el día ' + i.dia : 'Vence el día ' + i.dia + (i.estado === 'pronto' ? (i.dias === 0 ? ' (hoy)' : ' (en ' + i.dias + ' d)') : '')) : 'Sin fecha de pago';
    const al = todos.filter((i) => i.estado === 'vencido' || i.estado === 'pronto').sort((a, b) => a.dias - b.dias);
    $('pgAlertas').replaceChildren(...(al.length ? al.map((i) => {
      const row = h('div', 'row n' + (i.estado === 'vencido' ? 100 : 75)); row.appendChild(h('span', 'dot'));
      const g = h('div', 'grow'); g.appendChild(h('div', 't1', i.item + ' · ' + i.quien)); g.appendChild(h('div', 't2', txtDia(i)));
      row.append(g, h('span', 'pill', money(i.pendiente))); return row;
    }) : [msg(todos.some((i) => i.dia) ? 'Ningún pago vencido ni por vencer.' : 'Aún no hay fechas de pago. Escríbelas en la pestaña «Vencimientos» de la hoja.')]));
    $('pgListas').replaceChildren(...[].concat(...P.pagadores.map((x) => {
      const pend = x.items.filter((i) => i.pendiente > 0).sort((a, b) => b.pendiente - a.pendiente);
      const box = h('div', 'list');
      box.append(...(pend.length ? pend.map((i) => {
        const row = h('div', 'rowv' + (i.estado === 'vencido' ? ' n100' : i.estado === 'pronto' ? ' n75' : ''));
        const top = h('div', 'top'); top.append(h('span', 'name', i.item), h('span', 'p', money(i.pendiente)));
        const sub = h('div', 'sub'); sub.append(h('span', null, 'Pagado ' + money(i.pagado) + ' de ' + money(i.asignado)), h('span', null, txtDia(i)));
        row.append(top, pbar(i.pagado, i.asignado, i.estado), sub); return row;
      }) : [msg('Todo pagado.')]));
      return [h('div', 'gh', x.nombre + ' · pendiente ' + money(x.pendiente) + ' de ' + money(x.asignado)), pbar(x.pagado, x.asignado, peor(x.items)), box];
    })));
  }

  function renderPres(cons, grp) {
    const all = cons.filter((c) => S.fPres === 'todos' || c.nivel >= 50);
    const cont = $('listaPres');
    if (!all.length) { cont.replaceChildren(msg('Ningún ítem llega al 50 % todavía.')); return; }
    const gmap = {}; grp.forEach((g) => { gmap[g.grupo] = g; });
    const out = []; let box = null; let g = null; let sec = null;
    for (const c of all) {
      if (c.seccion !== sec) { sec = c.seccion; g = null; out.push(h('div', 'gh', 'Gastos ' + sec)); }
      if (c.grupo !== g) {
        g = c.grupo; const G = gmap[g];
        out.push(h('div', 'gh2', g + ' · ' + money(G.gastado) + ' de ' + money(G.presupuesto) + ' · ' + pct(G.pct)));
        box = h('div', 'list'); out.push(box);
      }
      const row = h('div', 'rowv n' + c.nivel);
      const top = h('div', 'top'); top.append(h('span', 'name', c.item), h('span', 'p', c.pct == null ? 'Sin presupuesto' : pct(c.pct)));
      const sub = h('div', 'sub');
      sub.append(h('span', null, money(c.gastado) + ' de ' + money(c.presupuesto)), h('span', null, (c.disponible < 0 ? 'Excedido en ' : 'Quedan ') + money(Math.abs(c.disponible))));
      row.append(top, bar(c.pct, c.nivel), sub);
      box.appendChild(row);
    }
    cont.replaceChildren(...out);
  }

  /* ---------- Controles ---------- */
  const TABS = ['metricas', 'movimientos', 'pagos', 'presupuestos'];
  const botones = Array.from(document.querySelectorAll('.tabbar button'));
  function mostrar(id) {
    S.tab = id;
    TABS.forEach((t) => { $(t).hidden = t !== id; });
    botones.forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === id ? 'true' : 'false'));
    try { history.replaceState(null, '', '#' + id); } catch (e) {}
  }
  botones.forEach((b) => b.addEventListener('click', () => { mostrar(b.dataset.tab); window.scrollTo(0, 0); }));
  const seg = (id, prop) => {
    const bs = Array.from($(id).querySelectorAll('button'));
    bs.forEach((b) => b.addEventListener('click', () => {
      S[prop] = b.dataset.f;
      bs.forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      if (S.v) render();
    }));
  };
  $('filtroCuenta').addEventListener('change', (e) => { S.fCuenta = e.target.value; render(); });
  seg('segMov', 'fMov'); seg('segPres', 'fPres');
  $('filtroMes').addEventListener('change', () => { S.mes = $('filtroMes').value; S.v = null; cargar(true); });
  window.addEventListener('beforeprint', () => TABS.forEach((t) => { $(t).hidden = false; }));
  window.addEventListener('afterprint', () => mostrar(S.tab));

  const ini = (location.hash || '').slice(1);
  if (TABS.includes(ini)) mostrar(ini);
  cargar(true); iniciarSondeo();
})();
