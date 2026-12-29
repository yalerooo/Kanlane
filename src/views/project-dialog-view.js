/* Diálogo de crear y editar proyecto: tipo, etapas, colores, GitHub y borrado.
   Se añade a ProjectView (ver project-view.js). */
(function(){
  const {esc, closest, hueFor, hueHex} = Workhub.utils.html;
  const Logo = Workhub.models.ProjectLogo;
  const {colorAny} = Workhub.views;
  const {PT, GITHUB_TYPE, TEMPLATE_TYPE, TRELLO_TYPE, CHECK_SMALL, ARROW_UP, ARROW_DOWN, TRASH, PLUS} = Workhub.views.shared.project;
  /* Tipos que crean el proyecto con contenido (una semilla, ver project-seed.js). */
  const isSeeded = (tipo) => tipo === TEMPLATE_TYPE || tipo === TRELLO_TYPE;

  /* Cuántas columnas y tarjetas enseña la vista previa del tablero. */
  const MAX_COLS = 6, MAX_CARDS = 2;
  /* Tarjetas de mentira de cada columna del dibujo de un tipo (el largo de su línea, en %). */
  const GHOSTS = [[88, 62, 76], [70, 90], [82], [64, 86]];

  /* «Con clientes» con su explicación, que sale al pasar por encima, enfocar o tocar la «i». */
  function clientsInfo(on, label){
    return (label ? '<span>' + esc(Workhub.t(on ? 'Con clientes' : 'Sin clientes')) + '</span>' : '') +
      '<span class="ps-info"><button type="button" aria-label="' + esc(Workhub.t('Qué significa')) + '" aria-describedby="pClientsTip"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8h.01"/></svg></button>' +
      '<span class="ps-tip" role="tooltip" id="pClientsTip">' + esc(Workhub.t(on
        ? 'Cada tarea puede llevar un cliente, y el proyecto tiene una sección para guardarlos con sus contactos.'
        : 'El proyecto no tiene la sección de clientes y las tareas no llevan ninguno. Para usarlos, elige «Soporte y tickets» o «Personalizado».')) + '</span></span>';
  }

  const icon = (body) => '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' + body + '</svg>';
  const LINE = 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"';
  /* De dónde puede salir un proyecto ya hecho: un botón cada uno. */
  const SOURCES = [
    {key:TEMPLATE_TYPE, name:'Plantilla', title:'Elige una plantilla', icon:icon('<g ' + LINE + '><rect x="4" y="4" width="7" height="9" rx="2"/><rect x="4" y="17" width="7" height="3" rx="1.5"/><rect x="15" y="4" width="5" height="3" rx="1.5"/><rect x="15" y="11" width="5" height="9" rx="2"/></g>')},
    {key:TRELLO_TYPE, name:'Trello', title:'Importar de Trello', icon:icon('<g ' + LINE + '><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8.5 8v8M15.5 8v4" stroke-linecap="round" stroke-width="3"/></g>')},
    {key:GITHUB_TYPE, name:'GitHub', title:'Sincronizar con GitHub', icon:icon('<path fill="currentColor" d="M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.72.5.1.68-.22.68-.49v-1.9c-2.78.62-3.37-1.21-3.37-1.21-.45-1.19-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.37-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.94.68 1.9v2.81c0 .27.18.6.69.49A10.04 10.04 0 0 0 22 12.25C22 6.58 17.52 2 12 2z"/>')}
  ];
  /* Color de cada etapa que se añade: que no salgan todas grises. */
  const NEW_COLORS = ['violet', 'orange', 'red', 'blue', 'gray'];

  const isSource = (tipo) => SOURCES.some((s) => s.key === tipo);

  const pill = (attrs, name, on) => '<button type="button" class="ps-pill' + (on ? ' is-selected' : '') + '" role="radio" aria-checked="' + !!on + '" ' + attrs + '>' + esc(name) + '</button>';

  Object.assign(Workhub.views.ProjectView.prototype, {
    /* handler(id|null, nombre, color|null, config, seed): config son los campos del tipo de proyecto;
       seed, las tareas con las que nace (plantilla o tablero de Trello), si las hay. */
    bindSubmit(handler){
      this.submitHandler = handler;
      /* El botón principal avanza por los pasos del asistente (ver project-privacy-view.js). */
      this.form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        this._onSubmit();
      });
    },

    /* Valida el primer paso y devuelve lo que hay que crear o guardar (null si falta algo):
       {id, nombre, color, config}, con seed si nace con tareas (plantilla o Trello), o
       {github:{nombre, url, token, color, logo}} para «Desde GitHub». */
    _collect(){
      const nombre = this.nameInput.value.trim();
      if(this.tipo === GITHUB_TYPE){
        const url = this.ghUrl.value.trim();
        if(!url){ this.ghUrl.focus(); this.showError('Pega el enlace de tu proyecto de GitHub.'); return null; }
        if(!Workhub.services.github.token() && !this.ghToken.value.trim()){ this.ghToken.focus(); this.showError('Pega un token de GitHub.'); return null; }
        this.error.hidden = true;
        return {nombre:nombre, github:{nombre:nombre, url:url, token:this.ghToken.value.trim(), color:this.color, logo:this.logo}};
      }
      if(isSeeded(this.tipo)){
        const trello = this.tipo === TRELLO_TYPE;
        const seed = trello ? this.trelloSeed : Workhub.models.ProjectGallery.seed(this.galleryKey);
        if(!seed){
          if(trello) this.showError('Elige el archivo JSON que exportaste de Trello.');
          else this.showError('Elige una plantilla.');
          return null;
        }
        this.error.hidden = true;
        /* Sin nombre, el del tablero o el de la plantilla. */
        const name = nombre || seed.nombre || Workhub.t('Proyecto importado');
        return {id:null, nombre:name, color:this.color, config:this._withLogo(Workhub.models.ProjectSeed.config(seed)), seed:seed};
      }
      if(!nombre){ this.nameInput.focus(); return null; }
      if(!this.tipo){ this.showError('Elige un tipo de proyecto.'); return null; }
      if(this.tipo === PT.CUSTOM_TYPE){
        const named = this.stages.filter((st) => st.label.trim());
        if(named.length < PT.MIN_STAGES){
          this.showError('Añade al menos ' + PT.MIN_STAGES + ' etapas con nombre.');
          return null;
        }
        this.stages = named;
      }
      return {id:this.idInput.value || null, nombre:nombre, color:this.color, config:this._withLogo(PT.fieldsFor(this.tipo, this.stages, this.clients))};
    },

    /* Los campos del proyecto con su logo. Al editar sin logo va null, que lo quita. */
    _withLogo(config){
      if(this.logo || this.idInput.value) config.logo = this.logo;
      return config;
    },

    _dispatch(p){
      if(p.github){
        if(this.githubHandler) this.githubHandler(p.github);
        return;
      }
      this.submitHandler(p.id, p.nombre, p.color, p.config, p.seed || null);
    },

    /* «Conectar con GitHub» (sin token) en el tipo «Desde GitHub». */
    bindGithubOAuth(handler){
      this.oauthHandler = handler;
    },

    /* Repinta el bloque de GitHub (p. ej. tras conectar la cuenta). */
    refreshGithub(){
      this._renderCustom();
    },

    /* handler({nombre, url, token}) para el tipo «Desde GitHub». */
    bindGithubSubmit(handler){
      this.githubHandler = handler;
    },

    /* Primer clic: avisa de lo que se va a borrar. Segundo: handler(id). */
    bindDelete(handler){
      this.btnDelete.addEventListener('click', () => {
        const id = this.idInput.value;
        if(!id) return;
        if(!this.pendingDelete){
          this.pendingDelete = true;
          this.deleteNote.hidden = false;
          this.btnDelete.textContent = 'Sí, eliminar todo';
          return;
        }
        handler(id);
      });
    },

    openNew(){
      this._open(null, '', null, PT.resolve(null));
      this.title.textContent = 'Nuevo proyecto';
      this._stepButtons();
    },

    /* Cuenta nueva: no hay ningún proyecto y hay que crear el primero. Sin tipo
       elegido de antemano, sin GitHub y sin poder cerrar el diálogo. */
    openOnboarding(){
      /* Puede estar abierto el de editar/eliminar el proyecto que acaba de borrarse. */
      if(this.dlg.open) this.dlg.close();
      this.onboarding = true;
      this._open(null, '', null, PT.resolve(null));
      this.title.textContent = 'Crea tu primer proyecto';
      this.lead.hidden = false;
      this.dlg.classList.add('is-onboarding');
      this._stepButtons();
    },

    endOnboarding(){
      this.onboarding = false;
      this.invitesBox.hidden = true;
      this.invitesBox.innerHTML = '';
      this.dlg.classList.remove('is-onboarding');
      this.btnCancel.hidden = false;
    },

    /* canDelete: false para el proyecto principal. cfg: ProjectTemplates.resolve(project). */
    openEdit(project, canDelete, cfg){
      this._open(project.id, project.nombre, PT.cleanColor(project.color), cfg, project.logo);
      this.title.textContent = 'Editar proyecto';
      this._stepButtons();
      this.btnDelete.hidden = !canDelete;
    },

    _open(id, nombre, color, cfg, logo){
      this.logo = Logo.clean(logo);
      this.logoUploaded = Logo.isImage(this.logo) ? this.logo : null;
      this.idInput.value = id || '';
      this.nameInput.value = nombre;
      this.color = color;
      /* En el primer proyecto no hay tipo preelegido: lo elige el usuario. */
      this.tipo = this.onboarding ? null : cfg.tipo;
      this.lastType = this.tipo;
      this.ghUseToken = false;
      this.savedStages = id ? cfg.stages.map((st) => st.key) : [];
      this.ghUrl.value = '';
      this.ghToken.value = '';
      this.galleryKey = null;
      this._clearTrello();
      this.stages = cfg.stages.map((st) => Object.assign({}, st));
      /* Etapa elegida: la que se ajusta en la barra. */
      this.stageSel = 0;
      this.clients = cfg.clients;
      this._resetPrivacy();
      this.steps.forEach((el, i) => { el.hidden = i !== 0; });
      this.lead.hidden = true;
      this._showColors(false);
      this.btnCancel.disabled = false;
      this._renderTypes();
      this._renderCustom();
      this.btnDelete.hidden = true;
      this.error.hidden = true;
      this._resetDelete();
      this.setBusy(false);
      this._renderColors();
      this.dlg.showModal();
      this.dlg.querySelector('.ps-scroll').scrollTop = 0;
      this.nameInput.focus();
      this.nameInput.select();
    },

    closeDialog(){
      if(this.dlg.open) this.dlg.close();
    },

    setBusy(busy, label){
      this.btnSave.disabled = busy || (this.step === 4 && !this.encKey.isSaved());
      this.btnDelete.disabled = busy;
      if(busy && label) this.btnDelete.textContent = label;
    },

    showError(msg){
      this.error.textContent = msg;
      this.error.hidden = false;
      /* El diálogo tiene scroll: que el error no quede fuera de la vista. */
      this.error.scrollIntoView({block:'nearest'});
    },

    _resetDelete(){
      this.pendingDelete = false;
      this.deleteNote.hidden = true;
      this.btnDelete.textContent = 'Eliminar proyecto';
    },

    /* ---------- Tipo de proyecto ---------- */

    _pickType(tipo){
      if(tipo === this.tipo) return;
      /* Al pasar un proyecto que ya existe a "personalizado" se parte de sus
         etapas actuales; uno nuevo empieza con las de la plantilla. */
      if(tipo === PT.CUSTOM_TYPE && this.tipo !== PT.CUSTOM_TYPE && this.tipo !== GITHUB_TYPE && !isSeeded(this.tipo)){
        const from = this.idInput.value ? this.tipo : PT.CUSTOM_TYPE;
        this.stages = PT.stagesOf(from);
        this.clients = PT.template(from).clients;
      }
      if(isSource(tipo) && !isSource(this.tipo)) this.lastType = this.tipo;
      this.tipo = tipo;
      if(tipo === TEMPLATE_TYPE && !this.galleryKey) this.galleryKey = Workhub.models.ProjectGallery.list()[0].key;
      this.error.hidden = true;
      this._renderTypes();
      this._renderCustom();
    },

    _renderTypes(){
      /* Si en el paso de privacidad se eligió cifrado total y se vuelve atrás, GitHub ya no se puede elegir. */
      const noGh = this.privacy === 'B';
      const source = SOURCES.find((s) => s.key === this.tipo);
      this.sourceEl.hidden = !source;
      this.typesEl.hidden = !!source;
      if(source) this.sourceTitle.textContent = source.title;
      this.typesEl.innerHTML = '<div class="ps-pills" role="radiogroup" aria-label="Tipo de proyecto">' +
        PT.TEMPLATES.map((t) => pill('data-type="' + t.key + '"', t.name, t.key === this.tipo)).join('') + '</div>' +
        /* Solo al crear: un proyecto que ya existe no se rellena con una plantilla ni con un tablero. */
        (this.idInput.value ? '' : '<div class="ps-from" role="group" aria-label="Empezar desde">' +
          SOURCES.filter((s) => !(this.onboarding && s.key === GITHUB_TYPE)).map((s) => {
            const off = noGh && s.key === GITHUB_TYPE;
            return '<button type="button" class="ps-from-btn" data-type="' + s.key + '"' +
              (off ? ' aria-disabled="true" title="No se puede sincronizar con GitHub un proyecto con cifrado total."' : ' title="' + esc(s.title) + '"') + '>' + s.icon + '<span>' + esc(s.name) + '</span></button>';
          }).join('') + '</div>');
    },

    /* ---------- Vista previa del tablero ---------- */

    /* Las etapas con las que nacerá el proyecto y, si viene de una plantilla o de Trello, sus tareas.
       null: todavía no se sabe (no hay tipo, falta el archivo, o es de GitHub). */
    _preview(){
      if(!this.tipo || this.tipo === GITHUB_TYPE) return null;
      if(this.tipo === TRELLO_TYPE) return this.trelloSeed;
      if(this.tipo === TEMPLATE_TYPE) return this.galleryKey ? Workhub.models.ProjectGallery.seed(this.galleryKey) : null;
      /* A medida, las etapas se editan sobre el propio tablero (_renderStages). */
      if(this.tipo === PT.CUSTOM_TYPE) return null;
      return Object.assign({tasks:[]}, PT.template(this.tipo));
    },

    _renderBoard(){
      const p = this._preview();
      this.boardEl.hidden = !p;
      this._renderTypeNote();
      if(!p) return;
      const extra = p.stages.length - MAX_COLS;
      this.boardEl.innerHTML = '<div class="ps-cols" role="img" aria-label="' + esc(p.stages.map((st) => PT.stageText(st)).join(', ')) + '">' +
        p.stages.slice(0, MAX_COLS).map((st, i) => {
          const mine = p.tasks.filter((x) => x.status === st.key);
          const cards = p.tasks.length
            ? mine.slice(0, MAX_CARDS).map((x) => '<span class="ps-card"><span>' + esc(x.title) + '</span></span>').join('')
            : GHOSTS[i % GHOSTS.length].slice(0, MAX_CARDS).map((w) => '<span class="ps-card is-ghost"><i style="width:' + w + '%"></i></span>').join('');
          return '<div class="ps-col" translate="no" style="--c:' + PT.colorOf(st.color).dot + '"><span class="ps-col-name' + (st.done ? ' is-done' : '') + '"><span>' + esc(PT.stageText(st) || '…') + '</span>' +
            (mine.length ? '<small>' + mine.length + '</small>' : '') + '</span>' + cards + '</div>';
        }).join('') + '</div>' +
        '<div class="ps-foot ps-extra">' + clientsInfo(p.clients, true) +
        (extra > 0 ? '<span class="ps-rest">' + esc(Workhub.t(extra === 1 ? 'y 1 etapa más' : 'y {n} etapas más', {n:extra})) + '</span>' : '') + '</div>';
    },

    /* Al editar: avisa solo si con el cambio desaparece alguna etapa que ya existía. */
    _renderTypeNote(){
      const now = (this.tipo === PT.CUSTOM_TYPE ? this.stages : PT.template(this.tipo).stages).map((st) => st.key);
      this.typeNote.hidden = !this.idInput.value || this.savedStages.every((key) => now.indexOf(key) >= 0);
    },

    /* ---------- Plantillas y Trello ---------- */

    _renderGallery(){
      this.galleryList.innerHTML = Workhub.models.ProjectGallery.list().map((t) =>
        pill('data-gallery="' + t.key + '"', t.name, t.key === this.galleryKey)).join('');
    },

    _clearTrello(){
      this.trelloSeed = null;
      this.trelloFile.value = '';
      this.trelloName.textContent = '';
      this.trelloSummary.hidden = true;
    },

    /* Lee el archivo elegido y enseña qué trae antes de crear nada. */
    _readTrello(file){
      this.trelloSeed = null;
      this.trelloSummary.hidden = true;
      this.error.hidden = true;
      this._renderBoard();
      if(!file){ this.trelloName.textContent = ''; return; }
      this.trelloName.textContent = file.name;
      file.text().then((text) => {
        /* Entre tanto se ha elegido otro archivo. */
        if(this.trelloFile.files[0] !== file) return;
        const TI = Workhub.models.TrelloImport;
        let seed;
        try{ seed = TI.parse(text); }catch(err){
          this._clearTrello();
          if(err && err.code === 'few-lists') this.showError('Ese tablero tiene menos de dos listas abiertas: no hay etapas que importar.');
          else this.showError('Ese archivo no es un tablero exportado de Trello en JSON.');
          return;
        }
        this.trelloSeed = seed;
        this.trelloSummary.textContent = TI.summary(seed);
        this.trelloSummary.hidden = false;
        this._renderBoard();
        if(!this.nameInput.value.trim() && seed.nombre){
          this.nameInput.value = seed.nombre;
          if(this.color === null) this._renderColors();
        }
      }, () => {
        this._clearTrello();
        this.showError('No se pudo leer el archivo.');
      });
    },

    _renderCustom(){
      const gh = this.tipo === GITHUB_TYPE;
      this.ghEl.hidden = !gh;
      if(gh){
        const has = !!Workhub.services.github.token();
        const oauth = !has && Workhub.services.github.canOAuth();
        /* Con «Conectar con GitHub» a mano, el token solo sale si se pide. */
        this.ghTokenField.hidden = has || (oauth && !this.ghUseToken);
        this.ghTokenSaved.hidden = !has;
        this.ghTokenSaved.textContent = Workhub.t(Workhub.services.github.tokenKind() === 'oauth'
          ? 'Se usará tu cuenta de GitHub conectada en este navegador.'
          : 'Se usará el token de GitHub guardado en este navegador.');
        this.ghOauthBox.hidden = !oauth || this.ghUseToken;
      }
      /* Sin nombre se usa el de la plantilla, el tablero o el proyecto de GitHub. */
      this.nameInput.placeholder = isSource(this.tipo) ? 'Nombre (opcional)' : 'Nombre del proyecto';
      this.galleryEl.hidden = this.tipo !== TEMPLATE_TYPE;
      if(this.tipo === TEMPLATE_TYPE) this._renderGallery();
      this.trelloEl.hidden = this.tipo !== TRELLO_TYPE;
      const custom = this.tipo === PT.CUSTOM_TYPE;
      this.customEl.hidden = !custom;
      this._renderBoard();
      /* El mismo identificador no puede estar dos veces: a medida no hay tablero de muestra. */
      document.getElementById('pClientsInfo').innerHTML = custom ? clientsInfo(true) : '';
      if(!custom) return;
      this.boardEl.innerHTML = '';
      this.clientsChk.checked = this.clients;
      this._renderStages();
    },

    /* ---------- A medida: el tablero se edita encima ----------
       Las columnas se ven como en los demás tipos, con el nombre editable. Lo demás (color, final, orden
       y quitar) está en una sola barra, que es la de la columna elegida. */

    _renderStages(){
      this._renderTypeNote();
      const old = this.stagesEl.querySelector('.ps-cols');
      const left = old ? old.scrollLeft : 0;
      this.stageSel = Math.min(this.stageSel, this.stages.length - 1);
      this.stagesEl.innerHTML = '<div class="ps-cols is-edit">' + this.stages.map((st, i) => {
        const n = i + 1;
        return '<div class="ps-col stage-col' + (i === this.stageSel ? ' is-selected' : '') + '" data-i="' + i + '" style="--c:' + PT.colorOf(st.color).dot + '">' +
          '<span class="ps-col-name' + (st.done ? ' is-done' : '') + '"><button type="button" class="stage-dot" data-act="color" aria-pressed="' + (i === this.stageSel) + '" aria-label="' + esc(Workhub.t('Ajustar la etapa {n}', {n:n})) + '"></button>' +
          '<input class="stage-name" maxlength="40" value="' + esc(PT.stageText(st)) + '" placeholder="Nombre" aria-label="Nombre de la etapa ' + n + '" autocomplete="off" translate="no"></span>' +
          '<div class="stage-grip" data-act="color" draggable="true" title="Arrastra para cambiar el orden">' +
          GHOSTS[i % GHOSTS.length].slice(0, MAX_CARDS).map((w) => '<span class="ps-card is-ghost"><i style="width:' + w + '%"></i></span>').join('') + '</div></div>';
      }).join('') + (this.stages.length < PT.MAX_STAGES ? '<button type="button" class="stage-add" id="pAddStage" data-act="add" title="Añadir etapa" aria-label="Añadir etapa">' + PLUS + '</button>' : '') +
        '</div><div class="stage-bar" id="pStageBar" role="group"></div>';
      this.stagesEl.querySelector('.ps-cols').scrollLeft = left;
      this._renderStageBar();
    },

    _renderStageBar(){
      const bar = this.stagesEl.querySelector('.stage-bar');
      const i = this.stageSel, st = this.stages[i], n = this.stages.length;
      const c = PT.colorOf(st.color);
      bar.style.setProperty('--c', c.dot);
      bar.setAttribute('aria-label', Workhub.t('Ajustes de la etapa {n}', {n:i + 1}));
      bar.innerHTML = '<div class="stage-colors" role="group" aria-label="Color">' + PT.COLORS.map((x) =>
        '<button type="button" class="stage-color is-lg' + (x.key === c.key ? ' is-selected' : '') + '" aria-pressed="' + (x.key === c.key) + '" data-act="pick" data-color="' + x.key + '" style="--c:' + x.dot + '" title="' + esc(x.name) + '" aria-label="' + esc(x.name) + '"></button>').join('') +
        colorAny.html(c.dot, colorAny.isHex(st.color)) + '</div>' +
        '<button type="button" class="stage-end" data-act="done" aria-pressed="' + !!st.done + '" title="Las tareas de esta etapa cuentan como terminadas">' + CHECK_SMALL + '<span>Etapa final</span></button>' +
        '<span class="stage-moves"><button type="button" class="icon-only stage-btn" data-act="up"' + (i === 0 ? ' disabled' : '') + ' aria-label="Mover etapa antes" title="Mover antes">' + ARROW_UP + '</button>' +
        '<button type="button" class="icon-only stage-btn" data-act="down"' + (i === n - 1 ? ' disabled' : '') + ' aria-label="Mover etapa después" title="Mover después">' + ARROW_DOWN + '</button>' +
        '<button type="button" class="icon-only stage-btn" data-act="del"' + (n <= PT.MIN_STAGES ? ' disabled' : '') + ' aria-label="Quitar etapa" title="Quitar">' + TRASH + '</button></span>';
    },

    _paintStage(i){
      this.stagesEl.querySelectorAll('.stage-col')[i].style.setProperty('--c', PT.colorOf(this.stages[i].color).dot);
      if(i === this.stageSel) this.stagesEl.querySelector('.stage-bar').style.setProperty('--c', PT.colorOf(this.stages[i].color).dot);
    },

    /* Sin repintar las columnas: quien está escribiendo no pierde el cursor. */
    _selectStage(i){
      if(i === this.stageSel) return;
      this.stageSel = i;
      this.stagesEl.querySelectorAll('.stage-col').forEach((el, n) => {
        el.classList.toggle('is-selected', n === i);
        el.querySelector('.stage-dot').setAttribute('aria-pressed', String(n === i));
      });
      this._renderStageBar();
    },

    _moveStage(from, to){
      this.stages.splice(to, 0, this.stages.splice(from, 1)[0]);
      this.stageSel = to;
      this._renderStages();
      this._revealStage();
    },

    _revealStage(){
      this.stagesEl.querySelectorAll('.stage-col')[this.stageSel].scrollIntoView({block:'nearest', inline:'nearest'});
    },

    _stageClick(ev){
      const b = closest(ev.target, '[data-act]');
      if(!b) return;
      const act = b.getAttribute('data-act');
      const col = closest(b, '.stage-col');
      const i = this.stageSel;
      const focus = (sel) => { const el = this.stagesEl.querySelector(sel); if(el && !el.disabled) el.focus(); };
      if(act === 'color') this._selectStage(+col.getAttribute('data-i'));
      else if(act === 'pick'){
        this.stages[i].color = b.getAttribute('data-color');
        this._paintStage(i);
        this._renderStageBar();
        focus('[data-act="pick"].is-selected');
      } else if(act === 'done'){
        /* Siempre hay una, y solo una: se elige otra para quitarla de aquí. */
        this.stages.forEach((st, n) => { st.done = n === i; });
        this._renderStages();
        focus('[data-act="done"]');
      } else if(act === 'add'){
        /* Antes de la final, que suele ser la última. */
        const last = this.stages.length - 1;
        const at = this.stages[last].done ? last : last + 1;
        this.stages.splice(at, 0, {key:'e' + Date.now().toString(36) + this.stages.length, label:'', color:NEW_COLORS[(this.stages.length - 2) % NEW_COLORS.length] || 'gray', done:false});
        this.stageSel = at;
        this._renderStages();
        this._revealStage();
        focus('.stage-col.is-selected .stage-name');
      } else if(act === 'up' && i > 0){
        this._moveStage(i, i - 1);
        focus('[data-act="up"]');
      } else if(act === 'down' && i < this.stages.length - 1){
        this._moveStage(i, i + 1);
        focus('[data-act="down"]');
      } else if(act === 'del' && this.stages.length > PT.MIN_STAGES){
        const removed = this.stages.splice(i, 1)[0];
        if(removed.done) this.stages[this.stages.length - 1].done = true;
        this._renderStages();
        focus('.stage-col.is-selected .stage-dot');
      }
    },

    /* Ordenar arrastrando la columna; con teclado o en el móvil, las flechas de la barra. */
    _bindStageDrag(){
      let from = -1;
      const over = (ev) => { const el = closest(ev.target, '.stage-col'); return el ? +el.getAttribute('data-i') : -1; };
      const mark = (to) => this.stagesEl.querySelectorAll('.stage-col').forEach((el, n) => {
        el.classList.toggle('is-dragging', n === from);
        el.classList.toggle('is-target', to !== from && n === to);
      });
      this.stagesEl.addEventListener('dragstart', (ev) => {
        if(!ev.target.classList || !ev.target.classList.contains('stage-grip')) return;
        from = over(ev);
        const el = closest(ev.target, '.stage-col');
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', '');
        ev.dataTransfer.setDragImage(el, 20, 20);
        this._selectStage(from);
        setTimeout(() => mark(from));
      });
      this.stagesEl.addEventListener('dragover', (ev) => {
        if(from < 0) return;
        ev.preventDefault();
        mark(over(ev));
      });
      this.stagesEl.addEventListener('drop', (ev) => {
        if(from < 0) return;
        ev.preventDefault();
        const to = over(ev), was = from;
        from = -1;
        mark(-1);
        if(to >= 0 && to !== was) this._moveStage(was, to);
      });
      this.stagesEl.addEventListener('dragend', () => { from = -1; mark(-1); });
    },

    /* La cabecera toma el color del proyecto; sin nombre ni color elegido, se queda neutra. */
    _paintHero(){
      const name = this.nameInput.value.trim();
      const color = this.color === null ? hueFor(name) : this.color;
      const plain = this.color === null && !name;
      if(plain) this.dlg.style.removeProperty('--pc');
      else this.dlg.style.setProperty('--pc', typeof color === 'string' ? color : hueHex(color));
      this.hero.classList.toggle('is-plain', plain);
      this.heroMark.innerHTML = Logo.html({nombre:name, logo:this.logo});
    },

    /* Iniciales, la imagen subida (si la hay) y los iconos. */
    _renderLogos(){
      const item = (logo, name, html, cls) => '<button type="button" class="ps-logo' + (cls || '') + ((logo || null) === this.logo ? ' is-selected' : '') + '" role="radio" aria-checked="' + ((logo || null) === this.logo) + '" data-logo="' + esc(logo) + '" title="' + esc(name) + '" aria-label="' + esc(name) + '">' + html + '</button>';
      this.logosEl.innerHTML = item('', 'Iniciales', '<span translate="no">Aa</span>') +
        (this.logoUploaded ? item(this.logoUploaded, 'Tu imagen', Logo.html({logo:this.logoUploaded})) : '') +
        Logo.icons().map((i) => item(i.logo, i.name, i.html)).join('');
      this._paintHero();
    },

    _readLogo(file){
      this.logoFile.value = '';
      if(!file) return;
      this.error.hidden = true;
      Logo.fromFile(file).then((logo) => {
        this.logo = this.logoUploaded = logo;
        this._renderLogos();
      }, () => this.showError('Ese archivo no es una imagen que se pueda usar.'));
    },

    _showColors(on){
      if(on) this._renderLogos();
      this.colorRow.hidden = !on;
      this.colorBtn.setAttribute('aria-expanded', String(on));
    },

    _renderColors(){
      this._paintHero();
      const colors = Workhub.models.ClientModel.COLORS;
      const auto = hueFor(this.nameInput.value.trim());
      const swatch = (hue, label, selected, extra) =>
        '<button type="button" class="color-swatch' + (extra || '') + (selected ? ' is-selected' : '') + '" role="radio" aria-checked="' + selected + '" data-hue="' + (hue === null ? '' : hue) + '" style="--h:' + (hue === null ? auto : hue) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' + (selected ? CHECK_SMALL : '') + '</button>';
      this.colors.innerHTML = swatch(null, 'Automático', this.color === null, ' is-auto') +
        '<span class="color-sep" aria-hidden="true"></span>' +
        colors.map((c) => swatch(c.hue, c.name, this.color === c.hue)).join('') +
        colorAny.html(typeof this.color === 'string' ? this.color : hueHex(this.color === null ? auto : this.color), typeof this.color === 'string');
    }
  });
})();
