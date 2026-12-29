/* Calendario mensual, agenda del día y diálogos de reunión. */
(function(){
  const {esc, closest, colorStyle, PLUS_ICON} = Workhub.utils.html;
  const {ymd, todayYmd, parseYmd, capitalize, longDay, fmtDate, fmtRange} = Workhub.utils.dates;
  const {safeUrl, platformOf} = Workhub.utils.urls;
  const {copyWithFeedback, showMessage, bindDragAndDrop, consumeDragClick} = Workhub.utils.ui;
  const TaskModel = Workhub.models.TaskModel;
  const MeetingModel = Workhub.models.MeetingModel;
  const clientColors = Workhub.views.clientColors;
  const VIDEO_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-2.5v8l-5-2.5"/></svg>';
  const $ = (id) => document.getElementById(id);

  const MAX_CHIPS = 3;
  const EMPTY_BUCKET = {tasks:[], meetings:[]};

  class CalendarView {
    constructor(){
      this.grid = $('calGrid');
      this.day = $('calDay');
      this.unfolded = {};
      /* «?»: qué significa cada color. */
      const help = document.getElementById('calHelp');
      help.addEventListener('click', () => {
        const on = document.getElementById('viewCalendar').classList.toggle('show-legend');
        help.setAttribute('aria-expanded', String(on));
      });
      this.monthLabel = $('calMonthLabel');
      this.btnPrev = $('calPrev');
      this.btnNext = $('calNext');
      this.btnToday = $('calToday');
      this.btnNewMeeting = $('calNewMeeting');
      this.filterCliente = $('calFilterCliente');
      this.modeBar = $('calMode');
      this.section = this.grid.closest('section');

      /* Formulario de reunión */
      this.dlg = $('dlgMeeting');
      this.form = $('formMeeting');
      this.formTitle = $('dlgMeetingTitle');
      this.formError = $('meetingFormError');
      this.btnDelete = $('btnDeleteMeeting');
      this.btnCancel = $('btnCancelMeeting');
      this.cliente = new Workhub.views.ClientSelect('m');
      this.f = {
        id: $('mId'),
        title: $('mTitle'),
        date: $('mDate'),
        start: $('mStart'),
        end: $('mEnd'),
        link: $('mLink'),
        linkHint: $('mLinkHint'),
        notas: $('mNotas'),
        leadsHint: $('mLeadsHint')
      };
      /* Avisos de la reunión: null = los de Ajustes (no se han tocado aquí). */
      this.ownLeads = null;
      this.leadPrefs = {on:true, leads:[]};
      this.leads = new Workhub.views.LeadPicker($('mLeads'), (list) => {
        const base = this.leadPrefs.leads;
        this.ownLeads = list.length === base.length && list.every((v) => base.indexOf(v) !== -1) ? null : list;
        this._updateLeadsHint();
      });

      /* Ficha de reunión */
      this.viewDlg = $('dlgMeetingView');
      this.mv = {
        cliente: $('mvCliente'),
        platform: $('mvPlatform'),
        title: $('mvTitle'),
        when: $('mvWhen'),
        remind: $('mvRemind'),
        linkWrap: $('mvLinkWrap'),
        join: $('mvJoin'),
        copyLink: $('mvCopyLink'),
        url: $('mvUrl'),
        notasWrap: $('mvNotasWrap'),
        notas: $('mvNotas'),
        btnClose: $('btnMvClose'),
        btnEdit: $('btnMvEdit')
      };

      this._bindLocalUi();
    }

    _bindLocalUi(){
      this.f.link.addEventListener('input', () => this._updateLinkHint());
      this.btnCancel.addEventListener('click', () => this.dlg.close());
      this.mv.btnClose.addEventListener('click', () => this.viewDlg.close());
      this.mv.copyLink.addEventListener('click', () => {
        const url = this.mv.url.textContent;
        if(url) copyWithFeedback(this.mv.copyLink, url);
      });
    }

    /* ---------- Eventos hacia el controlador ---------- */

    /* handlers: {prev, next, today, newMeeting, filter} */
    bindToolbar(handlers){
      this.btnPrev.addEventListener('click', handlers.prev);
      this.btnNext.addEventListener('click', handlers.next);
      this.btnToday.addEventListener('click', handlers.today);
      this.btnNewMeeting.addEventListener('click', handlers.newMeeting);
      this.filterCliente.addEventListener('change', handlers.filter);
      this.modeBar.addEventListener('click', (ev) => {
        const b = closest(ev.target, 'button[data-cal-mode]');
        if(b && handlers.mode) handlers.mode(b.getAttribute('data-cal-mode'));
      });
    }

    /* Mes, semana o día: marca el botón y ajusta el diseño y las etiquetas de las flechas. */
    setMode(mode){
      this.mode = mode;
      this.modeBar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', b.getAttribute('data-cal-mode') === mode ? 'true' : 'false'));
      this.section.classList.toggle('cal-mode-week', mode === 'week');
      this.section.classList.toggle('cal-mode-day', mode === 'day');
      const unit = {month:['Mes anterior', 'Mes siguiente'], week:['Semana anterior', 'Semana siguiente'], day:['Día anterior', 'Día siguiente']}[mode];
      this.btnPrev.setAttribute('aria-label', unit[0]);
      this.btnNext.setAttribute('aria-label', unit[1]);
    }

    /* handlers: {openItem(kind, id), selectDate(date), newMeetingOn(date), move(kind, id, date)} */
    bindGrid(handlers){
      this.grid.addEventListener('click', (ev) => {
        const chip = closest(ev.target, '.cal-chip');
        if(chip){
          if(!consumeDragClick(chip)) handlers.openItem(chip.getAttribute('data-kind'), chip.getAttribute('data-id'));
          return;
        }
        const cell = closest(ev.target, '.cal-cell');
        if(cell) handlers.selectDate(cell.getAttribute('data-date'), true);
      });
      this.grid.addEventListener('dblclick', (ev) => {
        if(closest(ev.target, '.cal-chip')) return;
        const cell = closest(ev.target, '.cal-cell');
        if(cell) handlers.newMeetingOn(cell.getAttribute('data-date'));
      });
      this.grid.addEventListener('keydown', (ev) => {
        const cell = ev.target;
        if(!cell.classList || !cell.classList.contains('cal-cell')) return;
        if(ev.key === 'Enter' || ev.key === ' '){
          ev.preventDefault();
          handlers.selectDate(cell.getAttribute('data-date'), true);
        }
      });
      bindDragAndDrop(this.grid, {
        itemSelector: '.cal-chip',
        targetSelector: '.cal-cell',
        getPayload: (chip) => chip.getAttribute('data-kind') + ':' + chip.getAttribute('data-id'),
        onDrop: (payload, cell) => {
          const sep = payload.indexOf(':');
          if(sep < 0) return;
          handlers.move(payload.slice(0, sep), payload.slice(sep + 1), cell.getAttribute('data-date'));
        }
      });
    }

    /* handlers: {openItem(kind, id), newMeeting(), newTask()} */
    bindDay(handlers){
      this.day.addEventListener('click', (ev) => {
        if(closest(ev.target, 'a[data-join]')) return;
        const fold = closest(ev.target, 'button[data-fold]');
        if(fold){
          const key = fold.getAttribute('data-fold');
          this.unfolded[key] = !this.unfolded[key];
          fold.setAttribute('aria-expanded', String(this.unfolded[key]));
          return;
        }
        const btn = closest(ev.target, 'button[data-action]');
        if(btn){
          const action = btn.getAttribute('data-action');
          if(action === 'new-meeting') handlers.newMeeting();
          if(action === 'new-task') handlers.newTask();
          return;
        }
        const item = closest(ev.target, '.agenda-item');
        if(item) handlers.openItem(item.getAttribute('data-kind'), item.getAttribute('data-id'));
      });
    }

    bindMeetingSubmit(handler){
      this.form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        this.formError.hidden = true;
        handler(this.f.id.value, this.meetingValues());
      });
    }

    bindMeetingDelete(handler){
      this.btnDelete.addEventListener('click', () => handler(this.f.id.value));
    }

    bindMeetingEdit(handler){
      this.mv.btnEdit.addEventListener('click', () => {
        const id = this.viewDlg.getAttribute('data-id');
        this.viewDlg.close();
        if(id) handler(id);
      });
    }

    /* ---------- Calendario ---------- */

    isVisible(){
      return !this.grid.closest('section').hidden;
    }

    clientFilter(){ return this.filterCliente.value; }

    setClientOptions(names){
      Workhub.views.ClientSelect.populateFilter(this.filterCliente, names);
    }

    /* buckets: {'AAAA-MM-DD': {tasks, meetings}}; spans: [{task, start, end}] (CalendarController.spans). */
    render(year, month, selected, buckets, mode, spans){
      mode = mode || 'month';
      const loc = Workhub.i18n.locale;
      const first = new Date(year, month, 1);
      let start, totalCells;
      if(mode === 'month'){
        this.monthLabel.textContent = capitalize(first.toLocaleDateString(loc, {month:'long', year:'numeric'}));
        const offset = (first.getDay() + 6) % 7;
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;
        start = new Date(year, month, 1 - offset);
      } else {
        /* Semana (lunes a domingo) que contiene el día elegido. */
        const sel = parseYmd(selected);
        start = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() - ((sel.getDay() + 6) % 7));
        totalCells = 7;
        if(mode === 'day'){
          this.monthLabel.textContent = longDay(sel, true);
        } else {
          const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
          const short = {day:'numeric', month:'short'};
          this.monthLabel.textContent = start.toLocaleDateString(loc, short) + ' – ' + end.toLocaleDateString(loc, Object.assign({year:'numeric'}, short));
        }
      }
      this.grid.classList.toggle('is-week', mode === 'week');
      const maxChips = mode === 'month' ? MAX_CHIPS : Infinity;
      const today = todayYmd();
      /* Tareas de varios días que ya enseñaron su nombre el día anterior: hoy, solo la línea. */
      let shown = {};
      let html = '';
      for(let i = 0; i < totalCells; i++){
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        const key = ymd(d);
        const b = buckets[key] || EMPTY_BUCKET;
        const running = spansOn(spans, key);
        const chips = b.meetings.map(meetingChipHtml).concat(b.tasks.map((t) => taskChipHtml(t)), running.map((t) => taskChipHtml(t, true, i % 7 !== 0 && shown[t.id])));
        shown = {};
        running.slice(0, Math.max(0, maxChips - b.meetings.length - b.tasks.length)).forEach((t) => { shown[t.id] = true; });
        const extra = chips.length > maxChips ? '<span class="cal-more">+' + (chips.length - maxChips) + ' más</span>' : '';
        const dots = b.meetings.slice(0, MAX_CHIPS).map(() => '<i class="cal-dot is-meeting"></i>')
          .concat(b.tasks.slice(0, MAX_CHIPS).map((t) => {
            return '<i class="cal-dot' + (TaskModel.dueState(t) === 'overdue' ? ' is-overdue' : '') + '"></i>';
          }), running.slice(0, MAX_CHIPS).map(() => '<i class="cal-dot is-span"></i>')).join('');
        const cls = 'cal-cell' +
          (mode === 'month' && d.getMonth() !== month ? ' is-other' : '') +
          (d.getDay() === 0 || d.getDay() === 6 ? ' is-weekend' : '') +
          (key === today ? ' is-today' : '') +
          (key === selected ? ' is-selected' : '');
        const count = b.meetings.length + b.tasks.length + running.length;
        const aria = longDay(d) + (count ? ', ' + count + (count === 1 ? ' elemento' : ' elementos') : '');
        html += '<div class="' + cls + '" data-date="' + key + '" role="button" tabindex="0" aria-label="' + esc(aria) + '">' +
          '<span class="cal-num">' + d.getDate() + '</span>' +
          (mode === 'week' ? '<span class="cal-wd" aria-hidden="true">' + esc(capitalize(d.toLocaleDateString(loc, {weekday:'long'}))) + '</span>' : '') +
          '<div class="cal-items">' + chips.slice(0, maxChips).join('') + extra + '</div>' +
          '<div class="cal-dots">' + dots + '</div>' +
          '</div>';
      }
      this.grid.innerHTML = html;
    }

    markSelected(date){
      this.grid.querySelectorAll('.cal-cell.is-selected').forEach((c) => c.classList.remove('is-selected'));
      const cell = this.grid.querySelector('.cal-cell[data-date="' + date + '"]');
      if(cell) cell.classList.add('is-selected');
    }

    /* upcoming: [{kind, date, item}] de los días siguientes (CalendarController.upcoming). */
    renderDay(date, bucket, upcoming, spans){
      const b = bucket || EMPTY_BUCKET;
      const running = spansOn(spans, date);
      const isToday = date === todayYmd();
      const parts = [];
      if(b.meetings.length) parts.push(b.meetings.length + (b.meetings.length === 1 ? ' reunión' : ' reuniones'));
      if(b.tasks.length) parts.push(b.tasks.length + (b.tasks.length === 1 ? ' tarea' : ' tareas'));
      let html = '<h3>' + esc(capitalize(longDay(parseYmd(date)))) + '</h3>' +
        '<p class="cal-day-kicker' + (isToday ? '' : ' is-muted') + '"><span>' + (isToday ? 'Hoy' : 'Día seleccionado') + '</span>' + (parts.length ? ' · ' + parts.map((x) => '<span>' + x + '</span>').join(', ') : '') + '</p>' +
        '<div class="cal-day-actions">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-action="new-meeting">' + PLUS_ICON + 'Reunión</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-action="new-task">' + PLUS_ICON + 'Tarea con esta fecha</button>' +
        '</div>';
      if(!b.meetings.length && !b.tasks.length && !running.length){
        html += '<div class="cal-empty-box">' + Workhub.views.sumi.svg({mood:'dormido', size:56, cls:'is-sleep'}) + '<p class="cal-empty">Nada programado este día.</p></div>';
      }
      if(b.meetings.length){
        html += '<p class="cal-day-label">Reuniones</p>' + b.meetings.map((m) => agendaMeetingHtml(m)).join('');
      }
      if(b.tasks.length){
        html += '<p class="cal-day-label">Tareas que vencen</p>' + b.tasks.map((t) => agendaTaskHtml(t)).join('');
      }
      if(running.length){
        html += this._fold('running', 'Tareas en curso', running.map((t) => agendaTaskHtml(t)).join(''));
      }
      if(upcoming && upcoming.length){
        html += this._fold('upcoming', 'Próximamente', upcoming.map((u) => {
          const when = shortDay(u.date);
          return u.kind === 'meeting' ? agendaMeetingHtml(u.item, when) : agendaTaskHtml(u.item, when);
        }).join(''));
      }
      this.day.innerHTML = html;
    }

    /* Grupo de la agenda que empieza plegado (se recuerda mientras no se recargue). */
    _fold(key, label, html){
      return '<button type="button" class="cal-day-label" data-fold="' + key + '" aria-expanded="' + !!this.unfolded[key] + '">' + esc(Workhub.t(label)) + '</button><div class="cal-fold">' + html + '</div>';
    }

    /* En pantallas estrechas la agenda queda debajo: se desplaza hasta ella. */
    scrollToDay(){
      if(!window.matchMedia || !window.matchMedia('(max-width: 900px)').matches) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.day.scrollIntoView({behavior: reduce ? 'auto' : 'smooth', block:'start'});
    }

    /* ---------- Diálogos de reunión ---------- */

    _updateLinkHint(){
      const raw = this.f.link.value.trim();
      if(!raw){ this.f.linkHint.textContent = ''; return; }
      const p = platformOf(raw);
      this.f.linkHint.textContent = p ? p + ' detectado' : 'Este enlace no parece válido';
    }

    meetingValues(){
      return {
        title: this.f.title.value.trim(),
        cliente: this.cliente.rawValue(),
        date: this.f.date.value,
        start: this.f.start.value || '',
        end: this.f.end.value || '',
        rawLink: this.f.link.value.trim(),
        notas: this.f.notas.value.trim(),
        reminders: this.ownLeads
      };
    }

    /* own: las antelaciones propias de la reunión o null; prefs: {on, leads} de Ajustes. */
    _setLeads(own, prefs){
      this.leadPrefs = prefs;
      this.ownLeads = own;
      this.leads.set(own || prefs.leads);
      this._updateLeadsHint();
    }

    _updateLeadsHint(){
      this.f.leadsHint.textContent = !this.leadPrefs.on ? 'Los recordatorios están desactivados en Ajustes.'
        : this.ownLeads === null ? 'Los de Ajustes → Recordatorios. Si los cambias aquí, solo valen para esta reunión.'
        : this.ownLeads.length ? 'Solo para esta reunión.' : 'Esta reunión no avisará.';
    }

    openNewMeeting(clientNames, defaultCliente, date, leadPrefs){
      this.form.reset();
      this._setLeads(null, leadPrefs);
      this.f.id.value = '';
      this.formTitle.textContent = 'Nueva reunión';
      this.formError.hidden = true;
      this.cliente.reset(clientNames, defaultCliente);
      this.f.date.value = date;
      this._updateLinkHint();
      this.btnDelete.hidden = true;
      this.dlg.showModal();
    }

    openEditMeeting(m, clientNames, leadPrefs){
      this.form.reset();
      this._setLeads(Array.isArray(m.reminders) ? MeetingModel.cleanLeads(m.reminders) : null, leadPrefs);
      this.f.id.value = m.id;
      this.formTitle.textContent = 'Editar reunión';
      this.formError.hidden = true;
      this.f.title.value = m.title || '';
      this.cliente.reset(clientNames, m.cliente || '');
      this.f.date.value = m.date || '';
      this.f.start.value = m.start || '';
      this.f.end.value = m.end || '';
      this.f.link.value = m.link || '';
      this.f.notas.value = m.notas || '';
      this._updateLinkHint();
      this.btnDelete.hidden = false;
      this.dlg.showModal();
    }

    showMeetingError(msg){ showMessage(this.formError, msg); }

    closeMeeting(){ this.dlg.close(); }

    /* leads: antelaciones con las que avisará (vacío si no avisa). */
    openMeetingDetail(m, leads){
      const mv = this.mv;
      this.viewDlg.setAttribute('data-id', m.id);
      mv.cliente.textContent = m.cliente || 'Sin cliente';
      mv.platform.textContent = platformOf(m.link) || 'Reunión';
      mv.title.textContent = m.title || 'Reunión';
      const day = m.date ? longDay(parseYmd(m.date), true) : '';
      mv.when.textContent = [day, MeetingModel.timeText(m, ' – ')].filter(Boolean).join(' · ');
      const names = MeetingModel.LEADS.filter((l) => leads.indexOf(l.value) !== -1).reverse().map((l) => Workhub.t(l.label));
      mv.remind.hidden = !names.length;
      mv.remind.textContent = names.length ? Workhub.t('Avisa antes: {lista}', {lista:names.join(', ')}) : '';
      const url = safeUrl(m.link);
      mv.linkWrap.hidden = !url;
      if(url) mv.join.href = url;
      else mv.join.removeAttribute('href');
      mv.url.textContent = url;
      mv.notasWrap.hidden = !m.notas;
      mv.notas.textContent = m.notas || '';
      this.viewDlg.showModal();
    }
  }

  /* «Mar 6»: día de la semana abreviado y número, para «Próximamente». */
  function shortDay(key){
    const dt = parseYmd(key);
    return capitalize(dt.toLocaleDateString(Workhub.i18n.locale, {weekday:'short'}).replace('.', '')) + ' ' + dt.getDate();
  }

  /* Punto del evento: el color del cliente si lo tiene; si no, el de su etapa. */
  function dotStyle(cliente, fallback){
    return cliente && Workhub.clientsEnabled !== false
      ? colorStyle(clientColors.hueOf(cliente)) + ';--c:var(--cc, hsl(var(--h) 62% var(--chip-dot-l)))'
      : '--c:' + fallback;
  }

  /* Tareas en curso un día: las que tienen intervalo y ese día cae antes de su fecha límite
     (el último día ya sale como tarea que vence). Solo con inicio: ese día. */
  function spansOn(spans, key){
    return (spans || []).filter((s) => s.start <= key && (s.task.dueDate ? key < s.end : key === s.end)).map((s) => s.task);
  }

  /* «05 oct – 12 oct» si la tarea tiene fecha de inicio; «Desde 05 oct» si solo tiene inicio. */
  function rangeText(t){
    const r = TaskModel.rangeOf(t);
    if(!r) return '';
    if(!t.dueDate) return Workhub.t('Desde {fecha}', {fecha:fmtDate(r.start)});
    return r.end === t.dueDate && r.start < r.end ? fmtRange(r.start, r.end) : '';
  }

  /* Tarea en el mes: una línea con el punto del cliente (dos líneas como mucho). span: día
     intermedio de su intervalo (punto hueco; solo se arrastra desde su fecha límite). */
  function taskChipHtml(t, span, cont){
    const s = TaskModel.statusOf(t.status);
    const ds = TaskModel.dueState(t);
    const range = rangeText(t);
    const cls = 'cal-chip is-task' + (span ? ' is-span' : '') + (cont ? ' is-cont' : '') + (ds === 'overdue' ? ' is-overdue' : '') + (ds === 'done' ? ' is-done' : '');
    return '<span class="' + cls + '" draggable="' + (span ? 'false' : 'true') + '" data-kind="task" data-id="' + esc(t.id) + '" style="' + dotStyle(t.cliente, s.dot) + '" title="' + esc(t.title + (range ? ' · ' + range : '')) + '"><span translate="no">' + esc(t.title) + '</span></span>';
  }

  /* Reunión en el mes: etiqueta con la hora en su propia línea, para que el nombre no se corte tanto. */
  function meetingChipHtml(m){
    return '<span class="cal-chip is-meeting" draggable="true" data-kind="meeting" data-id="' + esc(m.id) + '" style="' + dotStyle(m.cliente, 'var(--ink-faint)') + '" title="' + esc(MeetingModel.timeText(m) + ' · ' + m.title) + '">' +
      '<span>' + (m.start ? '<b>' + esc(m.start) + '</b>' : '') + '<span translate="no">' + esc(m.title) + '</span></span></span>';
  }

  /* Minutos entre el inicio y el fin de una reunión («45 min», «1 h 30 min»). Cada cifra va
     pegada a su unidad: si la columna es estrecha, se parte entre las horas y los minutos. */
  function durationText(m){
    if(!m.start || !m.end) return '';
    const p = (x) => { const v = String(x).split(':'); return (+v[0]) * 60 + (+v[1] || 0); };
    const min = p(m.end) - p(m.start);
    if(!(min > 0)) return '';
    return min < 60 ? min + '\u00a0min' : Math.floor(min / 60) + '\u00a0h' + (min % 60 ? ' ' + (min % 60) + '\u00a0min' : '');
  }

  function clientMeta(cliente){
    if(!cliente || Workhub.clientsEnabled === false) return '';
    return '<i class="client-dot" style="' + colorStyle(clientColors.hueOf(cliente)) + '"></i><span translate="no">' + esc(cliente) + '</span>';
  }

  /* when: fecha corta para «Próximamente»; sin ella, la hora de la reunión. */
  function agendaMeetingHtml(m, when){
    const url = safeUrl(m.link);
    const platform = platformOf(m.link);
    const meta = [clientMeta(m.cliente), platform ? '<span>' + esc(platform) + '</span>' : ''].filter(Boolean).join('<span aria-hidden="true">·</span>');
    const time = when
      ? esc(when) + (m.start ? '<small>' + esc(m.start) + '</small>' : '')
      : esc(m.start || 'Sin hora') + (durationText(m) ? '<small>' + esc(durationText(m)) + '</small>' : '');
    return '<div class="agenda-item is-meeting" data-kind="meeting" data-id="' + esc(m.id) + '">' +
      '<div class="agenda-time">' + time + '</div>' +
      '<div class="agenda-main"><div class="agenda-title" translate="no">' + esc(m.title) + '</div>' +
      (meta ? '<div class="agenda-meta">' + meta + '</div>' : '') +
      (url && !when ? '<a class="btn btn-ghost btn-sm" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" data-join="1">' + VIDEO_ICON + 'Unirse</a>' : '') +
      '</div></div>';
  }

  function agendaTaskHtml(t, when){
    const s = TaskModel.statusOf(t.status);
    const ds = TaskModel.dueState(t);
    const prog = TaskModel.checklistProgress(t);
    const range = rangeText(t);
    const meta = [!when && t.dueTime ? '<b translate="no">' + esc(t.dueTime) + '</b>' : '', range ? '<span>' + esc(range) + '</span>' : '', clientMeta(t.cliente), '<span translate="no">' + esc(s.label) + '</span>',
      prog.total ? '<span>' + esc(Workhub.t('{n} de {total}', {n:prog.done, total:prog.total})) + '</span>' : ''].filter(Boolean).join('<span aria-hidden="true">·</span>');
    const ring = '<span class="agenda-ring' + (s.done ? ' is-final' : '') + '" style="--st:' + s.dot + '" title="' + esc(ds === 'overdue' ? 'Vencida' : s.label) + '"></span>';
    return '<div class="agenda-item is-task' + (ds === 'overdue' ? ' is-overdue' : '') + (ds === 'done' ? ' is-done' : '') + '" data-kind="task" data-id="' + esc(t.id) + '">' +
      '<div class="agenda-time">' + (when ? esc(when) + (t.dueTime ? '<small>' + esc(t.dueTime) + '</small>' : '') : ring) + '</div>' +
      '<div class="agenda-main"><div class="agenda-title" translate="no">' + esc(t.title) + '</div>' +
      '<div class="agenda-meta">' + meta + '</div></div>' +
      '</div>';
  }

  Workhub.views.CalendarView = CalendarView;
})();
