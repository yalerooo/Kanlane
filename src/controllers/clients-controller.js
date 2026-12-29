/* Clientes y contactos: el mosaico de clientes, la página de cada uno y la búsqueda conjunta
   (nombre, web, correo, teléfono y notas, sin distinguir tildes). */
(function(){
  const toast = Workhub.views.toast;
  /* Entrada que reúne los contactos cuyo cliente ya no existe. */
  const ORPHANS_ID = '__sin_cliente__';

  class ClientsController {
    constructor(app, view){
      this.app = app;
      this.clients = app.models.clients;
      this.tasks = app.models.tasks;
      this.meetings = app.models.meetings;
      this.contacts = app.models.contacts;
      this.vault = app.models.vault;
      this.view = view;

      /* Cliente cuya ficha está abierta (null: la portada). */
      this.openId = null;
      /* Cliente que se está editando en el diálogo (null si el diálogo es de «nuevo»). */
      this.editingId = null;
      this.busy = false;

      [this.clients, this.tasks, this.contacts, this.vault, this.meetings].forEach((m) => m.on('change', () => this.render()));

      /* Buscar desde una ficha lleva a la portada, que es donde se ven los resultados. */
      this.view.bindSearch((q) => { if(q) this.openId = null; this.render(); });
      this.view.bindNewContact(() => this.app.controllers.contacts.openNew(this.selectedClientName()));
      this.view.bindNewClient(() => this.openNew());
      this.view.bindHome({
        open: (id) => this.view.morph(id, () => this.select(id)),
        contact: (id) => this.app.controllers.contacts.openDetail(id),
        create: (name) => this.openNew(name),
        edit: (id) => this.openEdit(id)
      });
      this.view.bindDialog({
        save: (name, hue, contact) => this.saveDialog(name, hue, contact),
        remove: () => this.remove()
      });

      this.view.bindActions({
        back: () => this.view.morph(this.openId, () => this.select(null)),
        repaint: () => this.render(),
        edit: () => this.openEdit(),
        addContact: () => this.app.controllers.contacts.openNew(this.selectedClientName()),
        openContact: (id) => this.app.controllers.contacts.openDetail(id),
        viewTasks: () => this.app.controllers.command.showClientTasks(this.selectedClientName()),
        viewVault: () => this.viewVault(this.selectedClientName()),
        openTask: (id) => this.app.controllers.tasks.openDetail(id),
        /* Tarea o reunión nuevas, ya con este cliente puesto. */
        newTask: () => {
          const name = this.selectedClientName();
          const tasks = this.app.controllers.tasks;
          tasks.openNew();
          if(name) tasks.dialog.setCliente(this.app.clientNames(), name);
        },
        newMeeting: () => {
          const cal = this.app.controllers.calendar;
          cal.view.openNewMeeting(this.app.clientNames(), this.selectedClientName() || '', Workhub.utils.dates.todayYmd());
        },
        openMeeting: (id) => this.app.controllers.calendar.openMeetingDetail(id)
      });
    }

    /* ---------- Datos ---------- */

    /* Clientes por orden alfabético y, si los hay, los contactos sin cliente al final. */
    entries(){
      const byName = (a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es');
      const byClient = {};
      this.contacts.items.forEach((c) => { (byClient[c.cliente || ''] = byClient[c.cliente || ''] || []).push(c); });

      const list = this.clients.sortedByName().map((client) => {
        const contacts = (byClient[client.nombre] || []).slice().sort(byName);
        delete byClient[client.nombre];
        const meetings = this.meetingsOf(client.nombre);
        return {
          id: client.id,
          nombre: client.nombre || '',
          client: client,
          contacts: contacts,
          vaultCount: this.vault.items.filter((v) => v.cliente === client.nombre).length,
          meetings: meetings.upcoming,
          past: meetings.past
        };
      });
      const orphans = Object.keys(byClient).reduce((all, k) => all.concat(byClient[k]), []).sort(byName);
      if(orphans.length) list.push({id:ORPHANS_ID, nombre:'', client:null, contacts:orphans, vaultCount:0, meetings:[], past:[]});
      return list;
    }

    /* Lo que encaja con q: clientes por sus datos y contactos por los suyos. */
    find(all, q){
      const has = (o, fields) => fields.some((f) => Workhub.models.ClientModel.matches(o[f], q));
      return {
        clients: all.filter((e) => e.client && has(e.client, ['nombre', 'web', 'email', 'telefono'])),
        people: all.reduce((out, e) => out.concat(e.contacts.filter((c) => has(c, ['nombre', 'email', 'telefono', 'notas'])).map((c) => ({c:c, e:e}))), [])
      };
    }

    /* Tareas del cliente en cada etapa del proyecto: por fecha; las terminadas, la última primero. */
    board(name){
      const TaskModel = Workhub.models.TaskModel;
      const mine = this.tasks.items.filter((t) => t.cliente === name);
      const byDue = (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || TaskModel.byOrder(a, b);
      const byRecent = (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0);
      return TaskModel.STATUS.map((stage) => ({
        stage: stage,
        tasks: mine.filter((t) => TaskModel.stageKey(t) === stage.key).sort(stage.done ? byRecent : byDue)
      }));
    }

    /* Reuniones del cliente: las de hoy en adelante (la más próxima primero) y las ocho últimas
       ya pasadas (la más reciente primero). */
    meetingsOf(name){
      const today = Workhub.utils.dates.todayYmd();
      const MeetingModel = Workhub.models.MeetingModel;
      const mine = this.meetings.items.filter((m) => m.cliente === name && m.date);
      const asc = (a, b) => a.date.localeCompare(b.date) || MeetingModel.byStart(a, b);
      return {
        upcoming: mine.filter((m) => m.date >= today).sort(asc),
        past: mine.filter((m) => m.date < today).sort((a, b) => asc(b, a)).slice(0, 8)
      };
    }

    selectedClientName(){
      const c = this.clients.find(this.openId);
      return c ? c.nombre : undefined;
    }

    render(){
      const q = this.view.query();
      const all = this.entries();
      /* Un cliente recién creado se abre en cuanto aparece en la lista (el aviso de que se ha
         guardado puede llegar antes que el propio cliente). */
      if(this.pendingOpen && all.some((e) => e.id === this.pendingOpen)){
        this.openId = this.pendingOpen;
        this.pendingOpen = null;
      }
      /* La ficha abierta no depende de la búsqueda: solo se cierra si el cliente ya no existe. */
      const open = this.openId ? (all.find((e) => e.id === this.openId) || null) : null;
      if(this.openId && !open) this.openId = null;
      const found = q ? this.find(all, q) : null;
      this.view.render(found ? found.clients : all, {
        query: q,
        people: found ? found.people : [],
        total: {clients:this.clients.items.length, contacts:this.contacts.items.length},
        open: open,
        board: open ? this.board(open.nombre) : [],
        hasAny: this.clients.items.length > 0 || this.contacts.items.length > 0
      });
    }

    /* Abre un cliente (también desde la paleta de comandos) o, con null, vuelve al mosaico. */
    select(id){
      this.openId = id;
      this.render();
    }

    /* Abre un contacto sobre la ficha de su cliente o, si ya no tiene, sobre el mosaico
       (desde la paleta de comandos o los vínculos de una tarea). */
    showContact(contactId){
      const c = this.contacts.find(contactId);
      this.app.navigate('clients');
      if(!c) return;
      const client = this.clients.items.find((x) => x.nombre === c.cliente);
      this.openId = client ? client.id : null;
      this.render();
      this.app.controllers.contacts.openDetail(contactId);
    }

    viewVault(name){
      this.app.navigate('vault');
      const select = document.getElementById('filterClienteVault');
      if(!select || !name) return;
      select.value = name;
      select.dispatchEvent(new Event('change', {bubbles:true}));
    }

    /* ---------- Diálogo de cliente ---------- */

    openNew(name){
      this.editingId = null;
      this.view.openDialog({mode:'new', name:name || '', hue:null, colors:Workhub.models.ClientModel.COLORS});
    }

    openEdit(id){
      const client = this.clients.find(id || this.openId);
      if(!client) return;
      this.editingId = client.id;
      this.view.openDialog({
        mode: 'edit',
        name: client.nombre,
        contact: Workhub.models.ClientModel.contactOf(client),
        hue: Workhub.models.ProjectTemplates.cleanColor(client.color),
        colors: Workhub.models.ClientModel.COLORS,
        tasks: this.tasks.statsByClient(client.nombre).total
      });
    }

    saveDialog(name, hue, contact){
      if(this.busy || !this.clients.isReady()) return;
      if(this.editingId) this.saveEdit(name, hue, contact);
      else this.create(name, hue, contact);
    }

    /* Web, correo y teléfono, si han cambiado. Van en su propia escritura: si las reglas publicadas
       aún no los admiten, el nombre y el color se guardan igual y se avisa. Cumple con false si falló. */
    saveContact(id, before, contact){
      const ClientModel = Workhub.models.ClientModel;
      if(!contact || JSON.stringify(ClientModel.contactOf(before)) === JSON.stringify(ClientModel.contactOf(contact))) return Promise.resolve(true);
      return this.clients.setContact(id, contact).then(() => true, () => {
        toast.error('No se pudieron guardar la web, el correo y el teléfono del cliente. Inténtalo de nuevo más tarde.');
        return false;
      });
    }

    create(name, hue, contact){
      if(this.clients.items.some((c) => c.nombre === name)){
        toast.error('Ya hay un cliente llamado «' + name + '»');
        return;
      }
      const p = this.app.createClient(name);
      if(!p) return;
      this.setBusy('Creando…');
      p.then((ref) => {
        const id = ref && ref.id;
        const colored = id && hue !== null ? this.clients.setColor(id, hue).catch(() => {}) : Promise.resolve();
        return colored.then(() => (id ? this.saveContact(id, {}, contact) : null)).then(() => {
          toast.success('Cliente «' + name + '» añadido');
          this.view.closeDialog();
          if(id){ this.pendingOpen = id; this.render(); }
        });
      }).catch(() => {
        toast.error('No se pudo añadir el cliente');
      }).finally(() => this.setBusy(''));
    }

    /* Guarda el color y, si ha cambiado, el nombre (que hay que cambiar también en sus tareas,
       reuniones, contactos y contraseñas). */
    saveEdit(newName, hue, contact){
      const client = this.clients.find(this.editingId);
      if(!client) return;
      if(newName !== client.nombre && this.clients.items.some((c) => c.id !== client.id && c.nombre === newName)){
        toast.error('Ya hay un cliente llamado «' + newName + '»');
        return;
      }
      const current = Workhub.models.ProjectTemplates.cleanColor(client.color);
      const same = newName === client.nombre;
      this.setBusy('Guardando…');
      const colored = (hue !== current ? this.clients.setColor(client.id, hue).catch(() => {}) : Promise.resolve())
        .then(() => this.saveContact(client.id, client, contact));
      if(same){
        /* Si esos datos no se guardaron, el diálogo sigue abierto para no perder lo escrito. */
        colored.then((ok) => { this.setBusy(''); if(ok) this.view.closeDialog(); });
        return;
      }
      const progress = this.progress('Renombrando… {n} de {total}');
      colored.then(() => this.clients.rename(client.id, newName, [this.tasks, this.meetings, this.contacts, this.vault], progress)).then(() => {
        toast.success('Cliente renombrado');
      }).catch((err) => {
        toast.error(this.isPartial(err)
          ? Workhub.t('No se pudo cambiar el nombre en todas las tareas: {n} pendientes. Vuelve a renombrarlo para terminar.', {n:err.pending})
          : 'No se pudo renombrar el cliente. Inténtalo de nuevo.');
      }).finally(() => {
        this.setBusy('');
        this.view.closeDialog();
        this.render();
      });
    }

    setBusy(text){
      this.busy = !!text;
      this.view.setDialogBusy(text ? Workhub.t(text) : '');
    }

    /* En un proyecto con cifrado total cada documento se vuelve a cifrar de uno en uno: con más de
       50 se enseña el avance en el botón. */
    progress(template){
      return (done, total) => {
        if(total <= 50) return;
        this.view.setDialogBusy(Workhub.t(template, {n:done, total:total}));
      };
    }

    isPartial(err){
      return Workhub.models.ProjectCipher.isError(err, 'partial');
    }

    remove(){
      const client = this.clients.find(this.editingId);
      if(!client || !this.clients.isReady() || !this.tasks.isReady() || this.busy) return;
      this.setBusy('Eliminando…');
      const name = client.nombre;
      const taskSnap = this.tasks.snapshot(this.tasks.everything().filter((t) => t.cliente === name).map((t) => t.id));
      const clientSnap = this.clients.snapshot(client.id);
      this.clients.removeWithTasks(client.id, this.tasks, this.progress('Eliminando… {n} de {total}')).then(() => {
        toast.undoable('Cliente «' + name + '» eliminado', () => this.clients.restore(clientSnap).then(() => this.tasks.restore(taskSnap)), 'Cliente «' + name + '» restaurado');
        /* Vuelve a la portada: esa ficha ya no existe. */
        this.openId = null;
      }).catch((err) => {
        if(this.isPartial(err)){
          /* Parte de las tareas ya se borró: se pueden recuperar. El cliente sigue ahí. */
          toast.undoable(Workhub.t('No se pudieron eliminar todas las tareas del cliente: {n} pendientes.', {n:err.pending}),
            () => this.tasks.restore(taskSnap), 'Tareas restauradas');
          return;
        }
        toast.error('No se pudo eliminar el cliente. Inténtalo de nuevo.');
      }).finally(() => {
        this.setBusy('');
        this.view.closeDialog();
        this.render();
      });
    }
  }

  Workhub.controllers.ClientsController = ClientsController;
})();
