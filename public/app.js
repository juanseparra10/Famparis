(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = {asePlata: null, reparto: null, colchon: 0, venc: {}, auto: {}, naturaleza: {}, ingresos: 0, ahorros: [], fAse: 'Familia', aseItem: null, aseSec: null, saldos: [], mes: null, meses: [], pres: [], mov: [], items: [], especiales: [], v: null, tab: 'metricas', fMov: 'todos', fCuenta: '', fPres: 'todos', pendiente: false, guardando: 0};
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
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const mesTxt = (m) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm - 1, 1)).toLocaleDateString('es-CO', {month: 'long', year: 'numeric', timeZone: 'UTC'}); };

  /* ---------- Acceso a datos ----------
     En Netlify usa /api/*. La versión en Claude define window.FAMPARIS_API con la misma forma
     (llamar devuelve {status, ok, data}) y, además, sincronizar() para traer los correos al momento. */
  const API = window.FAMPARIS_API || {
    // Netlify gratis cobra créditos por cada llamada a las funciones: se pregunta cada minuto,
    // al volver a la pestaña y con «Actualizar ahora». La versión en Claude no gasta créditos de Netlify.
    sondeoMs: 60000,
    async llamar(ruta, opts) {
      const o = opts || {};
      const qs = o.query ? '?' + new URLSearchParams(o.query).toString() : '';
      const r = await fetch('/api/' + ruta + qs, o.body === undefined ? {credentials: 'same-origin', cache: 'no-store'} : {method: 'POST', headers: {'content-type': 'application/json'}, credentials: 'same-origin', body: JSON.stringify(o.body)});
      const data = await r.json().catch(() => ({}));
      return {status: r.status, ok: r.ok, data};
    },
    // Lanza la tarea de Claude que lee los correos (función sincronizar de Netlify).
    async sincronizar() {
      const r = await this.llamar('sincronizar', {body: {}});
      if (r.status === 401) { mostrarLogin(); return {ok: false, mensaje: ''}; }
      return r.data && r.data.mensaje ? r.data : {ok: false, mensaje: 'No pude pedir que se traigan los correos. Recargué la hoja.'};
    }
  };

  /* ---------- Datos ---------- */
  let timer = null; let cargando = false; let enCola = null;
  async function cargar(forzar) {
    if (cargando) { if (forzar) enCola = forzar; return; } // no perder una recarga pedida mientras otra está en curso
    cargando = true;
    try {
      const query = {mes: S.mes || ''};
      if (forzar === 'duro') query.forzar = '1'; else if (!forzar && S.v) query.v = S.v;
      const r = await API.llamar('data', {query});
      if (r.status === 401) { mostrarLogin(); return; }
      const d = r.data;
      if (!r.ok) throw new Error(d.error || 'Error');
      vivo(true);
      if (d.unchanged) return;
      S.mes = d.mes; S.meses = d.meses; S.pres = d.presupuesto; S.mov = Calc.automaticos(d.presupuesto, aplicarCambios(d.movimientos, d.mes), d.auto, d.mes); S.saldos = d.saldos || []; S.venc = d.venc || {}; S.auto = d.auto || {}; S.naturaleza = d.naturaleza || {}; S.ingresos = d.ingresos || 0; S.ahorros = d.ahorros || []; S.reparto = d.reparto || null; S.colchon = d.colchon || 0; S.items = d.items; S.especiales = d.especiales; S.v = d.v;
      $('login').hidden = true; $('fam').hidden = false;
      if (document.activeElement && document.activeElement.classList.contains('catsel')) { S.pendiente = true; return; }
      render();
    } catch (e) {
      vivo(false, e && e.message);
    } finally {
      cargando = false;
      if (enCola) { const f = enCola; enCola = null; await cargar(f); }
    }
  }
  /* Cambios hechos desde esta pantalla que la hoja aún no devuelve.
     Netlify guarda la lectura unos segundos y una respuesta en camino puede ser de antes del cambio:
     sin esto, el ítem elegido o el «✓ está bien» se devolvían solos en pantalla. */
  const cambios = new Map(); // 'mes|fila' -> {mes, fila, descripcion, categoria, revisar, t}
  function anotarCambio(m, datos) { cambios.set(S.mes + '|' + m.fila, Object.assign({mes: S.mes, fila: m.fila, descripcion: m.descripcion, t: Date.now()}, datos)); }
  function aplicarCambios(movs, mes) {
    for (const [k, c] of cambios) {
      // Se sostiene 90 s aunque una respuesta ya lo traiga: otra copia del servidor puede seguir con la lectura vieja (caché de 20 s)
      if (Date.now() - c.t > 90000) { cambios.delete(k); continue; }
      if (c.mes !== mes) continue;
      const m = movs.find((x) => x.fila === c.fila && String(x.descripcion).trim() === String(c.descripcion).trim());
      if (!m) continue;
      if ('categoria' in c) m.categoria = c.categoria;
      if ('revisar' in c) m.revisar = c.revisar;
    }
    return movs;
  }
  /* La app no usa iframes: si aparece uno, es el aviso que pone Netlify. */
  function revisarAviso() { document.body.classList.toggle('con-aviso', !!document.querySelector('iframe')); }
  revisarAviso();
  try { new MutationObserver(revisarAviso).observe(document.body, {childList: true, subtree: true}); } catch (e) { /* navegador viejo: sin ajuste */ }
  function vivo(ok, txt) {
    $('vivo').className = 'vivo' + (ok ? '' : ' off');
    $('vivoTxt').textContent = ok ? 'en vivo' : (txt && txt.length < 60 ? txt : 'sin conexión');
  }
  function iniciarSondeo() {
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) cargar(false); }, API.sondeoMs || 10000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cargar(false); });

  /* ---------- Login ---------- */
  function mostrarLogin() {
    const ya = !$('login').hidden;
    $('fam').hidden = true; $('login').hidden = false;
    if (!ya) $('clave').focus();
  }
  $('formLogin').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('loginErr').textContent = '';
    try {
      const r = await API.llamar('login', {body: {password: $('clave').value}});
      const d = r.data;
      if (!r.ok) { $('loginErr').textContent = d.error || 'No pude entrar'; return; }
      $('clave').value = '';
      S.v = null; cargar(true);
    } catch (e) { $('loginErr').textContent = 'Sin conexión'; }
  });

  /* ---------- Render ---------- */
  function render() {
    const cons = Calc.consumo(S.pres, S.mov);
    S.dobles = Calc.dobles(cons, S.mov, S.naturaleza); S.esDoble = new Set([].concat(...S.dobles.map((d) => d.movimientos)));
    const grp = Calc.grupos(cons);
    const sec = Calc.secciones(cons);
    const res = Calc.resumen(cons, S.mov, S.especiales);
    const kind = (m) => {
      if (S.especiales.includes(m.categoria)) return 'esp';
      if (cons.some((c) => c.item === m.categoria)) return 'item';
      return /recibid/i.test(m.tipo) ? 'entrada' : 'pend';
    };

    $('mesTxt').textContent = cap(mesTxt(S.mes));
    const sel = $('filtroMes');
    if (sel.options.length !== S.meses.length || Array.from(sel.options).some((o, i) => o.value !== S.meses[i])) {
      sel.replaceChildren(...S.meses.map((m) => { const o = new Option(cap(mesTxt(m)), m); return o; }));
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
    const Q = Calc.queda(cons, S.naturaleza, S.ahorros);
    $('sComp').textContent = money(Q.comprometido); $('sVar').textContent = money(Q.variables); $('sPasado').textContent = money(-Q.pasado);
    $('heroNota').textContent = Q.pasado > Q.variables
      ? 'Ojo: de lo que queda, ' + money(Q.comprometido) + ' es para pagos fijos y ahorros que faltan. En variables quedan ' + money(Q.variables) + ', pero los ítems que se pasaron suman ' + money(Q.pasado) + '. Por eso el Asesor dice que no hay para gastar.'
      : 'De lo que queda, ' + money(Q.comprometido) + ' es para pagos fijos y ahorros que faltan; en variables quedan ' + money(Q.variables) + '.';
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
    renderAsesor(cons);
  }

  /* ---------- Asesor ---------- */
  function renderAsesor(cons) {
    const A = Calc.asesor(cons, S.mov, {naturaleza: S.naturaleza, ingresos: S.ingresos, ahorros: S.ahorros});
    const secs = A.secciones.map((x) => x.seccion);
    if (!secs.includes(S.fAse)) S.fAse = secs[0];
    const seg = $('segAse');
    if (seg.children.length !== secs.length) {
      seg.replaceChildren(...secs.map((x) => { const b = h('button', null, x === 'Familia' ? 'Familia' : 'Personal ' + x); b.type = 'button'; b.dataset.f = x; b.addEventListener('click', () => { S.fAse = x; S.aseItem = null; render(); }); return b; }));
    }
    Array.from(seg.children).forEach((b) => b.setAttribute('aria-pressed', b.dataset.f === S.fAse ? 'true' : 'false'));
    const X = A.secciones.find((x) => x.seccion === S.fAse);
    S.aseSec = X;
    const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    const P = Calc.pagos(cons, S.mov, S.venc, hoy, S.mes, S.auto);

    // Plata real disponible para variables (solo tiene sentido para el mes en curso)
    const C = Calc.caja(cons, S.saldos, P, {naturaleza: S.naturaleza, ahorros: S.ahorros, reparto: S.reparto, colchon: S.colchon, auto: S.auto});
    const mesActual = S.mes === hoy.slice(0, 7);
    const persona = X.personal ? C.personas.find((x) => x.persona === X.seccion) : null;
    const plata = !C.hayDatos || !mesActual ? null : X.personal ? Math.max(0, persona ? persona.libre : 0) : C.familia;
    const sobre = X.falta > 0 ? 0 : X.libreTotal;
    const disponible = plata == null ? sobre : Math.min(sobre, plata);
    S.asePlata = plata;
    $('asePlataLabel').textContent = X.personal ? 'Puedes gastar hoy en tus variables' : 'Pueden gastar hoy en variables de la familia';
    $('asePlataBig').textContent = money(disponible);
    $('asePlataLinea').textContent = !mesActual ? 'Mes cerrado: solo se muestra lo que quedó del presupuesto.'
      : !C.hayDatos ? 'Sin saldos en la pestaña «Saldos» de la hoja: por ahora solo se usa el presupuesto.'
      : X.falta > 0 ? 'Lo que se pasó este mes ya se comió el presupuesto de variables.'
      : plata <= 0 && sobre <= 0 ? 'Este mes no queda presupuesto para variables.'
      : sobre <= 0 ? 'Hay ' + money(plata) + ' libres en cuentas, pero el presupuesto de variables ya se usó para cubrir lo que se pasó' + (X.huecos.length ? ' (' + X.huecos.slice(0, 2).map((x) => x.item).join(', ') + ')' : '') + '. Si los gastan, sale de compromisos o ahorros.'
      : plata < sobre ? 'El presupuesto no alcanza: en el papel a los variables les quedan ' + money(sobre) + ', pero la plata libre real es ' + money(plata) + '. La diferencia (' + money(sobre - plata) + ') son deudas de meses anteriores, gastos que no están en el presupuesto o pagos ya hechos que la app no ve. Miren «Cómo se calcula».'
      : 'Hay ' + money(plata) + ' libres en cuentas, pero el presupuesto de variables deja ' + money(sobre) + '. Gastar más se comería compromisos o ahorros.';
    const faltante = !C.hayDatos || !mesActual ? 0 : (X.personal ? [persona] : C.personas).filter(Boolean).reduce((a, q) => a + Math.max(0, -q.libre), 0);
    if (faltante > 0) {
      $('asePlataLinea').textContent = 'El presupuesto no alcanza: con lo que hay en cuentas faltan ' + money(faltante) + ' para cubrir lo comprometido del mes' +
        (sobre > 0 ? ', así que los ' + money(sobre) + ' que en el papel quedan para variables no están en la realidad' : '') +
        '. Puede ser deuda de meses anteriores, gastos por fuera del presupuesto o pagos ya hechos sin clasificar: miren «Cómo se calcula».';
    }
    const det = [];
    if (C.hayDatos && mesActual) {
      (X.personal ? [persona] : C.personas).filter(Boolean).forEach((q) => {
        det.push(h('p', 'who', q.persona === 'JS' ? 'Juanse' : q.persona));
        const ln = (t, v, cls) => { const d = h('div', 'ln' + (cls ? ' ' + cls : '')); d.append(h('span', null, t), h('span', null, money(v))); det.push(d); };
        ln('Cuentas y efectivo hoy', q.cuentas);
        if (q.tarjetasPropias) ln('Tarjetas personales por pagar', -q.tarjetasPropias);
        if (q.parteTc) ln('Su parte de la tarjeta familiar (' + Math.round(q.reparto * 100) + ' %)', -q.parteTc);
        if (q.pendFamilia) ln('Pagos de la casa que le faltan', -q.pendFamilia);
        if (q.pendPersonal) ln('Sus fijos y ahorros que faltan', -q.pendPersonal);
        if (q.colchon) ln('Colchón', -q.colchon);
        ln('Libre para variables', q.libre, 'tot');
      });
      const sinProx = Array.from(new Set([].concat(...C.personas.map((q) => q.sinProximo))));
      if (sinProx.length) det.push(h('p', 'aviso', 'Falta el «Próximo pago» de ' + sinProx.join(' y ') + ' en la pestaña «Saldos»: por ahora se resta todo lo que se debe. Anótenlo para que la cifra sea exacta.'));
      det.push(h('p', 'note', 'Un compromiso cuenta como pagado cuando su movimiento está clasificado con ese ítem, o si en la pestaña «Vencimientos» dice quién lo paga en «Se descuenta solo de» (útil para ahorros que se mueven solos a otra cuenta).'));
      if (!X.personal) det.push(h('p', 'note', 'Es la misma plata de las cuentas de cada uno: lo que gasten en variables de la familia ya no está para sus variables personales.'));
    }
    $('asePlataDet').replaceChildren(...det);

    // ¿Puedo gastar…?
    const sel = $('aseItem');
    const opciones = X.gastables.slice().sort((a, b) => (a.naturaleza === 'Variable' ? 0 : 1) - (b.naturaleza === 'Variable' ? 0 : 1) || a.item.localeCompare(b.item, 'es'));
    if (Array.from(sel.options).map((o) => o.value).join('|') !== opciones.map((x) => x.item).join('|')) {
      sel.replaceChildren(...opciones.map((x) => new Option('en ' + x.item, x.item)));
    }
    if (!S.aseItem || !opciones.some((x) => x.item === S.aseItem)) S.aseItem = (opciones.find((x) => x.item === 'Fines de semana') || opciones.find((x) => x.naturaleza === 'Variable') || opciones[0] || {}).item;
    sel.value = S.aseItem || '';
    responder();

    // Qué hacer hoy
    const accion = (nivel, texto, detalle) => { const r = h('div', 'row n' + nivel); r.appendChild(h('span', 'dot')); const g = h('div', 'grow'); g.appendChild(h('div', null, texto)); if (detalle) g.appendChild(h('div', 't2', detalle)); r.appendChild(g); return r; };
    const acc = [];
    if (!X.personal) {
      // Se ignoran diferencias pequeñas (redondeos, cuotas que cambiaron unos pesos)
      [].concat(...P.pagadores.map((p) => p.items.filter((i) => i.pendiente >= Math.max(20000, i.asignado * 0.05) && (i.estado === 'vencido' || i.estado === 'pronto')).map((i) => Object.assign({quien: p.nombre}, i))))
        .sort((a, b) => a.dias - b.dias)
        .forEach((i) => acc.push(accion(i.estado === 'vencido' ? 100 : 75, (i.estado === 'vencido' ? 'Paguen ' : 'Paguen pronto ') + i.item + ' (' + i.quien + '): ' + money(i.pendiente) + '.',
          (i.estado === 'vencido' ? 'Venció el día ' + i.dia : 'Vence el día ' + i.dia + (i.dias === 0 ? ' (hoy)' : ' (en ' + i.dias + ' d)')) + '. Si ya lo pagaron, clasifiquen el movimiento con ese ítem.')));
    }
    const fechaCorta = (f) => Number(f.slice(8, 10)) + ' de ' + new Date(f + 'T00:00:00Z').toLocaleDateString('es-CO', {month: 'short', timeZone: 'UTC'}).replace('.', '');
    const doblesSec = (S.dobles || []).filter((d) => cons.some((c) => c.item === d.item && c.seccion === X.seccion));
    doblesSec.forEach((d) => acc.push(accion(100, d.item + ' se pagó ' + (d.veces === 2 ? 'dos' : d.veces) + ' veces este mes: ' + money(d.monto) + (d.veces === 2 ? ' cada vez.' : ' cada una.'),
      d.movimientos.map((m) => fechaCorta(m.fecha) + ' · ' + [m.banco, m.titular].filter(Boolean).join(' ')).join(' y ') + '. Lo de más (' + money(d.demas) + ') debería quedar como saldo a favor para la próxima factura. Dejen un solo pago automático.')));
    X.huecos.filter((x) => !doblesSec.some((d) => d.item === x.item)).forEach((x) => acc.push((S.ahorros || []).includes(x.item)
      ? accion(75, 'Ahorraron ' + money(x.exceso) + ' más en ' + x.item + ' de lo previsto.', 'Bien guardado, pero esa plata salió de este mes: por eso cuenta como algo que hay que cubrir con lo que queda en variables.')
      : x.naturaleza === 'Fijo'
      ? accion(75, x.item + ' costó ' + money(x.exceso) + ' más de lo presupuestado.', 'Es un gasto fijo: revisen el plan o suban su presupuesto el próximo mes.')
      : accion(100, 'No gasten más en ' + x.item + ': se pasó ' + money(x.exceso) + '.', money(x.gastado) + ' de ' + money(x.presupuesto) + (x.tipo && x.tipo !== 'Personal' ? ' · ' + x.tipo : ''))));
    X.recortes.forEach((r) => {
      const ahorro = /Ahorro/.test(r.nivel);
      const fijo = /fijo/.test(r.nivel);
      const t = ahorro ? r.item + ': este mes ahorren ' + money(r.despues) + ' en vez de ' + money(r.antes) + '.'
        : fijo ? r.item + ': si aún no lo han pagado, páusenlo este mes.'
        : r.despues > 0 ? r.item + ': máximo ' + money(r.despues) + ' más este mes.' : r.item + ': no gasten más este mes.';
      acc.push(accion(ahorro ? 100 : 75, t, (ahorro || fijo ? 'Libera ' + money(r.quita) : money(r.quita) + ' de lo que le quedaba') + ' para cubrir lo que se pasó (' + r.nivel + ').'));
    });
    if (X.falta > 0) acc.push(accion(100, 'Aun así faltan ' + money(X.falta) + ' para cubrir lo que se pasó.', X.personal ? 'Toca usar ahorro de otro mes o pedir apoyo del presupuesto familiar.' : 'Opciones: Fondo de Emergencia solo si fue un imprevisto real, o que el saldo personal de Paula o JS cubra la diferencia.'));
    const sin = S.mov.filter((m) => !m.categoria && !/recibid/i.test(m.tipo || ''));
    if (sin.length) acc.push(accion(50, 'Clasifiquen ' + sin.length + ' movimientos sin ítem (' + money(sin.reduce((a, m) => a + m.monto, 0)) + ').', 'Mientras no estén clasificados, este consejo puede quedarse corto.'));
    $('aseAcciones').replaceChildren(...(acc.length ? acc : [msg('Todo en orden: hoy no hay nada que hacer.')]));

    // Lo que queda para gastar
    const libres = X.gastables.filter((x) => x.naturaleza === 'Variable').sort((a, b) => b.queda - a.queda);
    $('aseLibre').replaceChildren(...(libres.length ? libres.map((x) => {
      const row = h('div', 'rowv' + (x.queda <= 0 ? ' n100' : '')); const top = h('div', 'top');
      top.append(h('span', 'name', x.item), h('span', 'p num', money(x.queda)));
      const sub = h('div', 'sub'); sub.append(h('span', null, [x.tipo !== 'Personal' ? x.tipo : '', 'gastado ' + money(x.gastado) + ' de ' + money(x.presupuesto)].filter(Boolean).join(' · ')), h('span', null, x.queda > 0 ? '' : 'Nada más este mes'));
      row.append(top, sub); return row;
    }) : [msg('Este bloque no tiene gastos variables.')]));
    $('aseProt').textContent = money(X.protegido) + ' de ' + X.protegidos + ' compromisos (Must y fijos) quedan apartados y no se usan para otra cosa.';

    // Salud
    const consejos = A.salud.consejos.slice();
    if (!S.colchon && !X.personal) {
      const gastosFam = cons.filter((c) => c.seccion === 'Familia' && !(S.ahorros || []).includes(c.item)).reduce((a, c) => a + c.presupuesto, 0);
      const meta = Math.round(gastosFam * 0.1 / 100000) * 100000;
      const vac = cons.find((c) => c.item === 'Vacaciones');
      if (meta > 0) consejos.unshift({tipo: 'ojo', texto: 'No tienen colchón. Meta sugerida: ' + money(meta) + ' (≈10 % de los gastos de la familia del mes), aparte del Fondo de Emergencia. ' +
        (vac && vac.presupuesto ? 'Para armarlo sin apretar más: pasen el ahorro de Vacaciones (' + money(vac.presupuesto) + ') al colchón durante ' + Math.ceil(meta / vac.presupuesto) + ' meses. ' : '') +
        'Cuando lo tengan, agreguen una fila «Colchón» con ese valor en la hoja de presupuesto y el Asesor lo dejará apartado.'});
    }
    $('aseSalud').replaceChildren(...consejos.map((c) => { const r = h('div', 'row n' + (c.tipo === 'bien' ? 0 : c.tipo === 'ojo' ? 75 : 50)); r.appendChild(h('span', 'dot')); r.appendChild(h('div', 'grow', c.texto)); return r; }));
    const sup = A.supuestos;
    $('aseNota').textContent = 'Lo que se pasó se cubre en este orden: Want variable → Need variable → Want fijo → ahorro Want → ahorro Need. Lo Must nunca se toca.' +
      (sup.length ? ' Falta «Fijo» o «Variable» en la columna D de la hoja de presupuesto para ' + sup.length + ' ítems (' + sup.slice(0, 4).map((x) => x.item).join(', ') + (sup.length > 4 ? '…' : '') + '); mientras tanto se usa una propuesta.' : '');
  }

  function responder() {
    const X = S.aseSec; if (!X || !S.aseItem) { $('aseRes').replaceChildren(); return; }
    const v = Number($('aseMonto').value);
    const R = Calc.puedoGastar(X, S.aseItem, v > 0 ? v : null, S.asePlata);
    const out = []; let nivel = 0; let titulo = '';
    const p = (t) => h('p', null, t);
    if (R.veredicto === 'tope') {
      if (R.maximo <= 0 && R.real === 0 && R.maximoPres > 0) {
        nivel = 100; titulo = 'Hoy no';
        out.push(p('En el papel a ' + R.item + ' le quedan ' + money(R.propioPres) + ', pero la plata real del mes ya está comprometida (tarjetas, pagos de la casa, fijos y ahorros): el presupuesto no alcanza. Miren arriba «Cómo se calcula».'));
      } else if (R.maximo <= 0) {
        nivel = 100; titulo = 'Hoy no';
        out.push(p(X.falta > 0 ? 'Este mes ya se pasaron ' + money(X.falta) + ' que no alcanzan a cubrirse sin tocar compromisos.' : R.item + ' no tiene saldo y no hay de dónde moverlo sin tocar compromisos.'));
        if (!X.falta && X.huecos.length) out.push(p('Lo que quedaba se está usando para cubrir lo que ya se pasó (' + X.huecos.slice(0, 3).map((x) => x.item).join(', ') + (X.huecos.length > 3 ? '…' : '') + '). Miren «Qué hacer hoy».'));
      }
      else {
        nivel = R.propio > 0 ? 0 : 50; titulo = 'Hasta ' + money(R.propio > 0 ? R.propio : R.maximo);
        out.push(p(R.propio > 0 ? 'Es lo que le queda a ' + R.item + ' sin mover nada ni tocar compromisos.' : R.item + ' ya no tiene saldo propio; eso saldría de otros gastos variables.'));
        if (R.limita === 'plata' && R.propioPres > R.propio) out.push(p('En el papel a ' + R.item + ' le quedan ' + money(R.propioPres) + ', pero la plata real del mes no alcanza para más: el presupuesto está corto.'));
        if (R.propio > 0 && R.maximo > R.propio) out.push(p('Si dejan de gastar en otros gastos variables, hasta ' + money(R.maximo) + '. Escribe cuánto para ver de dónde saldría.'));
      }
    } else if (R.veredicto === 'si') {
      nivel = 0; titulo = 'Sí';
      out.push(p('Alcanza con lo de ' + R.item + '. Después le quedarían ' + money(R.queda) + '. No toca ningún compromiso.'));
    } else if (R.veredicto === 'moviendo') {
      nivel = 50; titulo = 'Sí, si dejan de gastar en otra cosa';
      out.push(p(R.propio > 0 ? 'A ' + R.item + ' le quedan ' + money(R.propio) + '. El resto saldría de:' : R.item + ' no tiene saldo; saldría de:'));
      const ul = h('ul'); R.mover.forEach((m) => ul.appendChild(h('li', null, m.item + ': ' + money(m.monto) + (m.queda > 0 ? ' (le quedarían ' + money(m.queda) + ')' : ' (queda en cero)')))); out.push(ul);
      out.push(p('Así los compromisos fijos quedan intactos.'));
    } else {
      nivel = 100; titulo = 'No';
      if (R.motivo === 'plata') out.push(p('El presupuesto no alcanza: en el papel sí, pero con la plata real faltarían ' + money(R.faltaria) + '. Lo máximo que se puede gastar hoy es ' + money(R.maximo) + '.'));
      else out.push(p(R.motivo === 'deficit' ? 'Este mes ya se pasaron ' + money(X.falta) + ' que no alcanzan a cubrirse sin tocar compromisos. Cualquier gasto nuevo saldría de ellos.'
        : 'Afectaría los compromisos: faltarían ' + money(R.faltaria) + '. ' + (R.maximo > 0 ? 'Lo máximo hoy es ' + money(R.maximo) + '.' : 'Hoy no hay de dónde sacarlo.')));
      if (R.motivo === 'no-alcanza' && X.huecos.length) out.push(p('Lo que quedaba en otros gastos se está usando para cubrir lo que ya se pasó (' + X.huecos.slice(0, 3).map((x) => x.item).join(', ') + (X.huecos.length > 3 ? '…' : '') + '). Miren «Qué hacer hoy».'));
    }
    const t = h('p', 'veredicto n' + nivel, titulo);
    $('aseRes').replaceChildren(t, ...out);
  }
  $('aseItem').addEventListener('change', (e) => { S.aseItem = e.target.value; responder(); });
  $('aseMonto').addEventListener('input', responder);

  function renderSaldos() {
    const lista = $('listaSaldos'); const c = S.saldos || [];
    if (!c.length) {
      $('sNeto').textContent = '—'; $('sCuentas').textContent = '—'; $('sTarjetas').textContent = '—';
      lista.replaceChildren(msg('Aún no hay saldos. Agrégalos en la pestaña «Saldos» de la hoja de movimientos.'));
      $('notaSaldos').textContent = ''; return;
    }
    // Tarjeta con «Próximo pago» (compras diferidas): cuenta solo lo que toca pagar ahora, no toda la deuda.
    const valor = (x) => (x.tipo === 'Tarjeta' && x.conProximo ? -(x.porPagar || 0) : x.actual);
    const suma = (t) => c.filter((x) => x.tipo === t).reduce((a, x) => a + valor(x), 0);
    $('sCuentas').textContent = money(suma('Cuenta') + suma('Efectivo')); $('sTarjetas').textContent = money(suma('Tarjeta'));
    $('sNeto').textContent = money(suma('Cuenta') + suma('Efectivo') + suma('Tarjeta'));
    $('sAhorros').textContent = money(suma('Ahorro')); $('sAhorrosLinea').hidden = !c.some((x) => x.tipo === 'Ahorro');
    const fmtF = (f, hh) => new Date(f + 'T00:00:00Z').toLocaleDateString('es-CO', {day: 'numeric', month: 'short', timeZone: 'UTC'}) + (hh ? ' ' + hh : '');
    const fila = (x) => {
      const row = h('div', 'row'); const g = h('div', 'grow');
      g.appendChild(h('div', 't1', x.cuenta));
      g.appendChild(h('div', 't2', x.tipo === 'Ahorro' ? 'Guardado · anotado el ' + fmtF(x.fecha, x.hora) : x.tipo === 'Tarjeta' && x.conProximo ? 'Deuda total ' + money(Math.abs(x.actual)) + ' · aquí cuenta solo la cuota' : 'Saldo del ' + fmtF(x.fecha, x.hora) + ': ' + money(x.base) + (x.movimientos ? ' · ' + x.movimientos + ' mov. después' : '')));
      row.appendChild(g);
      row.appendChild(h('div', 'amt num' + (valor(x) < 0 ? ' neg' : ''), money(valor(x))));
      return row;
    };
    const disp = c.filter((x) => x.tipo !== 'Ahorro'); const aho = c.filter((x) => x.tipo === 'Ahorro');
    lista.replaceChildren(...disp.map(fila), ...(aho.length ? [h('div', 'gh', 'Ahorros guardados (no cuentan como plata disponible) · ' + money(suma('Ahorro'))), ...aho.map(fila)] : []));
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
    if (!list.length) { cont.replaceChildren(msg(S.fMov === 'todos' && !S.fCuenta ? 'Todavía no hay movimientos este mes.' : S.fMov === 'todos' ? 'No hay movimientos de esta cuenta este mes.' : 'Nada por aquí. Todo está clasificado.')); return; }
    const out = []; let box = null; let last = null;
    for (const {m, k} of list) {
      if (m.fecha !== last) {
        last = m.fecha;
        out.push(h('div', 'dh', cap(new Date(m.fecha + 'T00:00:00Z').toLocaleDateString('es-CO', {weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC'}))));
        box = h('div', 'list'); out.push(box);
      }
      const row = h('div', 'row'); const g = h('div', 'grow');
      g.appendChild(h('div', 't1', m.descripcion));
      g.appendChild(m.virtual ? h('div', 't2', 'Contado automáticamente como pagado (columna «Se descuenta solo de» en Vencimientos)') : catSelect(m, k, gmap));
      const t2 = h('div', 't2');
      if (S.esDoble && S.esDoble.has(m)) {
        const d = S.dobles.find((x) => x.movimientos.includes(m));
        const c = h('span', 'chip doble', '¿Pago doble?');
        c.title = d.item + ' se pagó ' + d.veces + ' veces este mes por ' + money(d.monto);
        t2.appendChild(c);
      }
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
      const entra = m.categoria === 'Ingreso' || /recibid/i.test(m.tipo); // lo recibido con un ítem es un reembolso: resta de ese ítem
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
    anotarCambio(m, {categoria: nuevo, revisar: ''});
    try {
      const r = await API.llamar('categorizar', {body: {mes: S.mes, fila: m.fila, descripcion: m.descripcion, categoria: nuevo}});
      const d = r.data;
      if (r.status === 401) { cambios.delete(S.mes + '|' + m.fila); sel.value = previo; sel.disabled = false; mostrarLogin(); return; }
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
      m.categoria = nuevo; m.revisar = '';
      $('estadoGuardar').textContent = 'Guardado en la hoja.';
      S.pendiente = false; render();
      S.v = null; cargar('duro'); // pedir la hoja sin caché
    } catch (e) {
      cambios.delete(S.mes + '|' + m.fila);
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
      const r = await API.llamar('agregar', {body: {titular: $('mQuien').value, monto: Number($('mMonto').value), descripcion: $('mDesc').value, categoria: $('mItem').value, fecha: $('mFecha').value, hora: $('mHora').value}});
      const d = r.data;
      if (r.status === 401) { mostrarLogin(); return; }
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
      $('estadoGuardar').textContent = 'Gasto guardado en la hoja.';
      cerrarManual(); S.v = null; cargar(true);
    } catch (e) { $('estadoGuardar').textContent = e.message || 'No se pudo guardar el gasto.'; }
    finally { btn.disabled = false; }
  });

  async function confirmar(m, btn) {
    btn.disabled = true; $('estadoGuardar').textContent = 'Guardando…';
    anotarCambio(m, {categoria: m.categoria, revisar: ''});
    try {
      const r = await API.llamar('categorizar', {body: {mes: S.mes, fila: m.fila, descripcion: m.descripcion, categoria: m.categoria}});
      const d = r.data;
      if (r.status === 401) { cambios.delete(S.mes + '|' + m.fila); mostrarLogin(); return; }
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
      m.revisar = ''; $('estadoGuardar').textContent = 'Marcado como revisado.';
      S.pendiente = false; render(); S.v = null; cargar('duro');
    } catch (e) {
      cambios.delete(S.mes + '|' + m.fila);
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

  /* ---------- Actualizar ahora ---------- */
  let seguimiento = [];
  async function actualizarAhora() {
    const btn = $('btnActualizar'); const est = $('estadoSync');
    btn.disabled = true; btn.classList.add('girando'); est.className = 'note'; est.textContent = 'Actualizando…';
    try {
      let r = null;
      if (API.sincronizar) r = await API.sincronizar();
      S.v = null; await cargar('duro');
      if (r && r.mensaje) { est.textContent = (r.ok ? '✓ ' : '✗ ') + r.mensaje; est.className = 'note ' + (r.ok ? 'ok' : 'err'); }
      else est.textContent = $('vivo').classList.contains('off') ? 'No pude leer la hoja. Intenta de nuevo en un momento.' : 'Datos de la hoja recargados. Los correos se pasan solos a la hoja cada hora.';
      if (r && r.seguirMs) {
        // Los correos tardan 1 a 3 minutos en llegar a la hoja: se revisa varias veces seguidas.
        seguimiento.forEach(clearTimeout);
        seguimiento = r.seguirMs.map((ms) => setTimeout(() => cargar(true), ms));
      }
    } catch (e) {
      est.textContent = (e && e.message) || 'No se pudo actualizar.';
    } finally { btn.disabled = false; btn.classList.remove('girando'); }
  }
  $('btnActualizar').addEventListener('click', actualizarAhora);

  /* ---------- Controles ---------- */
  const TABS = ['metricas', 'movimientos', 'pagos', 'presupuestos', 'asesor'];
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
