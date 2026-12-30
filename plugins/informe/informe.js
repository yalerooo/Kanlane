/* Plugin oficial "Informe de trabajo": lo abierto, lo vencido y lo terminado, por cliente y estado.
   Permisos: tasks:read, ui:extend.

   Una sola pantalla: las cifras y el reparto por etapa, una ficha por cliente, la lista de tareas y
   lo terminado en el periodo. Pulsar una cifra o una etapa cambia la lista; pulsar un cliente deja
   todo el informe (también lo que se copia y el CSV) solo con lo suyo. */
(function(){
  var MANIFEST = {
    id: 'workhub.informe',
    name: 'Informe de trabajo',
    version: '2.0.0',
    description: 'El estado del trabajo de cada cliente: lo abierto, lo vencido y lo terminado en 7, 30 o 90 días. Cópialo como texto o descárgalo en CSV.',
    author: 'Kanlane',
    icon: 'chart',
    color: 238,
    permissions: ['tasks:read', 'ui:extend']
  };
  /* Colores de las etapas del proyecto (el nombre del color lo da Kanlane). */
  var COLOR_VARS = {gray:'#9498A2', blue:'#3B82F6', orange:'#F59E0B', green:'#22C55E', red:'#EF4444', violet:'#A855F7'};
  function colorOf(key){
    var st = statuses.filter(function(s){ return s.key === key; })[0];
    var color = st && st.color;
    /* Una etapa también puede llevar un color propio (#RRGGBB). */
    return /^#[0-9a-f]{6}$/i.test(color || '') ? color : COLOR_VARS[color] || COLOR_VARS.gray;
  }
  /* Una tarea está terminada si su etapa es una de las marcadas como final. */
  function isDone(t){
    return statuses.some(function(s){ return s.key === t.status && s.done; });
  }

  var tr = WorkhubPlugin.translations({en:{
    'Informe de trabajo':'Work report', 'Copiar resumen':'Copy summary', 'Descargar CSV':'Download CSV', 'Periodo':'Period', '{n} días':'{n} days',
    'Todavía no hay tareas en este proyecto.':'There are no tasks in this project yet.',
    'Abiertas':'Open', 'Vencidas':'Overdue', 'Para hoy':'Due today', 'Terminadas':'Done', 'Sin cliente':'No client',
    'Requieren atención':'Need attention', 'Vencida · {date}':'Overdue · {date}', 'Terminada · {date}':'Done · {date}', 'Hoy':'Today',
    'Quitar el filtro de {client}':'Remove the {client} filter', '{n} vencida':'{n} overdue', '{n} vencidas':'{n} overdue', 'abierta':'open', 'abiertas':'open',
    'Nada vencido ni para hoy.':'Nothing overdue or due today.', 'No hay tareas aquí.':'No tasks here.', 'Ver las {n}':'Show all {n}', 'Ver menos':'Show less',
    'Terminadas en {n} días':'Done in {n} days', 'Nuevas en {n} días':'New in {n} days', '{n} más que en los {d} días anteriores':'{n} more than in the previous {d} days', '{n} menos que en los {d} días anteriores':'{n} fewer than in the previous {d} days',
    'Las mismas que en los {d} días anteriores':'Same as in the previous {d} days', 'Semana del {date}':'Week of {date}',
    'Por cliente:':'By client:', 'Vencidas:':'Overdue:', 'Terminadas:':'Done:', 'Cliente':'Client',
    'Título':'Title', 'Estado':'Status', 'Fecha límite':'Due date', 'Terminada':'Done on', 'Contacto':'Contact', 'Descripción':'Description',
    'Resumen copiado':'Summary copied', 'No se pudo copiar':'Could not copy', 'informe':'report',
    'Informe':'Report', 'Ver el informe de trabajo':'View the work report', 'Ver informe de trabajo':'View work report',
    'Conectando con Kanlane…':'Connecting to Kanlane…',
    'Este plugin se abre desde Kanlane (sección Plugins).':'This plugin opens from Kanlane (Plugins section).',
    'No se pudo conectar con Kanlane: {error}':'Could not connect to Kanlane: {error}'
  }});

  var app = document.getElementById('app');
  var wh = null, tasks = [], statuses = [], DAY = 864e5, OTHER = '#8A8D96';
  /* client: null, todos; '' es «Sin cliente». show: lo que enseña la lista (attention, open, late,
     today, done o la clave de una etapa con «stage:» delante). */
  var st = {days:7, client:null, show:'attention', all:false};
  document.getElementById('status').textContent = tr('Conectando con Kanlane…');

  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; });
  }
  function ymd(d){
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dateOf(key){ var p = key.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmt(date){
    if(!date) return '';
    return (typeof date === 'string' ? dateOf(date) : new Date(date)).toLocaleDateString(WorkhubPlugin.locale, {day:'numeric', month:'short'});
  }
  /* El principio del día de hace n días. */
  function daysAgo(n){ var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.getTime(); }
  /* Cuándo llegó a su etapa: para una tarea terminada, cuándo se terminó. */
  function doneAt(t){ return t.statusAt || t.updatedAt || 0; }
  function clientColor(t){ return t && t.clienteColor || OTHER; }

  /* ---------- Cuentas ---------- */
  function stats(){
    var today = ymd(new Date()), from = daysAgo(st.days - 1), before = daysAgo(st.days * 2 - 1);
    var list = st.client === null ? tasks : tasks.filter(function(t){ return t.cliente === st.client; });
    var open = list.filter(function(t){ return !isDone(t); });
    var byDue = function(a, b){ return (a.dueDate || '9').localeCompare(b.dueDate || '9'); };
    var finished = list.filter(isDone);
    return {
      list:list, from:from, open:open.slice().sort(byDue),
      late:open.filter(function(t){ return t.dueDate && t.dueDate < today; }).sort(byDue),
      today:open.filter(function(t){ return t.dueDate === today; }),
      done:finished.filter(function(t){ return doneAt(t) >= from; }).sort(function(a, b){ return doneAt(b) - doneAt(a); }),
      previous:finished.filter(function(t){ return doneAt(t) >= before && doneAt(t) < from; }).length,
      added:list.filter(function(t){ return t.createdAt >= from; }).length
    };
  }
  /* Una ficha por cliente, de más a menos trabajo abierto. No depende del cliente elegido. */
  function clients(){
    var today = ymd(new Date()), map = {};
    tasks.forEach(function(t){
      var c = map[t.cliente] = map[t.cliente] || {name:t.cliente, c:clientColor(t), total:0, open:0, late:0, by:{}};
      c.total++;
      c.by[t.status] = (c.by[t.status] || 0) + 1;
      if(isDone(t)) return;
      c.open++;
      if(t.dueDate && t.dueDate < today) c.late++;
    });
    return Object.keys(map).map(function(k){ return map[k]; })
      .sort(function(a, b){ return !a.name - !b.name || b.open - a.open || b.total - a.total || a.name.localeCompare(b.name, WorkhubPlugin.lang); });
  }
  function count(n, one, many){ return tr(n === 1 ? one : many, {n:n}); }

  /* ---------- Vistas ---------- */
  /* El reparto de lo abierto: lo terminado no para de crecer y taparía lo demás. */
  function barHtml(by){
    return statuses.map(function(s){ return by[s.key] && !s.done ? '<i style="flex:' + by[s.key] + ' 1 0;background:' + colorOf(s.key) + '"></i>' : ''; }).join('');
  }
  function toggle(act, id, on, cls, html, extra){
    return '<button type="button" class="' + cls + '" data-act="' + act + '" data-id="' + esc(id) + '" aria-pressed="' + on + '"' + (extra || '') + '>' + html + '</button>';
  }

  function figuresHtml(s){
    var by = {};
    s.list.forEach(function(t){ by[t.status] = (by[t.status] || 0) + 1; });
    var fig = function(id, n, label, cls){ return toggle('show', id, st.show === id, 'in-fig' + (cls || ''), '<b>' + n + '</b><span>' + label + '</span>'); };
    return '<section class="wh-panel in-top"><div class="in-figs">' + fig('open', s.open.length, tr('Abiertas')) + fig('late', s.late.length, tr('Vencidas'), s.late.length ? ' is-late' : '') +
      fig('today', s.today.length, tr('Para hoy')) + fig('done', s.done.length, tr('Terminadas')) + '</div>' +
      '<div class="in-bar" aria-hidden="true">' + barHtml(by) + '</div><div class="in-stages">' + statuses.map(function(x){
        return toggle('show', 'stage:' + x.key, st.show === 'stage:' + x.key, 'in-stage', '<i style="background:' + colorOf(x.key) + '"></i>' + esc(x.label) + '<b>' + (by[x.key] || 0) + '</b>');
      }).join('') + '</div></section>';
  }

  function clientsHtml(){
    var list = clients();
    if(list.length === 1 && !list[0].name) return '';
    return '<div class="wh-tiles in-clients">' + list.map(function(c){
      return toggle('client', c.name, st.client === c.name, 'wh-tile', '<span class="in-name">' + esc(c.name || tr('Sin cliente')) + '</span><strong class="wh-big">' + c.open + '</strong><span class="in-sub">' +
        tr(c.open === 1 ? 'abierta' : 'abiertas') + (c.late ? ' · <em>' + count(c.late, '{n} vencida', '{n} vencidas') + '</em>' : '') + '</span><span class="in-mini" aria-hidden="true">' + barHtml(c.by) + '</span>', ' style="--c:' + esc(c.c) + '"');
    }).join('') + '</div>';
  }

  var TITLES = {attention:'Requieren atención', open:'Abiertas', late:'Vencidas', today:'Para hoy', done:'Terminadas'};
  var SHOWN = 6;
  function listHtml(s){
    var stage = st.show.indexOf('stage:') === 0 && st.show.slice(6), today = ymd(new Date());
    var list = stage ? s.list.filter(function(t){ return t.status === stage; }) : st.show === 'attention' ? s.late.concat(s.today) : s[st.show];
    var title = stage ? (statuses.filter(function(x){ return x.key === stage; })[0] || {}).label : tr(TITLES[st.show]);
    return '<section class="wh-panel in-list"><header><h2>' + esc(title) + '</h2><p>' + list.length + '</p>' + (st.show === 'attention' ? '' : '<button type="button" class="wh-icon" data-act="show" data-id="attention" aria-label="' + esc(tr('Requieren atención')) + '" title="' + esc(tr('Requieren atención')) + '">' + CLOSE + '</button>') + '</header>' +
      (list.length ? '<ul>' + (st.all ? list : list.slice(0, SHOWN)).map(function(t){
        var late = !isDone(t) && t.dueDate && t.dueDate < today;
        var when = isDone(t) ? tr('Terminada · {date}', {date:fmt(doneAt(t))}) : late ? tr('Vencida · {date}', {date:fmt(t.dueDate)}) : t.dueDate === today ? tr('Hoy') : fmt(t.dueDate);
        return '<li><button type="button" class="in-task" data-act="open" data-id="' + esc(t.id) + '"><i class="wh-sq" style="--c:' + esc(t.cliente ? clientColor(t) : colorOf(t.status)) + '"></i><span class="wh-what"><strong>' + esc(t.title) + '</strong>' +
          (t.cliente ? '<span>' + esc(t.cliente) + '</span>' : '') + '</span>' + (when ? '<span class="in-when' + (late ? ' is-late' : '') + '">' + esc(when) + '</span>' : '') + '</button></li>';
      }).join('') + '</ul>' + (list.length > SHOWN ? '<button type="button" class="wh-btn in-all" data-act="all">' + (st.all ? tr('Ver menos') : tr('Ver las {n}', {n:list.length})) + '</button>' : '')
        : '<p class="wh-none">' + (st.show === 'attention' ? tr('Nada vencido ni para hoy.') : tr('No hay tareas aquí.')) + '</p>') + '</section>';
  }

  /* Lo terminado en el periodo: una columna por día (o por semana, en 90 días). */
  function rhythmHtml(s){
    var step = st.days > 30 ? 7 : 1, n = Math.ceil(st.days / step), cols = [], today = ymd(new Date());
    for(var i = n - 1; i >= 0; i--){
      var from = daysAgo((i + 1) * step - 1), to = daysAgo(i * step - 1), groups = {}, total = 0;
      s.done.forEach(function(t){
        if(doneAt(t) < from || doneAt(t) >= to) return;
        var g = groups[t.cliente] = groups[t.cliente] || {c:t.cliente ? clientColor(t) : COLOR_VARS.green, n:0};
        g.n++; total++;
      });
      cols.push({from:from, total:total, groups:Object.keys(groups).map(function(k){ return groups[k]; })});
    }
    var top = cols.reduce(function(m, c){ return Math.max(m, c.total); }, 3), diff = s.done.length - s.previous;
    return '<section class="wh-panel in-rhythm"><header><div><strong class="wh-big">' + s.done.length + '</strong><p>' + tr('Terminadas en {n} días', {n:st.days}) + '</p></div><div class="in-new"><strong class="wh-big">' + s.added + '</strong><p>' + tr('Nuevas en {n} días', {n:st.days}) + '</p></div></header>' +
      '<div class="wh-cols' + (n > 13 ? ' is-many' : '') + '">' + cols.map(function(c, i){
        var d = new Date(c.from), full = d.toLocaleDateString(WorkhubPlugin.locale, {day:'numeric', month:'long'});
        return '<div class="wh-col' + (step === 1 && ymd(d) === today ? ' is-today' : '') + '" title="' + esc((step > 1 ? tr('Semana del {date}', {date:full}) : full) + ': ' + c.total) + '"><span class="stack">' +
          c.groups.map(function(g){ return '<i style="--c:' + esc(g.c) + ';height:' + (g.n / top * 84).toFixed(1) + '%"></i>'; }).join('') + (c.total ? '<em>' + c.total + '</em>' : '') + '</span>' +
          (n <= 7 ? '<small>' + esc(d.toLocaleDateString(WorkhubPlugin.locale, {weekday:'short'}).replace('.', '')) + '</small>' : '') + '<b>' + (n <= 13 || (n - 1 - i) % 5 === 0 ? step > 1 ? d.getDate() + '/' + (d.getMonth() + 1) : d.getDate() : '') + '</b></div>';
      }).join('') + '</div><p class="in-diff">' + (diff ? tr(diff > 0 ? '{n} más que en los {d} días anteriores' : '{n} menos que en los {d} días anteriores', {n:Math.abs(diff), d:st.days}) : tr('Las mismas que en los {d} días anteriores', {d:st.days})) + '</p></section>';
  }

  var CLOSE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';

  function render(){
    /* Si el cliente o la etapa elegidos ya no están, se vuelve a todo. */
    if(st.client !== null && !tasks.some(function(t){ return t.cliente === st.client; })) st.client = null;
    if(st.show.indexOf('stage:') === 0 && !statuses.some(function(x){ return 'stage:' + x.key === st.show; })) st.show = 'attention';
    var f = document.activeElement, key = f && f.getAttribute('data-act') && [f.getAttribute('data-act'), f.getAttribute('data-id') || ''];
    var s = stats();
    app.className = 'wh-app';
    app.innerHTML = '<header class="wh-head"><h1>' + esc(st.client === null ? (wh.context.project || {}).name || tr('Informe de trabajo') : st.client || tr('Sin cliente')) +
      (st.client === null ? '' : '<button type="button" class="wh-icon" data-act="client" data-id="' + esc(st.client) + '" aria-label="' + esc(tr('Quitar el filtro de {client}', {client:st.client || tr('Sin cliente')})) + '">' + CLOSE + '</button>') + '</h1>' + (tasks.length ?
      '<div class="wh-seg" role="group" aria-label="' + esc(tr('Periodo')) + '">' + [7, 30, 90].map(function(n){ return toggle('days', n, st.days === n, '', tr('{n} días', {n:n})); }).join('') + '</div>' +
      '<button type="button" class="wh-btn" data-act="copy">' + tr('Copiar resumen') + '</button><button type="button" class="wh-btn is-primary" data-act="csv">' + tr('Descargar CSV') + '</button>' : '') + '</header>' +
      (tasks.length ? figuresHtml(s) + clientsHtml() + '<div class="in-two">' + listHtml(s) + rhythmHtml(s) + '</div>' : '<section class="wh-panel"><p class="wh-none">' + tr('Todavía no hay tareas en este proyecto.') + '</p></section>');
    if(key) Array.prototype.some.call(app.querySelectorAll('[data-act="' + key[0] + '"]'), function(b){
      if((b.getAttribute('data-id') || '') !== key[1]) return false;
      b.focus({preventScroll:true});
      return true;
    });
  }

  /* ---------- Copiar y descargar: lo mismo que se ve (cliente y periodo) ---------- */
  function summaryText(){
    var s = stats();
    var lines = [[tr('Informe de trabajo'), (wh.context.project || {}).name || '', st.client, ymd(new Date())].filter(Boolean).join(' — '), '',
      '• ' + tr('Abiertas') + ': ' + s.open.length, '• ' + tr('Vencidas') + ': ' + s.late.length, '• ' + tr('Para hoy') + ': ' + s.today.length,
      '• ' + tr('Terminadas en {n} días', {n:st.days}) + ': ' + s.done.length, '• ' + tr('Nuevas en {n} días', {n:st.days}) + ': ' + s.added];
    var item = function(t, date){ return '- ' + t.title + ' (' + (st.client === null ? (t.cliente || tr('Sin cliente')) + ', ' : '') + date + ')'; };
    if(st.client === null){
      lines.push('', tr('Por cliente:'));
      clients().forEach(function(c){
        lines.push('- ' + (c.name || tr('Sin cliente')) + ': ' + statuses.map(function(x){ return (c.by[x.key] || 0) + ' ' + x.label.toLowerCase(); }).join(', '));
      });
    }
    if(s.late.length) lines = lines.concat('', tr('Vencidas:'), s.late.map(function(t){ return item(t, t.dueDate); }));
    if(s.done.length) lines = lines.concat('', tr('Terminadas:'), s.done.map(function(t){ return item(t, ymd(new Date(doneAt(t)))); }));
    return lines.join('\n');
  }

  function csv(){
    var label = {};
    statuses.forEach(function(x){ label[x.key] = x.label; });
    /* Un texto que empieza como una fórmula se protege: una hoja de cálculo lo ejecutaría. */
    var cell = function(v){ v = String(v == null ? '' : v); return '"' + (/^[=+\-@\t]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"'; };
    var rows = [[tr('Título'), tr('Cliente'), tr('Estado'), tr('Fecha límite'), tr('Terminada'), tr('Contacto'), tr('Descripción')]].concat(stats().list.map(function(t){
      return [t.title, t.cliente, label[t.status] || t.status, t.dueDate, isDone(t) && doneAt(t) ? ymd(new Date(doneAt(t))) : '', t.contacto, t.desc];
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(function(r){ return r.map(cell).join(';'); }).join('\r\n')], {type:'text/csv;charset=utf-8'}));
    a.download = [tr('informe'), String(st.client || '').replace(/[\\/:*?"<>|\s]+/g, '-'), ymd(new Date())].filter(Boolean).join('-') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }

  function onClick(e){
    var b = e.target.closest('[data-act]');
    if(!b) return;
    var id = b.getAttribute('data-id') || '';
    switch(b.getAttribute('data-act')){
      case 'days': st.days = +id; break;
      case 'client': st.client = st.client === id ? null : id; st.all = false; break;
      case 'show': st.show = st.show === id ? 'attention' : id; st.all = false; break;
      case 'all': st.all = !st.all; break;
      case 'open': wh.ui.openTask(id); return;
      case 'csv': csv(); return;
      case 'copy':
        navigator.clipboard.writeText(summaryText()).then(function(){ wh.ui.toast(tr('Resumen copiado'), {type:'important'}); }, function(){ wh.ui.toast(tr('No se pudo copiar'), {type:'error'}); });
        return;
    }
    render();
  }

  function background(){
    wh.ui.addButton({id:'open', location:'tasks.toolbar', label:tr('Informe'), icon:'chart', tooltip:tr('Ver el informe de trabajo')});
    wh.ui.addButton({id:'open-cmd', location:'command', label:tr('Ver informe de trabajo'), icon:'chart'});
    wh.on('action', function(){ wh.ui.openPanel(); });
  }

  WorkhubPlugin.connect(MANIFEST).then(function(client){
    wh = client;
    if(wh.isBackground){ background(); throw 'background'; }
    return Promise.all([wh.statuses(), wh.tasks.list()]);
  }).then(function(res){
    statuses = res[0];
    tasks = res[1];
    render();
    app.addEventListener('click', onClick);
    wh.on('tasks', function(list){ tasks = list; render(); });
    wh.on('project', function(){
      Promise.all([wh.statuses(), wh.tasks.list()]).then(function(r){ statuses = r[0]; tasks = r[1]; st.client = null; st.show = 'attention'; render(); });
    });
  }).catch(function(err){
    if(err === 'background') return;
    document.getElementById('status').textContent = err.message === 'not-in-workhub'
      ? tr('Este plugin se abre desde Kanlane (sección Plugins).')
      : tr('No se pudo conectar con Kanlane: {error}', {error:err.message});
  });
})();
