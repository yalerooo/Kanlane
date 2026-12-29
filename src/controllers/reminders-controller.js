/* Recordatorios: avisa de las tareas que vencen y de las reuniones próximas
   mientras Kanlane está abierto (aviso dentro de la app y, si el usuario lo
   permite, notificación del navegador cuando la pestaña está en segundo plano).
   Solo mira el proyecto abierto. Cada aviso se da una sola vez: lo ya avisado
   se recuerda en este navegador (workhub_reminded). */
(function(){
  const prefs = Workhub.services.preferences;
  const toast = Workhub.views.toast;
  const TaskModel = Workhub.models.TaskModel;
  const MeetingModel = Workhub.models.MeetingModel;
  const {parseYmd, todayYmd} = Workhub.utils.dates;

  const PREFS_KEY = 'workhub_reminders';
  const SEEN_KEY = 'workhub_reminded';
  const TICK_MS = 60000;
  const KEEP_MS = 10 * 86400000;
  const SUMMARY_FROM = 4;   /* desde cuántos avisos nuevos se agrupan en uno solo */
  const DEFAULTS = {on:true, taskLead:0, meetLeads:[10]};

  function readJson(key, fallback){
    try{ return JSON.parse(prefs.read(key, '')) || fallback; }catch(e){ return fallback; }
  }

  function meetingText(mt, due){
    const t = Workhub.t;
    const title = mt.title || t('Reunión');
    if(due.minutes === 0) return t('«{title}» empieza ahora', {title});
    if(due.minutes !== null && due.minutes <= 60) return t('«{title}» empieza en {n} min', {title, n:due.minutes});
    const timed = due.minutes !== null;
    const data = {title, n:due.days, hora:mt.start};
    if(due.days === 0) return t(timed ? '«{title}» es hoy a las {hora}' : '«{title}» es hoy', data);
    if(due.days === 1) return t(timed ? '«{title}» es mañana a las {hora}' : '«{title}» es mañana', data);
    return t(timed ? '«{title}» es en {n} días, a las {hora}' : '«{title}» es en {n} días', data);
  }

  class RemindersController {
    constructor(app, view){
      this.app = app;
      this.view = view;
      const saved = readJson(PREFS_KEY, {});
      /* Antes había una sola antelación para las reuniones (meetLead). */
      if(!Array.isArray(saved.meetLeads) && saved.meetLead) saved.meetLeads = [saved.meetLead];
      delete saved.meetLead;
      this.prefs = Object.assign({}, DEFAULTS, saved);
      this.prefs.meetLeads = MeetingModel.cleanLeads(this.prefs.meetLeads);
      this.seen = readJson(SEEN_KEY, {});

      this.view.bind({
        toggle: (on) => { this.prefs.on = on; this.savePrefs(); if(on) this.check(); },
        taskLead: (d) => { this.prefs.taskLead = d; this.savePrefs(); this.check(); },
        meetLeads: (list) => { this.prefs.meetLeads = list; this.savePrefs(); this.check(); },
        notify: () => this.askPermission()
      });
      this.view.render(this.prefs, this.permission());

      /* Primera pasada cuando ya hay datos; después, cada minuto y al volver a la pestaña. */
      this.timer = null;
      let first = true;
      const onData = () => {
        if(first && app.models.tasks.isReady() && app.models.meetings.isReady()){ first = false; setTimeout(() => this.check(), 1500); }
      };
      app.models.tasks.on('change', onData);
      app.models.meetings.on('change', onData);
      this.timer = setInterval(() => this.check(), TICK_MS);
      document.addEventListener('visibilitychange', () => { if(!document.hidden) this.check(); });
    }

    savePrefs(){
      prefs.write(PREFS_KEY, JSON.stringify(this.prefs));
      this.view.render(this.prefs, this.permission());
    }

    permission(){
      return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
    }

    askPermission(){
      if(typeof Notification === 'undefined') return;
      Notification.requestPermission().then(() => this.view.render(this.prefs, this.permission())).catch(() => {});
    }

    /* Antelaciones de una reunión: las suyas o, si no tiene, las de Ajustes. */
    leadsFor(meeting){
      return meeting && Array.isArray(meeting.reminders) ? MeetingModel.cleanLeads(meeting.reminders) : this.prefs.meetLeads;
    }

    /* Avisos que tocan ahora: [{key, text, run}] (los que ya se dieron no salen). */
    due(){
      const m = this.app.models;
      const project = this.app.projectId;
      const today = todayYmd();
      const list = [];
      const t = Workhub.t;

      m.tasks.items.forEach((task) => {
        if(!task.dueDate || TaskModel.isDone(task)) return;
        const title = task.title || t('Sin título');
        const open = () => { this.app.navigate('tasks'); this.app.controllers.tasks.openDetail(task.id); };
        if(task.dueDate < today){
          list.push({key:'t:' + task.id + ':overdue:' + today, kind:'overdue', text:t('«{title}» está vencida', {title}), run:open});
        } else if(task.dueDate === today){
          list.push({key:'t:' + task.id + ':today:' + today, kind:'today', text:t('«{title}» vence hoy', {title}), run:open});
        } else {
          const days = Math.round((parseYmd(task.dueDate) - parseYmd(today)) / 86400000);
          if(days >= 1 && days <= this.prefs.taskLead){
            list.push({key:'t:' + task.id + ':soon:' + task.dueDate, kind:'soon',
              text:days === 1 ? t('«{title}» vence mañana', {title}) : t('«{title}» vence en {n} días', {title, n:days}), run:open});
          }
        }
      });

      const now = new Date();
      m.meetings.items.forEach((mt) => {
        if(!mt.date) return;
        const due = MeetingModel.dueReminder(mt, this.leadsFor(mt), now);
        if(!due) return;
        /* La antelación va en la clave: cada una avisa una vez. */
        list.push({key:'m:' + mt.id + ':' + mt.date + ':' + (mt.start || '') + ':' + due.lead, kind:'meeting',
          text:meetingText(mt, due),
          run:() => { this.app.navigate('calendar'); this.app.controllers.calendar.selectDate(mt.date); this.app.controllers.calendar.openMeetingDetail(mt.id); }});
      });

      return list.filter((r) => !this.seen[project + '|' + r.key]);
    }

    check(){
      if(!this.prefs.on) return;
      const m = this.app.models;
      if(!m.tasks.isReady() || !m.meetings.isReady()) return;
      const fresh = this.due();
      if(!fresh.length) return;
      const project = this.app.projectId;
      const now = Date.now();
      fresh.forEach((r) => { this.seen[project + '|' + r.key] = now; });
      Object.keys(this.seen).forEach((k) => { if(now - this.seen[k] > KEEP_MS) delete this.seen[k]; });
      prefs.write(SEEN_KEY, JSON.stringify(this.seen));

      /* Dos o más tareas (o muchos avisos de lo que sea) a la vez: un solo resumen. */
      const tasks = fresh.filter((r) => r.kind !== 'meeting');
      const group = fresh.length >= SUMMARY_FROM ? fresh : tasks.length > 1 ? tasks : [];
      if(group.length){
        const overdue = group.filter((r) => r.kind === 'overdue').length;
        const rest = group.length - overdue;
        const parts = [];
        if(overdue) parts.push(Workhub.t(overdue === 1 ? '1 vencida' : '{n} vencidas', {n:overdue}));
        if(rest) parts.push(Workhub.t(rest === 1 ? '1 por vencer o próxima' : '{n} por vencer o próximas', {n:rest}));
        this.deliver(Workhub.t('Tienes {n} recordatorios: {detalle}', {n:group.length, detalle:parts.join(', ')}), () => { this.app.navigate('tasks'); });
      }
      fresh.filter((r) => group.indexOf(r) === -1).forEach((r) => this.deliver(r.text, r.run));
    }

    deliver(text, run){
      toast.success(text, {duration:6000, action:{label:Workhub.t('Ver'), run}});
      if(this.permission() === 'granted' && document.hidden){
        try{
          const n = new Notification('Kanlane', {body:text, tag:'workhub-' + text});
          n.onclick = () => { window.focus(); run(); n.close(); };
        }catch(e){}
      }
    }
  }

  Workhub.controllers.RemindersController = RemindersController;
})();
