/* Tablero de tareas, ficha de solo lectura de una tarea y diálogo de edición
   (notas y vínculos incluidos). Clic en una tarea → ficha; "Editar tarea" →
   formulario, y al guardar o cancelar se vuelve a la ficha. */
(function(){
  const sheet = Workhub.views.taskSheet;
  const platform = Workhub.services.platform;
  const toast = Workhub.views.toast;
  /* Limpieza de las columnas de terminadas: cada cuánto se mira y cuánto se espera al abrir un proyecto. */
  const SWEEP_EVERY_MS = 60000;
  const SWEEP_WAIT_MS = 30000;

  /* Nombre de una copia, «Nombre (copia)», sin pasar de max caracteres (se recorta el nombre). */
  function copyName(name, max){
    const room = max - Workhub.t('{name} (copia)', {name:''}).length;
    return Workhub.t('{name} (copia)', {name:String(name || '').slice(0, Math.max(0, room)).trim()}).trim();
  }

  class TasksController {
    constructor(app, board, dialog, detail){
      this.app = app;
      this.tasks = app.models.tasks;
      this.contacts = app.models.contacts;
      this.vault = app.models.vault;
      this.board = board;
      this.dialog = dialog;
      this.detail = detail;

      /* Tarea abierta en la ficha */
      this.detailId = null;
      this.stopDetailNotes = null;
      /* Tarea a cuya ficha se vuelve al cerrar el formulario de edición */
      this.backToDetailId = null;

      /* Tarea abierta en el diálogo */
      this.currentId = null;
      this.linkedContacts = [];
      this.linkedVault = [];
      this.stopNotes = null;

      this.tasks.on('change', () => {
        this.board.showLoaded();
        this.render();
        this.refreshDetail();
        this.renderRelations();
        this.tryTaskLink();
      });
      this.tasks.on('recurred', (r) => toast.success(Workhub.t('Próxima repetición creada para el {fecha}', {fecha:Workhub.utils.dates.fmtDate(r.date)}), {important:true}));
      this.contacts.on('change', () => this.refreshDetail());
      this.vault.on('change', () => this.refreshDetail());
      this.tasks.on('error', (err) => {
        this.board.showError('No se pudieron cargar las tareas (' + (err && err.code || 'error') + ').');
      });
      app.models.clients.on('change', () => {
        const names = app.clientNames();
        this.board.setClientOptions(names);
        this.dialog.setCliente(names);
        this.render();
        this.refreshDetail();
      });

      setInterval(() => this.sweepExpired(), SWEEP_EVERY_MS);
      this.board.bindNew(() => this.openNew());
      this.board.bindFilters(() => this.render());
      this.board.bindOpen((id) => this.openDetail(id));
      this.board.bindSelect({remove: (ids) => this.removeMany(ids), archive: (ids) => this.archiveTasks(ids)});
      this.board.bindQuickAdd((status) => this.openNew(status));
      this.board.bindMove((id, status, beforeId) => this.moveWithActivity(id, status, beforeId));
      this.columns = new Workhub.views.ColumnView();
      this.bindColumns();
      /* Archivados: lo que se archivó en este proyecto, para restaurarlo o eliminarlo. */
      this.archive = new Workhub.views.ArchiveView();
      this.archive.bind({
        open: () => { this.renderArchive(); this.archive.open(); },
        restoreTask: (id) => this.restoreTask(id),
        removeTask: (id) => this.removeArchivedTask(id),
        restoreColumn: (key) => this.restoreColumn(key),
        removeColumn: (key) => this.removeArchivedColumn(key)
      });

      /* Lista y cronograma: otras dos vistas de las mismas tareas. */
      this.board.listView.bind({
        create: () => this.openNew(),
        title: (id, title) => this.patchTask(id, {title:title}),
        status: (id, status) => this.moveWithActivity(id, status),
        labels: (id, labels) => this.patchTask(id, {labels:labels}),
        assignee: (id, uids) => this.patchTask(id, {assignees:uids}),
        priority: (id, priority) => this.patchTask(id, {priority:priority}),
        due: (id, date) => this.setDue(id, date)
      });
      this.timeline = new Workhub.views.TaskTimelineView();
      this.timeline.bind({
        open: (id) => this.openDetail(id),
        range: (id, start, due) => this.setRange(id, start, due)
      });
      this.fields = new Workhub.views.FieldsDialogView();
      document.getElementById('btnFields').addEventListener('click', () => this.openFields());
      this.fields.bindSave((list) => this.app.controllers.projects.saveCustomFields(list).then((ok) => {
        if(ok) toast.success('Campos guardados');
        return ok;
      }));
      this.fields.bindRemove((field) => this.removeField(field));

      this.dialog.cliente.bindCreate((name) => app.createClient(name));
      this.dialog.bindCreateLabel((name, color) => app.controllers.projects.addLabel(name, color));
      this.dialog.setLabelCatalog(Workhub.views.labels.catalog());
      this.dialog.bindSubmit((id, values) => this.save(id, values));
      this.dialog.bindCancel(() => this.requestClose());
      /* Si el formulario se cierra por otra vía (cambio de proyecto), la pregunta pendiente se retira. */
      this.dialog.dlg.addEventListener('close', () => { if(this.discarding && this.columns.confirmDlg.open) this.columns.confirmDlg.close(); });
      this.dialog.bindDelete((id) => this.remove(id));
      this.dialog.bindArchive((id) => this.archiveTasks([id]));
      this.dialog.bindAddNote((text, files) => this.addNote(text, files));
      this.dialog.bindDeleteNote((noteId) => {
        /* Con la nota se van sus archivos adjuntos. */
        if(this.currentId) this.tasks.removeNote(this.currentId, noteId).then((ids) => platform.deleteAssets(ids)).catch(() => {});
      });
      /* Casillas de una nota: marcar una reescribe su «- [ ]» en el texto de la nota. */
      const toggleNoteTask = (taskId, noteId, n, checked) => {
        if(!taskId || !Workhub.views.team.canEdit()) return;
        this.tasks.toggleNoteTask(taskId, noteId, n, checked).catch(() => toast.error('No se pudo guardar el cambio.'));
      };
      this.dialog.bindNoteTasks((noteId, n, checked) => toggleNoteTask(this.currentId, noteId, n, checked));
      this.detail.bindNoteTasks(toggleNoteTask);
      this.dialog.bindLinkPickers(
        (id) => this.link('contacts', id),
        (id) => this.link('vault', id)
      );
      this.dialog.bindLinkedActions((action, id, btn) => this.onLinkedAction(action, id, btn));
      this.dialog.bindRelationPicker((kind, id) => this.relate(kind, id));

      this.detail.bindClose(() => this.closeDetail());
      this.detail.bindEdit((id, field) => {
        const go = () => { this.closeDetail(true); this.openEdit(id, true); };
        const focus = () => this.dialog.focusField(field);
        /* La ficha se convierte en el formulario sin moverse del sitio. */
        if(!sheet.morph(this.detail.hero, () => { go(); focus(); }, () => (this.dialog.isOpen() ? this.dialog.hero : null), true)){ go(); focus(); }
      });
      this.detail.bindArchive((id) => this.archiveTasks([id]));
      this.detail.bindDuplicate((id) => this.duplicateTask(id));
      this.detail.bindFollow((id) => this.toggleFollow(id));
      this.detail.bindVote((id) => this.toggleVote(id));
      this.bindTaskLinks();
      this.detail.bindStatus((id, status) => {
        this.moveWithActivity(id, status);
        toast.success('Movida a «' + Workhub.t(Workhub.models.TaskModel.statusOf(status).label) + '»');
      });
      this.detail.bindDone((id, status) => {
        this.moveWithActivity(id, status);
        toast.success('Movida a «' + Workhub.t(Workhub.models.TaskModel.statusOf(status).label) + '»');
      });
      this.detail.bindChecklist((id, itemId, done) => {
        const T = Workhub.views.team;
        this.tasks.toggleCheck(id, itemId, done, T.enabled() ? T.meUid() : '').then(() => this.logActivity(id, done ? 'completó una subtarea' : 'reabrió una subtarea'));
      });
      this.detail.bindCheckAssign((id, itemId, uid) => {
        this.tasks.assignCheck(id, itemId, uid).then(
          (changed) => { if(changed) this.logActivity(id, uid ? 'asignó una subtarea' : 'quitó la asignación de una subtarea'); },
          () => toast.error('No se pudo asignar la subtarea'));
      });
      this.detail.bindComment((id, text, files) => this.postComment(id, text, files));
      this.detail.bindAutoButton((id, ruleId) => { const autos = this.app.controllers.automations; if(autos) autos.press(ruleId, id); });
      /* Casillas de la descripción: marcar una reescribe su «- [ ]» en el texto. */
      this.detail.bindDescTasks((id, n, checked) => {
        const t = this.tasks.find(id);
        if(!t || !Workhub.views.team.canEdit()) return;
        const desc = Workhub.utils.markdown.toggleTask(t.desc || '', n, checked);
        if(desc === (t.desc || '')) return;
        this.tasks.patchLocal(id, {desc:desc});
        this.tasks.update(id, {desc:desc, updatedAt:Date.now()}).catch(() => toast.error('No se pudo guardar el cambio.'));
      });
      this.detail.bindLinkActions((action, id, btn) => this.onDetailLinkAction(action, id, btn));
      this.detail.bindAssignMe((id) => this.toggleMine(id));
      /* Cerrada con Escape: deja de escuchar sus notas (salvo que ya se haya reabierto). */
      this.detail.dlg.addEventListener('close', () => {
        if(!this.detail.isOpen()) this.releaseDetail();
      });
    }

    render(){
      const f = this.board.filters();
      this.board.setHidden(this.hiddenColumns());
      let list = this.tasks.filter(f.query, f.cliente, f.assignee, f);
      if(f.week) list = this.board.dueThisWeek(list);
      this.board.render(list, this.tasks.items);
      if(this.board.mode === 'timeline'){
        this.timeline.setHidden(this.hiddenColumns());
        this.timeline.render(list, this.tasks.items);
      }
      if(this.archive.isOpen()) this.renderArchive();
    }

    /* ---------- Lista y cronograma ---------- */

    /* Cambio hecho en una fila de la lista: se ve al momento y se guarda. */
    patchTask(id, patch){
      const t = this.tasks.find(id);
      if(!t || t._undecryptable || !this.tasks.isReady() || !Workhub.views.team.canEdit()) return false;
      const had = Workhub.views.team.assigned(t);
      this.tasks.patchLocal(id, patch);
      this.tasks.save(id, Object.assign({}, patch)).then(() => {
        this.logActivity(id, 'editó la tarea');
        if(patch.assignees) this.notifyAssigned(id, had, patch.assignees);
      }, () => toast.error('No se pudo guardar la tarea'));
      return true;
    }

    /* Fecha límite desde la lista ('' la quita, y con ella la hora). A una tarea que se repite no
       se le quita: la repetición parte de esa fecha, y perderla sin decir nada sería peor. */
    setDue(id, date){
      const t = this.tasks.find(id);
      if(!t || (date && !Workhub.models.CustomFields.validDate(date))) return false;
      if(date && t.startDate && t.startDate > date){
        toast.error('La fecha límite no puede ser anterior a la fecha de inicio.');
        return false;
      }
      if(!date && t.repeat){
        toast.error('Esta tarea se repite y necesita una fecha límite. Para quitarla, elige antes «No se repite».');
        return false;
      }
      const patch = {dueDate:date};
      if(!date && t.dueTime) patch.dueTime = '';
      return this.patchTask(id, patch);
    }

    /* Intervalo de la tarea desde el cronograma (arrastre o teclado). */
    setRange(id, start, due){
      const t = this.tasks.find(id);
      if(!t || t._undecryptable || !Workhub.views.team.canEdit()) return false;
      if(start && due && start > due){
        toast.error('La fecha de inicio no puede ser posterior a la fecha límite.');
        return false;
      }
      if(!this.tasks.setRange(id, start, due)) return false;
      this.logActivity(id, 'cambió las fechas de la tarea');
      return true;
    }

    /* ---------- Campos personalizados ---------- */

    openFields(){
      if(!Workhub.views.team.canEdit() || !this.tasks.isReady()) return;
      this.fields.open(this.app.controllers.projects.customFields());
    }

    /* Avisa, quita el campo del proyecto y borra su valor de las tareas. → promesa con true si se borró. */
    removeField(field){
      const CF = Workhub.models.CustomFields;
      const pc = this.app.controllers.projects;
      const n = CF.usedBy(this.tasks.items, field.id).length;
      const text = n === 0 ? Workhub.t('Se eliminará el campo «{name}». No se puede deshacer.', {name:field.name})
        : n === 1 ? Workhub.t('Se eliminará el campo «{name}» y el valor que tiene en 1 tarea. No se puede deshacer.', {name:field.name})
        : Workhub.t('Se eliminará el campo «{name}» y el valor que tiene en {n} tareas. No se puede deshacer.', {name:field.name, n:n});
      return this.columns.confirm('Eliminar campo', text, 'Eliminar campo').then((ok) => {
        if(!ok) return false;
        return pc.saveCustomFields(pc.customFields().filter((f) => f.id !== field.id)).then((saved) => {
          if(!saved){ toast.error('No se pudo eliminar el campo'); return false; }
          const now = Date.now();
          const used = CF.usedBy(this.tasks.items, field.id).filter((t) => !t._undecryptable);
          return Promise.all(used.map((t) => this.tasks.update(t.id, {custom:CF.without(t.custom, field.id), updatedAt:now}).catch(() => null))).then(() => {
            toast.success('Campo eliminado');
            return true;
          });
        });
      });
    }

    logActivity(id, text){
      if(!Workhub.views.team.enabled()) return;
      this.tasks.addActivity(id, text).catch(() => toast.error('El cambio se guardó, pero no se pudo registrar la actividad.'));
    }

    moveWithActivity(id, status, beforeId){
      const before = this.tasks.find(id);
      const oldStatus = before && before.status;
      /* Se termina una tarea que seguía bloqueada por otra: se deja hacer, pero se avisa. */
      const blockers = before && oldStatus !== status && Workhub.models.TaskModel.statusOf(status).done ? this.tasks.blockersOf(id) : [];
      this.tasks.move(id, status, beforeId);
      if(blockers.length){
        toast.success(blockers.length === 1
          ? Workhub.t('Has terminado una tarea que seguía bloqueada por «{title}».', {title:blockers[0].title || ''})
          : Workhub.t('Has terminado una tarea que seguía bloqueada por {n} tareas sin terminar.', {n:blockers.length}), {important:true, mood:'normal', duration:6000});
      }
      if(before && oldStatus !== status) this.pushEvent(id, 'moved', [], {column:status});
      if(before && oldStatus !== status && Workhub.models.TaskModel.statusOf(status).done){
        document.dispatchEvent(new CustomEvent('sumi:done'));
        /* Era la última que quedaba: Sumi lo celebra una vez. */
        const TaskModel = Workhub.models.TaskModel;
        const wasOpen = !TaskModel.statusOf(oldStatus).done;
        if(wasOpen && this.tasks.items.length > 1 && this.tasks.items.every((t) => t.id === id || TaskModel.isDone(t))){
          toast.success(Workhub.t('Todo completado. No queda nada pendiente.'), {important:true, mood:'fiesta', duration:5000});
        }
      }
      if(before) this.logActivity(id, oldStatus === status ? 'ordenó la tarea' : 'movió la tarea a «' + Workhub.models.TaskModel.statusOf(status).raw + '»');
    }

    /* Sube los adjuntos y guarda la nota; si la nota no llega a guardarse, lo subido se borra.
       Se rechaza con el mensaje para la persona ('' si lo que falló fue guardar la nota). */
    saveNote(taskId, text, files){
      const A = Workhub.views.attachments;
      return A.upload(files || []).then((list) => this.tasks.addNote(taskId, text, list).catch(() => {
        return platform.deleteAssets(list.reduce((ids, a) => ids.concat(a.parts), [])).then(() => { throw ''; });
      }), (err) => { throw A.uploadError(err); });
    }

    /* files: archivos adjuntos (opcional); se suben antes de guardar la nota. */
    postComment(id, text, files){
      if(!Workhub.views.team.canEdit()) return;
      this.detail.setCommentBusy(true);
      const T = Workhub.views.team;
      const mentioned = T.enabled() ? Workhub.views.mentions.find(text, T.members()) : [];
      this.saveNote(id, text, files).then(() => {
        this.detail.commentSaved();
        this.pushEvent(id, 'comment', mentioned);
      }, (msg) => this.detail.commentFailed(msg))
        .then(() => this.detail.setCommentBusy(false));
    }

    /* ---------- Seguir, menciones y avisos (equipos) ---------- */

    /* Sigo o dejo de seguir una tarea: quien la sigue recibe un aviso cuando alguien comenta o la
       mueve. No toca updatedAt: no es un cambio de contenido. */
    toggleFollow(id){
      const T = Workhub.views.team;
      const t = this.tasks.find(id);
      if(!t || t._undecryptable || !T.enabled() || !T.canEdit() || !this.tasks.isReady()) return;
      const me = T.meUid();
      const now = Array.isArray(t.followers) ? t.followers : [];
      const on = now.indexOf(me) === -1;
      const next = on ? now.concat(me).slice(-50) : now.filter((u) => u !== me);
      this.tasks.patchLocal(id, {followers:next});
      this.tasks.update(id, {followers:next}).then(
        () => toast.success(on ? 'Sigues esta tarea' : 'Ya no sigues esta tarea'),
        () => { this.tasks.patchLocal(id, {followers:now}); toast.error('No se pudo cambiar el seguimiento'); });
    }

    /* ---------- Votos ---------- */

    /* Con qué id voto yo: el de mi cuenta; sin cuenta (modo local), uno fijo. Un voto por persona. */
    voterId(){
      return Workhub.views.team.meUid() || 'me';
    }

    /* Pongo o quito mi voto en una tarea. Puede votar quien puede editar el proyecto. */
    toggleVote(id){
      const t = this.tasks.find(id);
      if(!t || t._undecryptable || !Workhub.views.team.canEdit() || !this.tasks.isReady()) return;
      this.tasks.toggleVote(id, this.voterId()).catch(() => toast.error('No se pudo guardar el voto'));
    }

    /* Avisa al servidor de lo que acaba de pasar en una tarea, para que mande los avisos push
       (src/services/push.js). kind: 'comment' (to: mencionados), 'assigned' (to: asignados nuevos)
       o 'moved'. Solo se llama si hay a quién avisar además de mí. */
    pushEvent(id, kind, to, more){
      const T = Workhub.views.team;
      const push = Workhub.services.push;
      const t = this.tasks.findAny(id);
      if(!push || !T.enabled() || !t) return;
      const me = T.meUid();
      const direct = (to || []).filter((u) => u !== me);
      const followers = kind === 'assigned' ? [] : (Array.isArray(t.followers) ? t.followers : []).filter((u) => u !== me);
      if(!direct.length && !followers.length) return;
      push.event(this.app.rootDb, this.app.projectId, Object.assign({taskId:id, kind:kind, to:direct}, more));
    }

    /* A quién se acaba de asignar la tarea (los que no estaban antes). */
    notifyAssigned(id, before, after){
      const had = before || [];
      const added = (Array.isArray(after) ? after : []).filter((u) => had.indexOf(u) === -1);
      if(added.length) this.pushEvent(id, 'assigned', added);
    }

    /* Abrir una tarea desde una notificación: llega como mensaje del service worker (Kanlane ya
       estaba abierto) o en la dirección (#tarea=proyecto/tarea, al abrirse por la notificación).
       Si es de otro proyecto, se cambia a él y se espera a que carguen sus tareas. */
    bindTaskLinks(){
      const take = (project, task) => {
        if(typeof project !== 'string' || typeof task !== 'string' || !project || !task) return;
        this.taskLink = {project:project, task:task, until:Date.now() + 20000};
        this.tryTaskLink();
      };
      let hash = '';
      try{ hash = decodeURIComponent(location.hash || ''); }catch(e){ hash = ''; }
      const m = /^#tarea=([^/]+)\/(.+)$/.exec(hash);
      if(m){
        take(m[1], m[2]);
        try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){}
      }
      if(typeof navigator !== 'undefined' && navigator.serviceWorker){
        navigator.serviceWorker.addEventListener('message', (ev) => {
          const d = ev.data || {};
          if(d.type === 'kanlane-open-task') take(d.project, d.task);
        });
      }
      this.app.models.projects.on('change', () => this.tryTaskLink());
    }

    tryTaskLink(){
      const link = this.taskLink;
      if(!link) return;
      if(Date.now() > link.until){ this.taskLink = null; return; }
      if(this.app.projectId !== link.project){
        if(this.app.rootDb && this.app.models.projects.exists(link.project)) this.app.switchProject(link.project);
        return;
      }
      if(!this.tasks.find(link.task)) return;
      this.taskLink = null;
      this.app.navigate('tasks');
      this.openDetail(link.task);
    }

    /* Cambió el equipo del proyecto abierto (miembros, mi rol): filtro, tarjetas y ficha. */
    applyTeam(){
      const T = Workhub.views.team;
      this.board.setAssigneeOptions(T.members(), T.meUid());
      /* Los campos del proyecto los define quien puede editarlo. */
      document.getElementById('btnFields').hidden = !T.canEdit();
      this.render();
      this.refreshDetail();
    }

    /* «Mis tareas»: filtra el tablero por las asignadas a mí. */
    showMine(){
      this.board.filterMine();
    }

    /* Me asigno o me quito una tarea. */
    toggleMine(id){
      const T = Workhub.views.team;
      const t = this.tasks.find(id);
      if(!t || !T.enabled() || !T.canEdit()) return;
      const me = T.meUid();
      const now = T.assigned(t);
      const next = now.indexOf(me) === -1 ? now.concat(me) : now.filter((u) => u !== me);
      this.tasks.save(id, {assignees:next}).then(
        () => { this.logActivity(id, next.indexOf(me) === -1 ? 'se quitó la asignación' : 'se asignó la tarea'); toast.success(next.indexOf(me) === -1 ? 'Ya no la tienes asignada' : 'Te la has asignado'); },
        () => toast.error('No se pudo cambiar la asignación')
      );
    }

    /* ---------- Columnas del tablero ---------- */

    hiddenKey(){
      return 'workhub_hidden_' + this.app.projectId;
    }

    /* Columnas ocultas de este proyecto en este navegador. */
    hiddenColumns(){
      let list = [];
      try{ list = JSON.parse(Workhub.services.preferences.read(this.hiddenKey(), '[]')); }catch(e){ list = []; }
      const keys = Workhub.models.TaskModel.STATUS.map((s) => s.key);
      list = Array.isArray(list) ? list.filter((k) => keys.indexOf(k) !== -1) : [];
      /* Nunca todas: siempre queda alguna a la vista. */
      return list.length >= keys.length ? [] : list;
    }

    setHiddenColumns(list){
      Workhub.services.preferences.write(this.hiddenKey(), JSON.stringify(list));
      this.render();
    }

    stagesApi(){
      return this.app.controllers.projects;
    }

    bindColumns(){
      const TaskModel = Workhub.models.TaskModel;
      const PT = Workhub.models.ProjectTemplates;
      const col = this.columns;
      this.board.bindColumnMenu((status, btn) => {
        const stages = TaskModel.STATUS;
        col.openMenu(btn, status, {
          index: stages.findIndex((s) => s.key === status),
          count: stages.length,
          visible: stages.length - this.hiddenColumns().length,
          tasks: this.tasks.items.filter((t) => TaskModel.stageKey(t) === status).length,
          done: !!TaskModel.statusOf(status).done,
          canRemove: stages.length > PT.MIN_STAGES,
          canDuplicate: stages.length + TaskModel.ARCHIVED.length < PT.MAX_STAGES,
          canArchive: !this.archiveBlock(status),
          archiveWhy: this.archiveBlock(status)
        });
      });
      col.bindMenu({
        edit: (status, field) => {
          const s = TaskModel.STATUS.find((x) => x.key === status);
          if(s) col.openEdit(s, field);
        },
        hide: (status) => this.setHiddenColumns(this.hiddenColumns().concat(status)),
        move: (status, dir) => this.moveColumn(status, dir),
        duplicate: (status) => this.duplicateColumn(status),
        archive: (status) => this.archiveColumn(status),
        sort: (status, by) => this.sortColumn(status, by),
        archiveAll: (status) => this.archiveTasks(this.tasks.items.filter((t) => TaskModel.stageKey(t) === status).map((t) => t.id)),
        remove: (status) => this.removeColumn(status),
        removeAll: (status) => this.removeAllTasks(status)
      });
      col.bindSubmit((status, v) => {
        this.stagesApi().updateStages((stages) => {
          const s = stages.find((x) => x.key === status);
          if(!s) return false;
          s.label = v.label;
          s.color = v.color;
          s.limit = v.limit;
          s.done = v.done;
          s.autoDelete = v.autoDelete;
          if(!stages.some((x) => x.done && !x.archived)){
            col.showError('Tiene que haber al menos una columna cuyas tarjetas cuenten como terminadas.');
            return false;
          }
        }).then((ok) => { if(ok) col.closeEdit(); });
      });
      this.board.bindShowHidden(() => this.setHiddenColumns([]));
      this.board.bindColumnMove((status, before) => this.reorderColumn(status, before));
    }

    /* Ordena las tarjetas de una columna una vez (ver TaskModel.sortColumn); después se puede
       seguir arrastrando. */
    sortColumn(status, by){
      if(!this.tasks.isReady() || !Workhub.views.team.canEdit()) return;
      const before = this.tasks.sortColumn(status, by);
      if(!before){ toast.success('La columna ya estaba en ese orden', {important:true}); return; }
      toast.undoable('Columna ordenada', () => { this.tasks.setOrders(before); return Promise.resolve(); }, 'Orden anterior restaurado');
    }

    /* Elimina las tarjetas que llevan en su columna de terminadas más días de los que esta permite
       (no hay servidor que lo haga: lo hace quien tiene el proyecto abierto). No actúa sin conexión
       ni con la pestaña oculta, y al abrir un proyecto espera un poco: la primera lectura puede
       venir de la caché y no saber aún que una tarea salió de la columna desde otro dispositivo. */
    sweepExpired(){
      const now = Date.now();
      const project = this.app.projectId;
      if(this.sweepProject !== project){
        this.sweepProject = project;
        this.sweepSince = now;
        return;
      }
      if(now - this.sweepSince < SWEEP_WAIT_MS || !this.tasks.isReady() || !Workhub.views.team.canEdit()) return;
      if(document.hidden || navigator.onLine === false) return;
      const {remove, unstamped} = this.tasks.expiredDone(now);
      if(unstamped.length) this.tasks.stampArrival(unstamped, now);
      if(!remove.length) return;
      const snap = this.tasks.snapshot(remove);
      Promise.all(remove.map((id) => this.tasks.remove(id))).then(() => {
        toast.undoable(remove.length === 1 ? Workhub.t('Se eliminó una tarea terminada hace tiempo') : Workhub.t('Se eliminaron {n} tareas terminadas hace tiempo', {n:remove.length}),
          () => this.tasks.restore(snap), remove.length === 1 ? 'Tarea restaurada' : 'Tareas restauradas');
      }, () => {});
    }

    moveColumn(status, dir){
      this.stagesApi().updateStages((stages) => {
        const i = stages.findIndex((s) => s.key === status);
        /* La vecina que se ve: las columnas archivadas guardan su sitio, pero no cuentan. */
        let j = i + dir;
        while(stages[j] && stages[j].archived) j += dir;
        if(i < 0 || j < 0 || j >= stages.length) return false;
        stages.splice(j, 0, stages.splice(i, 1)[0]);
      });
    }

    /* Suelta una columna justo antes de otra (o al final si before es null). */
    reorderColumn(status, before){
      this.stagesApi().updateStages((stages) => {
        const i = stages.findIndex((s) => s.key === status);
        if(i < 0) return false;
        const moved = stages.splice(i, 1)[0];
        let j = before ? stages.findIndex((s) => s.key === before) : -1;
        if(j < 0) j = stages.length;
        stages.splice(j, 0, moved);
      });
    }

    removeColumn(status){
      const TaskModel = Workhub.models.TaskModel;
      const s = TaskModel.STATUS.find((x) => x.key === status);
      if(!s) return;
      const n = this.tasks.items.filter((t) => TaskModel.stageKey(t) === status).length;
      const text = n
        ? 'Se eliminará la columna «' + s.label + '». Sus ' + n + (n === 1 ? ' tarjeta pasará' : ' tarjetas pasarán') + ' a la primera columna; no se borra ninguna.'
        : 'Se eliminará la columna «' + s.label + '».';
      const autos = this.app.controllers && this.app.controllers.automations;
      (autos ? autos.warningFor({stage:status}) : Promise.resolve('')).then((warn) => this.columns.confirm('Eliminar columna', text, 'Eliminar columna', warn)).then((ok) => {
        if(!ok) return;
        /* Antes de quitarla, sus tarjetas se pasan a la primera columna que quede. */
        const target = TaskModel.STATUS.filter((x) => x.key !== status)[0];
        if(target){
          this.tasks.items.filter((t) => TaskModel.stageKey(t) === status).forEach((t) => this.tasks.move(t.id, target.key));
        }
        this.stagesApi().updateStages((stages) => {
          const i = stages.findIndex((x) => x.key === status);
          if(i < 0) return false;
          const removed = stages.splice(i, 1)[0];
          const left = stages.filter((x) => !x.archived);
          if(removed.done && !left.some((x) => x.done)) left[left.length - 1].done = true;
        });
      });
    }

    removeAllTasks(status){
      const TaskModel = Workhub.models.TaskModel;
      const s = TaskModel.STATUS.find((x) => x.key === status);
      const list = this.tasks.items.filter((t) => TaskModel.stageKey(t) === status);
      if(!s || !list.length) return;
      this.columns.confirm('Eliminar todas las tarjetas',
        'Se eliminarán ' + list.length + (list.length === 1 ? ' tarjeta' : ' tarjetas') + ' de «' + s.label + '». No se puede deshacer.',
        'Eliminar todas').then((ok) => {
        if(!ok) return;
        const snap = this.tasks.snapshot(list.map((t) => t.id));
        Promise.all(list.map((t) => this.tasks.remove(t.id))).then(
          () => toast.undoable(list.length === 1 ? 'Tarjeta eliminada' : list.length + ' tarjetas eliminadas', () => this.tasks.restore(snap), list.length === 1 ? 'Tarjeta restaurada' : 'Tarjetas restauradas'),
          () => toast.error('No se pudieron eliminar todas las tarjetas'));
      });
    }

    /* ---------- Duplicar ---------- */

    /* Duplica una tarea: la copia queda debajo de la original, con su contenido, subtareas,
       etiquetas y personas asignadas (TaskModel.copyOf dice qué se lleva), y se abre su ficha. */
    duplicateTask(id){
      const T = Workhub.views.team;
      const t = this.tasks.find(id);
      if(!t || !this.tasks.isReady() || !T.canEdit()) return;
      if(t._undecryptable){ toast.error('Esta tarea no se puede descifrar con la clave de este proyecto.'); return; }
      this.tasks.duplicate(id, {title:copyName(t.title, 500)}).then((ref) => {
        const copy = ref.id;
        this.logActivity(copy, 'creó la tarea como copia de otra');
        /* A quien tenga asignada la copia se le avisa, como al crear una tarea asignada. */
        this.notifyAssigned(copy, [], T.assigned(t));
        toast.undoable('Tarea duplicada', () => this.tasks.remove(copy), 'Copia eliminada');
        /* Se abre en cuanto esté entre las tareas cargadas (lo normal es que ya lo esté). */
        this.taskLink = {project:this.app.projectId, task:copy, until:Date.now() + 5000};
        this.tryTaskLink();
      }, () => toast.error('No se pudo duplicar la tarea'));
    }

    /* Duplica una columna con sus tarjetas: la copia va justo detrás, con el mismo color, límite
       y «cuenta como terminada». Las tarjetas son copias independientes, con sus mismos títulos
       y en el mismo orden. Se puede deshacer desde el aviso. */
    duplicateColumn(status){
      const TaskModel = Workhub.models.TaskModel;
      const PT = Workhub.models.ProjectTemplates;
      const s = TaskModel.STATUS.find((x) => x.key === status);
      if(!s || !this.tasks.isReady() || !Workhub.views.team.canEdit()) return;
      if(TaskModel.STATUS.length + TaskModel.ARCHIVED.length >= PT.MAX_STAGES){ toast.error('El proyecto ya tiene el máximo de columnas.'); return; }
      const key = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      /* Las tarjetas de ahora, antes de que exista la columna nueva. */
      const cards = this.tasks.inStatus(status);
      const saved = this.stagesApi().updateStages((stages) => {
        const i = stages.findIndex((x) => x.key === status);
        if(i < 0) return false;
        const copy = {key:key, label:copyName(s.label, 40), color:s.color, done:!!s.done};
        if(s.limit) copy.limit = s.limit;
        stages.splice(i + 1, 0, copy);
      });
      /* updateStages enseña la columna al momento y guarda después: si no está, no se llegó a crear. */
      if(!TaskModel.STATUS.some((x) => x.key === key)){ toast.error('No se pudo duplicar la columna'); return; }
      Promise.all([saved, this.tasks.duplicateInto(cards, key)]).then(([ok, out]) => {
        /* La columna no se pudo guardar (updateStages ya lo ha dicho): sus tarjetas sobran. */
        if(!ok){ out.ids.forEach((id) => this.tasks.remove(id).catch(() => {})); return; }
        if(out.failed) toast.error('No se pudieron duplicar todas las tarjetas de la columna');
        toast.undoable('Columna duplicada', () => this.undoColumnCopy(key, out.ids), 'Copia eliminada');
      });
    }

    /* Deshacer «Duplicar columna»: borra las copias que sigan en esa columna y la quita. Lo que
       alguien haya movido ya a otra columna se queda donde está. */
    undoColumnCopy(key, ids){
      const here = ids.filter((id) => { const t = this.tasks.findAny(id); return t && t.status === key; });
      return Promise.all(here.map((id) => this.tasks.remove(id))).then(() => this.stagesApi().updateStages((stages) => {
        const i = stages.findIndex((x) => x.key === key);
        if(i < 0) return false;
        stages.splice(i, 1);
      }));
    }

    /* ---------- Archivo ---------- */

    /* Archiva tareas: salen del tablero (y del calendario, los avisos…) sin perder nada, y se
       restauran desde «Archivados» o con «Deshacer» en el aviso. No es eliminar. */
    archiveTasks(ids){
      if(!this.tasks.isReady() || !Workhub.views.team.canEdit()) return;
      const list = (Array.isArray(ids) ? ids : []).filter((id) => { const t = this.tasks.find(id); return t && !t._undecryptable; });
      if(!list.length) return;
      if(list.indexOf(this.detailId) !== -1) this.closeDetail();
      if(list.indexOf(this.currentId) !== -1) this.closeDialog();
      this.tasks.archive(list).then((done) => {
        this.board.setSelecting(false);
        if(done.length < list.length) toast.error(list.length === 1 ? 'No se pudo archivar la tarea' : 'No se pudieron archivar todas las tareas');
        if(!done.length) return;
        done.forEach((id) => this.logActivity(id, 'archivó la tarea'));
        toast.undoable(done.length === 1 ? 'Tarea archivada' : done.length + ' tareas archivadas',
          () => Promise.all(done.map((id) => this.tasks.unarchive(id))).then(() => done.forEach((id) => this.logActivity(id, 'restauró la tarea'))),
          done.length === 1 ? 'Tarea restaurada' : 'Tareas restauradas');
      });
    }

    restoreTask(id){
      if(!this.tasks.isReady() || !Workhub.views.team.canEdit()) return;
      this.tasks.unarchive(id).then((patch) => {
        this.logActivity(id, 'restauró la tarea');
        /* Su columna está archivada o ya no existe: se dice dónde ha ido a parar. */
        const msg = patch.status ? Workhub.t('Tarea restaurada en «{col}»', {col:Workhub.models.TaskModel.statusOf(patch.status).label}) : Workhub.t('Tarea restaurada');
        toast.success(msg, {important:true});
      }, () => toast.error('No se pudo restaurar la tarea'));
    }

    /* Eliminar de verdad una tarea archivada (se puede deshacer desde el aviso: vuelve al archivo). */
    removeArchivedTask(id){
      const t = this.tasks.findAny(id);
      if(!t || !this.tasks.isReady() || !Workhub.views.team.canEdit()) return;
      const name = t._undecryptable ? Workhub.t('No se puede descifrar') : (t.title || Workhub.t('Sin título'));
      this.columns.confirm('Eliminar tarea', Workhub.t('Se eliminará «{name}» con sus notas. Podrás deshacerlo desde el aviso que sale después.', {name:name}), 'Eliminar').then((ok) => {
        if(!ok || !this.tasks.findAny(id)) return;
        const snap = this.tasks.snapshot(id);
        this.tasks.remove(id).then(
          () => toast.undoable('Tarea eliminada', () => this.tasks.restore(snap), 'Tarea restaurada'),
          () => toast.error('No se pudo eliminar la tarea'));
      });
    }

    /* Por qué no se puede archivar una columna (vacío si se puede): el tablero necesita un mínimo
       de columnas y al menos una en la que las tarjetas cuenten como terminadas. */
    archiveBlock(status){
      const TaskModel = Workhub.models.TaskModel;
      const MIN = Workhub.models.ProjectTemplates.MIN_STAGES;
      const stages = TaskModel.STATUS;
      const s = stages.find((x) => x.key === status);
      if(!s) return Workhub.t('Esta columna ya no existe.');
      if(stages.length <= MIN) return Workhub.t('El tablero necesita al menos {n} columnas.', {n:MIN});
      if(s.done && !stages.some((x) => x.done && x !== s)) return Workhub.t('Es la única columna cuyas tarjetas cuentan como terminadas.');
      return '';
    }

    setColumnArchived(key, archived){
      return this.stagesApi().updateStages((stages) => {
        const s = stages.find((x) => x.key === key);
        if(!s || !!s.archived === archived) return false;
        if(archived) s.archived = true;
        else delete s.archived;
      });
    }

    /* Archiva una columna con sus tarjetas: desaparecen del tablero y vuelven tal cual al restaurarla. */
    archiveColumn(status){
      if(!Workhub.views.team.canEdit() || this.archiveBlock(status)) return;
      const s = Workhub.models.TaskModel.STATUS.find((x) => x.key === status);
      const autos = this.app.controllers && this.app.controllers.automations;
      /* Solo se pregunta si una automatización usa la columna (quedará en pausa). */
      (autos ? autos.warningFor({stage:status}) : Promise.resolve('')).then((warn) => (warn
        ? this.columns.confirm('Archivar columna', Workhub.t('Se archivará la columna «{name}» con sus tarjetas. Podrás restaurarla desde Archivados.', {name:s.label}), 'Archivar columna', warn)
        : true)).then((ok) => {
        if(!ok) return;
        this.setColumnArchived(status, true).then((saved) => {
          if(saved) toast.undoable('Columna archivada', () => this.setColumnArchived(status, false).then((back) => { if(!back) throw new Error('not-restored'); }), 'Columna restaurada');
        });
      });
    }

    restoreColumn(key){
      if(!Workhub.views.team.canEdit()) return;
      this.setColumnArchived(key, false).then((ok) => { if(ok) toast.success(Workhub.t('Columna restaurada'), {important:true}); });
    }

    /* Eliminar de verdad una columna archivada: como al eliminar una del tablero, sus tarjetas no
       se borran; pasan a la primera columna (una tarea cuyo estado ya no existe cae ahí). */
    removeArchivedColumn(key){
      const TaskModel = Workhub.models.TaskModel;
      const s = TaskModel.ARCHIVED.find((x) => x.key === key);
      if(!s || !Workhub.views.team.canEdit()) return;
      const n = this.tasks.inArchivedStage(key).length;
      const text = n
        ? 'Se eliminará la columna «' + s.label + '». Sus ' + n + (n === 1 ? ' tarjeta pasará' : ' tarjetas pasarán') + ' a la primera columna; no se borra ninguna.'
        : 'Se eliminará la columna «' + s.label + '».';
      this.columns.confirm('Eliminar columna', text, 'Eliminar columna').then((ok) => {
        if(!ok) return;
        this.stagesApi().updateStages((stages) => {
          const i = stages.findIndex((x) => x.key === key && x.archived);
          if(i < 0) return false;
          stages.splice(i, 1);
        });
      });
    }

    renderArchive(){
      const TaskModel = Workhub.models.TaskModel;
      const name = (key) => { const s = TaskModel.STATUS.concat(TaskModel.ARCHIVED).find((x) => x.key === key); return s ? s.label : ''; };
      this.archive.render({
        canEdit: Workhub.views.team.canEdit(),
        columns: TaskModel.ARCHIVED.map((s) => ({key:s.key, label:s.label, dot:s.dot, count:this.tasks.inArchivedStage(s.key).length})),
        tasks: this.tasks.archivedItems().map((t) => ({id:t.id, title:t.title || '', locked:!!t._undecryptable, at:+t.archivedAt,
          cliente:this.app.clientsEnabled() ? (t.cliente || '') : '', column:name(t.status)}))
      });
    }

    /* ---------- Ficha de la tarea ---------- */

    detailContext(){
      const autos = this.app.controllers && this.app.controllers.automations;
      return {contacts:this.contacts.items, vault:this.vault, tasks:this.tasks, voter:this.voterId(), buttons:autos ? autos.buttons() : []};
    }

    /* La tarjeta (o la fila) crece hasta ser la ficha; si no está a la vista, se abre sin más. */
    openDetail(id){
      const show = () => this.showDetail(id);
      const from = this.tasks.find(id) && !document.querySelector('dialog[open]') && sheet.origin(id);
      if(!sheet.morph(from, show, () => (this.detail.dlg.open ? this.detail.hero : null))) show();
    }

    showDetail(id){
      const t = this.tasks.find(id);
      if(!t) return;
      if(t._undecryptable){ toast.error('Esta tarea no se puede descifrar con la clave de este proyecto.'); return; }
      this.releaseDetail();
      this.detailId = id;
      this.detail.open(t, this.detailContext());
      this.loadGithubDetails(t);
      try{
        this.stopDetailNotes = this.tasks.watchNotes(id,
          (docs) => this.detail.renderNotes(docs),
          () => this.detail.showNotesError());
      }catch(e){
        this.detail.showNotesError();
      }
    }

    /* Mantiene la ficha al día si cambian la tarea, sus vínculos o los clientes. */
    /* Actividad y pull requests de la incidencia enlazada con GitHub (si la hay). */
    loadGithubDetails(t){
      const gh = this.app.controllers.github;
      if(!gh || !gh.canLoadDetails(t)) return;
      const id = t.id;
      const same = () => this.detail.isOpen() && this.detailId === id;
      gh.loadDetails(t).then((d) => { if(same()) this.detail.renderGithub(id, d); })
        .catch((err) => { if(same()) this.detail.renderGithub(id, null, err); });
    }

    refreshDetail(){
      if(!this.detailId || !this.detail.isOpen()) return;
      /* Eliminada o archivada (también desde otro dispositivo): la ficha se cierra. */
      const t = this.tasks.find(this.detailId);
      if(!t){ this.closeDetail(); return; }
      this.detail.render(t, this.detailContext());
    }

    releaseDetail(){
      if(this.stopDetailNotes){ this.stopDetailNotes(); this.stopDetailNotes = null; }
      this.detailId = null;
    }

    /* now: sin animación de salida (se va a abrir otra cosa en su sitio). */
    closeDetail(now){
      this.releaseDetail();
      this.detail.close(now);
    }

    onDetailLinkAction(action, id, btn){
      switch(action){
        case 'open-contact':
          this.closeDetail();
          this.app.controllers.clients.showContact(id);
          break;
        case 'open-task':
          this.openDetail(id);
          break;
        case 'toggle-linked-vault':
          if(!this.vault.find(id)) return;
          this.vault.toggleVisible(id).then(() => this.refreshDetail()).catch(() => {});
          break;
        case 'copy-linked-vault':
          if(!this.vault.find(id)) return;
          this.vault.reveal(id).then((data) => this.detail.copy(btn, data.password)).catch(() => {});
          break;
        case 'goto-vault': {
          const returnTo = this.detailId;
          this.closeDetail();
          this.app.controllers.vault.returnToTaskAfterUnlock(returnTo, 'detail');
          this.app.navigate('vault');
          break;
        }
      }
    }

    /* ---------- Diálogo ---------- */

    openNew(status){
      this.releaseTask();
      const items = this.tasks.items;
      const deflt = items.length && items[0].cliente ? items[0].cliente : '';
      this.dialog.openNew(this.app.clientNames(), deflt, status);
      this.dialog.markClean();
    }

    /* Nueva tarea con fecha (y cliente) ya elegidos, desde el calendario. */
    openNewOn(date, cliente){
      this.openNew();
      this.dialog.setDueDate(date);
      if(cliente) this.dialog.setCliente(this.app.clientNames(), cliente);
      this.dialog.markClean();
    }

    openEdit(id, fromDetail){
      const t = this.tasks.find(id);
      if(!t) return;
      if(t._undecryptable){ toast.error('Esta tarea no se puede descifrar con la clave de este proyecto.'); return; }
      this.releaseTask();
      this.backToDetailId = fromDetail ? id : null;
      this.linkedContacts = Array.isArray(t.linkedContacts) ? t.linkedContacts.slice() : [];
      this.linkedVault = Array.isArray(t.linkedVault) ? t.linkedVault.slice() : [];
      this.renderLinks();
      this.dialog.openEdit(t, this.app.clientNames());
      this.dialog.markClean();

      try{
        this.currentId = t.id;
        this.renderRelations();
        this.stopNotes = this.tasks.watchNotes(t.id,
          (docs) => this.dialog.renderNotes(docs),
          () => this.dialog.showNotesError());
      }catch(e){
        this.dialog.showNotesError();
      }
    }

    /* Deja de escuchar las notas de la tarea abierta y olvida sus vínculos. */
    releaseTask(){
      if(this.stopNotes){ this.stopNotes(); this.stopNotes = null; }
      this.currentId = null;
      this.linkedContacts = [];
      this.linkedVault = [];
    }

    /* Cancelar, la × o Escape: si hay cambios sin guardar, pregunta antes de perderlos. */
    requestClose(){
      if(!this.dialog.isDirty()){ this.closeDialog(true); return; }
      if(this.discarding) return;
      this.discarding = true;
      this.columns.confirm('Descartar cambios', 'Hay cambios sin guardar en esta tarea. Si cierras ahora, se pierden.', 'Descartar').then((ok) => {
        this.discarding = false;
        if(ok && this.dialog.isOpen()) this.closeDialog(true);
      });
    }

    /* back: volver a la ficha si el formulario se abrió desde ella. */
    closeDialog(back){
      const returnTo = back ? this.backToDetailId : null;
      const id = this.currentId;
      this.backToDetailId = null;
      this.releaseTask();
      const leave = () => {
        this.dialog.close();
        if(returnTo) this.showDetail(returnTo);
      };
      const to = () => (this.detail.dlg.open ? this.detail.hero : id && sheet.origin(id));
      if(!this.dialog.isOpen() || !sheet.morph(this.dialog.hero, leave, to, !!returnTo)) leave();
    }

    save(id, values){
      if(!this.tasks.isReady()){ this.closeDialog(); return; }
      if(this.app.clientsEnabled()){
        if(!values.cliente || !values.title) return;
      } else {
        /* Sin clientes: no se asigna ninguno (una tarea que ya lo tenía lo conserva). */
        if(!values.title) return;
        const prev = id ? this.tasks.find(id) : null;
        values.cliente = prev ? (prev.cliente || '') : '';
      }
      if(values.assignees === undefined) delete values.assignees;
      const prevTask = id ? this.tasks.find(id) : null;
      const had = prevTask ? Workhub.views.team.assigned(prevTask) : [];
      this.tasks.save(id, values).then((ref) => {
        this.logActivity(id || ref.id, id ? 'editó la tarea' : 'creó la tarea');
        if(values.assignees) this.notifyAssigned(id || ref.id, had, values.assignees);
        toast.success(id ? 'Cambios guardados' : 'Tarea creada');
        this.closeDialog(true);
      }, () => {
        toast.error('No se pudo guardar la tarea');
        this.closeDialog();
      });
    }

    remove(id){
      if(!id || !this.tasks.isReady()) return;
      const snap = this.tasks.snapshot(id);
      this.tasks.remove(id).then(() => {
        toast.undoable('Tarea eliminada', () => this.tasks.restore(snap), 'Tarea restaurada');
        this.closeDialog();
      }, () => {
        toast.error('No se pudo eliminar la tarea');
        this.closeDialog();
      });
    }

    /* Elimina de una vez las tareas marcadas en el tablero o en la lista. Pide confirmación y, como
       al eliminar una, se puede deshacer desde el aviso. */
    removeMany(ids){
      if(!this.tasks.isReady() || !Workhub.views.team.canEdit()) return;
      const list = (Array.isArray(ids) ? ids : []).filter((id) => this.tasks.find(id));
      if(!list.length) return;
      const n = list.length;
      this.columns.confirm(n === 1 ? 'Eliminar tarea' : 'Eliminar tareas',
        (n === 1 ? 'Se eliminará la tarea seleccionada.' : 'Se eliminarán las ' + n + ' tareas seleccionadas.') + ' Podrás deshacerlo desde el aviso que sale después.',
        n === 1 ? 'Eliminar' : 'Eliminar ' + n).then((ok) => {
        if(!ok) return;
        /* Las que sigan existiendo al confirmar (otra persona pudo borrar alguna mientras tanto). */
        const alive = list.filter((id) => this.tasks.find(id));
        if(!alive.length){ this.board.setSelecting(false); return; }
        const snap = this.tasks.snapshot(alive);
        Promise.all(alive.map((id) => this.tasks.remove(id))).then(() => {
          this.board.setSelecting(false);
          toast.undoable(alive.length === 1 ? 'Tarea eliminada' : alive.length + ' tareas eliminadas', () => this.tasks.restore(snap), alive.length === 1 ? 'Tarea restaurada' : 'Tareas restauradas');
        }, () => toast.error('No se pudieron eliminar todas las tareas'));
      });
    }

    addNote(text, files){
      if(!this.currentId) return;
      this.dialog.setAddingNote(true);
      this.saveNote(this.currentId, text, files).then(() => this.dialog.resetNoteForm(),
        (msg) => this.dialog.showNoteError(msg || 'No se pudo añadir la nota.'))
        .then(() => this.dialog.setAddingNote(false));
    }

    /* ---------- Vínculos con contactos y contraseñas ---------- */

    renderLinks(){
      this.dialog.renderLinkedContacts(this.linkedContacts, this.contacts.items);
      this.dialog.renderLinkedVault(this.linkedVault, this.vault);
    }

    persistLinks(){
      if(!this.currentId || !this.tasks.isReady()) return;
      this.tasks.saveLinks(this.currentId, this.linkedContacts, this.linkedVault);
    }

    link(kind, id){
      if(!this.currentId) return;
      if(kind === 'contacts') this.linkedContacts = this.linkedContacts.concat([id]);
      else this.linkedVault = this.linkedVault.concat([id]);
      this.renderLinks();
      this.persistLinks();
    }

    /* ---------- Relaciones entre tareas ---------- */

    /* Las relaciones de la tarea abierta en el formulario y las tareas con las que aún se puede relacionar. */
    renderRelations(){
      if(!this.currentId || !this.dialog.isOpen()) return;
      const relations = this.tasks.relationsOf(this.currentId);
      const taken = relations.map((r) => r.id);
      const candidates = this.tasks.items.filter((t) => t.id !== this.currentId && !t._undecryptable && taken.indexOf(t.id) === -1)
        .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), Workhub.i18n.locale, {numeric:true, sensitivity:'base'}));
      this.dialog.renderRelations(relations, candidates);
    }

    /* Relaciona la tarea abierta con otra, o quita la relación (kind ''). Se guarda al momento. */
    relate(kind, otherId){
      if(!this.currentId || !this.tasks.isReady() || !Workhub.views.team.canEdit()) return;
      const why = {
        cycle:'No se puede: esas dos tareas acabarían esperándose la una a la otra.',
        limit:'Una tarea admite hasta 50 relaciones de cada tipo.'
      };
      this.tasks.setRelation(this.currentId, otherId, kind).then((reason) => {
        if(reason) this.dialog.showRelationError(why[reason] || 'No se pudo guardar la relación.');
      }, () => this.dialog.showRelationError('No se pudo guardar la relación.')).then(() => this.renderRelations());
    }

    onLinkedAction(action, id, btn){
      switch(action){
        case 'unlink-contact':
          this.linkedContacts = this.linkedContacts.filter((x) => x !== id);
          this.renderLinks();
          this.persistLinks();
          break;
        case 'unlink-vault':
          this.linkedVault = this.linkedVault.filter((x) => x !== id);
          this.renderLinks();
          this.persistLinks();
          break;
        case 'open-contact':
          this.closeDialog();
          this.app.controllers.clients.showContact(id);
          break;
        case 'open-task':
          this.closeDialog();
          this.openDetail(id);
          break;
        case 'unlink-task':
          this.relate('', id);
          break;
        case 'toggle-linked-vault':
          if(!this.vault.find(id)) return;
          this.vault.toggleVisible(id).then(() => this.renderLinks()).catch(() => {});
          break;
        case 'copy-linked-vault':
          if(!this.vault.find(id)) return;
          this.vault.reveal(id).then((data) => this.dialog.copy(btn, data.password)).catch(() => {});
          break;
        case 'goto-vault': {
          /* Tras desbloquear, el gestor de contraseñas vuelve a abrir esta tarea. */
          const returnTo = this.currentId;
          this.closeDialog();
          this.app.controllers.vault.returnToTaskAfterUnlock(returnTo, 'edit');
          this.app.navigate('vault');
          break;
        }
      }
    }
  }

  Workhub.controllers.TasksController = TasksController;
})();
