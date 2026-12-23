/* Vista Lista de las tareas: las mismas del tablero, una por fila y agrupadas por etapa. Pulsar una
   fila abre la ficha; estado, etiquetas, responsable, urgencia y fecha límite se cambian en la propia
   fila, y el título con el lápiz. Al ordenar por una columna los grupos se quitan (una sola lista) y
   el estado pasa a su columna. Abrir y seleccionar filas es cosa de BoardView, que es quien la pinta. */
(function(){
  const {esc, closest, PLUS_ICON} = Workhub.utils.html;
  const TaskModel = Workhub.models.TaskModel;
  const EDIT_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>';

  /* Estado solo tiene columna con la lista ordenada: agrupada, ya lo dice la cabecera del grupo. */
  const COLUMNS = [
    {key:'title', label:'Título'},
    {key:'status', label:'Estado', flat:true},
    {key:'client', label:'Cliente', clients:true},
    {key:'labels', label:'Etiquetas'},
    {key:'assignee', label:'Responsable', team:true},
    {key:'priority', label:'Urgencia'},
    {key:'due', label:'Fecha límite'}
  ];

  const labelsOf = (t) => (Array.isArray(t.labels) ? t.labels : []);

  class TaskListView {
    constructor(){
      this.root = document.getElementById('taskList');
      /* Sin columna elegida: agrupada por etapa y, dentro, en el orden del tablero. */
      this.sort = {key:'', dir:1};
      this.tasks = [];
      this.stages = [];
      /* Tarea cuyo título se está escribiendo. */
      this.editing = null;
      this.handlers = {};
      /* Menú de etiquetas o de responsables abierto: {id, kind}. */
      this.pop = null;
      this.popEl = document.createElement('div');
      this.popEl.className = 'tt-pop';
      this.popEl.hidden = true;
      this.body = document.createElement('div');
      this.body.className = 'tt-body';
      if(!this.root) return;
      this.root.appendChild(this.body);
      this.root.appendChild(this.popEl);
      this._bind();
    }

    /* handlers: {create(), title(id, text), status(id, key), labels(id, list), assignee(id, uids),
       priority(id, key), due(id, date) → false si la fecha no vale}. Lo que no se pase no se edita. */
    bind(handlers){ this.handlers = handlers; }

    _bind(){
      const root = this.root;
      root.addEventListener('click', (ev) => {
        const sort = closest(ev.target, 'button[data-sort]');
        if(sort){
          const key = sort.getAttribute('data-sort');
          /* Ascendente, descendente y de vuelta a los grupos («Estado» vuelve directamente). */
          if(key === 'status' || (this.sort.key === key && this.sort.dir === -1)) this.sort = {key:'', dir:1};
          else if(this.sort.key !== key) this.sort = {key:key, dir:1};
          else this.sort = {key:key, dir:-1};
          this._paint();
          const again = root.querySelector('button[data-sort="' + key + '"]') || root.querySelector('button[data-sort]');
          if(again) again.focus();
          return;
        }
        if(closest(ev.target, '[data-list-add]')){ this.handlers.create(); return; }
        const row = closest(ev.target, 'tr[data-id]');
        if(!row) return;
        const id = row.getAttribute('data-id');
        if(closest(ev.target, 'button[data-edit]')){ this._edit(id); return; }
        /* La fecha se ve como en la tarjeta: al pulsarla se abre el calendario del navegador. */
        if(ev.target.classList.contains('tt-due') && ev.target.showPicker){
          try{ ev.target.showPicker(); }catch(e){}
          return;
        }
        const pop = closest(ev.target, 'button[data-pop]');
        if(pop){
          const kind = pop.getAttribute('data-pop');
          const same = this.pop && this.pop.id === id && this.pop.kind === kind;
          if(same) this._closePop();
          else this._openPop(id, kind);
        }
      });
      /* Título: se guarda al salir del campo o con Intro; Escape lo deja como estaba. */
      root.addEventListener('keydown', (ev) => {
        if(ev.target.classList && ev.target.classList.contains('tt-title') && (ev.key === 'Enter' || ev.key === 'Escape')){
          ev.preventDefault();
          ev.stopPropagation();
          this._endEdit(ev.key === 'Enter', true);
          return;
        }
        if(ev.key === 'Escape' && this.pop){
          ev.preventDefault();
          ev.stopPropagation();
          this._closePop(true);
        }
      });
      root.addEventListener('focusout', (ev) => {
        if(!this.painting && ev.target.classList.contains('tt-title')) this._endEdit(true);
      });
      root.addEventListener('change', (ev) => {
        const el = ev.target;
        if(this.painting) return;
        if(this.popEl.contains(el)){ this._popChange(); return; }
        const row = closest(el, 'tr[data-id]');
        if(!row) return;
        const id = row.getAttribute('data-id');
        if(el.classList.contains('tt-status')) this.handlers.status(id, el.value);
        else if(el.classList.contains('tt-priority')) this.handlers.priority(id, el.value);
        else if(el.classList.contains('tt-due') && this.handlers.due(id, el.value) === false) el.value = el.defaultValue;
      });
      document.addEventListener('pointerdown', (ev) => {
        if(!this.pop || this.popEl.contains(ev.target) || closest(ev.target, 'button[data-pop]')) return;
        this._closePop();
      }, true);
      window.addEventListener('resize', () => this._closePop());
      this.body.addEventListener('scroll', () => this._closePop(), true);
    }

    /* ---------- Título ---------- */

    _row(id){ return Array.from(this.body.querySelectorAll('tr[data-id]')).find((r) => r.getAttribute('data-id') === id) || null; }

    /* Repinta solo la celda del título: rehacer la lista entera se comería el clic que saca del campo. */
    _paintTitle(id){
      const row = this._row(id);
      const t = this.tasks.find((x) => x.id === id);
      if(!row || !t) return null;
      const painting = this.painting;
      this.painting = true;
      row.querySelector('.tt-col-title').innerHTML = this._titleCell(t);
      this.painting = painting;
      return row;
    }

    _edit(id){
      if(!this.tasks.some((x) => x.id === id && this._can('title', x))) return;
      if(this.editing) this._endEdit(true);
      this.editing = id;
      const row = this._paintTitle(id);
      const input = row && row.querySelector('.tt-title');
      if(input){ input.focus(); input.select(); }
    }

    _endEdit(save, focus){
      const id = this.editing;
      if(!id) return;
      const row = this._row(id);
      const input = row && row.querySelector('.tt-title');
      const text = input ? input.value.trim() : '';
      this.editing = null;
      /* Una tarea no se queda sin título. */
      if(save && text && text !== input.defaultValue) this.handlers.title(id, text);
      const after = this._paintTitle(id);
      if(focus && after) after.querySelector('.tl-title').focus();
    }

    /* ---------- Menú de etiquetas y de responsables ---------- */

    _openPop(id, kind){
      const t = this.tasks.find((x) => x.id === id);
      if(!t) return;
      this.pop = {id:id, kind:kind};
      const T = Workhub.views.team;
      let items;
      if(kind === 'labels'){
        const catalog = Workhub.views.labels.catalog().map((l) => l.name);
        const mine = labelsOf(t);
        const names = catalog.concat(mine.filter((n) => !catalog.some((c) => c.toLowerCase() === n.toLowerCase())));
        items = names.map((n) => ({value:n, on:mine.some((m) => m.toLowerCase() === n.toLowerCase()), html:Workhub.views.labels.chip(n)}));
      } else {
        const mine = T.assigned(t);
        items = T.members().map((m) => ({value:m.uid, on:mine.indexOf(m.uid) !== -1,
          html:T.avatar(m, 'is-mini') + '<span translate="no">' + esc(m.name) + (m.uid === T.meUid() ? ' (' + esc(Workhub.t('yo')) + ')' : '') + '</span>'}));
      }
      this.popEl.setAttribute('role', 'group');
      this.popEl.setAttribute('aria-label', Workhub.t(kind === 'labels' ? 'Etiquetas' : 'Responsable'));
      this.popEl.innerHTML = items.length
        ? items.map((it) => '<label class="tt-pop-item"><input type="checkbox" value="' + esc(it.value) + '"' + (it.on ? ' checked' : '') + '>' + it.html + '</label>').join('')
        : '<p class="tt-pop-empty">' + esc(Workhub.t(kind === 'labels' ? 'Este proyecto no tiene etiquetas. Créalas desde el formulario de una tarea.' : 'No hay miembros.')) + '</p>';
      this.popEl.hidden = false;
      const btn = this._popButton();
      if(btn){
        btn.setAttribute('aria-expanded', 'true');
        const r = btn.getBoundingClientRect();
        const w = Math.min(260, window.innerWidth - 16);
        this.popEl.style.width = w + 'px';
        this.popEl.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
        const below = window.innerHeight - r.bottom - 12;
        const h = Math.min(this.popEl.scrollHeight, 280);
        this.popEl.style.maxHeight = '280px';
        this.popEl.style.top = (below >= h || r.top < h ? r.bottom + 4 : r.top - h - 4) + 'px';
      }
      const first = this.popEl.querySelector('input');
      if(first) first.focus();
    }

    _popButton(){
      if(!this.pop) return null;
      const row = this._row(this.pop.id);
      return row ? row.querySelector('button[data-pop="' + this.pop.kind + '"]') : null;
    }

    _closePop(focus){
      if(!this.pop) return;
      const btn = this._popButton();
      this.pop = null;
      this.popEl.hidden = true;
      this.popEl.innerHTML = '';
      if(btn){
        btn.setAttribute('aria-expanded', 'false');
        if(focus) btn.focus();
      }
    }

    _popChange(){
      if(!this.pop) return;
      const picked = Array.from(this.popEl.querySelectorAll('input:checked')).map((i) => i.value);
      if(this.pop.kind === 'labels') this.handlers.labels(this.pop.id, picked);
      else this.handlers.assignee(this.pop.id, picked);
    }

    /* ---------- Orden ---------- */

    _sorted(tasks){
      const T = Workhub.views.team;
      const stageIndex = {};
      TaskModel.STATUS.forEach((s, i) => { stageIndex[s.key] = i; });
      const byBoard = (a, b) => (stageIndex[TaskModel.stageKey(a)] - stageIndex[TaskModel.stageKey(b)]) || TaskModel.byOrder(a, b);
      const text = (a, b) => String(a).localeCompare(String(b), Workhub.i18n.locale, {sensitivity:'base', numeric:true});
      const key = this.sort.key, dir = this.sort.dir;
      const value = (t) => {
        if(key === 'title') return t.title || '';
        if(key === 'client') return t.cliente || '';
        if(key === 'labels') return labelsOf(t).join(' ');
        if(key === 'assignee') return T.assigned(t).map((u) => T.name(u)).join(' ');
        if(key === 'priority') return TaskModel.priorityOf(t) ? String(TaskModel.priorityRank(t) + 1) : '';
        return t.dueDate ? t.dueDate + ' ' + (t.dueTime || '') : '';
      };
      const list = tasks.slice();
      if(!key) return list.sort(byBoard);
      return list.sort((a, b) => {
        const va = value(a), vb = value(b);
        /* Lo vacío siempre al final, en los dos sentidos. */
        if(!va || !vb) return (va ? -1 : vb ? 1 : 0) || byBoard(a, b);
        return dir * text(va, vb) || byBoard(a, b);
      });
    }

    /* ---------- Pintado ---------- */

    /* ¿Se puede cambiar ese dato de la tarea en la propia fila? */
    _can(key, t){ return !!this.handlers[key] && !t._undecryptable && Workhub.views.team.canEdit(); }

    _name(t){ return t._undecryptable ? Workhub.t('No se puede descifrar') : (t.title || Workhub.t('Sin título')); }

    /* Un desplegable (o una fecha) del navegador sobre el dato tal y como se ve en la tarjeta. */
    _over(cls, shown, control){ return '<span class="tt-over ' + cls + '"><span class="tt-shown">' + shown + '</span>' + control + '</span>'; }

    _status(t, withName){
      const s = TaskModel.statusOf(t.status);
      const shown = '<span class="dot' + (s.done ? ' is-final' : '') + '" style="--st:' + s.dot + '"></span>' + (withName ? '<span class="tt-status-name" translate="no">' + esc(s.label) + '</span>' : '');
      if(!this._can('status', t)) return '<span class="tt-over is-status"><span class="tt-shown">' + shown + '</span></span>';
      return this._over('is-status', shown, '<select class="tt-status dd-plain" data-f="status" aria-label="' + esc(Workhub.t('Estado')) + '" title="' + esc(Workhub.t('Estado')) + ': ' + esc(s.label) + '">' +
        TaskModel.STATUS.map((x) => '<option value="' + esc(x.key) + '"' + (x.key === s.key ? ' selected' : '') + ' translate="no">' + esc(x.label) + '</option>').join('') + '</select>');
    }

    _titleCell(t){
      const name = this._name(t);
      const lead = this.sort.key ? '' : this._status(t);
      if(this.editing === t.id){
        return '<div class="tt-main">' + lead + '<input type="text" class="tt-title" data-f="title" maxlength="500" value="' + esc(t.title || '') + '" aria-label="' + esc(Workhub.t('Título')) + '" translate="no" autocomplete="off"></div>';
      }
      const extra = Workhub.views.BoardView.parts.extra(t);
      return '<div class="tt-main">' + lead +
        '<button type="button" class="tl-title" data-f="open" title="' + esc(name) + '" translate="no">' + esc(name) + '</button>' +
        (extra ? '<span class="tl-extra">' + extra + '</span>' : '') +
        (this._can('title', t) ? '<button type="button" class="icon-only tt-edit" data-edit data-f="edit" aria-label="' + esc(Workhub.t('Cambiar el título')) + ': ' + esc(name) + '" title="' + esc(Workhub.t('Cambiar el título')) + '">' + EDIT_ICON + '</button>' : '') +
        '</div>';
    }

    _cell(key, t){
      const T = Workhub.views.team;
      const parts = Workhub.views.BoardView.parts;
      const none = (text) => '<span class="tt-none">' + esc(Workhub.t(text)) + '</span>';
      if(key === 'title') return this._titleCell(t);
      if(key === 'status') return this._status(t, true);
      if(key === 'client') return parts.client(t);
      if(key === 'labels'){
        const labels = labelsOf(t);
        /* Dos si caben y, con la columna estrecha, una entera y «+N» (lo decide el CSS). */
        const set = (max, cls) => '<span class="tt-set ' + cls + '">' + Workhub.views.labels.chips(labels, max) + '</span>';
        const chips = labels.length > 1 ? set(2, 'is-wide') + set(1, 'is-narrow') : labels.length ? set(1, '') : none('Sin etiquetas');
        return this._can(key, t)
          ? '<button type="button" class="tt-cell-btn tt-chips" data-pop="labels" data-f="labels" aria-haspopup="true" aria-expanded="false" aria-label="' + esc(Workhub.t('Etiquetas')) + (labels.length ? ': ' + esc(labels.join(', ')) : '') + '">' + chips + '</button>'
          : '<span class="tt-chips">' + (labels.length ? chips : '') + '</span>';
      }
      if(key === 'assignee'){
        const who = T.assigned(t);
        const people = who.length ? T.stack(who, 3) + (who.length === 1 ? '<span class="tt-who" translate="no">' + esc(T.name(who[0])) + '</span>' : '') : none('Sin asignar');
        return this._can(key, t)
          ? '<button type="button" class="tt-cell-btn tt-people" data-pop="assignees" data-f="assignee" aria-haspopup="true" aria-expanded="false" aria-label="' + esc(Workhub.t('Responsable')) + (who.length ? ': ' + esc(who.map((u) => T.name(u)).join(', ')) : '') + '">' + people + '</button>'
          : '<span class="tt-people">' + (who.length ? people : '') + '</span>';
      }
      if(key === 'priority'){
        const p = TaskModel.priorityOf(t);
        if(!this._can(key, t)) return parts.priority(t);
        return this._over('is-priority', p ? parts.priority(t) : none('Sin urgencia'), '<select class="tt-priority dd-plain" data-f="priority" aria-label="' + esc(Workhub.t('Urgencia')) + '">' +
          '<option value="">' + esc(Workhub.t('Sin urgencia')) + '</option>' +
          TaskModel.PRIORITIES.map((x) => '<option value="' + x.key + '"' + (p && x.key === p.key ? ' selected' : '') + '>' + esc(Workhub.t(x.label)) + '</option>').join('') + '</select>');
      }
      const due = parts.due(t);
      if(!this._can('due', t)) return due;
      return this._over('is-due', due || none('Sin fecha'), '<input type="date" class="tt-due" data-f="due" value="' + esc(t.dueDate || '') + '" aria-label="' + esc(Workhub.t('Fecha límite')) + '">');
    }

    /* ¿Hay algo que ver? En el móvil lo vacío no ocupa sitio. */
    _filled(key, t){
      if(key === 'client') return !!t.cliente;
      if(key === 'labels') return !!labelsOf(t).length;
      if(key === 'assignee') return !!Workhub.views.team.assigned(t).length;
      if(key === 'priority') return !!TaskModel.priorityOf(t);
      if(key === 'due') return !!(t.dueDate || t.startDate);
      return true;
    }

    /* tasks: las que se ven (búsqueda y filtros ya aplicados); stages: las etapas a la vista;
       all: todas las del proyecto. */
    render(tasks, stages, all){
      if(!this.root) return;
      this.stages = stages;
      this.tasks = tasks.filter((t) => stages.some((s) => s.key === TaskModel.stageKey(t)));
      this.all = all || tasks;
      if(this.editing && !this.tasks.some((t) => t.id === this.editing)) this.editing = null;
      this._paint();
    }

    _paint(){
      const T = Workhub.views.team;
      const tasks = this.tasks;
      const flat = !!this.sort.key;
      /* Una columna sin ningún dato solo sale si se puede rellenar desde aquí. */
      const useful = (c) => c.key === 'title' || c.key === 'due' || (T.canEdit() && !!this.handlers[c.key]) || this.sort.key === c.key || tasks.some((t) => this._filled(c.key, t));
      const cols = COLUMNS.filter((c) => (!c.team || T.enabled()) && (!c.clients || Workhub.clientsEnabled !== false) && (!c.flat || flat) && useful(c));
      const canAdd = !!this.handlers.create && T.canEdit();
      const focus = this._focusKey();
      this.painting = true;

      if(!tasks.length){
        this._closePop();
        const none = !this.all.length;
        this.body.innerHTML = '<div class="view-empty">' +
          '<b>' + esc(Workhub.t(none ? 'Aún no hay tareas' : 'Ninguna tarea coincide')) + '</b>' +
          '<span>' + esc(Workhub.t(none ? 'Crea la primera y aparecerá aquí y en el tablero.' : 'Cambia la búsqueda o quita los filtros para verlas.')) + '</span>' +
          (canAdd && none ? '<button type="button" class="btn btn-primary btn-sm" data-list-add>' + PLUS_ICON + esc(Workhub.t('Añadir tarea')) + '</button>' : '') + '</div>';
        this.painting = false;
        return;
      }

      const head = cols.map((c) => {
        const on = this.sort.key === c.key;
        const aria = on ? (this.sort.dir === 1 ? 'ascending' : 'descending') : 'none';
        return '<th scope="col" class="tt-col-' + c.key + '" aria-sort="' + aria + '"><button type="button" class="tt-sort" data-sort="' + c.key + '"' + (c.flat ? ' title="' + esc(Workhub.t('Agrupar por estado')) + '"' : '') + '>' +
          '<span>' + esc(Workhub.t(c.label)) + '</span><i class="tt-arrow" aria-hidden="true">' + (on ? (this.sort.dir === 1 ? '↑' : '↓') : '') + '</i></button></th>';
      }).join('');

      const row = (t) => '<tr data-id="' + esc(t.id) + '" class="tl-row' + (TaskModel.isDone(t) ? ' is-done' : '') + (t._undecryptable ? ' is-undecryptable' : '') + '">' +
        cols.map((c) => '<td class="tt-col-' + c.key + (this._filled(c.key, t) ? '' : ' is-blank') + '">' + this._cell(c.key, t) + '</td>').join('') + '</tr>';
      const sorted = this._sorted(tasks);
      const groups = flat
        ? '<tbody>' + sorted.map(row).join('') + '</tbody>'
        : this.stages.map((s) => {
            const items = sorted.filter((t) => TaskModel.stageKey(t) === s.key);
            return '<tbody class="tl-group' + (s.done ? ' is-final' : '') + '" data-status="' + esc(s.key) + '" style="--st:' + s.dot + '">' +
              '<tr class="tl-head"><th scope="rowgroup" colspan="' + cols.length + '"><span class="dot"></span><span translate="no">' + esc(s.label) + '</span><span class="count">' + items.length + '</span></th></tr>' +
              items.map(row).join('') + '</tbody>';
          }).join('');

      const scroll = this.body.querySelector('.tt-scroll');
      const left = scroll ? scroll.scrollLeft : 0;
      this.body.innerHTML = '<div class="tt-scroll"><table class="tt' + (flat ? ' is-flat' : '') + '"><caption class="sr-only">' + esc(Workhub.t('Lista de tareas')) + '</caption>' +
        '<thead><tr>' + head + '</tr></thead>' + groups + '</table></div>' +
        (canAdd ? '<button type="button" class="col-new tt-add" data-list-add>' + PLUS_ICON + esc(Workhub.t('Añadir tarea')) + '</button>' : '');
      if(left) this.body.querySelector('.tt-scroll').scrollLeft = left;
      this._restoreFocus(focus);
      this.painting = false;
      /* El menú abierto sigue a su tarea; si ya no está a la vista, se cierra. */
      if(this.pop){
        const btn = this._popButton();
        if(btn) btn.setAttribute('aria-expanded', 'true');
        else this._closePop();
      }
    }

    /* La lista se repinta entera con cada cambio: el foco (y lo que se estaba escribiendo) vuelve a su sitio. */
    _focusKey(){
      const el = document.activeElement;
      const row = el && this.body.contains(el) ? closest(el, 'tr[data-id]') : null;
      if(!row) return null;
      const typing = el.classList.contains('tt-title');
      return {id:row.getAttribute('data-id'), field:el.getAttribute('data-f'), typed:typing ? el.value : null,
        from:typing ? el.selectionStart : null, to:typing ? el.selectionEnd : null};
    }

    _restoreFocus(key){
      const row = key && this._row(key.id);
      const el = row && row.querySelector('[data-f="' + key.field + '"]');
      if(!el) return;
      if(key.typed !== null){
        el.value = key.typed;
        try{ el.setSelectionRange(key.from, key.to); }catch(e){}
      }
      el.focus({preventScroll:true});
    }
  }

  Workhub.views.TaskListView = TaskListView;
})();
