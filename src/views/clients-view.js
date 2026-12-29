/* Clientes y contactos.
   - Portada: un mosaico con una ficha por cliente, en su color, con su web, su correo, su teléfono y
     sus personas. El buscador flota abajo; al escribir, el mosaico se queda con los clientes y los
     contactos que encajan.
   - Cliente: su ficha crece hasta ser la cabecera de la página. Debajo, sus tareas por etapa y,
     si tiene, sus reuniones.
   - Diálogo de cliente: crear uno nuevo o editar su nombre, sus datos y su color (y eliminarlo).
   Las personas de contacto se ven en su propio diálogo (contacts-view.js). */
(function(){
  const {esc, closest, initials, hueFor, hueHex, colorStyle, paintColor} = Workhub.utils.html;
  const {fmtDate, todayYmd} = Workhub.utils.dates;
  const TaskModel = Workhub.models.TaskModel;
  const clientColors = Workhub.views.clientColors;
  const svg = (w, d) => '<svg viewBox="0 0 24 24" width="' + w + '" height="' + w + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const CHECK_SMALL = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const PLUS_ICON = svg(15, '<path d="M12 5v14M5 12h14"/>');
  const BACK_ICON = svg(16, '<path d="M15 18l-6-6 6-6"/>');
  /* Tareas de cada etapa que se ven antes de pedir el resto, y personas en cada ficha del mosaico. */
  const MAX_TASKS = 8;
  const MAX_DONE = 4;
  const MAX_PEOPLE = 4;
  /* Con más etapas que estas, en el cliente solo salen las que tienen alguna tarea suya. */
  const MAX_STAGES = 5;
  const ClientModel = Workhub.models.ClientModel;
  const $ = (id) => document.getElementById(id);
  const t = (text, params) => Workhub.t(text, params);

  /* Texto escapado con lo buscado resaltado, sin distinguir tildes ni mayúsculas. */
  function highlight(text, q){
    const s = String(text || '');
    if(!q || !ClientModel.matches(s, q)) return esc(s);
    /* Posición en el original de cada carácter del texto sin tildes. */
    let plain = '';
    const from = [];
    for(let i = 0; i < s.length; i++){
      const c = ClientModel.fold(s[i]);
      for(let k = 0; k < c.length; k++) from.push(i);
      plain += c;
    }
    const at = plain.indexOf(q);
    /* Un teléfono escrito con otros espacios: se marca entero. */
    if(at === -1) return '<mark>' + esc(s) + '</mark>';
    const start = from[at], end = from[at + q.length - 1] + 1;
    return esc(s.slice(0, start)) + '<mark>' + esc(s.slice(start, end)) + '</mark>' + esc(s.slice(end));
  }

  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-motion') === 'reduced';

  class ClientsView {
    constructor(){
      this.home = $('clientsHome');
      this.list = $('clientsList');
      this.detail = $('clientDetail');
      this.stateMsg = $('stateMsgClients');
      this.search = $('searchClients');
      this.btnNewContact = $('btnNewContact');
      this.btnNewClient = $('btnNewClient');
      this.section = $('viewClients');
      this.dock = $('clientsDock');
      this.btnClear = $('clientsClear');
      this.live = $('clientsLive');
      this.meta = $('clientsMeta');
      /* Diálogo de cliente (nuevo o editar). */
      this.dlg = $('dlgClient');
      this.form = $('formClient');
      this.dlgTitle = $('dlgClientTitle');
      this.fName = $('clName');
      this.fContact = {web:$('clWeb'), email:$('clEmail'), telefono:$('clTelefono')};
      this.fColors = $('clColors');
      this.fPreview = $('clPreview');
      this.btnSave = $('btnSaveClient');
      this.btnDelete = $('btnDeleteClient');
      this.confirmBox = $('clConfirm');
      this.confirmText = $('clConfirmText');
      this.dlgMode = 'new';
      this.dlgHue = null;
      /* La ficha que se está viendo ('' en la portada) y lo que se ha desplegado en ella. */
      this.shown = '';
      this.more = {};
      this.lastQuery = '';

      $('btnCancelClient').addEventListener('click', () => this.closeDialog());
      this.fName.addEventListener('input', () => this._paintPreview());
      this.fColors.addEventListener('click', (ev) => {
        const btn = closest(ev.target, '[data-hue]');
        if(!btn) return;
        const hue = btn.getAttribute('data-hue');
        this.dlgHue = hue === '' ? null : +hue;
        this._paintColors();
        this._paintPreview();
      });
      Workhub.views.colorAny.bind(this.fColors, (color, done) => {
        this.dlgHue = color;
        if(done) this._paintColors();
        this._paintPreview();
      });
    }

    /* ---------- Eventos ---------- */

    bindSearch(handler){
      this.search.addEventListener('input', () => handler(this.query()));
      this.btnClear.addEventListener('click', () => this.clearSearch());
      this.section.addEventListener('keydown', (ev) => this._onKey(ev));
    }

    clearSearch(){
      this.search.value = '';
      this.search.dispatchEvent(new Event('input', {bubbles:true}));
      this.search.focus();
    }

    /* Flechas: del buscador al mosaico y de una ficha a otra en las cuatro direcciones. Intro en el
       buscador abre lo primero que ha encontrado y Esc borra la búsqueda. */
    _onKey(ev){
      if(this.home.hidden || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const inSearch = ev.target === this.search;
      if(ev.key === 'Escape' && this.search.value){ ev.preventDefault(); this.clearSearch(); return; }
      const names = Array.from(this.list.querySelectorAll('.cl-tile-name'));
      if(inSearch && ev.key === 'Enter' && this.query()){
        ev.preventDefault();
        if(names[0]) names[0].click();
        return;
      }
      if(!/^Arrow/.test(ev.key)) return;
      const vertical = ev.key === 'ArrowDown' || ev.key === 'ArrowUp';
      if(inSearch){
        if(vertical && names[0]){ ev.preventDefault(); names[0].focus(); }
        return;
      }
      const i = names.indexOf(document.activeElement);
      if(i === -1) return;
      ev.preventDefault();
      if(!vertical){
        const side = names[i + (ev.key === 'ArrowRight' ? 1 : -1)];
        if(side) side.focus();
        return;
      }
      const box = (el) => closest(el, '.cl-tile').getBoundingClientRect();
      const here = box(names[i]), dir = ev.key === 'ArrowDown' ? 1 : -1;
      const near = names.map((el) => ({el:el, b:box(el)})).filter((x) => (x.b.top - here.top) * dir > 8)
        .sort((a, b) => Math.abs(a.b.top - here.top) - Math.abs(b.b.top - here.top) || Math.abs(a.b.left - here.left) - Math.abs(b.b.left - here.left))[0];
      (near ? near.el : this.search).focus();
    }

    bindNewContact(handler){
      this.btnNewContact.addEventListener('click', () => handler());
    }

    bindNewClient(handler){
      this.btnNewClient.addEventListener('click', () => handler());
    }

    /* handlers: {open(cliente), contact(id), create(nombre), edit(cliente)} */
    bindHome(handlers){
      this.home.addEventListener('click', (ev) => {
        if(closest(ev.target, 'a[href]')) return;
        const el = closest(ev.target, '[data-action="new-client"],[data-edit],[data-client],[data-contact]');
        if(!el) return;
        if(el.hasAttribute('data-action')) handlers.create(el.getAttribute('data-name') || '');
        else if(el.hasAttribute('data-edit')) handlers.edit(el.getAttribute('data-edit'));
        else if(el.hasAttribute('data-client')) handlers.open(el.getAttribute('data-client'));
        else handlers.contact(el.getAttribute('data-contact'));
      });
    }

    /* De la ficha del mosaico a la cabecera del cliente y al revés: la misma pieza cambia de sitio
       y de tamaño. change() vuelve a pintar; sin esa función del navegador, cambia sin más. */
    morph(id, change){
      const piece = () => (this.home.hidden ? this.detail.querySelector('.cl-hero') : this.list.querySelector('[data-key="c-' + CSS.escape(id) + '"]'));
      const before = piece();
      if(!document.startViewTransition || !before || calm()){ change(); return; }
      before.style.viewTransitionName = 'cl-hero';
      let after = null;
      const vt = document.startViewTransition(() => {
        before.style.viewTransitionName = '';
        change();
        after = piece();
        if(after) after.style.viewTransitionName = 'cl-hero';
      });
      const end = () => { if(after) after.style.viewTransitionName = ''; };
      vt.ready.catch(() => {});
      vt.finished.then(end, end);
    }

    /* Diálogo de cliente. handlers: {save(nombre, hue|null, {web, email, telefono}), remove()} */
    bindDialog(handlers){
      this.form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const name = this.fName.value.trim();
        if(!name){ this.fName.focus(); return; }
        const contact = {};
        Object.keys(this.fContact).forEach((k) => { contact[k] = this.fContact[k].value; });
        handlers.save(name, this.dlgHue, contact);
      });
      this.btnDelete.addEventListener('click', () => { this.confirmBox.hidden = false; this.btnDelete.hidden = true; $('btnConfirmDeleteClient').focus(); });
      $('btnKeepClient').addEventListener('click', () => { this.confirmBox.hidden = true; this.btnDelete.hidden = false; });
      $('btnConfirmDeleteClient').addEventListener('click', () => handlers.remove());
    }

    /* handlers: {back(), edit(), addContact(), openContact(id), viewTasks(), viewVault(),
       newTask(), newMeeting(), openTask(id), openMeeting(id), repaint()} */
    bindActions(handlers){
      this.detail.addEventListener('click', (ev) => {
        if(closest(ev.target, 'a[href]')) return;
        const btn = closest(ev.target, '[data-action]');
        if(!btn) return;
        switch(btn.getAttribute('data-action')){
          case 'back': handlers.back(); break;
          case 'more-tasks': this.more[btn.getAttribute('data-stage')] = true; handlers.repaint(); break;
          case 'more-past': this.more.past = true; handlers.repaint(); break;
          case 'edit-client': handlers.edit(); break;
          case 'add-contact': handlers.addContact(); break;
          case 'open-contact': handlers.openContact(btn.getAttribute('data-id')); break;
          case 'view-tasks': handlers.viewTasks(); break;
          case 'view-vault': handlers.viewVault(); break;
          case 'new-task': handlers.newTask(); break;
          case 'new-meeting': handlers.newMeeting(); break;
          case 'open-task': handlers.openTask(btn.getAttribute('data-id')); break;
          case 'open-meeting': handlers.openMeeting(btn.getAttribute('data-id')); break;
        }
      });
    }

    query(){
      return ClientModel.fold(this.search.value.trim());
    }

    showError(msg){
      Workhub.views.toast.error(msg);
    }

    /* ---------- Diálogo de cliente ---------- */

    /* o: {mode:'new'|'edit', name, contact:{web, email, telefono}, hue (color elegido o null si es el
       automático), colors, tasks} */
    openDialog(o){
      this.dlgMode = o.mode;
      this.dlgColors = o.colors || [];
      this.dlgHue = o.hue;
      this.dlgTitle.textContent = t(o.mode === 'edit' ? 'Editar cliente' : 'Nuevo cliente');
      this.fName.value = o.name || '';
      Object.keys(this.fContact).forEach((k) => { this.fContact[k].value = (o.contact && o.contact[k]) || ''; });
      this.btnSave.textContent = t(o.mode === 'edit' ? 'Guardar' : 'Crear cliente');
      this.btnDelete.hidden = o.mode !== 'edit';
      this.confirmBox.hidden = true;
      this.confirmText.textContent = o.mode === 'edit'
        ? t('¿Eliminar «{nombre}»?', {nombre:o.name}) + ' ' + (o.tasks ? t('Se borrarán también sus {n} tareas.', {n:o.tasks}) + ' ' : '') + t('Sus contactos, reuniones y contraseñas se conservan.')
        : '';
      this.setDialogBusy('');
      this._paintColors();
      this._paintPreview();
      if(!this.dlg.open) this.dlg.showModal();
      this.fName.focus();
      this.fName.select();
    }

    closeDialog(){
      if(this.dlg.open) this.dlg.close();
    }

    /* Mientras se guarda o se elimina: el botón dice qué pasa y nada se puede pulsar. */
    setDialogBusy(text){
      const busy = !!text;
      this.dlg.classList.toggle('is-busy', busy);
      [this.btnSave, this.btnDelete, $('btnCancelClient'), $('btnKeepClient'), $('btnConfirmDeleteClient'), this.fName].concat(Object.values(this.fContact)).forEach((el) => { el.disabled = busy; });
      if(busy){
        const target = this.confirmBox.hidden ? this.btnSave : $('btnConfirmDeleteClient');
        target.textContent = text;
      } else {
        this.btnSave.textContent = t(this.dlgMode === 'edit' ? 'Guardar' : 'Crear cliente');
        $('btnConfirmDeleteClient').textContent = t('Eliminar cliente');
      }
    }

    _paintColors(){
      const auto = hueFor(this.fName.value.trim() || 'A');
      const swatch = (hue, label, selected, extra) =>
        '<button type="button" class="color-swatch' + (extra || '') + (selected ? ' is-selected' : '') + '" role="radio" aria-checked="' + selected + '" data-hue="' + (hue === null ? '' : hue) + '" style="--h:' + (hue === null ? auto : hue) + '" title="' + esc(t(label)) + '" aria-label="' + esc(t(label)) + '">' + (selected ? CHECK_SMALL : '') + '</button>';
      this.fColors.innerHTML = swatch(null, 'Automático', this.dlgHue === null, ' is-auto') +
        '<span class="color-sep" aria-hidden="true"></span>' +
        this.dlgColors.map((c) => swatch(c.hue, c.name, this.dlgHue === c.hue)).join('') +
        Workhub.views.colorAny.html(typeof this.dlgHue === 'string' ? this.dlgHue : hueHex(this.dlgHue === null ? auto : this.dlgHue), typeof this.dlgHue === 'string');
    }

    /* Cómo se verá el cliente: sus iniciales sobre su color. */
    _paintPreview(){
      const name = this.fName.value.trim();
      paintColor(this.fPreview, this.dlgHue === null ? hueFor(name || 'A') : this.dlgHue);
      this.fPreview.textContent = name ? initials(name) : '?';
      const auto = this.fColors.querySelector('.is-auto');
      if(auto) auto.style.setProperty('--h', hueFor(name || 'A'));
    }

    /* ---------- Pintado ---------- */

    /* all: los clientes que se enseñan, cada uno {id, nombre, client|null, contacts[], meetings[], past[],
       vaultCount}. client es null en la entrada que reúne los contactos cuyo cliente ya no existe.
       Con búsqueda, people son los contactos que encajan: [{c, e}].
       state: {query, people, total:{clients, contacts}, hasAny, open: el cliente abierto (o null), board} */
    render(all, state){
      const open = state.open;
      if(open && !this.shown) this.homeScroll = window.scrollY;
      this.home.hidden = !!open;
      this.detail.hidden = !open;
      this.dock.hidden = !!open || !state.hasAny;
      /* En la ficha, la acción principal es la suya. */
      this.btnNewClient.hidden = this.btnNewContact.hidden = !!open;
      this.meta.textContent = !state.hasAny ? '' :
        t(plural(state.total.clients, 'cliente', 'clientes')) + ', ' + t(plural(state.total.contacts, 'contacto', 'contactos'));

      if(open){
        const first = this.shown !== open.id;
        if(first) this.more = {};
        keepFocus(this.detail, () => {
          this.detail.innerHTML = this._profileHtml(open, state.board);
          Workhub.views.extensions.fillSlots(this.detail);
        });
        this.shown = open.id;
        if(first){
          window.scrollTo(0, 0);
          this.detail.querySelector('h2').focus({preventScroll:true});
        }
        return;
      }
      const back = this.shown;
      this.shown = '';
      const moved = this.lastQuery !== state.query;
      this.lastQuery = state.query;
      const before = moved && !back && !calm() ? this._boxes() : null;
      keepFocus(this.home, () => this._paintHome(all, state));
      if(moved && !back) window.scrollTo(0, 0);
      if(before) this._slide(before);
      if(back){
        window.scrollTo(0, state.query ? 0 : this.homeScroll || 0);
        const name = this.list.querySelector('[data-client="' + CSS.escape(back) + '"]');
        if(name && document.activeElement !== this.search) name.focus({preventScroll:true});
      }
    }

    /* Al buscar, cada ficha se desliza de donde estaba a su sitio nuevo. */
    _boxes(){
      const out = {};
      this.list.querySelectorAll('.cl-tile').forEach((el) => { out[el.getAttribute('data-key')] = el.getBoundingClientRect(); });
      return out;
    }

    _slide(before){
      this.list.querySelectorAll('.cl-tile').forEach((el) => {
        const a = before[el.getAttribute('data-key')], b = el.getBoundingClientRect();
        if(b.top > window.innerHeight && (!a || a.top > window.innerHeight)) return;
        el.animate(a
          ? [{transform:'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px)'}, {transform:'none'}]
          : [{opacity:0, transform:'scale(.96)'}, {opacity:1, transform:'none'}],
        {duration:240, easing:'cubic-bezier(.2,.8,.2,1)'});
      });
    }

    _paintHome(all, state){
      const q = state.query, people = state.people;
      this.stateMsg.hidden = true;
      this.list.hidden = false;
      this.btnClear.hidden = !this.search.value;
      if(!state.hasAny){ this.list.innerHTML = emptyHtml(); return; }
      const grid = (tiles) => '<ul class="cl-mosaic">' + tiles.join('') + '</ul>';
      if(!q){
        this.live.textContent = '';
        this.list.innerHTML = grid(all.map((e) => clientTile(e, '')));
        return;
      }
      const block = (title, tiles) => (tiles.length ? '<section class="cl-results"><h2>' + esc(t(title)) + '</h2>' + grid(tiles) + '</section>' : '');
      const A = block('Clientes', all.map((e) => clientTile(e, q)));
      const B = block('Contactos', people.map((r) => personTile(r, q)));
      /* Delante, lo que empieza por lo escrito: con «mar», Marta antes que Aceros Omar. */
      const starts = (name) => ClientModel.fold(name).split(' ').some((w) => w.indexOf(q) === 0);
      const peopleFirst = people.some((r) => starts(r.c.nombre)) && !all.some((e) => starts(e.nombre));
      const typed = this.search.value.trim();
      this.list.innerHTML = (peopleFirst ? B + A : A + B) ||
        '<div class="cl-nothing"><p>' + esc(t('Ningún cliente ni contacto coincide con «{q}».', {q:typed})) + '</p>' +
        '<button type="button" class="btn btn-ghost" data-action="new-client" data-name="' + esc(typed) + '">' + PLUS_ICON + esc(t('Crear un cliente con ese nombre')) + '</button></div>';
      this.live.textContent = t(plural(all.length, 'cliente', 'clientes')) + ', ' + t(plural(people.length, 'contacto', 'contactos'));
    }

    /* board: [{stage, tasks[]}], las tareas del cliente en cada etapa. */
    _profileHtml(e, board){
      const c = e.client;
      const link = (action, label) => '<button type="button" class="cl-link" data-action="' + action + '">' + esc(t(label)) + '</button>';
      const own = webLink(c) + mailLink(c) + phoneLink(c);
      const people = e.contacts.map((p) =>
        '<div class="cl-person"><button type="button" class="cl-person-name" data-action="open-contact" data-id="' + esc(p.id) + '" translate="no">' + esc(p.nombre || t('Sin nombre')) + '</button>' +
        (p.notas ? '<p translate="no">' + esc(firstLine(p.notas)) + '</p>' : '') + mailLink(p) + phoneLink(p) + '</div>').join('');

      const shown = board.length > MAX_STAGES ? board.filter((b) => b.tasks.length) : board;
      const lanes = shown.map((b) => {
        const list = this.more[b.stage.key] ? b.tasks : b.tasks.slice(0, b.stage.done ? MAX_DONE : MAX_TASKS);
        return '<section class="cl-lane"><h3><i class="cl-ring" style="--st:' + b.stage.dot + '"></i>' + esc(b.stage.label) + '<em>' + (b.tasks.length || '') + '</em></h3>' +
          list.map(taskCard).join('') +
          (list.length < b.tasks.length ? '<button type="button" class="cl-link" data-action="more-tasks" data-stage="' + esc(b.stage.key) + '">' + esc(t('Ver las {n}', {n:b.tasks.length})) + '</button>' : '') +
          (b.tasks.length ? '' : '<p class="cl-none">' + esc(t('Sin tareas')) + '</p>') + '</section>';
      }).join('') || '<p class="cl-none">' + esc(t('Sin tareas')) + '</p>';

      const meetings = e.meetings.map((m) => meetingCard(m)).concat(this.more.past ? e.past.map((m) => meetingCard(m, true)) : []).join('');

      return '<button type="button" class="cl-back" data-action="back">' + BACK_ICON + esc(t('Clientes')) + '</button>' +
        '<header class="cl-hero" style="' + colorStyle(clientColors.hueOf(e.nombre)) + '">' +
          '<div class="cl-hero-top"><span class="avatar is-square" aria-hidden="true">' + esc(initials(e.nombre)) + '</span>' +
            '<h2 tabindex="-1" translate="no">' + esc(e.nombre) + '</h2>' +
            '<div class="cl-hero-actions">' +
              '<button type="button" class="btn btn-ghost" data-action="edit-client">' + esc(t('Editar')) + '</button>' +
              '<button type="button" class="btn btn-primary" data-action="new-task">' + PLUS_ICON + esc(t('Nueva tarea')) + '</button>' +
            '</div></div>' +
          (own || people ? '<div class="cl-hero-data">' : '<div hidden>') + (own ? '<div class="cl-person">' + own + '</div>' : '') + people +
            '</div><div class="cl-hero-links">' + link('add-contact', 'Añadir contacto') + link('new-meeting', 'Nueva reunión') +
              '<button type="button" class="cl-link" data-action="view-vault">' + esc(t('Ver contraseñas')) + (e.vaultCount ? ' (' + e.vaultCount + ')' : '') + '</button>' +
              link('view-tasks', 'Ver en el tablero') + '</div>' +
          '<div class="cl-ext"><div class="ext-slot" data-ext-slot="client.actions" data-ext-context="' + esc(JSON.stringify({clientId:e.id, cliente:e.nombre})) + '" hidden></div></div>' +
        '</header>' +
        '<div class="cl-lanes" aria-label="' + esc(t('Tareas')) + '" role="group">' + lanes + '</div>' +
        (e.meetings.length || e.past.length
          ? '<section class="cl-meetings"><h3>' + esc(t('Reuniones')) + '</h3>' +
            (meetings ? '<div class="cl-meetings-list">' + meetings + '</div>' : '<p class="cl-none">' + esc(t('Sin reuniones previstas.')) + '</p>') +
            (e.past.length && !this.more.past ? link('more-past', 'Ver las anteriores') : '') + '</section>'
          : '');
    }
  }

  /* Al volver a pintar, el foco sigue en el mismo botón (cuando llega un cambio de otra persona,
     por ejemplo). */
  function keepFocus(root, paint){
    const el = document.activeElement;
    const key = root.contains(el) && ['data-client', 'data-edit', 'data-contact', 'data-id', 'data-stage', 'data-action'].find((k) => el.hasAttribute(k));
    const sel = key ? el.tagName + '[' + key + '="' + CSS.escape(el.getAttribute(key)) + '"]' : '';
    paint();
    const next = sel && root.querySelector(sel);
    if(next) next.focus({preventScroll:true});
  }

  /* ---------- Fichas del mosaico ---------- */

  function clientTile(e, q){
    const c = e.client;
    const info = c ? webLink(c, q) + mailLink(c, q) + phoneLink(c, q) : '';
    /* La ficha de los contactos sin cliente no se abre: los enseña a todos. */
    const people = c ? e.contacts.slice(0, MAX_PEOPLE) : e.contacts;
    const rest = e.contacts.length - people.length;
    return '<li class="cl-tile' + (c ? '' : ' is-orphans') + '" data-key="c-' + esc(e.id) + '"' + (c ? ' style="' + colorStyle(clientColors.hueOf(e.nombre)) + '"' : '') + '>' +
      (c ? '<button type="button" class="cl-tile-name" data-client="' + esc(e.id) + '" translate="no">' + highlight(e.nombre, q) + '</button>'
        : '<h3 class="cl-tile-title">' + esc(t('Sin cliente')) + '</h3>') +
      '<div class="cl-tile-info">' + (info || (c ? '<button type="button" class="cl-link" data-edit="' + esc(e.id) + '" aria-label="' + esc(t('Añadir web, correo o teléfono')) + ': ' + esc(e.nombre) + '">' + esc(t('Añadir web, correo o teléfono')) + '</button>'
        : '<p>' + esc(t('Contactos cuyo cliente ya no existe.')) + '</p>')) + '</div>' +
      (people.length ? '<div class="cl-tile-people">' + people.map((p) => '<button type="button" data-contact="' + esc(p.id) + '" translate="no">' + esc(p.nombre || t('Sin nombre')) + '</button>').join('') +
        (rest ? '<button type="button" data-client="' + esc(e.id) + '" aria-label="' + esc(t('Ver todos los contactos')) + ': ' + esc(e.nombre) + '">+' + rest + '</button>' : '') + '</div>' : '') +
      '</li>';
  }

  /* Una persona, al buscar: en el color de su cliente. */
  function personTile(r, q){
    const c = r.c;
    const name = c.nombre || t('Sin nombre');
    const note = c.notas ? firstLine(c.notas) : '';
    return '<li class="cl-tile is-person' + (r.e.client ? '' : ' is-orphans') + '" data-key="p-' + esc(c.id) + '"' + (r.e.client ? ' style="' + colorStyle(clientColors.hueOf(r.e.nombre)) + '"' : '') + '>' +
      '<div class="cl-tile-who"><span class="cl-face" aria-hidden="true">' + esc(initials(name)) + '</span><div>' +
      '<button type="button" class="cl-tile-name" data-contact="' + esc(c.id) + '" translate="no">' + highlight(name, q) + '</button>' +
      '<p' + (r.e.client ? ' translate="no"' : '') + '>' + esc(r.e.client ? r.e.nombre : t('Sin cliente')) + '</p></div></div>' +
      '<div class="cl-tile-info">' + mailLink(c, q) + phoneLink(c, q) + (note ? '<p translate="no">' + highlight(note, q) + '</p>' : '') + '</div></li>';
  }

  /* ---------- Tareas y reuniones de un cliente ---------- */

  function taskCard(task){
    const s = TaskModel.dueState(task);
    const due = task.dueDate ? '<small class="' + (s === 'overdue' ? 'cl-late' : s === 'today' ? 'cl-today' : '') + '">' +
      esc((s === 'today' ? t('Hoy') : fmtDate(task.dueDate)) + (task.dueTime ? ', ' + task.dueTime : '')) + (s === 'overdue' ? ', ' + esc(t('vencida')) : '') + '</small>' : '';
    return '<button type="button" class="cl-task" data-action="open-task" data-id="' + esc(task.id) + '"><span translate="no">' + esc(task._undecryptable ? t('No se puede descifrar') : task.title) + '</span>' + due + '</button>';
  }

  function meetingCard(m, past){
    const today = !past && m.date === todayYmd();
    return '<button type="button" class="cl-task' + (past ? ' is-past' : '') + '" data-action="open-meeting" data-id="' + esc(m.id) + '"><span translate="no">' + esc(m.title || '') + '</span>' +
      '<small class="' + (today ? 'cl-today' : '') + '">' + esc((today ? t('Hoy') : fmtDate(m.date)) + (m.start ? ', ' + m.start : '')) + '</small></button>';
  }

  const firstLine = (text) => String(text).split('\n')[0];

  /* Web, correo y teléfono, de un cliente o de un contacto. */
  function webLink(c, q){
    if(!c.web) return '';
    const text = c.web.replace(/^https?:\/\//i, '').replace(/\/$/, '');
    /* Solo direcciones web: un texto suelto u otro esquema se enseña sin enlace. */
    const url = /^https?:\/\//i.test(c.web) ? c.web : /^[^\s:/]+\.[^\s:]+(:\d+)?(\/\S*)?$/.test(c.web) ? 'https://' + c.web : '';
    return url ? '<a class="cl-contact" translate="no" target="_blank" rel="noopener noreferrer" href="' + esc(url) + '">' + highlight(text, q) + '</a>' : '<span translate="no">' + highlight(text, q) + '</span>';
  }
  function mailLink(c, q){
    return c.email ? '<a class="cl-contact" translate="no" href="mailto:' + esc(encodeURI(c.email)) + '">' + highlight(c.email, q) + '</a>' : '';
  }
  function phoneLink(c, q){
    if(!c.telefono) return '';
    const num = String(c.telefono).replace(/[^\d+]/g, '');
    return num ? '<a class="cl-contact" translate="no" href="tel:' + esc(num) + '">' + highlight(c.telefono, q) + '</a>' : '<span translate="no">' + highlight(c.telefono, q) + '</span>';
  }

  /* Sin ningún cliente todavía: qué es esta sección y por dónde se empieza. */
  function emptyHtml(){
    return '<div class="cl-empty">' +
      Workhub.views.sumi.svg({mood:'dormido', size:84, cls:'is-sleep'}) +
      '<h2>' + esc(t('Aún no hay clientes')) + '</h2>' +
      '<p>' + esc(t('Añade el primero para llevar en un mismo sitio sus tareas, sus personas de contacto, sus reuniones y sus contraseñas.')) + '</p>' +
      '<button type="button" class="btn btn-primary" data-action="new-client">' + PLUS_ICON + esc(t('Nuevo cliente')) + '</button>' +
      '</div>';
  }

  Workhub.views.ClientsView = ClientsView;
})();
