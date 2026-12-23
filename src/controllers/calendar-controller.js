/* Calendario: navegación por meses, agenda del día y reuniones. */
(function(){
  const {todayYmd, parseYmd} = Workhub.utils.dates;
  const MeetingModel = Workhub.models.MeetingModel;
  const toast = Workhub.views.toast;

  class CalendarController {
    constructor(app, view){
      this.app = app;
      this.tasks = app.models.tasks;
      this.meetings = app.models.meetings;
      this.view = view;

      const now = new Date();
      this.year = now.getFullYear();
      this.month = now.getMonth();
      this.selected = todayYmd();
      this.mode = 'month';
      try{ const saved = localStorage.getItem('workhub_cal_mode'); if(saved === 'week' || saved === 'day') this.mode = saved; }catch(e){}
      this.view.setMode(this.mode);

      this.tasks.on('change', () => this.render());
      this.meetings.on('change', () => this.render());
      app.models.clients.on('change', () => {
        const names = app.clientNames();
        this.view.setClientOptions(names);
        this.view.cliente.populate(names);
        this.render();
      });

      this.view.bindToolbar({
        prev: () => this.shift(-1),
        next: () => this.shift(1),
        mode: (m) => this.setMode(m),
        today: () => { this.selectDate(todayYmd()); this.render(); },
        newMeeting: () => this.openNewMeeting(this.selected),
        filter: () => this.render()
      });
      this.view.bindGrid({
        openItem: (kind, id) => this.openItem(kind, id),
        selectDate: (date, scroll) => this.selectDate(date, scroll),
        newMeetingOn: (date) => this.openNewMeeting(date),
        move: (kind, id, date) => this.moveItem(kind, id, date)
      });
      this.view.bindDay({
        openItem: (kind, id) => this.openItem(kind, id),
        newMeeting: () => this.openNewMeeting(this.selected),
        newTask: () => this.app.controllers.tasks.openNewOn(this.selected, this.view.clientFilter())
      });

      this.view.cliente.bindCreate((name) => app.createClient(name));
      this.view.bindMeetingSubmit((id, values) => this.saveMeeting(id, values));
      this.view.bindMeetingDelete((id) => this.removeMeeting(id));
      this.view.bindMeetingEdit((id) => this.openEditMeeting(id));
    }

    /* Agrupa tareas (por fecha límite) y reuniones por día, según el filtro. */
    buckets(){
      const filter = this.view.clientFilter();
      const map = {};
      const bucket = (k) => map[k] || (map[k] = {tasks:[], meetings:[]});
      this.tasks.items.forEach((t) => {
        if(!t.dueDate || (filter && t.cliente !== filter)) return;
        bucket(t.dueDate).tasks.push(t);
      });
      this.meetings.items.forEach((m) => {
        if(!m.date || (filter && m.cliente !== filter)) return;
        bucket(m.date).meetings.push(m);
      });
      Object.keys(map).forEach((k) => {
        map[k].meetings.sort(MeetingModel.byStart);
        map[k].tasks.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      });
      return map;
    }

    /* Tareas con intervalo (fecha de inicio anterior a la fecha límite, o solo inicio), según
       el filtro: [{task, start, end}]. El calendario las pinta también en los días anteriores
       a la fecha límite. */
    spans(){
      const TaskModel = Workhub.models.TaskModel;
      const filter = this.view.clientFilter();
      const out = [];
      this.tasks.items.forEach((t) => {
        if(filter && t.cliente !== filter) return;
        const r = TaskModel.rangeOf(t);
        if(r && (!t.dueDate || (r.end === t.dueDate && r.start < r.end))) out.push({task:t, start:r.start, end:r.end});
      });
      return out.sort((a, b) => a.start.localeCompare(b.start) || (a.task.createdAt || 0) - (b.task.createdAt || 0));
    }

    render(){
      if(!this.view.isVisible()) return;
      const map = this.buckets();
      const spans = this.spans();
      this.view.render(this.year, this.month, this.selected, map, this.mode, spans);
      this.view.renderDay(this.selected, map[this.selected], this.upcoming(map, this.selected), spans);
      this.fillExtensions();
    }

    /* Lo siguiente a partir del día elegido: reuniones y tareas sin terminar de los días
       posteriores, por orden, hasta cinco. */
    upcoming(map, from){
      const TaskModel = Workhub.models.TaskModel;
      const out = [];
      Object.keys(map).filter((k) => k > from).sort().some((k) => {
        map[k].meetings.forEach((m) => out.push({kind:'meeting', date:k, item:m}));
        map[k].tasks.forEach((t) => { if(!TaskModel.isDone(t)) out.push({kind:'task', date:k, item:t}); });
        return out.length >= 5;
      });
      return out.slice(0, 5);
    }

    /* Botones de plugins de la barra: reciben el día elegido. */
    fillExtensions(){
      const slot = document.getElementById('calExtSlot');
      slot.setAttribute('data-ext-context', JSON.stringify({date:this.selected}));
      Workhub.views.extensions.fillSlots(slot.parentNode);
    }

    setMode(mode){
      if(mode !== 'month' && mode !== 'week' && mode !== 'day') return;
      this.mode = mode;
      try{ localStorage.setItem('workhub_cal_mode', mode); }catch(e){}
      this.view.setMode(mode);
      /* Al volver al mes se enseña el mes del día elegido. */
      const d = parseYmd(this.selected);
      this.year = d.getFullYear();
      this.month = d.getMonth();
      this.render();
    }

    /* Flechas: un mes, una semana o un día según la vista. */
    shift(delta){
      if(this.mode === 'month'){ this.shiftMonth(delta); return; }
      const d = parseYmd(this.selected);
      const step = this.mode === 'week' ? 7 : 1;
      this.selectDate(Workhub.utils.dates.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta * step)));
    }

    shiftMonth(delta){
      this.month += delta;
      if(this.month < 0){ this.month = 11; this.year--; }
      if(this.month > 11){ this.month = 0; this.year++; }
      this.render();
    }

    selectDate(date, scroll){
      this.selected = date;
      const d = parseYmd(date);
      if(this.mode !== 'month' || d.getFullYear() !== this.year || d.getMonth() !== this.month){
        this.year = d.getFullYear();
        this.month = d.getMonth();
        this.render();
      } else {
        this.view.markSelected(date);
        const map = this.buckets();
        this.view.renderDay(date, map[date], this.upcoming(map, date), this.spans());
        this.fillExtensions();
      }
      if(scroll) this.view.scrollToDay();
    }

    openItem(kind, id){
      if(kind === 'task') this.app.controllers.tasks.openDetail(id);
      else this.openMeetingDetail(id);
    }

    moveItem(kind, id, date){
      if(!date) return;
      if(kind === 'task') this.tasks.reschedule(id, date);
      else if(kind === 'meeting') this.meetings.reschedule(id, date);
    }

    /* ---------- Reuniones ---------- */

    openNewMeeting(date){
      this.view.openNewMeeting(this.app.clientNames(), this.view.clientFilter() || '', date || this.selected || todayYmd(), this.leadPrefs());
    }

    /* Avisos de reuniones según Ajustes: {on, leads}. */
    leadPrefs(){
      const p = this.app.controllers.reminders.prefs;
      return {on:p.on, leads:p.meetLeads};
    }

    openEditMeeting(id){
      const m = this.meetings.find(id);
      if(m) this.view.openEditMeeting(m, this.app.clientNames(), this.leadPrefs());
    }

    openMeetingDetail(id){
      const m = this.meetings.find(id);
      const reminders = this.app.controllers.reminders;
      if(m) this.view.openMeetingDetail(m, reminders.prefs.on ? reminders.leadsFor(m) : []);
    }

    saveMeeting(id, values){
      if(!this.meetings.isReady()){ this.view.closeMeeting(); return; }
      const result = MeetingModel.validate(values);
      if(!result.body){
        if(result.error) this.view.showMeetingError(result.error);
        return;
      }
      this.meetings.save(id, result.body).then(() => {
        if(result.body.reminders && this.meetings.remindersUnsupported) toast.error('Reunión guardada, pero sin sus avisos propios: se usarán los de Ajustes.');
        else toast.success(id ? 'Reunión actualizada' : 'Reunión programada');
        this.view.closeMeeting();
        this.selectDate(result.body.date);
      }).catch(() => this.view.showMeetingError('No se pudo guardar la reunión. Inténtalo de nuevo.'));
    }

    removeMeeting(id){
      if(!id || !this.meetings.isReady()) return;
      const snap = this.meetings.snapshot(id);
      this.meetings.remove(id).then(() => {
        toast.undoable('Reunión eliminada', () => this.meetings.restore(snap), 'Reunión restaurada');
        this.view.closeMeeting();
      }, () => {
        toast.error('No se pudo eliminar la reunión');
        this.view.closeMeeting();
      });
    }
  }

  Workhub.controllers.CalendarController = CalendarController;
})();
