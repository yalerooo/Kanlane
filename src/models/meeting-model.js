/* Reuniones del calendario.
   `reminders` (opcional): con cuántos minutos de antelación avisar de esa reunión, p. ej. [1440, 10].
   Sin el campo, los de Ajustes → Recordatorios; una lista vacía, ninguno. */
Workhub.models.MeetingModel = class MeetingModel extends Workhub.models.CollectionModel {
  constructor(){
    super('meetings');
    /* true cuando las reglas publicadas aún no admiten `reminders` (ver _tolerant). */
    this.remindersUnsupported = false;
  }

  /* Antelaciones que se pueden elegir, en minutos. Desde un día, cuentan por días de calendario. */
  static get LEADS(){
    return [
      {value:5, label:'5 min'}, {value:10, label:'10 min'}, {value:15, label:'15 min'}, {value:30, label:'30 min'}, {value:60, label:'1 hora'},
      {value:1440, label:'1 día'}, {value:2880, label:'2 días'}, {value:10080, label:'1 semana'}
    ];
  }

  /* Solo antelaciones conocidas, sin repetir y de menor a mayor. */
  static cleanLeads(list){
    return MeetingModel.LEADS.map((l) => l.value).filter((v) => Array.isArray(list) && list.indexOf(v) !== -1);
  }

  /* Aviso que toca ahora: {lead, days, minutes} o null. Manda la antelación más corta ya alcanzada:
     quien no abrió Kanlane a tiempo recibe un solo aviso y no uno por cada antelación pasada.
     Las de días avisan desde que empieza ese día («1 día»: la víspera, a cualquier hora), y son
     las únicas que valen para una reunión sin hora. */
  static dueReminder(m, leads, now){
    const at = Workhub.utils.dates.parseYmd(m.date);
    if(isNaN(at)) return null;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const days = Math.round((at - today) / 86400000);
    if(days < 0) return null;
    let minutes = null;
    if(/^\d{2}:\d{2}$/.test(m.start || '')){
      at.setHours(+m.start.slice(0, 2), +m.start.slice(3, 5));
      minutes = Math.round((at - new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes())) / 60000);
      if(minutes < 0) return null;
    }
    const reached = MeetingModel.cleanLeads(leads).filter((l) => (l >= 1440 ? days <= l / 1440 : minutes !== null && minutes <= l));
    return reached.length ? {lead:reached[0], days:days, minutes:minutes} : null;
  }

  /* Unas firestore.rules anteriores a `reminders` rechazan la escritura entera: se repite sin ese
     campo y, durante la sesión, ya no se manda. La reunión se guarda y avisa como dicen los Ajustes. */
  _tolerant(data, write){
    if(this.cipher || !data || !('reminders' in data)) return write(data);
    const bare = () => { const d = Object.assign({}, data); delete d.reminders; return write(d); };
    if(this.remindersUnsupported) return bare();
    return write(data).catch((err) => {
      if(!err || err.code !== 'permission-denied') throw err;
      return bare().then((out) => {
        this.remindersUnsupported = true;
        console.warn('Kanlane: las reglas de Firestore publicadas no admiten «reminders» en las reuniones; publica las de firestore.rules.');
        return out;
      });
    });
  }

  add(data){ return this._tolerant(data, (d) => super.add(d)); }

  set(id, data){ return this._tolerant(data, (d) => super.set(id, d)); }

  static timeText(m, sep){
    if(!m.start) return 'Sin hora';
    return m.end ? m.start + (sep || '–') + m.end : m.start;
  }

  static byStart(a, b){
    return (a.start || '99:99').localeCompare(b.start || '99:99');
  }

  /* Valida y normaliza los datos del formulario. Devuelve {error} o {body}. */
  static validate(input){
    const {safeUrl} = Workhub.utils.urls;
    if(input.cliente === '__new__') return {error:'Crea el cliente nuevo o elige uno de la lista.'};
    if(!input.title || !input.date) return {error:''};
    if(input.start && input.end && input.end <= input.start) return {error:'La hora de fin tiene que ser posterior a la de inicio.'};
    if(input.end && !input.start) return {error:'Pon también la hora de inicio.'};
    const link = input.rawLink ? safeUrl(input.rawLink) : '';
    if(input.rawLink && !link) return {error:'El enlace no es válido. Pega la dirección completa de la reunión.'};
    const body = {
      title: input.title,
      cliente: input.cliente || '',
      date: input.date,
      start: input.start,
      end: input.end,
      link: link,
      notas: input.notas
    };
    if(Array.isArray(input.reminders)) body.reminders = MeetingModel.cleanLeads(input.reminders);
    return {body:body};
  }

  save(id, body){
    const existing = id ? this.find(id) : null;
    body.createdAt = existing ? (existing.createdAt || Date.now()) : Date.now();
    body.updatedAt = Date.now();
    return id ? this.set(id, body) : this.add(body);
  }

  reschedule(id, date){
    const m = this.find(id);
    if(!m || m.date === date || !this.isReady()) return;
    this.patchLocal(id, {date:date});
    this.update(id, {date:date, updatedAt:Date.now()}).catch(() => {});
  }
};
