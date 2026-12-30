/* Smart GP: registra las horas de cada tarea al terminarla y las muestra en un
   calendario por día y proyecto.

   Dos instancias de la misma página:
   - segundo plano (context.mode === 'background'): vigila las tareas; cuando una
     pasa a una etapa final, pide con wh.ui.form las horas, los días y el proyecto.
     Lo mismo al completar una subtarea (se puede apagar en el panel). También añade
     «Registrar horas» en la ficha de cada tarea —para la tarea entera o una de sus
     subtareas— y una etiqueta con las horas en las tarjetas.
   - panel (sección Plugins): el calendario, el detalle de cada día, los proyectos y
     las incidencias (vacaciones, bajas, permisos…).

   Datos del proyecto abierto de Kanlane (wh.storage):
     projects   [{id, name, color}]
     log-AAAA-MM [{id, date, hours, project, task, title, sub?, absence?}]   (uno por día y tarea;
                 con sub son las horas de esa subtarea; con absence es una incidencia y lleva
                 el id de su tipo)
     absences   [{id, name, color}]   tipos de incidencia añadidos a mano (los fijos van en ABSENCES)
     absencecolors {id: color}     color elegido para una incidencia fija (sin él, el suyo)
     logged     {idTarea: true}    tareas ya registradas u omitidas (subtareas: «idTarea/idSubtarea»)
     taskhours  {idTarea: horas}   total por tarea (para la etiqueta de la tarjeta)
     taskprojects {idTarea: idProyecto}  proyecto fijado a mano a una tarea: sus horas van siempre ahí
     schedule   [{id, months, hours}]  jornada por periodos de meses
     specialdays {fecha: {hours, name}}  días concretos con otra jornada («AAAA-MM-DD», o «MM-DD»
                 si se repite cada año); mandan sobre el periodo de su mes
     prefs      {project, askSubs, table} el último proyecto usado (las horas siempre empiezan en 0) y
                                   si se pregunta al completar una subtarea (false = no) */
(function(){
  'use strict';

  var MANIFEST = {
    id: 'workhub.smartgp',
    name: 'Smart GP',
    version: '3.0.0',
    description: 'Anota las horas de cada tarea y mira el mes entero en columnas, por día y por proyecto.',
    author: 'Kanlane',
    icon: 'clock',
    color: 172,
    permissions: ['tasks:read', 'storage', 'ui:extend']
  };

  var PALETTE = ['#2F6BFF', '#16A36A', '#E0457B', '#EA6A1F', '#7C5CFF', '#E6A310', '#0E9AA7', '#8B8B94'];
  var GRAY = '#8B8B94';
  var DAY_HOURS = 8;               /* la barra de un día se llena con 8 h */
  var PENDING_DAYS = 45;           /* «terminadas sin horas»: las de los últimos días */
  /* Incidencias fijas (las de la empresa); cada cual añade las suyas aparte. */
  var ABSENCES = [
    {id: 'AC', name: 'A compensar', color: '#EA6A1F'},
    {id: 'BE', name: 'Baja enfermedad', color: '#E0457B'},
    {id: 'BM', name: 'Baja maternidad', color: '#C45AD6'},
    {id: 'CO', name: 'Compensación', color: '#16A36A'},
    {id: 'DS', name: 'Delegados sindicales', color: '#7C5CFF'},
    {id: 'OA', name: 'Otros absentismos', color: '#8B8B94'},
    {id: 'PR', name: 'Permiso retribuido', color: '#E6A310'},
    {id: 'VA', name: 'Vacaciones', color: '#0E9AA7'}
  ];

  var tr = WorkhubPlugin.translations({en:{
    'Registrar horas':'Log hours', 'Proyectos':'Projects',
    'Registrar':'Log', 'Descartar':'Dismiss',
    'Días trabajados':'Days worked',
    'Hoy':'Today', 'Mes anterior':'Previous month', 'Mes siguiente':'Next month',
    'Sin proyecto':'No project', 'Sin registros este día.':'Nothing logged this day.',
    'Editar':'Edit', 'Eliminar':'Delete', '¿Seguro?':'Sure?',
    'Abrir la tarea':'Open task',
    'Horas dedicadas':'Hours spent', 'Proyecto':'Project', 'Descripción':'Description',
    'Ej.: Reunión con el cliente':'E.g. Client meeting',
    'Las horas se reparten a partes iguales entre los días.':'Hours are split evenly across the days.',
    '+ Añadir proyecto…':'+ Add project…', 'Nombre del proyecto':'Project name',
    'Has terminado esta tarea. ¿Cuánto le has dedicado?':'You finished this task. How long did you spend on it?',
    'Has completado esta subtarea. ¿Cuánto le has dedicado?':'You completed this subtask. How long did you spend on it?',
    'Has terminado esta tarea. Ya lleva {h} h registradas: añade solo las que falten.':'You finished this task. It already has {h} h logged: add only what is missing.',
    'Subtarea':'Subtask', 'La tarea entera':'The whole task',
    'Añade horas a mano.':'Add hours by hand.', 'Registro manual':'Manual entry', 'Guardar':'Save', 'Omitir':'Skip', 'Pon 0 si ya tienes sus horas registradas.':'Enter 0 if its hours are already logged.', 'Sin horas nuevas para «{t}»':'No new hours for “{t}”', 'Cancelar':'Cancel',
    '{h} h registradas en {p}':'{h} h logged in {p}',
    'Proyecto de horas':'Hours project', 'Elegir a qué proyecto van siempre las horas de esta tarea':'Choose which project this task\'s hours always go to',
    'Las horas de esta tarea irán siempre a este proyecto.':'This task\'s hours will always go to this project.',
    'Sin fijar':'Not set', 'Sin fijar, se propone el del cliente o el último que usaste.':'If not set, the client\'s project or the last one you used is suggested.',
    'Proyecto fijado: {p}':'Project set: {p}', 'La tarea ya no tiene un proyecto fijado':'The task no longer has a set project',
    'Es el proyecto fijado en esta tarea.':'This is the project set for this task.',
    'Es el último que usaste. Para fijar uno, usa «Proyecto de horas» en la ficha de la tarea.':'This is the last one you used. To set one, use “Hours project” in the task.',
    'Editar registro':'Edit entry', 'Registro eliminado':'Entry deleted',
    'Añadir':'Add',
    'Smart GP: registrar horas':'Smart GP: log hours', 'Abrir Smart GP':'Open Smart GP',
    'Apuntar las horas de esta tarea':'Log the hours of this task',
    'h':'h',
    'No se pudo conectar con Kanlane: {error}':'Could not connect to Kanlane: {error}',
    'Este plugin se abre desde Kanlane (sección Plugins).':'This plugin opens from Kanlane (Plugins section).',
    'Jornada':'Schedule',
    'Añadir periodo':'Add period', 'Sin meses':'No months',
    'Meses':'Months', 'Horas máximas por día':'Maximum hours per day',
    'Vacío = sin límite · 0 = ese día no admite horas':'Empty = no limit · 0 = that day accepts no hours',
    'Días concretos':'Specific days',
    'Aún no hay días concretos.':'No specific days yet.', 'Añadir días':'Add days',
    'Añadir días concretos':'Add specific days', 'Editar día concreto':'Edit specific day',
    'Horas máximas ese día':'Maximum hours that day', '0 = ese día no admite horas.':'0 = that day accepts no hours.',
    'Se repite':'Repeats', 'Solo esa fecha':'Only that date', 'Cada año':'Every year',
    'Nombre (opcional)':'Name (optional)', 'Ej.: Nochebuena':'E.g. Christmas Eve',
    'Jornada guardada':'Schedule saved',
    'El {d} no admite horas (tu jornada lo tiene a 0 h).':'{d} accepts no hours (your schedule has it at 0 h).',
    'El {d} admite como máximo {l} h y ya tiene {u} h: te quedan {f} h.':'{d} allows at most {l} h and already has {u} h: {f} h left.',
    'Ese día: {u} de {l} h (te quedan {f} h).':'That day: {u} of {l} h ({f} h left).',
    'Ese día no admite horas.':'That day accepts no hours.',
    'Incidencias':'Absences', 'Incidencia':'Absence', 'Añadir incidencia':'Add absence',
    'Editar incidencia':'Edit absence', 'Tipo de incidencia':'Absence type', '+ Otra incidencia…':'+ Another absence…',
    'Ej.: Reconocimiento médico':'E.g. Medical check-up', 'Horas por día':'Hours per day', 'Días':'Days', 'Nota (opcional)':'Note (optional)',
    'Vacaciones, bajas, permisos… o la que tú escribas.':'Holidays, sick leave, paid leave… or one you write yourself.',
    'Vacío = el día completo según tu jornada (8 h de lunes a viernes si no hay límite).':'Empty = the full day per your schedule (8 h Monday to Friday if there is no limit).',
    'Ninguno de esos días admite horas según tu jornada. Escribe las horas por día.':'None of those days accept hours per your schedule. Type the hours per day.',
    'Nombre de la incidencia':'Absence name',
    'Smart GP: añadir incidencia':'Smart GP: add absence',
    'A compensar':'To be made up', 'Baja enfermedad':'Sick leave', 'Baja maternidad':'Maternity leave', 'Compensación':'Compensation',
    'Delegados sindicales':'Union representatives', 'Otros absentismos':'Other absences', 'Permiso retribuido':'Paid leave', 'Vacaciones':'Holidays',
    'Terminadas sin horas':'Finished without hours',
    'Listo':'Done',
    'Sin periodos no hay límite de horas.':'Without periods there is no hour limit.',
    'Está en otro periodo: al elegirlo pasa a este':'It is in another period: choosing it moves it here',
    'Todo el año':'All year',
    'Añadir proyecto':'Add project',
    'Aún no hay proyectos.':'No projects yet.',
    'Añadir tipo':'Add type',
    'Color':'Color',
    'Total':'Total',
    'Horas':'Hours',
    'Cambiar jornada':'Change schedule',
    '{u} de {l} h':'{u} of {l} h',
    '{h} h de incidencias':'{h} h of absences',
    '{n} día':'{n} day',
    '{n} días':'{n} days',
    'Preguntar las horas al completar una subtarea':'Ask for hours when a subtask is completed',
    'Cambiar nombre':'Rename',
    'Color de {name}':'Color of {name}',
    'Cambiar color':'Change color',
    'Saturación y brillo':'Saturation and brightness',
    'Tono':'Hue',
    'Código del color':'Color code',
    'Colores':'Colors',
    'A medida':'Custom',
    'Columnas':'Columns',
    'Tabla':'Table',
    '{h} h este mes':'{h} h this month'
  }});

  var wh = null;
  var now = new Date();
  var st = {
    projects: [], absences: [], absenceColors: {}, logged: {}, taskHours: {}, taskProjects: {}, prefs: {project: ''}, schedule: [], specialDays: {},
    tasks: [], doneKeys: [],
    month: {y: now.getFullYear(), m: now.getMonth()}, selected: '',
    view: 'month', focus: '', entries: [], armed: '', editing: '', pick: null, newColor: '', newName: ''
  };
  var queue = Promise.resolve();

  /* ---------- Utilidades ---------- */

  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]; });
  }
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function ymd(d){ return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today(){ return ymd(new Date()); }
  function monthKey(y, m){ return y + '-' + pad(m + 1); }
  function round2(n){ return Math.round(n * 100) / 100; }
  function fmt(h){ return round2(h).toLocaleString(WorkhubPlugin.locale, {maximumFractionDigits: 2}); }
  function newId(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function isHex(c){ return /^#[0-9a-fA-F]{6}$/.test(c || ''); }
  function project(id){ return st.projects.filter(function(p){ return p.id === id; })[0] || null; }
  function projectName(id){ var p = project(id); return p ? p.name : tr('Sin proyecto'); }
  function projectColor(id){ var p = project(id); return p && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : GRAY; }
  /* Incidencias: las fijas y las añadidas a mano. */
  function fixedAbsences(){
    return ABSENCES.map(function(a){ return {id: a.id, name: a.name, color: isHex(st.absenceColors[a.id]) ? st.absenceColors[a.id] : a.color}; });
  }
  function absence(id){ return fixedAbsences().concat(st.absences).filter(function(a){ return a.id === id; })[0] || null; }
  function isFixed(id){ return ABSENCES.some(function(a){ return a.id === id; }); }
  function absenceName(id){ var a = absence(id); return a ? (isFixed(id) ? tr(a.name) : a.name) : tr('Incidencia'); }
  function itemColor(x){ return x && /^#[0-9a-fA-F]{6}$/.test(x.color) ? x.color : GRAY; }
  /* Grupo de un registro en el calendario y el filtro: su proyecto o, si es una incidencia, su tipo. */
  function groupKey(e){ return e.absence ? 'a:' + e.absence : (e.project || '_'); }
  function groupName(k){ return k.slice(0, 2) === 'a:' ? absenceName(k.slice(2)) : k === '_' ? tr('Sin proyecto') : projectName(k); }
  function groupColor(k){ return k.slice(0, 2) === 'a:' ? itemColor(absence(k.slice(2))) : projectColor(k === '_' ? '' : k); }
  /* La lista que se edita en la vista abierta: proyectos o incidencias propias. */
  function coll(){ return st.view === 'absences' ? {key: 'absences', list: st.absences} : {key: 'projects', list: st.projects}; }
  function item(id){ return coll().list.filter(function(x){ return x.id === id; })[0] || null; }
  function fail(err){
    var el = document.getElementById('app');
    el.innerHTML = '<p class="wh-muted">' + esc(err && err.message === 'not-in-workhub'
      ? tr('Este plugin se abre desde Kanlane (sección Plugins).')
      : tr('No se pudo conectar con Kanlane: {error}', {error: err && err.message})) + '</p>';
  }

  /* Reparte las horas entre los días a partes iguales (el último ajusta el resto). */
  function splitHours(total, n){
    var base = Math.floor(total / n * 100) / 100;
    var out = [];
    var sum = 0;
    for(var i = 0; i < n - 1; i++){ out.push(base); sum += base; }
    out.push(round2(total - sum));
    return out;
  }

  /* ---------- Jornada: máximo de horas por día de la semana ---------- */
  /* Cada periodo: {id, months:[1..12], hours:[lun, mar, mié, jue, vie, sáb, dom]}.
     Un valor vacío (null) = sin límite; 0 = ese día no admite horas. Un mes que no
     está en ningún periodo no tiene límite. */

  function weekdayIndex(date){
    var p = date.split('-');
    return (new Date(+p[0], +p[1] - 1, +p[2]).getDay() + 6) % 7;
  }
  function ruleFor(date){
    var m = +date.slice(5, 7);
    return st.schedule.filter(function(r){ return r.months.indexOf(m) !== -1; })[0] || null;
  }
  /* Día concreto con su propia jornada: la clave de esa fecha o, si no, la que se repite cada año. */
  function specialKey(date){
    return st.specialDays[date] ? date : st.specialDays[date.slice(5)] ? date.slice(5) : '';
  }
  function specialFor(date){ return st.specialDays[specialKey(date)] || null; }
  /* «jue, 24 dic 2026», o «24 dic» si se repite cada año. */
  function specialLabel(key){
    var yearly = key.length === 5;
    var p = (yearly ? '2024-' + key : key).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(WorkhubPlugin.locale,
      yearly ? {day: 'numeric', month: 'short'} : {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
  }
  /* Máximo de horas de ese día (Infinity si no hay límite). */
  function limitFor(date){
    var special = specialFor(date);
    if(special) return +special.hours;
    var r = ruleFor(date);
    if(!r) return Infinity;
    var v = r.hours[weekdayIndex(date)];
    return v == null || v === '' ? Infinity : +v;
  }
  function dateLabel(date){
    var p = date.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(WorkhubPlugin.locale, {weekday: 'short', day: 'numeric', month: 'short'});
  }
  /* Horas de un día completo: su máximo; sin límite, 8 h de lunes a viernes. */
  function fullDay(date){
    var limit = limitFor(date);
    if(limit !== Infinity) return limit;
    return weekdayIndex(date) < 5 ? DAY_HOURS : 0;
  }
  /* Horas ya registradas en esos días (sin contar el registro ignoreId, si se edita). */
  function usedOn(dates, ignoreId){
    var months = {};
    dates.forEach(function(d){ months[d.slice(0, 7)] = true; });
    return Promise.all(Object.keys(months).map(function(k){ return get('log-' + k, []); })).then(function(lists){
      var map = {};
      lists.forEach(function(l){
        l.forEach(function(e){ if(e.id !== ignoreId) map[e.date] = round2((map[e.date] || 0) + e.hours); });
      });
      return map;
    });
  }
  /* perDay: [{date, hours}] → los días que se pasarían del máximo. */
  function violations(perDay, used){
    var out = [];
    perDay.forEach(function(x){
      var limit = limitFor(x.date);
      if(limit === Infinity) return;
      var u = used[x.date] || 0;
      if(u + x.hours > limit + 0.001) out.push({date: x.date, limit: limit, used: u, free: Math.max(0, round2(limit - u))});
    });
    return out;
  }
  function violationText(v){
    return v.limit === 0
      ? tr('El {d} no admite horas (tu jornada lo tiene a 0 h).', {d: dateLabel(v.date)})
      : tr('El {d} admite como máximo {l} h y ya tiene {u} h: te quedan {f} h.', {d: dateLabel(v.date), l: fmt(v.limit), u: fmt(v.used), f: fmt(v.free)});
  }
  /* Pista para un solo día: cuánto queda. */
  function limitHint(date, used){
    var limit = limitFor(date);
    if(limit === Infinity) return '';
    if(limit === 0) return tr('Ese día no admite horas.');
    return tr('Ese día: {u} de {l} h (te quedan {f} h).', {u: fmt(used[date] || 0), l: fmt(limit), f: fmt(Math.max(0, limit - (used[date] || 0)))});
  }
  /* «Todo el año», «enero – junio, septiembre» (los meses seguidos se agrupan). */
  function monthsLabel(r){
    if(!r.months.length) return tr('Sin meses');
    if(r.months.length === 12) return tr('Todo el año');
    var name = function(m){ return new Intl.DateTimeFormat(WorkhubPlugin.locale, {month: 'long'}).format(new Date(2024, m - 1, 1)); };
    var list = r.months.slice().sort(function(a, b){ return a - b; });
    var parts = [];
    for(var i = 0; i < list.length; i++){
      var from = list[i];
      while(list[i + 1] === list[i] + 1) i++;
      parts.push(from === list[i] ? name(from) : name(from) + ' – ' + name(list[i]));
    }
    return parts.join(', ');
  }

  /* ---------- Datos ---------- */

  function get(key, dflt){ return wh.storage.get(key).then(function(v){ return v == null ? dflt : v; }); }
  function set(key, value){ return wh.storage.set(key, value); }
  /* Todas las escrituras de una en una: leen y reescriben el mismo documento. */
  function serial(fn){
    var run = queue.then(fn);
    queue = run.catch(function(){});
    return run;
  }

  /* Sube al cambiar una preferencia: una lectura empezada antes no la pisa con la de antes. */
  var prefsRev = 0;

  function loadBase(){
    var rev = prefsRev;
    return Promise.all([get('projects', []), get('logged', {}), get('taskhours', {}), get('prefs', {project: ''}), get('schedule', []), get('absences', []), get('taskprojects', {}), get('absencecolors', {}), get('specialdays', {})]).then(function(r){
      st.projects = r[0]; st.logged = r[1]; st.taskHours = r[2]; if(rev === prefsRev) st.prefs = r[3]; st.schedule = r[4]; st.absences = r[5]; st.taskProjects = r[6]; st.absenceColors = r[7]; st.specialDays = r[8];
    });
  }
  function loadMonth(){
    var key = monthKey(st.month.y, st.month.m);
    /* Si entre tanto se pasó a otro mes, esta lectura ya no vale. */
    return get('log-' + key, []).then(function(a){ if(key === monthKey(st.month.y, st.month.m)) st.entries = a; });
  }
  function loadDone(){
    return wh.statuses().then(function(list){
      st.doneKeys = list.filter(function(s){ return s.done; }).map(function(s){ return s.key; });
    });
  }
  function isDone(t){ return st.doneKeys.indexOf(t.status) !== -1; }
  function taskById(id){ return st.tasks.filter(function(t){ return t.id === id; })[0] || null; }

  /* Guarda registros nuevos (repartidos por mes) y actualiza el total de cada tarea. */
  function addEntries(list){
    return serial(function(){
      var byMonth = {};
      list.forEach(function(e){ (byMonth[e.date.slice(0, 7)] = byMonth[e.date.slice(0, 7)] || []).push(e); });
      return Promise.all(Object.keys(byMonth).map(function(k){
        return get('log-' + k, []).then(function(arr){ return set('log-' + k, arr.concat(byMonth[k])); });
      })).then(function(){
        list.forEach(function(e){ if(e.task) st.taskHours[e.task] = round2((st.taskHours[e.task] || 0) + e.hours); });
        return set('taskhours', st.taskHours);
      });
    });
  }

  /* El proyecto elegido en el formulario: uno existente o uno nuevo ({new, color}). */
  function resolveProject(v){
    if(v && typeof v === 'object'){
      return serial(function(){
        var p = {id: newId(), name: v.new, color: v.color || PALETTE[st.projects.length % PALETTE.length]};
        st.projects.push(p);
        return set('projects', st.projects).then(function(){ return p.id; });
      });
    }
    return Promise.resolve(v || '');
  }

  /* La incidencia elegida en el formulario: una existente o una nueva ({new, color}). */
  function resolveAbsence(v){
    if(v && typeof v === 'object'){
      return serial(function(){
        var a = {id: newId(), name: v.new, color: v.color || PALETTE[st.absences.length % PALETTE.length]};
        st.absences.push(a);
        return set('absences', st.absences).then(function(){ return a.id; });
      });
    }
    return Promise.resolve(v || 'VA');
  }

  /* ---------- Formularios (los dibuja Kanlane) ---------- */

  /* zero: se admite 0 (al terminar una tarea: ya tenía sus horas). */
  function hoursField(value, zero){
    return {key: 'hours', type: 'number', label: tr('Horas dedicadas'), unit: 'h', min: zero ? 0 : 0.25, max: 500, step: 0.25, value: value != null ? value : 0};
  }
  /* value: id de un proyecto, o {new, color} si se había escrito uno nuevo y se vuelve a abrir. */
  function projectField(value){
    var isNew = value && typeof value === 'object';
    return {
      key: 'project', type: 'select', label: tr('Proyecto'), value: isNew ? '__new__' : (value || ''),
      newName: isNew ? value.new : '', newColorValue: isNew ? value.color : '',
      options: st.projects.map(function(p){ return {value: p.id, label: p.name}; }),
      allowNew: true, newLabel: tr('+ Añadir proyecto…'), newPlaceholder: tr('Nombre del proyecto'), newColor: true
    };
  }

  /* Proyecto fijado en la tarea, o '' (también si ese proyecto ya se ha eliminado). */
  function fixedProject(task){
    var id = task ? st.taskProjects[task.id] : '';
    return id && project(id) ? id : '';
  }

  /* Fija (o quita) el proyecto al que van siempre las horas de una tarea. */
  function assignProject(task){
    var field = projectField(fixedProject(task) || (st.projects.length ? '_' : ''));
    if(st.projects.length) field.options.unshift({value: '_', label: tr('Sin fijar')});
    field.hint = tr('Sin fijar, se propone el del cliente o el último que usaste.');
    return wh.ui.form({
      title: tr('Proyecto de horas'), subtitle: task.title,
      intro: tr('Las horas de esta tarea irán siempre a este proyecto.'),
      submit: tr('Guardar'), cancel: tr('Cancelar'), fields: [field]
    }).then(function(v){
      if(!v) return false;
      return resolveProject(v.project === '_' ? '' : v.project).then(function(pid){
        return serial(function(){
          /* Se relee: el panel y el segundo plano escriben el mismo dato. */
          return get('taskprojects', {}).then(function(map){
            if(pid) map[task.id] = pid; else delete map[task.id];
            st.taskProjects = map;
            return set('taskprojects', map);
          });
        }).then(function(){
          wh.ui.toast(pid ? tr('Proyecto fijado: {p}', {p: projectName(pid)}) : tr('La tarea ya no tiene un proyecto fijado'), {type: 'important'});
          return true;
        });
      });
    });
  }

  /* Clave de una subtarea en `logged`. */
  function subKey(taskId, subId){ return taskId + '/' + subId; }
  function subsOf(task){ return task && Array.isArray(task.checklist) ? task.checklist : []; }
  function subById(task, id){ return subsOf(task).filter(function(c){ return c.id === id; })[0] || null; }

  /* task: la tarea terminada; null para apuntar horas a mano. dates: días por defecto.
     state.sub: el id de la subtarea a la que van las horas ('_' o nada = la tarea entera);
     state.asked: se abre porque se acaba de completar esa subtarea. */
  function logTask(task, dates, state, notice){
    state = state || {};
    var subs = subsOf(task);
    var logged = task ? (st.taskHours[task.id] || 0) : 0;
    /* El proyecto fijado en la tarea; si no hay, el que se llama igual que su cliente; si no, el último usado. */
    var fixed = fixedProject(task);
    var byClient = task && task.cliente ? st.projects.filter(function(p){ return p.name.toLowerCase() === task.cliente.toLowerCase(); })[0] : null;
    var days = state.days || (dates && dates.length ? dates : [today()]);
    return usedOn(days).then(function(used){
      var hoursField_ = hoursField(state.hours != null ? state.hours : 0, !!task);   /* siempre empieza en 0: cada tarea tiene sus horas */
      if(days.length === 1) hoursField_.hint = limitHint(days[0], used);
      if(task) hoursField_.hint = ((hoursField_.hint || '') + ' ' + tr('Pon 0 si ya tienes sus horas registradas.')).trim();
      var pf = projectField(state.project !== undefined ? state.project : (fixed || (byClient ? byClient.id : st.prefs.project)));
      if(fixed) pf.hint = tr('Es el proyecto fijado en esta tarea.');
      else if(task && !byClient && project(st.prefs.project)) pf.hint = tr('Es el último que usaste. Para fijar uno, usa «Proyecto de horas» en la ficha de la tarea.');
      var fields = [
        hoursField_,
        {key: 'days', type: 'dates', label: tr('Días trabajados'), value: days, hint: tr('Las horas se reparten a partes iguales entre los días.')},
        pf
      ];
      /* Con subtareas, las horas pueden ir a una de ellas. */
      if(subs.length) fields.unshift({key: 'sub', type: 'select', label: tr('Subtarea'), value: subById(task, state.sub) ? state.sub : '_',
        options: [{value: '_', label: tr('La tarea entera')}].concat(subs.map(function(c){ return {value: c.id, label: c.text || tr('Subtarea')}; }))});
      if(!task) fields.push({key: 'title', type: 'text', label: tr('Descripción'), value: state.title || '', placeholder: tr('Ej.: Reunión con el cliente'), maxlength: 120});
      return wh.ui.form({
        title: tr('Registrar horas'),
        subtitle: task ? task.title : '',
        intro: !task ? tr('Añade horas a mano.')
          : state.asked ? tr('Has completado esta subtarea. ¿Cuánto le has dedicado?')
          : logged > 0 ? tr('Has terminado esta tarea. Ya lleva {h} h registradas: añade solo las que falten.', {h: fmt(logged)})
          : tr('Has terminado esta tarea. ¿Cuánto le has dedicado?'),
        notice: notice || '',
        submit: tr('Guardar'),
        cancel: task ? tr('Omitir') : tr('Cancelar'),
        fields: fields
      });
    }).then(function(v){
      if(!v) return false;
      /* 0 horas: no se apunta nada y no se vuelve a preguntar por ella. */
      if(task && !(v.hours > 0)){
        var subZero = subById(task, v.sub);
        st.logged[subZero ? subKey(task.id, subZero.id) : task.id] = true;
        return set('logged', st.logged).then(function(){
          wh.ui.toast(tr('Sin horas nuevas para «{t}»', {t: task.title}));
          return false;
        });
      }
      var parts = splitHours(v.hours, v.days.length);
      var perDay = v.days.map(function(d, i){ return {date: d, hours: parts[i]}; });
      return usedOn(v.days).then(function(used){
        /* Si algún día se pasa del máximo de la jornada, no se guarda: se avisa y se vuelve a abrir. */
        var bad = violations(perDay, used);
        if(bad.length) return logTask(task, dates, {hours: v.hours, days: v.days, project: v.project, title: v.title, sub: v.sub, asked: state.asked}, bad.map(violationText).join(' '));
        var sub = subById(task, v.sub);
        return resolveProject(v.project).then(function(pid){
          var entries = perDay.map(function(x){
            var e = {id: newId(), date: x.date, hours: x.hours, project: pid, task: task ? task.id : '', title: task ? task.title + (sub ? ' · ' + sub.text : '') : (v.title || tr('Registro manual'))};
            if(sub) e.sub = sub.id;
            return e;
          });
          return addEntries(entries).then(function(){
            if(task) st.logged[sub ? subKey(task.id, sub.id) : task.id] = true;
            /* El proyecto fijado de una tarea no cuenta como «el último usado» para las demás. */
            st.prefs = Object.assign({}, st.prefs, {project: fixed && pid === fixed ? st.prefs.project || '' : pid, askSubs: st.prefs.askSubs !== false});
            return Promise.all([set('logged', st.logged), set('prefs', st.prefs)]);
          }).then(function(){
            wh.ui.toast(tr('{h} h registradas en {p}', {h: fmt(v.hours), p: projectName(pid)}));
            return true;
          });
        });
      });
    });
  }

  /* value: id de una incidencia, o {new, color} si se había escrito una nueva y se vuelve a abrir. */
  function absenceField(value){
    var isNew = value && typeof value === 'object';
    return {
      key: 'absence', type: 'select', label: tr('Tipo de incidencia'), value: isNew ? '__new__' : (value || 'VA'),
      newName: isNew ? value.new : '', newColorValue: isNew ? value.color : '',
      options: ABSENCES.concat(st.absences).map(function(a){ return {value: a.id, label: absenceName(a.id)}; }),
      allowNew: true, newLabel: tr('+ Otra incidencia…'), newPlaceholder: tr('Ej.: Reconocimiento médico'), newColor: true
    };
  }
  function noteField(value){
    return {key: 'title', type: 'text', label: tr('Nota (opcional)'), value: value || '', required: false, maxlength: 120};
  }

  /* Vacaciones, bajas, permisos…: las horas son por día (vacío = el día completo). */
  function logAbsence(dates, state, notice){
    state = state || {};
    var days = state.days || (dates && dates.length ? dates : [today()]);
    return wh.ui.form({
      title: tr('Añadir incidencia'),
      intro: tr('Vacaciones, bajas, permisos… o la que tú escribas.'),
      notice: notice || '',
      submit: tr('Guardar'),
      cancel: tr('Cancelar'),
      fields: [
        absenceField(state.absence),
        {key: 'hours', type: 'number', label: tr('Horas por día'), unit: 'h', min: 0.25, max: 24, step: 0.25, value: state.hours != null ? state.hours : null, required: false,
          hint: tr('Vacío = el día completo según tu jornada (8 h de lunes a viernes si no hay límite).')},
        {key: 'days', type: 'dates', label: tr('Días'), value: days},
        noteField(state.title)
      ]
    }).then(function(v){
      if(!v) return false;
      var again = function(msg){ return logAbsence(dates, {absence: v.absence, hours: v.hours, days: v.days, title: v.title}, msg); };
      /* Sin horas escritas, cada día lleva su jornada; los que no admiten horas (fines de semana) se saltan. */
      var perDay = v.days.map(function(d){ return {date: d, hours: v.hours != null ? v.hours : fullDay(d)}; }).filter(function(x){ return x.hours > 0; });
      if(!perDay.length) return again(tr('Ninguno de esos días admite horas según tu jornada. Escribe las horas por día.'));
      return usedOn(v.days).then(function(used){
        var bad = violations(perDay, used);
        if(bad.length) return again(bad.map(violationText).join(' '));
        return resolveAbsence(v.absence).then(function(aid){
          var entries = perDay.map(function(x){
            return {id: newId(), date: x.date, hours: x.hours, project: '', task: '', title: v.title || '', absence: aid};
          });
          return addEntries(entries).then(function(){
            var total = perDay.reduce(function(n, x){ return n + x.hours; }, 0);
            wh.ui.toast(tr('{h} h registradas en {p}', {h: fmt(total), p: absenceName(aid)}));
            return true;
          });
        });
      });
    });
  }

  function editAbsence(e, state, notice){
    state = state || {};
    return usedOn([e.date], e.id).then(function(used){
      var hf = hoursField(state.hours != null ? state.hours : e.hours);
      hf.label = tr('Horas por día');
      hf.max = 24;
      hf.hint = limitHint(e.date, used);
      return wh.ui.form({
        title: tr('Editar incidencia'), subtitle: dateLabel(e.date), notice: notice || '', submit: tr('Guardar'), cancel: tr('Cancelar'),
        fields: [absenceField(state.absence !== undefined ? state.absence : e.absence), hf, noteField(state.title !== undefined ? state.title : e.title)]
      }).then(function(v){
        if(!v) return;
        var bad = violations([{date: e.date, hours: v.hours}], used);
        if(bad.length) return editAbsence(e, {absence: v.absence, hours: v.hours, title: v.title}, bad.map(violationText).join(' '));
        return resolveAbsence(v.absence).then(function(aid){
          return serial(function(){
            var key = 'log-' + e.date.slice(0, 7);
            return get(key, []).then(function(arr){
              arr.forEach(function(x){ if(x.id === e.id){ x.hours = v.hours; x.absence = aid; x.title = v.title || ''; } });
              return set(key, arr);
            });
          });
        });
      });
    });
  }

  /* Días concretos con otra jornada. key: el que se edita (o nada, para añadir); dates: los ya elegidos. */
  function editSpecial(key, dates){
    var cur = key ? st.specialDays[key] : null;
    var days = dates || (!key ? [] : [key.length === 5 ? st.month.y + '-' + key : key]);
    return wh.ui.form({
      title: cur ? tr('Editar día concreto') : tr('Añadir días concretos'),
      submit: tr('Guardar'),
      cancel: tr('Cancelar'),
      fields: [
        {key: 'hours', type: 'number', label: tr('Horas máximas ese día'), unit: 'h', min: 0, max: 24, step: 0.25, value: cur ? cur.hours : null,
          hint: tr('0 = ese día no admite horas.')},
        {key: 'days', type: 'dates', label: tr('Días'), value: days},
        {key: 'repeat', type: 'select', label: tr('Se repite'), value: key && key.length === 5 ? 'year' : 'once',
          options: [{value: 'once', label: tr('Solo esa fecha')}, {value: 'year', label: tr('Cada año')}]},
        {key: 'name', type: 'text', label: tr('Nombre (opcional)'), value: cur ? cur.name || '' : '', placeholder: tr('Ej.: Nochebuena'), required: false, maxlength: 60}
      ]
    }).then(function(v){
      if(!v) return;
      return serial(function(){
        return get('specialdays', {}).then(function(map){
          if(key) delete map[key];
          v.days.forEach(function(d){
            /* Si pasa a repetirse cada año, la de esa misma fecha sobra (mandaría sobre la nueva). */
            if(v.repeat === 'year') delete map[d];
            map[v.repeat === 'year' ? d.slice(5) : d] = {hours: round2(v.hours), name: v.name || ''};
          });
          return set('specialdays', map);
        });
      }).then(function(){ wh.ui.toast(tr('Jornada guardada')); });
    });
  }

  function deleteSpecial(key){
    return serial(function(){
      return get('specialdays', {}).then(function(map){ delete map[key]; return set('specialdays', map); });
    });
  }

  function editEntry(id, state, notice){
    var e = st.entries.filter(function(x){ return x.id === id; })[0];
    if(!e) return Promise.resolve();
    if(e.absence) return editAbsence(e);
    state = state || {};
    return usedOn([e.date], id).then(function(used){
      var hf = hoursField(state.hours != null ? state.hours : e.hours);
      hf.hint = limitHint(e.date, used);
      return wh.ui.form({
        title: tr('Editar registro'), subtitle: e.title, notice: notice || '', submit: tr('Guardar'), cancel: tr('Cancelar'),
        fields: [hf, projectField(state.project !== undefined ? state.project : e.project)]
      }).then(function(v){
        if(!v) return;
        var bad = violations([{date: e.date, hours: v.hours}], used);
        if(bad.length) return editEntry(id, {hours: v.hours, project: v.project}, bad.map(violationText).join(' '));
        return resolveProject(v.project).then(function(pid){
          return serial(function(){
            var key = 'log-' + e.date.slice(0, 7);
            return get(key, []).then(function(arr){
              arr.forEach(function(x){ if(x.id === id){ x.hours = v.hours; x.project = pid; } });
              if(e.task) st.taskHours[e.task] = Math.max(0, round2((st.taskHours[e.task] || 0) + v.hours - e.hours));
              return Promise.all([set(key, arr), set('taskhours', st.taskHours)]);
            });
          });
        });
      });
    });
  }

  function deleteEntry(id){
    var e = st.entries.filter(function(x){ return x.id === id; })[0];
    if(!e) return Promise.resolve();
    return serial(function(){
      var key = 'log-' + e.date.slice(0, 7);
      return get(key, []).then(function(arr){
        if(e.task) st.taskHours[e.task] = Math.max(0, round2((st.taskHours[e.task] || 0) - e.hours));
        return Promise.all([set(key, arr.filter(function(x){ return x.id !== id; })), set('taskhours', st.taskHours)]);
      });
    }).then(function(){ wh.ui.toast(tr('Registro eliminado')); });
  }

  /* ================= PANEL ================= */
  /* «Horas» es el mes en columnas (o en tabla) y el detalle del día; «Jornada», «Proyectos» e
     «Incidencias», lo que se configura. Cada cosa es un panel o una ficha de su color, y se edita en
     su sitio. */

  function icon(path, size){
    return '<svg viewBox="0 0 24 24" width="' + (size || 15) + '" height="' + (size || 15) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }
  var ICON = {
    left: icon('<path d="M15 18l-6-6 6-6"/>', 16),
    right: icon('<path d="M9 18l6-6-6-6"/>', 16),
    edit: icon('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    trash: icon('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>'),
    check: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 13),
    close: icon('<path d="M18 6L6 18M6 6l12 12"/>')
  };

  function button(label, act, cls, attrs){
    return '<button type="button" class="wh-btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (attrs || '') + '>' + esc(label) + '</button>';
  }
  function iconButton(name, label, act, id, attrs){
    return '<button type="button" class="sg-icon' + (name === 'trash' ? ' is-danger' : '') + '" data-act="' + act + '" data-id="' + esc(id) + '" aria-label="' + esc(label) + '" title="' + esc(label) + '"' + (attrs || '') + '>' + ICON[name] + '</button>';
  }
  /* Eliminar pide un segundo clic: el icono pasa a «¿Seguro?». */
  function deleteButton(act, id){
    return st.armed === id
      ? '<button type="button" class="sg-sure" data-act="' + act + '" data-id="' + esc(id) + '">' + tr('¿Seguro?') + '</button>'
      : iconButton('trash', tr('Eliminar'), act, id);
  }
  function dateOf(key){ var p = key.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function dot(color, absence){ return '<i class="sg-dot' + (absence ? ' is-absence' : '') + '" style="--c:' + esc(color) + '"></i>'; }
  function isAbsenceKey(k){ return k.slice(0, 2) === 'a:'; }
  function taskTitle(id, title){
    return id && taskById(id)
      ? '<button type="button" class="sg-open" data-act="open-task" data-id="' + esc(id) + '" title="' + esc(tr('Abrir la tarea')) + '">' + esc(title) + '</button>'
      : esc(title);
  }
  function sumHours(list){ return list.reduce(function(n, e){ return n + e.hours; }, 0); }

  /* ---------- El mes ---------- */
  /* Un mismo mes, de dos formas (prefs.table): en columnas, con un bloque por proyecto y la jornada de
     fondo, o en tabla, con el número exacto de cada proyecto y día. Pulsar un día lo detalla debajo. */

  function monthDays(){
    var out = [];
    var n = new Date(st.month.y, st.month.m + 1, 0).getDate();
    for(var d = 1; d <= n; d++){
      var key = monthKey(st.month.y, st.month.m) + '-' + pad(d);
      var limit = limitFor(key);
      out.push({n: d, key: key, limit: limit, special: specialFor(key),
        cls: (weekdayIndex(key) > 4 || limit === 0 ? ' is-off' : '') + (key === st.selected ? ' is-selected' : '') + (key === today() ? ' is-today' : '')});
    }
    return out;
  }

  /* Las horas del mes por proyecto o incidencia y por día. */
  function monthData(){
    var hours = {}, totals = {};
    st.entries.forEach(function(e){
      var k = groupKey(e);
      hours[k] = hours[k] || {};
      hours[k][e.date] = (hours[k][e.date] || 0) + e.hours;
      totals[e.date] = (totals[e.date] || 0) + e.hours;
    });
    /* Primero los proyectos y después las incidencias; en cada grupo, de más a menos horas. */
    var keys = Object.keys(hours).sort(function(a, b){ return isAbsenceKey(a) - isAbsenceKey(b) || sumMap(hours[b]) - sumMap(hours[a]); });
    if(keys.indexOf(st.focus) === -1) st.focus = '';
    return {days: monthDays(), hours: hours, totals: totals, keys: keys};
  }
  function sumMap(map){ return Object.keys(map).reduce(function(n, k){ return n + map[k]; }, 0); }
  function isOver(d, h){ return h > d.limit + 0.001; }
  function narrowDay(d){ return esc(new Intl.DateTimeFormat(WorkhubPlugin.locale, {weekday: 'narrow'}).format(dateOf(d.key))); }
  function fullDay(d){
    return dateOf(d.key).toLocaleDateString(WorkhubPlugin.locale, {weekday: 'long', day: 'numeric', month: 'long'}) + (d.special && d.special.name ? ', ' + d.special.name : '');
  }

  function chartHtml(data){
    var top = data.days.reduce(function(n, d){ return Math.max(n, d.limit === Infinity ? 0 : d.limit, data.totals[d.key] || 0); }, 8);
    var pct = function(h){ return (h / top * 100).toFixed(2) + '%'; };
    return '<div class="sg-scroll" tabindex="-1"><div class="sg-chart">' + data.days.map(function(d){
      var total = data.totals[d.key] || 0;
      return '<button type="button" class="sg-col' + d.cls + '" data-act="day" data-date="' + d.key + '" aria-pressed="' + (d.key === st.selected) + '" aria-label="' + esc(fullDay(d) + (total ? ', ' + fmt(total) + ' h' : '')) + '" title="' + esc(fullDay(d)) + '">' +
        '<span class="sg-bar">' + (d.limit !== Infinity && d.limit ? '<i class="sg-track" style="height:' + pct(d.limit) + '"></i>' : '') +
        '<span class="sg-stack">' + data.keys.filter(function(k){ return data.hours[k][d.key]; }).map(function(k){
          return '<i class="' + (isAbsenceKey(k) ? 'is-absence' : '') + (st.focus && st.focus !== k ? ' is-dim' : '') + '" style="--c:' + esc(groupColor(k)) + ';height:' + pct(data.hours[k][d.key]) + '"></i>';
        }).join('') + (total ? '<em' + (isOver(d, total) ? ' class="is-over"' : '') + '>' + fmt(total) + '</em>' : '') + '</span></span>' +
        '<small>' + narrowDay(d) + '</small><b>' + d.n + '</b></button>';
    }).join('') + '</div></div>';
  }

  function sheetHtml(data){
    var days = data.days;
    var row = function(cls, label, cell, total){
      return '<tr class="' + cls + '"><th scope="row">' + label + '</th>' + days.map(function(d){
        return '<td class="d' + d.cls + '" data-act="day" data-date="' + d.key + '">' + cell(d) + '</td>';
      }).join('') + '<td class="t">' + total + '</td></tr>';
    };
    var head = '<tr><th scope="col">' + tr('Proyecto') + '</th>' + days.map(function(d){
      return '<th scope="col" class="d' + d.cls + '"><button type="button" data-act="day" data-date="' + d.key + '" aria-pressed="' + (d.key === st.selected) + '" aria-label="' + esc(fullDay(d)) + '" title="' + esc(fullDay(d)) + '">' +
        '<small>' + narrowDay(d) + '</small><b>' + d.n + '</b></button></th>';
    }).join('') + '<th scope="col" class="t">' + tr('Total') + '</th></tr>';
    var body = data.keys.map(function(k){
      return row(st.focus && st.focus !== k ? 'is-dim' : '', '<span class="p">' + dot(groupColor(k), isAbsenceKey(k)) + '<span title="' + esc(groupName(k)) + '">' + esc(groupName(k)) + '</span></span>',
        function(d){ return data.hours[k][d.key] ? '<i style="--c:' + esc(groupColor(k)) + '">' + fmt(data.hours[k][d.key]) + '</i>' : ''; }, fmt(sumMap(data.hours[k])));
    }).join('');
    var limits = days.filter(function(d){ return d.limit !== Infinity; });
    return '<div class="sg-scroll" tabindex="-1"><table class="sg-sheet"><thead>' + head + '</thead><tbody>' + body + '</tbody><tfoot>' +
      row('is-total', tr('Total'), function(d){
        var h = data.totals[d.key];
        return h ? '<span' + (isOver(d, h) ? ' class="is-over"' : '') + '>' + fmt(h) + '</span>' : '';
      }, fmt(sumMap(data.totals))) +
      (limits.length ? row('is-limit', tr('Jornada'), function(d){
        return d.limit === Infinity ? '' : d.special ? '<b>' + fmt(d.limit) + '</b>' : fmt(d.limit);
      }, fmt(limits.reduce(function(n, d){ return n + d.limit; }, 0))) : '') + '</tfoot></table></div>';
  }

  /* Los proyectos del mes, cada uno con su color y sus horas: son también la leyenda, y pulsar uno
     deja los demás en segundo plano. */
  function groupsHtml(data){
    if(!data.keys.length) return '';
    return '<div class="sg-groups">' + data.keys.map(function(k){
      return '<button type="button" class="sg-tile" style="--c:' + esc(groupColor(k)) + '" data-act="focus" data-id="' + esc(k) + '" aria-pressed="' + (st.focus === k) + '">' +
        '<span class="p">' + dot(groupColor(k), isAbsenceKey(k)) + '<span>' + esc(groupName(k)) + '</span></span><strong>' + fmt(sumMap(data.hours[k])) + '<small> h</small></strong></button>';
    }).join('') + '</div>';
  }

  /* Una fila de un panel: algo con su explicación debajo y, a la derecha, un dato y sus acciones. */
  function itemHtml(id, title, sub, value, ops){
    return '<li class="sg-item" data-row="' + esc(id) + '"><div class="sg-what"><strong>' + title + '</strong><span class="p">' + sub + '</span></div>' +
      (value ? '<b class="num">' + value + '</b>' : '') + '<div class="ops">' + ops + '</div></li>';
  }

  /* El día elegido, con todo lo apuntado. */
  function dayHtml(){
    var key = st.selected;
    var list = st.entries.filter(function(e){ return e.date === key; });
    var limit = limitFor(key);
    var special = specialFor(key);
    var h = fmt(sumHours(list));
    return '<section class="sg-panelbox sg-day"><header><h2>' + esc(dateOf(key).toLocaleDateString(WorkhubPlugin.locale, {weekday: 'long', day: 'numeric', month: 'long'})) + '</h2><p>' +
      esc((special && special.name ? special.name + ' · ' : '') + (limit === Infinity ? h + ' h' : tr('{u} de {l} h', {u: h, l: fmt(limit)}))) + '</p></header>' +
      (list.length ? '<ul class="sg-list">' + list.map(function(e){
        var k = groupKey(e);
        return itemHtml(e.id, taskTitle(e.task, e.absence ? (e.title || absenceName(e.absence)) : e.title),
          dot(groupColor(k), !!e.absence) + '<span>' + esc(groupName(k)) + '</span>', fmt(e.hours) + '<small> h</small>',
          iconButton('edit', tr('Editar'), 'edit', e.id) + deleteButton('delete', e.id));
      }).join('') + '</ul>' : emptyRow(tr('Sin registros este día.'))) +
      '<footer>' + button(tr('Añadir incidencia'), 'absence-day') + button(tr('Cambiar jornada'), 'special-day') + '</footer></section>';
  }

  function pendingHtml(){
    var limit = Date.now() - PENDING_DAYS * 864e5;
    var list = st.tasks.filter(function(t){ return isDone(t) && !st.logged[t.id] && (t.updatedAt || 0) > limit; })
      .sort(function(a, b){ return (b.updatedAt || 0) - (a.updatedAt || 0); }).slice(0, 5);
    if(!list.length) return '';
    return '<section class="sg-panelbox"><header><h2>' + tr('Terminadas sin horas') + '</h2></header><ul class="sg-list">' + list.map(function(t){
      return itemHtml(t.id, taskTitle(t.id, t.title), '<span>' + esc(new Date(t.updatedAt).toLocaleDateString(WorkhubPlugin.locale, {day: 'numeric', month: 'short'})) + '</span>', '',
        '<button type="button" class="wh-btn" data-act="pending-log" data-id="' + esc(t.id) + '">' + tr('Registrar') + '</button>' + iconButton('close', tr('Descartar'), 'pending-skip', t.id));
    }).join('') + '</ul></section>';
  }

  /* El resumen del mes: las incidencias no cuentan como trabajo. */
  function summaryHtml(){
    var work = st.entries.filter(function(e){ return !e.absence; });
    var away = sumHours(st.entries) - sumHours(work);
    var dayset = {};
    work.forEach(function(e){ dayset[e.date] = true; });
    var n = Object.keys(dayset).length;
    return '<p class="sg-sum"><strong>' + fmt(sumHours(work)) + '<small> h</small></strong><span>' + esc(tr(n === 1 ? '{n} día' : '{n} días', {n: n}) + (away ? ' · ' + tr('{h} h de incidencias', {h: fmt(away)}) : '')) + '</span></p>';
  }

  /* Cabecera de cada vista, como las de Kanlane: su título, las vistas y una acción. */
  function headHtml(title, extra, action){
    return '<header class="sg-head"><h1>' + title + '</h1>' + (extra || '') + '<nav class="sg-seg sg-tabs" aria-label="Smart GP">' +
      [['month', tr('Horas')], ['schedule', tr('Jornada')], ['projects', tr('Proyectos')], ['absences', tr('Incidencias')]].map(function(t){
        return '<button type="button" data-act="view" data-id="' + t[0] + '"' + (st.view === t[0] ? ' aria-current="page"' : '') + '>' + t[1] + '</button>';
      }).join('') + '</nav>' + (action || '') + '</header>';
  }

  function monthView(){
    var title = new Intl.DateTimeFormat(WorkhubPlugin.locale, {month: 'long', year: 'numeric'}).format(new Date(st.month.y, st.month.m, 1));
    var data = monthData(), table = !!st.prefs.table, pending = pendingHtml();
    var layout = function(id, label, on){ return '<button type="button" data-act="layout" data-id="' + id + '" aria-pressed="' + on + '">' + label + '</button>'; };
    return headHtml(esc(title), '<div class="sg-step"><button type="button" class="sg-icon" data-act="prev" aria-label="' + esc(tr('Mes anterior')) + '">' + ICON.left + '</button>' +
        '<button type="button" class="sg-icon" data-act="next" aria-label="' + esc(tr('Mes siguiente')) + '">' + ICON.right + '</button>' +
        '<button type="button" class="wh-btn" data-act="today">' + tr('Hoy') + '</button></div>', button(tr('Registrar horas'), 'add', 'is-primary')) +
      '<section class="sg-panelbox sg-month"><header>' + summaryHtml() + '<div class="sg-seg">' + layout('chart', tr('Columnas'), !table) + layout('table', tr('Tabla'), table) + '</div></header>' +
      (table ? sheetHtml(data) : chartHtml(data)) + '</section>' + groupsHtml(data) +
      '<div class="sg-below' + (pending ? ' is-two' : '') + '">' + dayHtml() + pending + '</div>';
  }

  /* ---------- Jornada, proyectos e incidencias ---------- */

  function section(title, action, body){
    return '<section class="sg-group"><header><h2>' + title + '</h2>' + action + '</header>' + body + '</section>';
  }
  function emptyRow(text){ return '<p class="sg-empty">' + text + '</p>'; }
  /* El lápiz abre y cierra el editor de su panel. */
  function editToggle(id){ return iconButton('edit', tr('Editar'), 'toggle-edit', id, ' aria-expanded="' + (st.editing === id) + '"'); }
  function doneButton(){ return button(tr('Listo'), 'close-edit'); }
  function dayName(d){ return new Intl.DateTimeFormat(WorkhubPlugin.locale, {weekday: 'short'}).format(new Date(2024, 0, 1 + d)).replace('.', ''); }

  /* Un día de la semana de un periodo: su barra (sobre 12 h) y sus horas; «–», sin límite. */
  function weekBar(h){ return h == null ? 0 : Math.min(100, h / 12 * 100).toFixed(1); }
  function scheduleView(){
    var periods = st.schedule.map(function(r){
      var open = st.editing === r.id;
      return '<article class="sg-panelbox sg-item sg-period' + (open ? ' is-open' : '') + '" data-row="' + esc(r.id) + '"><header><h3 class="sg-cap">' + esc(monthsLabel(r)) + '</h3><div class="ops">' +
        editToggle(r.id) + deleteButton('rule-del', r.id) + '</div></header>' +
        (open ? periodEditor(r) : '') +
        '<div class="sg-week">' + r.hours.map(function(h, d){
          return '<span class="' + (h ? '' : 'is-off') + '"><i><i style="height:' + weekBar(h) + '%"></i></i><b class="num">' + (h == null ? '–' : fmt(h)) + '</b><small>' + esc(dayName(d)) + '</small></span>';
        }).join('') + '</div></article>';
    });
    /* Primero los de cada año («MM-DD») y después las fechas sueltas, por orden. */
    var days = Object.keys(st.specialDays).sort().map(function(key){
      var x = st.specialDays[key];
      return '<li class="sg-panelbox sg-item sg-date" data-row="' + esc(key) + '"><div class="ops">' + iconButton('edit', tr('Editar'), 'special-edit', key) + deleteButton('special-del', key) + '</div>' +
        '<strong class="sg-cap">' + esc(specialLabel(key)) + '</strong><span>' + esc(x.name || '') + '</span><span>' + (key.length === 5 ? tr('Cada año') : tr('Solo esa fecha')) + '</span><b class="num">' + fmt(x.hours) + '<small> h</small></b></li>';
    });
    return headHtml(tr('Jornada')) +
      section(tr('Horas máximas por día'), button(tr('Añadir periodo'), 'rule-add'), periods.length ? '<div class="sg-periods">' + periods.join('') + '</div>' : emptyRow(tr('Sin periodos no hay límite de horas.'))) +
      section(tr('Días concretos'), button(tr('Añadir días'), 'special-add'), days.length ? '<ul class="sg-mosaic">' + days.join('') + '</ul>' : emptyRow(tr('Aún no hay días concretos.')));
  }

  function periodEditor(r){
    var owner = {};
    st.schedule.forEach(function(x){ x.months.forEach(function(m){ owner[m] = x.id; }); });
    var months = '';
    for(var m = 1; m <= 12; m++){
      var on = owner[m] === r.id;
      months += '<button type="button" data-act="month" data-rule="' + esc(r.id) + '" data-m="' + m + '" aria-pressed="' + on + '"' +
        (owner[m] && !on ? ' title="' + esc(tr('Está en otro periodo: al elegirlo pasa a este')) + '"' : '') + '>' +
        esc(new Intl.DateTimeFormat(WorkhubPlugin.locale, {month: 'short'}).format(new Date(2024, m - 1, 1)).replace('.', '')) + '</button>';
    }
    var inputs = '';
    for(var d = 0; d < 7; d++){
      inputs += '<label><span>' + esc(dayName(d)) + '</span><input class="wh-input" type="number" min="0" max="24" step="0.25" inputmode="decimal" ' +
        'data-act="rule-hours" data-rule="' + esc(r.id) + '" data-d="' + d + '" value="' + (r.hours[d] == null ? '' : esc(r.hours[d])) + '"></label>';
    }
    return '<div class="sg-months" role="group" aria-label="' + esc(tr('Meses')) + '">' + months + '</div><div class="sg-dayins">' + inputs + '</div>' +
      '<div class="sg-foot"><p>' + tr('Vacío = sin límite · 0 = ese día no admite horas') + '</p>' + doneButton() + '</div>';
  }

  /* Proyectos o incidencias: una ficha de su color cada uno. El color se cambia en su propio cuadrado
     (swatch) y el nombre, en la misma ficha con el lápiz. De las incidencias fijas solo cambia el color. */
  function collectionView(){
    var abs = st.view === 'absences';
    var label = abs ? tr('Nombre de la incidencia') : tr('Nombre del proyecto');
    var input = function(attrs){ return '<input type="text" class="wh-input sg-name" ' + attrs + ' maxlength="160" placeholder="' + esc(label) + '" aria-label="' + esc(label) + '">'; };
    var hours = monthData().hours;
    var tile = function(p, name, title, ops){
      var h = hours[(abs ? 'a:' : '') + p.id];
      return '<li class="sg-tile sg-item' + (st.pick && st.pick.id === p.id ? ' is-picking' : '') + '" data-row="' + esc(p.id) + '" style="--c:' + esc(itemColor(p)) + '"><div class="sg-tile-top">' + swatch(p.id, itemColor(p), title) +
        '<div class="ops">' + ops + '</div></div>' + name + '<small>' + (h ? tr('{h} h este mes', {h: fmt(sumMap(h))}) : abs && isFixed(p.id) ? esc(p.id) : '') + '</small></li>';
    };
    var items = abs ? fixedAbsences().map(function(a){ return tile(a, '<strong class="nm">' + esc(tr(a.name)) + '</strong>', tr(a.name), ''); }) : [];
    coll().list.forEach(function(p){
      var editing = st.editing === p.id;
      items.push(tile(p, editing ? input('data-act="rename" data-id="' + esc(p.id) + '" value="' + esc(p.name) + '"') : '<strong class="nm">' + esc(p.name) + '</strong>', p.name, editing
        ? doneButton()
        : iconButton('edit', tr('Cambiar nombre'), 'edit-name', p.id) + deleteButton('proj-del', p.id)));
    });
    if(st.editing === 'new'){
      items.unshift(tile({id: 'new', name: label, color: newItemColor()}, input('id="newProject" value="' + esc(st.newName) + '"'), label,
        button(tr('Añadir'), 'proj-add', 'is-primary') + iconButton('close', tr('Cancelar'), 'close-edit', 'new')));
    }
    return headHtml(abs ? tr('Incidencias') : tr('Proyectos'), '', button(abs ? tr('Añadir tipo') : tr('Añadir proyecto'), 'new-item', 'is-primary')) +
      (items.length ? '<ul class="sg-mosaic">' + items.join('') + '</ul>' : emptyRow(tr('Aún no hay proyectos.'))) + (abs ? '' :
      '<label class="sg-panelbox sg-opt"><span>' + tr('Preguntar las horas al completar una subtarea') + '</span><input type="checkbox" role="switch" data-act="ask-subs"' + (st.prefs.askSubs !== false ? ' checked' : '') + '></label>');
  }

  function newItemColor(){ return isHex(st.newColor) ? st.newColor : PALETTE[coll().list.length % PALETTE.length]; }

  /* ---------- Selector de color ---------- */
  /* Un solo panel junto al cuadrado de la fila. «Colores»: una tabla de nueve colores con cinco tonos
     (el central es el de siempre, PALETTE y ABSENCES); un clic guarda y cierra. «A medida»: saturación,
     brillo y tono. Debajo, el código. Lo que se ajusta a mano se ve al momento en la fila y se guarda
     al cerrar (Intro o pulsar fuera); Escape lo deja como estaba.
     st.pick: null, o {id, tab, h: 0–360, s: 0–1, v: 0–1, draft: color sin guardar o ''}. */
  var HUES = ['#2F6BFF', '#0E9AA7', '#16A36A', '#E6A310', '#EA6A1F', '#E0457B', '#C45AD6', '#7C5CFF', '#8B8B94'];
  var TONES = [[255, 0.5], [255, 0.25], [0, 0], [0, 0.25], [0, 0.48]];    /* mezcla con blanco (255) o negro (0) */
  function tone(hex, t){
    return '#' + [1, 3, 5].map(function(i){
      var n = parseInt(hex.slice(i, i + 2), 16);
      return Math.round(n + (t[0] - n) * t[1]).toString(16).padStart(2, '0');
    }).join('').toUpperCase();
  }

  function toHex(c){
    var f = function(n){
      var k = (n + c.h / 60) % 6;
      return Math.round(255 * (c.v - c.v * c.s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0');
    };
    return ('#' + f(5) + f(3) + f(1)).toUpperCase();
  }
  /* Deja h, s y v en c. Un gris no tiene tono: conserva el que hubiera. */
  function setHex(c, hex){
    var r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    var max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if(d) c.h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    c.s = max ? d / max : 0;
    c.v = max;
    return c;
  }
  /* «2f6bff», «#2F6BFF» o «#26f» → «#2F6BFF»; si no es un color, ''. */
  function readHex(text){
    var t = text.trim().replace(/^#/, '');
    if(/^[0-9a-f]{3}$/i.test(t)) t = t.replace(/./g, '$&$&');
    return /^[0-9a-f]{6}$/i.test(t) ? '#' + t.toUpperCase() : '';
  }

  function swatch(id, color, name){
    var p = st.pick && st.pick.id === id ? st.pick : null;
    if(p && p.draft) color = p.draft;
    return '<span class="sg-pick"><button type="button" class="sg-swatch" style="--c:' + esc(color) + '" data-act="pick" data-id="' + esc(id) + '" data-color="' + esc(color) + '" aria-expanded="' + !!p + '" aria-label="' + esc(tr('Color de {name}', {name: name})) + '" title="' + esc(tr('Cambiar color')) + '"></button>' +
      (p ? panelHtml(p, color.toUpperCase()) : '') + '</span>';
  }
  function panelHtml(p, hex){
    var tab = function(k, label){ return '<button type="button" data-act="pick-tab" data-id="' + k + '" aria-pressed="' + (p.tab === k) + '">' + label + '</button>'; };
    var body = p.tab === 'grid'
      ? '<span class="sg-tones">' + TONES.map(function(t){
          return HUES.map(function(h){
            var c = tone(h, t);
            var on = c === hex;
            return '<button type="button" style="--c:' + c + '" data-act="choose-color" data-color="' + c + '" aria-label="' + c + '" title="' + c + '" aria-pressed="' + on + '" tabindex="-1">' + (on ? ICON.check : '') + '</button>';
          }).join('');
        }).join('') + '</span>'
      : '<span class="sg-fine"><span class="sg-sv" tabindex="0" role="slider" data-act="sv" aria-label="' + esc(tr('Saturación y brillo')) + '" aria-valuenow="' + Math.round(p.s * 100) + '" aria-valuetext="' + hex + '"><i></i></span>' +
        '<input class="sg-hue" type="range" min="0" max="360" step="1" value="' + Math.round(p.h) + '" data-act="hue" aria-label="' + esc(tr('Tono')) + '"></span>';
    return '<span class="sg-panel" role="group" aria-label="' + esc(tr('Color')) + '" style="--h:' + p.h + ';--x:' + p.s * 100 + '%;--y:' + (1 - p.v) * 100 + '%;--c:' + hex + '">' +
      '<span class="sg-panel-tabs">' + tab('grid', tr('Colores')) + tab('fine', tr('A medida')) + '</span>' + body +
      '<label class="sg-hex"><i></i><input type="text" maxlength="7" spellcheck="false" autocomplete="off" value="' + hex + '" data-act="hex" aria-label="' + esc(tr('Código del color')) + '"></label></span>';
  }

  /* Abre el panel, o lo cierra con id ''. save: al cerrar, guardar lo que se hubiera ajustado a mano. */
  function openPicker(id, color, save){
    var was = st.pick;
    st.pick = id ? setHex({id: id, tab: 'grid', h: 0, draft: ''}, color) : null;
    if(id && HUES.every(function(h){ return TONES.every(function(t){ return tone(h, t) !== color.toUpperCase(); }); })) st.pick.tab = 'fine';
    if(was && save && was.draft) chooseColor(was.id, was.draft); else render();
    if(id) focusPanel();
  }
  function focusPanel(){
    var panel = document.querySelector('.sg-panel');
    if(!panel) return;
    var cells = panel.querySelectorAll('.sg-tones button');
    var on = panel.querySelector('.sg-tones [aria-pressed="true"]') || cells[HUES.length * 2];
    if(on) on.tabIndex = 0;     /* la tabla es una sola parada del tabulador: dentro, flechas */
    (on || panel.querySelector('.sg-sv')).focus({preventScroll: true});
    panel.scrollIntoView({block: 'nearest'});
  }
  function closePicker(save){
    var id = st.pick.id;
    openPicker('', '', save);
    var el = document.querySelector('.sg-swatch[data-id="' + CSS.escape(id) + '"]');
    if(el) el.focus({preventScroll: true});
  }
  function chooseColor(id, color){
    if(id === 'new'){ st.newColor = color; render(); } else saveProjectColor(id, color);
  }

  /* Retoca el panel sin repintarlo. keepText: se está escribiendo el código, no se toca. */
  function paintPanel(keepText){
    var panel = document.querySelector('.sg-panel');
    if(!panel) return;
    var p = st.pick, hex = p.draft = keepText || toHex(p);
    var sv = panel.querySelector('.sg-sv'), text = panel.querySelector('[data-act="hex"]');
    panel.style.setProperty('--h', p.h);
    panel.style.setProperty('--x', p.s * 100 + '%');
    panel.style.setProperty('--y', (1 - p.v) * 100 + '%');
    panel.style.setProperty('--c', hex);
    if(sv){
      panel.querySelector('.sg-hue').value = Math.round(p.h);
      sv.setAttribute('aria-valuenow', Math.round(p.s * 100));
      sv.setAttribute('aria-valuetext', hex);
    }
    if(!keepText) text.value = hex;
    text.removeAttribute('aria-invalid');
    panel.parentNode.querySelector('.sg-swatch').style.setProperty('--c', hex);
  }

  var dragging = false;
  function moveSv(ev, sv){
    var r = sv.getBoundingClientRect();
    st.pick.s = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    st.pick.v = 1 - Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
    paintPanel();
  }
  function onPointer(ev){
    if(ev.type === 'pointerdown'){
      var sv = ev.target.closest('.sg-sv');
      if(!sv || ev.button) return;
      ev.preventDefault();
      sv.focus({preventScroll: true});
      sv.setPointerCapture(ev.pointerId);
      dragging = true;
      moveSv(ev, sv);
    } else if(ev.type === 'pointermove'){
      if(dragging && st.pick && ev.target.classList.contains('sg-sv')) moveSv(ev, ev.target);
    } else setTimeout(function(){ dragging = false; }, 0);    /* después del clic que cierra el arrastre */
  }
  function onPanelKey(ev){
    var t = ev.target;
    if(ev.key === 'Escape'){ closePicker(false); return; }
    if(ev.key === 'Enter' && t.tagName !== 'BUTTON'){
      ev.preventDefault();
      if(t.getAttribute('data-act') === 'hex' && !readHex(t.value)) t.setAttribute('aria-invalid', 'true');
      else closePicker(true);
      return;
    }
    var move = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]}[ev.key];
    if(!move) return;
    if(t.classList.contains('sg-sv')){
      ev.preventDefault();
      var step = ev.shiftKey ? 0.1 : 0.01;
      st.pick.s = Math.max(0, Math.min(1, st.pick.s + move[0] * step));
      st.pick.v = Math.max(0, Math.min(1, st.pick.v + move[1] * step));
      paintPanel();
    } else if(t.closest('.sg-tones')){
      ev.preventDefault();
      var cells = Array.from(t.parentNode.children);
      var next = cells[cells.indexOf(t) + move[0] - move[1] * HUES.length];
      if(next){ t.tabIndex = -1; next.tabIndex = 0; next.focus(); }
    }
  }
  function onInput(ev){
    var t = ev.target;
    if(t.id === 'newProject') st.newName = t.value;
    else if(t.getAttribute('data-act') === 'hue'){ st.pick.h = +t.value % 360; paintPanel(); }
    else if(t.getAttribute('data-act') === 'hex' && readHex(t.value)){ setHex(st.pick, readHex(t.value)); paintPanel(readHex(t.value)); }
  }

  /* ---------- Pintar y eventos ---------- */

  /* Al repintar se conserva el foco (y lo que se estuviera escribiendo). */
  function focusSelector(el){
    if(!el || !el.getAttribute) return '';
    if(el.id && el.id !== 'app') return '#' + el.id;
    if(!el.getAttribute('data-act')) return '';
    return ['data-act', 'data-id', 'data-date', 'data-rule', 'data-m', 'data-d', 'data-color'].map(function(a){
      return el.hasAttribute(a) ? '[' + a + '="' + CSS.escape(el.getAttribute(a)) + '"]' : '';
    }).join('');
  }
  var sheetMonth = '';
  function render(){
    var app = document.getElementById('app');
    if(!app) return;
    var old = document.activeElement;
    var sel = app.contains(old) ? focusSelector(old) : '';
    var typing = sel && old.tagName === 'INPUT' && (old.type === 'text' || old.type === 'number') ? old.value : null;
    /* La hoja, si se desplaza, sigue donde estaba; al cambiar de mes o entrar, enseña el día elegido. */
    var sheet = app.querySelector('.sg-scroll');
    var at = sheet && sheetMonth === monthKey(st.month.y, st.month.m) ? sheet.scrollLeft : null;
    app.innerHTML = st.view === 'month' ? monthView() : st.view === 'schedule' ? scheduleView() : collectionView();
    sheet = app.querySelector('.sg-scroll');
    if(sheet){
      sheetMonth = monthKey(st.month.y, st.month.m);
      var day = sheet.querySelector('.is-selected');
      sheet.scrollLeft = at != null ? at : day ? day.offsetLeft - sheet.clientWidth / 2 : 0;
    }
    /* El selector de color, entero dentro de la ventana también en las fichas de la derecha. */
    var panel = app.querySelector('.sg-panel');
    if(panel) panel.style.marginLeft = Math.min(0, document.documentElement.clientWidth - 2 - panel.getBoundingClientRect().right) + 'px';
    var el = sel && app.querySelector(sel);
    if(!el) return;
    if(typing != null) el.value = typing;
    el.focus({preventScroll: true});
  }

  function savePrefs(change){
    var prefs = st.prefs = Object.assign({project: ''}, st.prefs, change);
    prefsRev++;
    serial(function(){ return set('prefs', prefs); }).catch(showError);
  }

  function saveSchedule(){
    return serial(function(){ return set('schedule', st.schedule); });
  }

  function refresh(){
    /* En la cola: lee cuando ya se ha guardado lo pendiente. */
    return serial(function(){ return Promise.all([loadBase(), loadMonth()]); }).then(render);
  }

  /* Cambia de mes y deja elegido un día suyo: hoy, si es el mes actual, o el primero. */
  function showMonth(y, m){
    var d = new Date(y, m, 1);
    st.month = {y: d.getFullYear(), m: d.getMonth()};
    var key = monthKey(st.month.y, st.month.m);
    st.selected = today().slice(0, 7) === key ? today() : key + '-01';
    return loadMonth().then(render);
  }

  function saveProjectColor(id, color){
    if(!isHex(color)) return;
    var c = coll();
    var p = item(id);
    if(st.view === 'absences' && isFixed(id)){
      var base = ABSENCES.filter(function(a){ return a.id === id; })[0].color;
      if(color.toLowerCase() === base.toLowerCase()) delete st.absenceColors[id]; else st.absenceColors[id] = color;
      c = {key: 'absencecolors', list: st.absenceColors};
    } else if(p) p.color = color;
    else return;
    render();
    serial(function(){ return set(c.key, c.list); }).then(refresh).catch(showError);
  }

  function showError(err){ wh.ui.toast(err.message || 'Error', {type: 'error'}); }
  function busy(p){ return p.then(refresh).catch(showError); }
  /* Primer clic en eliminar: pide confirmación unos segundos. Devuelve true en el segundo. */
  function confirmed(id){
    if(st.armed === id){ st.armed = ''; return true; }
    st.armed = id;
    render();
    setTimeout(function(){ if(st.armed === id){ st.armed = ''; render(); } }, 3500);
    return false;
  }
  function openEditor(id){
    st.editing = id;
    st.pick = null;
    st.newName = ''; st.newColor = '';
    render();
    var el = document.querySelector('.sg-name');
    if(el){ el.focus(); el.select(); }
  }

  function addItem(){
    var input = document.getElementById('newProject');
    var name = input.value.trim();
    if(!name){ input.focus(); return; }
    var into = coll();
    var color = newItemColor();
    st.editing = '';
    busy(serial(function(){
      into.list.push({id: newId(), name: name, color: color});
      return set(into.key, into.list);
    }).then(function(){ st.newName = ''; st.newColor = ''; }));
  }

  function onClick(ev){
    /* Pulsar fuera del selector de color lo cierra y guarda lo ajustado. */
    if(dragging) return;
    if(st.pick && !ev.target.closest('.sg-pick')) openPicker('', '', true);
    var t = ev.target.closest('[data-act]');
    if(!t || t.tagName === 'INPUT') return;
    var id = t.getAttribute('data-id');
    switch(t.getAttribute('data-act')){
      case 'view': st.view = id; st.editing = ''; st.pick = null; render(); break;
      case 'layout': savePrefs({table: id === 'table'}); render(); break;
      case 'focus': st.focus = st.focus === id ? '' : id; render(); break;
      case 'day': st.selected = t.getAttribute('data-date'); render(); break;
      case 'prev': showMonth(st.month.y, st.month.m - 1); break;
      case 'next': showMonth(st.month.y, st.month.m + 1); break;
      case 'today': showMonth(new Date().getFullYear(), new Date().getMonth()); break;
      case 'add': busy(logTask(null, [st.selected])); break;
      case 'absence-day': busy(logAbsence([st.selected])); break;
      case 'pending-log': busy(logTask(taskById(id))); break;
      case 'pending-skip': st.logged[id] = true; busy(set('logged', st.logged)); break;
      case 'open-task': wh.ui.openTask(id); break;
      case 'edit': busy(editEntry(id)); break;
      case 'delete': if(confirmed(id)) busy(deleteEntry(id)); break;
      case 'toggle-edit': openEditor(st.editing === id ? '' : id); break;
      case 'close-edit': openEditor(''); break;
      case 'new-item': openEditor('new'); break;
      case 'edit-name': openEditor(id); break;
      case 'pick':
        if(st.pick && st.pick.id === id) closePicker(true);
        else openPicker(id, t.getAttribute('data-color'), true);
        break;
      case 'pick-tab': st.pick.tab = id; render(); focusPanel(); break;
      case 'choose-color': {
        var pid = st.pick.id;
        closePicker(false);
        chooseColor(pid, t.getAttribute('data-color'));
        break;
      }
      case 'special-add': busy(editSpecial('')); break;
      case 'special-edit': busy(editSpecial(id)); break;
      case 'special-day': busy(editSpecial(specialKey(st.selected), [st.selected])); break;
      case 'special-del': if(confirmed(id)) busy(deleteSpecial(id)); break;
      case 'rule-add': {
        /* Nuevo periodo con los meses que aún no tienen jornada y lunes a viernes a 8 h. */
        var taken = {};
        st.schedule.forEach(function(r){ r.months.forEach(function(m){ taken[m] = true; }); });
        var free = [];
        for(var mm = 1; mm <= 12; mm++) if(!taken[mm]) free.push(mm);
        var added = {id: newId(), months: free, hours: [8, 8, 8, 8, 8, null, null]};
        st.schedule.push(added);
        openEditor(added.id);
        saveSchedule().catch(showError);
        break;
      }
      case 'rule-del':
        if(!confirmed(id)) break;
        st.schedule = st.schedule.filter(function(r){ return r.id !== id; });
        render();
        saveSchedule().catch(showError);
        break;
      case 'month': {
        /* Un mes está en un solo periodo: al elegirlo aquí, sale del que lo tuviera. */
        var rule = st.schedule.filter(function(r){ return r.id === t.getAttribute('data-rule'); })[0];
        var mo = +t.getAttribute('data-m');
        if(!rule) break;
        var had = rule.months.indexOf(mo) !== -1;
        st.schedule.forEach(function(r){ r.months = r.months.filter(function(x){ return x !== mo; }); });
        if(!had) rule.months.push(mo);
        render();
        saveSchedule().catch(showError);
        break;
      }
      case 'proj-add': addItem(); break;
      case 'proj-del': {
        if(!confirmed(id)) break;
        var from = coll();
        if(item(id)) from.list.splice(from.list.indexOf(item(id)), 1);
        busy(serial(function(){ return set(from.key, from.list); }));
        break;
      }
    }
  }

  function onChange(ev){
    var t = ev.target;
    var id = t.getAttribute('data-id');
    switch(t.getAttribute('data-act')){
      case 'ask-subs': {
        savePrefs({askSubs: t.checked});
        break;
      }
      case 'rule-hours': {
        var rule = st.schedule.filter(function(r){ return r.id === t.getAttribute('data-rule'); })[0];
        if(!rule) return;
        var raw = t.value.trim().replace(',', '.');
        var n = raw === '' ? null : Math.max(0, Math.min(24, parseFloat(raw)));
        n = n == null || isNaN(n) ? null : round2(n);
        rule.hours[+t.getAttribute('data-d')] = n;
        t.value = n == null ? '' : n;
        /* Solo su barra: repintar aquí quitaría el foco al pasar al siguiente día. */
        var bar = t.closest('.sg-item').querySelectorAll('.sg-week > span')[+t.getAttribute('data-d')];
        bar.className = n ? '' : 'is-off';
        bar.querySelector('i > i').style.height = weekBar(n) + '%';
        bar.querySelector('.num').textContent = n == null ? '–' : fmt(n);
        saveSchedule().catch(showError);
        break;
      }
      case 'rename': {
        var p = item(id);
        var c = coll();
        var name = t.value.trim();
        if(!p || !name){ t.value = p ? p.name : ''; return; }
        p.name = name;
        serial(function(){ return set(c.key, c.list); }).catch(showError);
        break;
      }
    }
  }

  function onKey(ev){
    if(st.pick && (ev.key === 'Escape' || ev.target.closest('.sg-panel'))){ onPanelKey(ev); return; }
    var t = ev.target;
    if(!t.classList.contains('sg-name')) return;
    if(ev.key === 'Escape'){
      t.value = t.defaultValue;    /* sin cambios: al quitar el campo no se guarda nada */
      openEditor('');
    } else if(ev.key === 'Enter'){
      ev.preventDefault();
      if(t.id === 'newProject') addItem();
      else { t.blur(); openEditor(''); }
    }
  }

  function startPanel(){
    var app = document.getElementById('app');
    document.addEventListener('click', onClick);
    app.addEventListener('change', onChange);
    app.addEventListener('keydown', onKey);
    app.addEventListener('input', onInput);
    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function(n){ app.addEventListener(n, onPointer); });
    st.selected = today();
    wh.on('tasks', function(list){ st.tasks = list; if(st.view === 'month') render(); });
    wh.on('storage', function(){ refresh(); });
    wh.on('project', function(){ Promise.all([loadDone(), wh.tasks.list()]).then(function(r){ st.tasks = r[1]; render(); }); });
    return loadMonth().then(render);
  }

  /* ================= SEGUNDO PLANO ================= */

  var prevDone = null;      /* idTarea → ¿estaba terminada? Null hasta la primera lista. */
  var prevSubs = null;      /* «idTarea/idSubtarea» → ¿estaba hecha? */
  var asking = Promise.resolve();

  /* La etiqueta de la tarjeta admite 24 caracteres. */
  function shortName(name){ return name.length > 14 ? name.slice(0, 13).trim() + '…' : name; }

  function updateBadges(){
    var badges = {};
    st.tasks.forEach(function(t){
      var h = st.taskHours[t.id];
      var pid = fixedProject(t);
      if(h > 0 || pid) badges[t.id] = {text: [h > 0 ? fmt(h) + ' h' : '', pid ? shortName(projectName(pid)) : ''].filter(Boolean).join(' · '), icon: 'clock', tone: 'neutral'};
    });
    return wh.ui.setTaskBadges(badges).catch(function(){});
  }

  /* Una tarea acaba de pasar a una etapa final: se pregunta (de una en una). */
  function ask(task){
    asking = asking.then(function(){
      if(st.logged[task.id]) return null;
      return logTask(task).then(function(saved){
        /* Omitir no vuelve a preguntar por esta tarea; sigue en «terminadas sin horas» del panel. */
        return saved ? updateBadges() : null;
      });
    }).catch(function(){});
  }

  /* Una subtarea acaba de completarse: se preguntan sus horas (de una en una, como las tareas). */
  function askSub(task, sub){
    asking = asking.then(function(){
      if(st.prefs.askSubs === false || st.logged[subKey(task.id, sub.id)]) return null;
      return logTask(task, null, {sub: sub.id, asked: true}).then(function(saved){ return saved ? updateBadges() : null; });
    }).catch(function(){});
  }

  function onTasks(list){
    st.tasks = list;
    var next = {};
    var nextSubs = {};
    list.forEach(function(t){
      next[t.id] = isDone(t);
      subsOf(t).forEach(function(c){ nextSubs[subKey(t.id, c.id)] = !!c.done; });
    });
    if(prevDone){
      list.forEach(function(t){
        /* Solo las que completa quien usa el plugin: las de otra persona del equipo no son sus horas. */
        subsOf(t).forEach(function(c){
          if(c.done && c.mine !== false && prevSubs[subKey(t.id, c.id)] === false) askSub(t, c);
        });
        if(next[t.id] && prevDone[t.id] === false) ask(t);
      });
    }
    prevDone = next;
    prevSubs = nextSubs;
    updateBadges();
  }

  function startBackground(){
    wh.ui.addButton({id: 'log', location: 'task.actions', label: tr('Registrar horas'), icon: 'clock', tooltip: tr('Apuntar las horas de esta tarea')});
    wh.ui.addButton({id: 'project', location: 'task.actions', label: tr('Proyecto de horas'), icon: 'briefcase', tooltip: tr('Elegir a qué proyecto van siempre las horas de esta tarea')});
    wh.ui.addButton({id: 'add', location: 'command', label: tr('Smart GP: registrar horas'), icon: 'clock'});
    wh.ui.addButton({id: 'absence', location: 'command', label: tr('Smart GP: añadir incidencia'), icon: 'calendar'});
    wh.ui.addButton({id: 'open', location: 'command', label: tr('Abrir Smart GP'), icon: 'calendar'});
    wh.on('action', function(a){
      if(a.id === 'log'){
        var t = taskById(a.context && a.context.taskId);
        if(t) asking = asking.then(function(){ return logTask(t); }).then(updateBadges).catch(function(){});
      } else if(a.id === 'project'){
        var pt = taskById(a.context && a.context.taskId);
        if(pt) asking = asking.then(function(){ return assignProject(pt); }).then(updateBadges).catch(function(){});
      } else if(a.id === 'add'){
        asking = asking.then(function(){ return logTask(null); }).then(updateBadges).catch(function(){});
      } else if(a.id === 'absence'){
        asking = asking.then(function(){ return logAbsence(); }).catch(function(){});
      } else if(a.id === 'open'){
        wh.ui.openPanel();
      }
    });
    wh.on('tasks', onTasks);
    wh.on('storage', function(){ loadBase().then(updateBadges); });
    wh.on('project', function(){
      prevDone = prevSubs = null;
      Promise.all([loadDone(), wh.tasks.list()]).then(function(r){ st.tasks = r[1]; onTasks(r[1]); });
    });
    onTasks(st.tasks);
  }

  /* ================= Arranque ================= */

  WorkhubPlugin.connect(MANIFEST).then(function(client){
    wh = client;
    return Promise.all([loadBase(), loadDone(), wh.tasks.list()]);
  }).then(function(r){
    st.tasks = r[2];
    return wh.isBackground ? startBackground() : startPanel();
  }).catch(fail);
})();
