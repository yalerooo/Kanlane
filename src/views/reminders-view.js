/* Ajustes de recordatorios: activarlos, con cuánta antelación avisar y las
   notificaciones del navegador. */
(function(){
  const {closest} = Workhub.utils.html;
  const $ = (id) => document.getElementById(id);

  /* Antelaciones de las reuniones: botones que se marcan por separado, para poder elegir varias.
     Lo usan los Ajustes y el formulario de una reunión. onChange(lista en minutos). */
  class LeadPicker {
    constructor(el, onChange){
      this.el = el;
      const MeetingModel = Workhub.models.MeetingModel;
      el.innerHTML = MeetingModel.LEADS.map((l) => '<button type="button" class="chip" data-lead="' + l.value + '" aria-pressed="false">' + l.label + '</button>').join('');
      el.addEventListener('click', (ev) => {
        const b = closest(ev.target, 'button[data-lead]');
        if(!b) return;
        b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
        onChange(this.values());
      });
    }

    values(){
      return Array.from(this.el.querySelectorAll('[aria-pressed="true"]')).map((b) => +b.getAttribute('data-lead'));
    }

    set(leads){
      this.el.querySelectorAll('button[data-lead]').forEach((b) => b.setAttribute('aria-pressed', leads.indexOf(+b.getAttribute('data-lead')) !== -1 ? 'true' : 'false'));
    }
  }

  class RemindersView {
    constructor(){
      this.segment = $('remindSegment');
      this.taskLead = $('remindTaskLead');
      this.btnNotify = $('btnRemindNotify');
      this.notifyState = $('remindNotifyState');
      this.options = $('remindOptions');
    }

    /* handlers: {toggle(on), taskLead(days), meetLeads(minutos[]), notify()} */
    bind(handlers){
      this.segment.addEventListener('click', (ev) => {
        const b = closest(ev.target, 'button[data-remind]');
        if(b) handlers.toggle(b.getAttribute('data-remind') === 'on');
      });
      this.taskLead.addEventListener('change', () => handlers.taskLead(+this.taskLead.value));
      this.meetLeads = new LeadPicker($('remindMeetLeads'), handlers.meetLeads);
      this.btnNotify.addEventListener('click', handlers.notify);
    }

    /* permission: 'granted' | 'denied' | 'default' | 'unsupported' */
    render(prefs, permission){
      this.segment.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-checked', (b.getAttribute('data-remind') === 'on') === prefs.on ? 'true' : 'false');
      });
      this.taskLead.value = String(prefs.taskLead);
      this.meetLeads.set(prefs.meetLeads);
      this.options.hidden = !prefs.on;
      const states = {
        granted: 'Notificaciones del navegador activadas.',
        denied: 'Las notificaciones están bloqueadas en este navegador. Puedes permitirlas en los ajustes del sitio.',
        unsupported: 'Este navegador no admite notificaciones.',
        default: ''
      };
      this.notifyState.textContent = states[permission] || '';
      this.btnNotify.hidden = permission !== 'default';
    }
  }

  Workhub.views.LeadPicker = LeadPicker;
  Workhub.views.RemindersView = RemindersView;
})();
