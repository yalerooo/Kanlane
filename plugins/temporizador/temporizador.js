/* Plugin oficial "Temporizador": cronómetro por tarea y tiempo acumulado.
   Permisos: tasks:read, storage, ui:extend.

   - En segundo plano (se carga oculto al abrir Kanlane):
       · botón "Iniciar cronómetro" en la ficha de cada tarea;
       · mientras cuenta, botón "Detener" en la barra de Tareas y en la paleta;
       · etiqueta con el tiempo acumulado en cada tarjeta del tablero.
   - En el panel (sección Plugins): cronómetro con las tareas para empezar de un clic, la semana en
     columnas, los tiempos del día (se añaden y se corrigen) y el total de cada cliente.

   Datos guardados (por proyecto):
   - running:  {taskId, startedAt} | null   (sigue contando aunque cierres)
   - totals:   {taskId: milisegundos}
   - sessions: [{taskId, start, end}]       (las 900 últimas) */
(function(){
  var MANIFEST = {
    id: 'workhub.temporizador',
    name: 'Temporizador',
    version: '2.0.0',
    description: 'Cronómetro para cada tarea, con lo que llevas hoy, la semana en columnas y el total de cada cliente. También puedes añadir o corregir tiempos a mano.',
    author: 'Kanlane',
    icon: 'timer',
    color: 24,
    permissions: ['tasks:read', 'storage', 'ui:extend']
  };
  var MAX_SESSIONS = 900;
  var tr = WorkhubPlugin.translations({en:{
    'No se pudo guardar: {error}':'Could not save: {error}',
    'En marcha · {time}':'Running · {time}', 'Detener · {time}':'Stop · {time}',
    'Detener el cronómetro':'Stop the timer', 'Detener el cronómetro de «{task}»':'Stop the timer for “{task}”',
    'Detener cronómetro':'Stop timer', 'Iniciar cronómetro':'Start timer', 'Medir el tiempo de esta tarea':'Track time on this task',
    'Abrir temporizador':'Open timer', 'Ya está contando en «{task}»':'Already tracking “{task}”',
    'Guardados {time} en «{task}». ':'Saved {time} on “{task}”. ', 'Contando en «{task}»':'Tracking “{task}”',
    'Guardado: {time}':'Saved: {time}', 'Guardado: {time} en «{task}»':'Saved: {time} on “{task}”',
    '¿Seguro?':'Sure?', 'Temporizador':'Timer', 'una tarea que ya no existe':'a task that no longer exists',
    'Detener y guardar':'Stop and save', 'No hay tareas abiertas en este proyecto.':'There are no open tasks in this project.',
    'Tarea':'Task', 'Sin cliente':'No client', 'Borrar todos los tiempos':'Clear all times', 'Tarea eliminada':'Deleted task',
    'Añadir tiempo':'Add time', 'Corregir tiempo':'Edit time', 'Día':'Day', 'Empezó a las':'Started at', 'Duración':'Duration', 'Guardar':'Save', 'Cancelar':'Cancel',
    'Escribe la hora así: 09:30':'Write the time like this: 09:30', 'Ese tiempo terminaría en el futuro. Revisa el día, la hora y la duración.':'That time would end in the future. Check the day, the time and the duration.',
    'hoy':'today', 'Nada en marcha':'Nothing running', 'Elige una tarea para empezar a contar.':'Pick a task to start tracking.',
    'Sumar 5 minutos':'Add 5 minutes', 'Restar 5 minutos':'Take off 5 minutes', 'Descartar':'Discard',
    'Lleva más de 8 horas. Si se te olvidó pararlo, guárdalo y corrige la duración en su día.':'It has been running for over 8 hours. If you forgot to stop it, save it and fix the duration on its day.',
    'Empezar con':'Start with', 'Cambiar a':'Switch to', 'Buscar tarea o cliente':'Search task or client', 'Nada coincide con la búsqueda.':'Nothing matches the search.',
    'Empezar a contar en «{task}»':'Start tracking “{task}”', 'Esta semana':'This week', 'Semana anterior':'Previous week', 'Semana siguiente':'Next week',
    'Sin tiempos este día.':'No time on this day.', 'En marcha':'Running', 'Editar':'Edit', 'Eliminar':'Delete', 'Por cliente':'By client', 'Por tarea':'By task',
    'Ver {n} más':'Show {n} more', 'Ver menos':'Show less', 'Descargar CSV':'Download CSV', 'tiempos':'times',
    'Cliente':'Client', 'Inicio':'Start', 'Fin':'End', 'Minutos':'Minutes', 'Abrir la tarea':'Open the task',
    'Conectando con Kanlane…':'Connecting to Kanlane…',
    'Este plugin se abre desde Kanlane (sección Plugins).':'This plugin opens from Kanlane (Plugins section).',
    'No se pudo conectar con Kanlane: {error}':'Could not connect to Kanlane: {error}'
  }});

  var app = document.getElementById('app');
  document.getElementById('status').textContent = tr('Conectando con Kanlane…');
  var wh = null, tasks = [], running = null, totals = {}, sessions = [], tick = null;

  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; });
  }
  function hms(ms){
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  }
  function human(ms){
    if(ms > 0 && ms < 60000) return Math.max(1, Math.round(ms / 1000)) + ' s';
    var min = Math.round(ms / 60000);
    if(min < 60) return min + ' min';
    return Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + String(min % 60).padStart(2, '0') + ' min' : '');
  }
  function task(id){ return tasks.find(function(t){ return t.id === id; }); }
  function fail(err){ wh.ui.toast(tr('No se pudo guardar: {error}', {error:err.message}), {type:'error'}); }

  /* ---------- Datos (compartidos por panel y segundo plano) ---------- */

  function load(){
    return Promise.all([wh.storage.get('running'), wh.storage.get('totals'), wh.storage.get('sessions')]).then(function(r){
      running = r[0] && r[0].taskId ? r[0] : null;
      totals = r[1] && typeof r[1] === 'object' ? r[1] : {};
      sessions = Array.isArray(r[2]) ? r[2] : [];
    });
  }

  function start(taskId){
    running = {taskId:taskId, startedAt:Date.now()};
    return wh.storage.set('running', running);
  }

  /* Guarda lo contado y para. Devuelve los milisegundos guardados. */
  function stop(){
    if(!running) return Promise.resolve(0);
    var end = Date.now();
    var ms = end - running.startedAt;
    totals[running.taskId] = (totals[running.taskId] || 0) + ms;
    sessions.push({taskId:running.taskId, start:running.startedAt, end:end});
    if(sessions.length > MAX_SESSIONS) sessions = sessions.slice(-MAX_SESSIONS);
    running = null;
    return Promise.all([wh.storage.set('running', null), wh.storage.set('totals', totals), wh.storage.set('sessions', sessions)])
      .then(function(){ return ms; });
  }

  /* ---------- Segundo plano: botones y etiquetas en Kanlane ---------- */

  function refreshUi(){
    var badges = {};
    Object.keys(totals).forEach(function(id){
      if(totals[id] > 60000) badges[id] = {text:human(totals[id]), icon:'clock', tone:'neutral'};
    });
    if(running){
      var elapsed = Date.now() - running.startedAt + (totals[running.taskId] || 0);
      badges[running.taskId] = {text:tr('En marcha · {time}', {time:human(elapsed)}), icon:'timer', tone:'accent'};
      var t = task(running.taskId);
      var label = tr('Detener · {time}', {time:human(Date.now() - running.startedAt)});
      wh.ui.addButton({id:'stop', location:'tasks.toolbar', label:label, icon:'timer', variant:'primary', tooltip:t ? tr('Detener el cronómetro de «{task}»', {task:t.title}) : tr('Detener el cronómetro')});
      wh.ui.addButton({id:'stop-cmd', location:'command', label:tr('Detener cronómetro'), icon:'timer'});
    } else {
      wh.ui.removeButton('stop');
      wh.ui.removeButton('stop-cmd');
    }
    wh.ui.setTaskBadges(badges);
  }

  function background(){
    wh.ui.addButton({id:'start', location:'task.actions', label:tr('Iniciar cronómetro'), icon:'timer', tooltip:tr('Medir el tiempo de esta tarea')});
    wh.ui.addButton({id:'open-cmd', location:'command', label:tr('Abrir temporizador'), icon:'timer'});

    wh.on('action', function(ev){
      if(ev.id === 'start'){
        var t = task(ev.context.taskId);
        if(!t) return;
        if(running && running.taskId === t.id){ wh.ui.toast(tr('Ya está contando en «{task}»', {task:t.title})); return; }
        var prev = running && task(running.taskId);
        stop().then(function(ms){
          return start(t.id).then(function(){
            wh.ui.toast((prev ? tr('Guardados {time} en «{task}». ', {time:human(ms), task:prev.title}) : '') + tr('Contando en «{task}»', {task:t.title}));
            refreshUi();
          });
        }).catch(fail);
      } else if(ev.id === 'stop' || ev.id === 'stop-cmd'){
        var rt = running && task(running.taskId);
        stop().then(function(ms){
          wh.ui.toast(rt ? tr('Guardado: {time} en «{task}»', {time:human(ms), task:rt.title}) : tr('Guardado: {time}', {time:human(ms)}));
          refreshUi();
        }).catch(fail);
      } else if(ev.id === 'open-cmd'){
        wh.ui.openPanel();
      }
    });
    /* El panel cambió algo: releer. Otro proyecto: sus tiempos son otros. */
    wh.on('storage', function(){ load().then(refreshUi); });
    wh.on('project', function(){ wh.tasks.list().then(function(list){ tasks = list; return load(); }).then(refreshUi); });
    wh.on('tasks', function(list){ tasks = list; refreshUi(); });
    /* Actualiza el tiempo que se ve en el botón y la etiqueta. */
    setInterval(function(){ if(running) refreshUi(); }, 30000);
    refreshUi();
  }

  /* ---------- Panel ---------- */

  var DAY = 864e5, OTHER = '#8A8D96';
  /* armed: lo que espera el segundo clic de «¿Seguro?»; open: clientes con todas sus tareas a la vista. */
  var st = {day:'', q:'', armed:'', open:{}};
  var armedTimer = null;

  /* Etapas finales del proyecto (las que cuentan como terminadas). */
  var doneKeys = [];
  function isDone(t){ return doneKeys.indexOf(t.status) !== -1; }
  function loadDoneKeys(){
    return wh.statuses().then(function(list){
      doneKeys = list.filter(function(s){ return s.done; }).map(function(s){ return s.key; });
    });
  }

  function svg(path, size){
    return '<svg viewBox="0 0 24 24" width="' + (size || 15) + '" height="' + (size || 15) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }
  var ICON = {
    play: svg('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>', 14),
    left: svg('<path d="M15 18l-6-6 6-6"/>', 16), right: svg('<path d="M9 18l6-6-6-6"/>', 16),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>')
  };
  function button(label, act, cls, attrs){
    return '<button type="button" class="wh-btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (attrs || '') + '>' + esc(label) + '</button>';
  }
  function iconButton(name, label, act, id, cls){
    return '<button type="button" class="wh-icon' + (cls ? ' ' + cls : '') + '" data-act="' + act + '" data-id="' + esc(id || '') + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + ICON[name] + '</button>';
  }

  /* ---------- Cuentas ---------- */
  function keyOf(ms){ var d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function dateOf(key){ var p = key.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(key, n){ var d = dateOf(key); d.setDate(d.getDate() + n); return keyOf(d.getTime()); }
  function hm(ms){ var d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function mondayOf(key){ return addDays(key, -((dateOf(key).getDay() + 6) % 7)); }
  function clientOf(id){ var t = task(id); return t && t.cliente || ''; }
  function titleOf(id){ var t = task(id); return t ? t.title : tr('Tarea eliminada'); }
  /* El color es el del cliente; sin cliente, uno propio de la tarea, para que los bloques se distingan. */
  function colorOf(id){
    var t = task(id);
    if(!t) return OTHER;
    if(t.clienteColor) return t.clienteColor;
    var h = 0;
    for(var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
    return 'hsl(' + h + ' 58% 52%)';
  }
  /* Los tiempos guardados y, si hay, el que está en marcha. */
  function allSessions(){
    return running ? sessions.concat({taskId:running.taskId, start:running.startedAt, end:Date.now(), live:true}) : sessions;
  }
  /* Lo de un día: un tiempo que cruza la medianoche cuenta en cada día su parte. */
  function dayParts(key){
    var from = dateOf(key).getTime(), to = dateOf(addDays(key, 1)).getTime();
    return allSessions().filter(function(s){ return s.end > from && s.start < to; }).map(function(s){
      return {s:s, taskId:s.taskId, ms:Math.min(s.end, to) - Math.max(s.start, from)};
    }).sort(function(a, b){ return b.s.start - a.s.start; });
  }
  function sum(list){ return list.reduce(function(n, x){ return n + x.ms; }, 0); }
  function idOf(s){ return s.start + ':' + s.taskId; }
  function byId(id){ return sessions.filter(function(s){ return idOf(s) === id; })[0]; }

  /* ---------- Vistas ---------- */
  var TICKS = Array.apply(null, Array(60)).map(function(_, i){
    var a = i * Math.PI / 30, r = i % 5 ? 88 : 84;
    var p = function(d){ return (100 + Math.sin(a) * d).toFixed(1) + ' ' + (100 - Math.cos(a) * d).toFixed(1); };
    return '<path d="M' + p(r) + 'L' + p(96) + '"/>';
  }).join('');

  function clockHtml(){
    var id = running && running.taskId, t = id && task(id);
    var long = running && Date.now() - running.startedAt > 8 * 36e5;
    return '<section class="wh-panel tp-clock' + (running ? ' is-running" style="--c:' + esc(colorOf(id)) : '') + '">' +
      '<div class="tp-dial"><svg viewBox="0 0 200 200" aria-hidden="true">' + TICKS + '</svg><div><strong id="clock" role="timer">' +
      (running ? hms(Date.now() - running.startedAt) : esc(human(sum(dayParts(keyOf(Date.now())))))) + '</strong><span>' + (running ? tr('En marcha') : tr('hoy')) + '</span></div></div>' +
      (running
        ? '<div class="tp-now"><h2>' + (t ? '<button type="button" class="tp-open" data-act="open" data-id="' + esc(id) + '" title="' + esc(tr('Abrir la tarea')) + '">' + esc(t.title) + '</button>' : esc(tr('una tarea que ya no existe'))) + '</h2><p>' + esc(clientOf(id) || '') + '</p></div>' +
          (long ? '<p class="tp-long">' + tr('Lleva más de 8 horas. Si se te olvidó pararlo, guárdalo y corrige la duración en su día.') + '</p>' : '') +
          '<div class="tp-acts">' + button(tr('Detener y guardar'), 'stop', 'is-primary') +
          button('−5 min', 'less', '', ' aria-label="' + esc(tr('Restar 5 minutos')) + '"') + button('+5 min', 'plus', '', ' aria-label="' + esc(tr('Sumar 5 minutos')) + '"') +
          button(st.armed === 'discard' ? tr('¿Seguro?') : tr('Descartar'), 'discard', st.armed === 'discard' ? 'is-danger' : '') + '</div>'
        : '<div class="tp-now"><h2>' + tr('Nada en marcha') + '</h2><p>' + tr('Elige una tarea para empezar a contar.') + '</p></div>') + '</section>';
  }

  /* Las tareas para empezar: primero las últimas que se midieron. */
  function candidates(){
    var last = {};
    sessions.forEach(function(s){ last[s.taskId] = Math.max(last[s.taskId] || 0, s.end); });
    var q = fold(st.q);
    return tasks.filter(function(t){ return !isDone(t) && !(running && running.taskId === t.id) && (!q || fold(t.title + ' ' + t.cliente).indexOf(q) !== -1); })
      .sort(function(a, b){ return (last[b.id] || 0) - (last[a.id] || 0) || (a.cliente || '').localeCompare(b.cliente || '', WorkhubPlugin.lang) || a.title.localeCompare(b.title, WorkhubPlugin.lang); });
  }
  function fold(s){ return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function pickListHtml(){
    var list = candidates();
    if(!list.length) return '<p class="wh-none">' + (st.q ? tr('Nada coincide con la búsqueda.') : tr('No hay tareas abiertas en este proyecto.')) + '</p>';
    return '<ul class="tp-tasks">' + list.map(function(t){
      return '<li><button type="button" class="tp-task" style="--c:' + esc(colorOf(t.id)) + '" data-act="start" data-id="' + esc(t.id) + '" aria-label="' + esc(tr('Empezar a contar en «{task}»', {task:t.title})) + '">' +
        '<i>' + ICON.play + '</i><span class="wh-what"><strong>' + esc(t.title) + '</strong>' + (t.cliente ? '<span>' + esc(t.cliente) + '</span>' : '') + '</span>' +
        (totals[t.id] > 0 ? '<b class="wh-num">' + human(totals[t.id]) + '</b>' : '') + '</button></li>';
    }).join('') + '</ul>';
  }
  function pickHtml(){
    return '<section class="wh-panel tp-pick"><header><h2>' + (running ? tr('Cambiar a') : tr('Empezar con')) + '</h2>' +
      '<input type="search" class="wh-input" id="q" value="' + esc(st.q) + '" placeholder="' + esc(tr('Buscar tarea o cliente')) + '" aria-label="' + esc(tr('Buscar tarea o cliente')) + '"></header><div id="picks">' + pickListHtml() + '</div></section>';
  }

  /* La semana del día elegido: una columna por día y un bloque por cliente (o tarea, si no tiene). */
  function weekHtml(){
    var today = keyOf(Date.now()), monday = mondayOf(st.day), days = [];
    for(var i = 0; i < 7; i++){
      var key = addDays(monday, i), groups = {}, order = [];
      dayParts(key).forEach(function(p){
        var g = clientOf(p.taskId) || p.taskId;
        if(!groups[g]){ groups[g] = {c:colorOf(p.taskId), ms:0}; order.push(g); }
        groups[g].ms += p.ms;
      });
      var blocks = order.map(function(g){ return groups[g]; }).sort(function(a, b){ return b.ms - a.ms; });
      days.push({key:key, blocks:blocks, ms:sum(blocks)});
    }
    var top = days.reduce(function(n, d){ return Math.max(n, d.ms); }, 4 * 36e5);
    var fmt = function(key, opts){ return dateOf(key).toLocaleDateString(WorkhubPlugin.locale, opts); };
    var range = new Intl.DateTimeFormat(WorkhubPlugin.locale, {day:'numeric', month:'short'});
    var label = monday === mondayOf(today) ? tr('Esta semana') : range.formatRange(dateOf(monday), dateOf(addDays(monday, 6)));
    return '<section class="wh-panel tp-week"><header><div><strong class="wh-big">' + human(sum(days)) + '</strong><p>' + esc(label) + '</p></div><div class="tp-step">' +
      (monday === mondayOf(today) ? '' : button(tr('Esta semana'), 'today')) + iconButton('left', tr('Semana anterior'), 'week', '-7') +
      (monday < mondayOf(today) ? iconButton('right', tr('Semana siguiente'), 'week', '7') : '') + '</div></header><div class="wh-cols">' +
      days.map(function(d){
        return '<button type="button" class="wh-col' + (d.key === st.day ? ' is-selected' : '') + (d.key === today ? ' is-today' : '') + '" data-act="day" data-id="' + d.key + '" aria-pressed="' + (d.key === st.day) +
          '" aria-label="' + esc(fmt(d.key, {weekday:'long', day:'numeric', month:'long'}) + (d.ms ? ', ' + human(d.ms) : '')) + '"><span class="stack">' +
          d.blocks.map(function(b){ return '<i style="--c:' + esc(b.c) + ';height:' + (b.ms / top * 86).toFixed(1) + '%"></i>'; }).join('') + (d.ms ? '<em>' + short(d.ms) + '</em>' : '') +
          '</span><small>' + esc(fmt(d.key, {weekday:'short'}).replace('.', '')) + '</small><b>' + dateOf(d.key).getDate() + '</b></button>';
      }).join('') + '</div></section>';
  }
  /* 1:24, para lo que va encima de una columna. */
  function short(ms){ var m = Math.round(ms / 60000); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); }

  function dayHtml(){
    var list = dayParts(st.day);
    return '<section class="wh-panel tp-day"><header><h2>' + esc(dateOf(st.day).toLocaleDateString(WorkhubPlugin.locale, {weekday:'long', day:'numeric', month:'long'})) + '</h2>' +
      (list.length ? '<p>' + human(sum(list)) + '</p>' : '') + (tasks.length ? button(tr('Añadir tiempo'), 'add') : '') + '</header>' + (list.length ? '<ul class="wh-list">' + list.map(function(p){
        var id = idOf(p.s), client = clientOf(p.taskId);
        return '<li data-row="' + esc(id) + '"><i class="wh-sq" style="--c:' + esc(colorOf(p.taskId)) + '"></i><div class="wh-what"><strong>' + esc(titleOf(p.taskId)) + '</strong><span>' +
          (p.s.live ? tr('En marcha') : hm(p.s.start) + ' – ' + hm(p.s.end)) + (client ? ' · ' + esc(client) : '') + '</span></div>' +
          (p.s.live ? '' : '<div class="tp-ops on-hover">' + iconButton('edit', tr('Editar'), 'edit', id) +
            (st.armed === id ? '<button type="button" class="wh-sure" data-act="del" data-id="' + esc(id) + '">' + tr('¿Seguro?') + '</button>' : iconButton('trash', tr('Eliminar'), 'del', id, 'is-danger')) + '</div>') +
          '<b class="wh-num">' + human(p.ms) + '</b></li>';
      }).join('') + '</ul>' : '<p class="wh-none">' + tr('Sin tiempos este día.') + '</p>') + '</section>';
  }

  /* El total de siempre: una ficha por cliente con sus tareas, de más a menos tiempo. */
  function totalsHtml(){
    var groups = {}, live = running ? Date.now() - running.startedAt : 0, all = Object.assign({}, totals);
    if(running) all[running.taskId] = (all[running.taskId] || 0) + live;
    Object.keys(all).forEach(function(id){
      if(!(all[id] > 0)) return;
      var name = clientOf(id), g = groups[name] = groups[name] || {name:name, ms:0, tasks:[], c:name ? colorOf(id) : OTHER};
      g.ms += all[id];
      g.tasks.push({id:id, ms:all[id]});
    });
    var list = Object.keys(groups).map(function(k){ return groups[k]; }).sort(function(a, b){ return b.ms - a.ms; });
    if(!list.length) return '';
    var only = list.length === 1 && !list[0].name;
    return '<h2 class="tp-title">' + (only ? tr('Por tarea') : tr('Por cliente')) + '</h2><div class="wh-tiles">' + list.map(function(g){
      var open = st.open[g.name], tasksOf = g.tasks.sort(function(a, b){ return b.ms - a.ms; });
      return '<article class="wh-tile tp-client" style="--c:' + esc(g.c) + '"><h3>' + esc(g.name || tr('Sin cliente')) + '</h3><strong class="wh-big">' + human(g.ms) + '</strong><ul>' +
        (open ? tasksOf : tasksOf.slice(0, 3)).map(function(x){ return '<li><span>' + esc(titleOf(x.id)) + '</span><b>' + human(x.ms) + '</b></li>'; }).join('') + '</ul>' +
        (tasksOf.length > 3 ? '<button type="button" class="tp-more" data-act="more" data-id="' + esc(g.name) + '" aria-expanded="' + !!open + '">' + (open ? tr('Ver menos') : tr('Ver {n} más', {n:tasksOf.length - 3})) + '</button>' : '') + '</article>';
    }).join('') + '</div><footer class="tp-foot">' + (sessions.length ? button(tr('Descargar CSV'), 'csv') : '') +
      button(st.armed === 'reset' ? tr('¿Seguro?') : tr('Borrar todos los tiempos'), 'reset', st.armed === 'reset' ? 'is-danger' : '') + '</footer>';
  }

  function render(){
    if(!st.day) st.day = keyOf(Date.now());
    var f = document.activeElement, sel = f && f !== document.body && (f.id ? '#' + f.id : f.getAttribute('data-act') ? '[data-act="' + f.getAttribute('data-act') + '"][data-id="' + CSS.escape(f.getAttribute('data-id') || '') + '"]' : '');
    var caret = f && f.id === 'q' ? f.selectionStart : null;
    var scroll = (document.getElementById('picks') || {}).scrollTop || 0;
    app.className = 'wh-app';
    app.innerHTML = '<h1 class="tp-hidden">' + tr('Temporizador') + '</h1>' +
      '<div class="tp-top">' + clockHtml() + pickHtml() + '</div><div class="tp-mid">' + weekHtml() + dayHtml() + '</div>' + totalsHtml();
    document.getElementById('picks').scrollTop = scroll;
    var el = sel && app.querySelector(sel);
    if(el){ el.focus({preventScroll:true}); if(caret != null) el.setSelectionRange(caret, caret); }
    clearInterval(tick);
    if(running){ beat(); tick = setInterval(beat, 1000); }
  }
  /* Cada segundo, la esfera; cada minuto, el resto (si no se está escribiendo). */
  var lastMinute = 0;
  function beat(){
    if(!running) return;
    var ms = Date.now() - running.startedAt, c = document.getElementById('clock'), s = Math.floor(ms / 1000);
    if(c) c.textContent = hms(ms);
    Array.prototype.forEach.call(app.querySelectorAll('.tp-dial path'), function(p, i){ p.classList.toggle('is-on', i <= s % 60); });
    var minute = Math.floor(s / 60);
    if(minute !== lastMinute){
      lastMinute = minute;
      if(document.activeElement !== document.getElementById('q')) render();
    }
  }

  /* ---------- Cambios ---------- */
  /* Lo que no se deshace pide un segundo clic durante unos segundos. */
  function sure(id){
    clearTimeout(armedTimer);
    if(st.armed === id){ st.armed = ''; return true; }
    st.armed = id;
    armedTimer = setTimeout(function(){ st.armed = ''; render(); }, 4000);
    render();
    return false;
  }
  function addTotal(id, ms){
    totals[id] = (totals[id] || 0) + ms;
    if(totals[id] < 1000) delete totals[id];
  }
  function saveTimes(){
    sessions.sort(function(a, b){ return a.start - b.start; });
    if(sessions.length > MAX_SESSIONS) sessions = sessions.slice(-MAX_SESSIONS);
    render();
    return Promise.all([wh.storage.set('totals', totals), wh.storage.set('sessions', sessions)]).catch(fail);
  }
  function removeSession(s){
    sessions = sessions.filter(function(x){ return x !== s; });
    addTotal(s.taskId, s.start - s.end);
  }

  /* Añadir un tiempo a mano o corregir uno guardado. */
  function timeForm(old, v, notice){
    if(!v){
      var today = st.day === keyOf(Date.now());
      v = old ? {task:old.taskId, day:[keyOf(old.start)], start:hm(old.start), minutes:Math.max(1, Math.round((old.end - old.start) / 60000))}
        : {task:'', day:[st.day], start:today && new Date().getHours() > 0 ? hm(Date.now() - 36e5) : '09:00', minutes:60};
    }
    var options = tasks.slice().sort(function(a, b){ return isDone(a) - isDone(b) || (a.cliente || '').localeCompare(b.cliente || '', WorkhubPlugin.lang) || a.title.localeCompare(b.title, WorkhubPlugin.lang); })
      .map(function(t){ return {value:t.id, label:((t.cliente ? t.cliente + ' · ' : '') + t.title).slice(0, 160)}; });
    if(old) options = [{value:old.taskId, label:(options.filter(function(o){ return o.value === old.taskId; })[0] || {label:tr('Tarea eliminada')}).label}].concat(options.filter(function(o){ return o.value !== old.taskId; }));
    return wh.ui.form({title:old ? tr('Corregir tiempo') : tr('Añadir tiempo'), submit:tr('Guardar'), cancel:tr('Cancelar'), notice:notice || '', fields:[
      {key:'task', type:'select', label:tr('Tarea'), value:v.task, options:options.slice(0, 100)},
      {key:'minutes', type:'number', label:tr('Duración'), unit:'min', min:1, max:1440, step:1, value:v.minutes},
      {key:'start', type:'text', label:tr('Empezó a las'), value:v.start, placeholder:'09:30', maxlength:5},
      {key:'day', type:'dates', label:tr('Día'), value:v.day, max:1}
    ]}).then(function(r){
      if(!r) return;
      var time = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(String(r.start).trim());
      if(!time) return timeForm(old, r, tr('Escribe la hora así: 09:30'));
      var from = dateOf(r.day[0]);
      from.setHours(+time[1], +time[2]);
      var start = from.getTime(), end;
      /* Sin tocar la hora ni la duración, se conservan los segundos que tenía. */
      if(old && hm(old.start) === hm(start) && keyOf(old.start) === r.day[0]) start = old.start;
      end = old && start === old.start && Math.max(1, Math.round((old.end - old.start) / 60000)) === r.minutes ? old.end : start + r.minutes * 60000;
      if(end > Date.now() + 60000) return timeForm(old, r, tr('Ese tiempo terminaría en el futuro. Revisa el día, la hora y la duración.'));
      if(old) removeSession(byId(idOf(old)) || old);
      sessions.push({taskId:r.task, start:start, end:end});
      addTotal(r.task, end - start);
      st.day = r.day[0];
      return saveTimes();
    }).catch(fail);
  }

  function csv(){
    /* Un texto que empieza como una fórmula se protege: una hoja de cálculo lo ejecutaría. */
    var cell = function(v){ v = String(v == null ? '' : v); return '"' + (/^[=+\-@\t]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"'; };
    var rows = [[tr('Día'), tr('Inicio'), tr('Fin'), tr('Minutos'), tr('Tarea'), tr('Cliente')]].concat(sessions.map(function(s){
      return [keyOf(s.start), hm(s.start), hm(s.end), Math.round((s.end - s.start) / 60000), titleOf(s.taskId), clientOf(s.taskId)];
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(function(r){ return r.map(cell).join(';'); }).join('\r\n')], {type:'text/csv;charset=utf-8'}));
    a.download = tr('tiempos') + '-' + keyOf(Date.now()) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }

  function saved(id, ms){
    var t = task(id);
    wh.ui.toast(t ? tr('Guardado: {time} en «{task}»', {time:human(ms), task:t.title}) : tr('Guardado: {time}', {time:human(ms)}));
  }
  function act(name, id){
    var today = keyOf(Date.now()), prev = running && running.taskId;
    switch(name){
      case 'start':
        st.q = ''; st.day = today;
        /* Cambiar de tarea guarda antes lo que llevaba la otra. */
        stop().then(function(ms){ if(prev) saved(prev, ms); return start(id); }).then(render).catch(fail);
        return;
      case 'stop': st.day = today; stop().then(function(ms){ saved(prev, ms); }).catch(fail); break;
      case 'plus': case 'less':
        running.startedAt = Math.min(Date.now(), running.startedAt + (name === 'plus' ? -3e5 : 3e5));
        wh.storage.set('running', running).catch(fail);
        break;
      case 'discard':
        if(!sure('discard')) return;
        running = null; wh.storage.set('running', null).catch(fail);
        break;
      case 'open': wh.ui.openTask(id); return;
      case 'day': st.day = id; break;
      case 'week': st.day = addDays(st.day, +id); if(st.day > today) st.day = today; break;
      case 'today': st.day = today; break;
      case 'more': st.open[id] = !st.open[id]; break;
      case 'add': timeForm(); return;
      case 'edit': if(byId(id)) timeForm(byId(id)); return;
      case 'del': if(sure(id) && byId(id)){ removeSession(byId(id)); saveTimes(); } return;
      case 'csv': csv(); return;
      case 'reset': if(sure('reset')){ totals = {}; sessions = []; saveTimes(); } return;
    }
    render();
  }

  function panel(){
    document.getElementById('status').remove();
    render();
    app.addEventListener('click', function(e){
      var b = e.target.closest('[data-act]');
      if(b) act(b.getAttribute('data-act'), b.getAttribute('data-id') || '');
    });
    app.addEventListener('input', function(e){
      if(e.target.id !== 'q') return;
      st.q = e.target.value;
      document.getElementById('picks').innerHTML = pickListHtml();
    });
    /* Intro en el buscador empieza con la primera. */
    app.addEventListener('keydown', function(e){
      if(e.target.id !== 'q' || e.key !== 'Enter' || !st.q.trim()) return;
      var first = candidates()[0];
      if(first) act('start', first.id);
    });
    wh.on('tasks', function(list){ tasks = list; render(); });
    /* Se inició o paró desde una tarea: releer. */
    wh.on('storage', function(){ load().then(render); });
    wh.on('project', function(){ clearInterval(tick); st = {day:'', q:'', armed:'', open:{}}; loadDoneKeys().then(function(){ return wh.tasks.list(); }).then(function(list){ tasks = list; return load(); }).then(render); });
  }

  WorkhubPlugin.connect(MANIFEST).then(function(client){
    wh = client;
    return loadDoneKeys().then(function(){ return wh.tasks.list(); });
  }).then(function(list){
    tasks = list;
    return load();
  }).then(function(){
    if(wh.isBackground) background();
    else panel();
  }).catch(function(err){
    document.getElementById('status').textContent = err.message === 'not-in-workhub'
      ? tr('Este plugin se abre desde Kanlane (sección Plugins).')
      : tr('No se pudo conectar con Kanlane: {error}', {error:err.message});
  });
})();
