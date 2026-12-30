/* Contraseñas.
   - Portada: el mismo mosaico que Clientes, con una ficha por cliente que dice qué hay dentro.
   - Cliente: su ficha crece hasta ser la cabecera y debajo va una ficha por credencial.
   - El buscador flota abajo y busca en todas; Intro copia la primera.
   - En un proyecto sin clientes, la portada son directamente las credenciales.
   Además, la ficha de solo lectura y el formulario. Las pantallas de bloqueo y recuperación están
   en vault-lock-view.js. */
(function(){
  const {esc, iconSpan, closest, colorStyle, hueFor} = Workhub.utils.html;
  const clientColors = Workhub.views.clientColors;
  const {copyWithFeedback, copySecret, showMessage, bindDragAndDrop, consumeDragClick} = Workhub.utils.ui;
  const {highlight, keepFocus, moveFocus, boxes, slide, morph} = Workhub.views.mosaic;
  const VaultModel = Workhub.models.VaultModel;
  const $ = (id) => document.getElementById(id);

  const t = (text, params) => Workhub.t(text, params);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  /* En la ficha de cada cliente: nombres e iconos que se ven antes de «y N más» y «+N». */
  const MAX_NAMES = 5;
  const MAX_ICONS = 5;
  const FOCUS_KEYS = ['data-client', 'data-user', 'data-action', 'data-id'];

  const LOCK_TEXT = {
    none: {
      title: 'Crea tu contraseña maestra',
      desc: 'Es la primera vez que entras aquí. Elige una contraseña maestra segura: cifrará todas las contraseñas de este tablero. Al terminar te daremos una clave de recuperación — guárdala bien, es la única forma de recuperar el acceso si olvidas la contraseña.',
      button: 'Crear y desbloquear'
    },
    legacy: {
      title: 'Desbloquear contraseñas',
      desc: 'Introduce tu contraseña maestra actual. Al entrar se activará automáticamente tu clave de recuperación (este tablero aún no tenía una).',
      button: 'Desbloquear y actualizar'
    },
    current: {
      title: 'Desbloquear contraseñas',
      desc: 'Se abren solo en tu navegador, con tu contraseña maestra. Nunca se guarda ni se envía a ningún sitio.',
      button: 'Desbloquear'
    },
    /* Proyecto de equipo: el cofre existe y todavía no tengo mi clave. */
    grant: {
      title: 'Entra en las contraseñas del equipo',
      desc: 'Pega el enlace o el código de acceso que te ha dado el propietario y crea tu propia contraseña maestra: solo la conoces tú. El enlace sirve una sola vez y caduca en 24 horas.',
      button: 'Crear y desbloquear'
    },
    /* Proyecto de equipo sin cofre: solo lo crea el propietario. */
    absent: {
      title: 'Todavía no hay contraseñas compartidas',
      desc: 'El propietario del proyecto aún no ha creado el gestor de contraseñas de este equipo.',
      button: 'Desbloquear'
    }
  };

  const TYPES = VaultModel.TYPES;
  const DbLink = Workhub.models.DbLink;

  class VaultView {
    constructor(){
      /* Bloqueo */
      this.lockScreen = $('vaultLockScreen');
      Workhub.views.halftone.attach($('vaultDots'));
      this.lockTitle = $('lockTitle');
      this.lockDesc = $('lockDesc');
      this.lockError = $('lockError');
      this.unlockForm = $('unlockForm');
      this.masterPass = $('masterPass');
      this.masterPass2Wrap = $('masterPass2Wrap');
      this.masterPass2 = $('masterPass2');
      this.btnUnlock = $('btnUnlock');
      this.forgotLinkWrap = $('forgotLinkWrap');
      this.linkForgot = $('linkForgot');
      this.masterPassTools = $('masterPassTools');

      /* Segundo paso (código de la aplicación de autenticación) */
      this.totpForm = $('totpForm');
      this.totpCode = $('totpCode');
      this.totpError = $('totpError');
      this.btnTotp = $('btnTotp');
      this.linkTotpBack = $('linkTotpBack');

      /* Activar o desactivar la verificación en dos pasos */
      this.btnVaultTotp = $('btnVaultTotp');
      this.totpDlg = $('dlgVaultTotp');
      this.vtForm = $('vtForm');
      this.vtLead = $('vtLead');
      this.vtSetup = $('vtSetup');
      this.vtQr = $('vtQr');
      this.vtSecret = $('vtSecret');
      this.vtCopy = $('vtCopy');
      this.vtOpen = $('vtOpen');
      this.vtPass = $('vtPass');
      this.vtCode = $('vtCode');
      this.vtError = $('vtError');
      this.vtCancel = $('vtCancel');
      this.vtSubmit = $('vtSubmit');
      this.vtCodes = $('vtCodes');
      this.vtCodeLabel = $('vtCodeLabel');
      this.vtLeft = $('vtLeft');

      /* Contraseña maestra débil y cambiarla */
      this.weakNote = $('vaultWeakNote');
      this.btnVaultWeak = $('btnVaultWeak');
      this.btnVaultPass = $('btnVaultPass');
      this.passDlg = $('dlgVaultPass');
      this.vpForm = $('vpForm');
      this.vpCurrent = $('vpCurrent');
      this.vpNew = $('vpNew');
      this.vpNew2 = $('vpNew2');
      this.vpError = $('vpError');
      this.vpCancel = $('vpCancel');
      this.vpSubmit = $('vpSubmit');

      /* Recuperación */
      this.recoverForm = $('recoverForm');
      this.recoveryInput = $('recoveryInput');
      this.newPass1 = $('newPass1');
      this.newPass2 = $('newPass2');
      this.recoverError = $('recoverError');
      this.recoverCodeWrap = $('recoverCodeWrap');
      this.recoverCode = $('recoverCode');
      this.btnRecover = $('btnRecover');
      this.linkCancelRecover = $('linkCancelRecover');

      /* Nueva clave de recuperación */
      this.recoveryReveal = $('recoveryReveal');
      this.recoveryKeyBox = $('recoveryKeyBox');
      this.btnCopyRecovery = $('btnCopyRecovery');
      this.btnDownloadRecovery = $('btnDownloadRecovery');
      this.recoveryConfirmChk = $('recoveryConfirmChk');
      this.recoveryCheckWrap = $('recoveryCheckWrap');
      this.recoveryCheck = $('recoveryCheck');
      this.recoveryCheckN = $('recoveryCheckN');
      this.recoveryWarning = $('recoveryWarning');
      this.backupCodesWrap = $('backupCodesWrap');
      this.backupCodesBox = $('backupCodesBox');
      this.btnRecoveryContinue = $('btnRecoveryContinue');

      /* Contenido */
      this.content = $('vaultContent');
      this.search = $('searchVault');
      this.dock = $('vaultDock');
      this.btnClear = $('vaultClear');
      this.hint = $('vaultHint');
      this.live = $('vaultLive');
      this.meta = $('vaultMeta');
      this.btnNew = $('btnNewVault');
      this.btnLock = $('btnLock');
      this.grid = $('vaultGrid');
      this.stateMsg = $('stateMsgVault');
      /* Lo que hay pintado: {open (cliente abierto o null), query}. */
      this.shown = {open:null, query:''};

      /* Formulario */
      this.dlg = $('dlgVault');
      this.form = $('formVault');
      this.formTitle = $('dlgVaultTitle');
      this.formError = $('vaultFormError');
      this.btnCancel = $('btnCancelVault');
      this.btnDelete = $('btnDeleteVault');
      this.tipo = $('vTipo');
      this.cliente = new Workhub.views.ClientSelect('v');
      /* Lo escrito en cada campo: al cambiar de tipo no se pierde. */
      this.data = {};
      this.f = {};
      ['vId', 'vLabel', 'vMark', 'vTypes', 'vTypeBtn', 'vTypeHint', 'vFields', 'vLinkField', 'vLink', 'vLinkNote', 'vPass', 'vNotas']
        .forEach((id) => { this.f[id] = $(id); });

      /* Ficha */
      this.viewDlg = $('dlgVaultView');
      this.vvCliente = $('vvCliente');
      this.vvTipo = $('vvTipo');
      this.vvMark = $('vvMark');
      this.vvTitle = $('vvTitle');
      this.vvFields = $('vvFields');
      this.vvPassValue = $('vvPassValue');
      this.btnVvToggle = $('btnVvToggle');
      this.btnVvCopy = $('btnVvCopy');
      this.btnVvCopyNotas = $('btnVvCopyNotas');
      this.btnVvCopyNotas.innerHTML = COPY_ICON;
      this.vvNotasWrap = $('vvNotasWrap');
      this.vvLinkWrap = $('vvLinkWrap');
      this.vvLink = $('vvLink');
      this.btnVvLink = $('btnVvLink');
      this.vvNotas = $('vvNotas');
      this.btnVvClose = $('btnVvClose');
      this.btnVvEdit = $('btnVvEdit');

      this._bindLocalUi();
    }

    _bindLocalUi(){
      this.linkForgot.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.showRecoverForm();
      });
      this.linkCancelRecover.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.setLockMode(this.lockMode);
      });
      this._bindPasswordFields();
      this.vtCancel.addEventListener('click', () => this.closeTotp());
      this.vtCopy.addEventListener('click', () => copyWithFeedback(this.vtCopy, this.vtSecret.textContent.replace(/\s/g, '')));
      /* También al cerrarlo con Escape. */
      this.totpDlg.addEventListener('close', () => this._clearTotp());
      this.recoveryConfirmChk.addEventListener('change', () => this._paintRecoveryContinue());
      this.recoveryCheck.addEventListener('input', () => this._paintRecoveryContinue());
      this.vpCancel.addEventListener('click', () => this.closePass());
      this.passDlg.addEventListener('close', () => this._clearPass());
      this.f.vTypes.addEventListener('click', (ev) => {
        const btn = closest(ev.target, '[data-type]');
        if(btn) this._pickType(btn.getAttribute('data-type'));
      });
      this.f.vTypes.addEventListener('keydown', (ev) => {
        const step = {ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1}[ev.key];
        if(!step) return;
        ev.preventDefault();
        const keys = Object.keys(TYPES);
        this._pickType(keys[(keys.indexOf(this.tipo.value) + step + keys.length) % keys.length]);
        this.f.vTypes.querySelector('.is-selected').focus();
      });
      this.f.vTypeBtn.addEventListener('click', () => this._showTypes(this.f.vTypes.hidden));
      this.f.vFields.addEventListener('input', (ev) => {
        const field = ev.target.getAttribute('data-field');
        if(!field) return;
        this.formError.hidden = true;
        /* También vale pegar el enlace donde va el servidor. */
        if(this.tipo.value === 'bd' && field === 'ip' && /:\/\/|;/.test(ev.target.value) && this._fillFromLink(ev.target.value)) return;
        this.data[slot(field)] = ev.target.value;
      });
      this.f.vFields.addEventListener('change', (ev) => {
        if(ev.target.id !== 'v-motor') return;
        this.data.motor = ev.target.value;
        this.data.options = '';
        this._paintEngine();
      });
      this.f.vLink.addEventListener('input', () => { if(!this._fillFromLink(this.f.vLink.value)) this._linkNote(''); });
      this.f.vLink.addEventListener('change', () => {
        if(this.f.vLink.value.trim()) this._linkNote('No parece un enlace de conexión. Prueba con uno como postgresql://usuario:clave@servidor:5432/base');
      });
      this.btnCancel.addEventListener('click', () => this.dlg.close());
      this.btnVvClose.addEventListener('click', () => this.viewDlg.close());
    }


    bindSearch(handler){
      this.search.addEventListener('input', handler);
      this.btnClear.addEventListener('click', () => {
        this.clearSearch();
        handler();
        this.search.focus();
      });
      this.content.addEventListener('keydown', (ev) => {
        if(ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
        if(ev.key === 'Escape'){
          if(this.search.value) this.btnClear.click();
          else if(this.shown.open !== null) this.grid.querySelector('[data-action="back"]').click();
          else return;
          ev.preventDefault();
          return;
        }
        /* Intro en el buscador copia la contraseña de lo primero que ha encontrado. */
        if(ev.target === this.search && ev.key === 'Enter' && this.query()){
          ev.preventDefault();
          const first = this.grid.querySelector('[data-action="copy"]');
          if(first) first.click();
          return;
        }
        moveFocus(ev, Array.from(this.grid.querySelectorAll('.cl-tile-name')), this.search);
      });
    }

    /* handlers: {client(nombre|null), create(tipo), open(id), toggle(id), copy(id, button)} */
    bindGrid(handlers){
      this.grid.addEventListener('click', (ev) => {
        const user = closest(ev.target, 'button[data-user]');
        if(user){ copyWithFeedback(user, user.getAttribute('data-user')); return; }
        const client = closest(ev.target, '[data-client]');
        if(client){ handlers.client(client.getAttribute('data-client')); return; }
        const btn = closest(ev.target, 'button[data-action]');
        if(btn){
          const id = btn.getAttribute('data-id');
          switch(btn.getAttribute('data-action')){
            case 'back': handlers.client(null); break;
            case 'new': handlers.create(); break;
            case 'new-type': handlers.create(btn.getAttribute('data-type')); break;
            case 'toggle': handlers.toggle(id); break;
            case 'copy': handlers.copy(id, btn); break;
            case 'open': if(!consumeDragClick(closest(btn, '.vault-card'))) handlers.open(id); break;
          }
          return;
        }
        /* La contraseña y las notas a la vista se pueden seleccionar. */
        if(closest(ev.target, '.pass-value.is-shown, .vault-notes')) return;
        const card = closest(ev.target, '.vault-card');
        if(card && !consumeDragClick(card)) handlers.open(card.getAttribute('data-id'));
      });
    }

    bindReorder(handler){
      bindDragAndDrop(this.grid, {
        itemSelector: '.vault-card',
        targetSelector: '.vault-card',
        getPayload: (card) => card.getAttribute('data-id'),
        onDrop: (draggedId, card) => {
          const targetId = card.getAttribute('data-id');
          if(draggedId && targetId) handler(draggedId, targetId);
        }
      });
    }

    bindSubmit(handler){
      this.form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        this.formError.hidden = true;
        handler(this.f.vId.value, this.formValues());
      });
    }

    bindDelete(handler){
      this.btnDelete.addEventListener('click', () => handler(this.f.vId.value));
    }

    /* handlers: {toggle(id), copy(id, button), copyNotes(id, button), edit(id)} */
    bindDetail(handlers){
      const currentId = () => this.viewDlg.getAttribute('data-id');
      /* Cada dato de la ficha (correo, web, usuario, host…) se copia con su botón. */
      this.vvFields.addEventListener('click', (ev) => {
        /* Vale pulsar el dato entero, salvo su enlace o si se está seleccionando el texto. */
        const fact = closest(ev.target, 'a') || String(window.getSelection()) ? null : closest(ev.target, '.vs-fact');
        const btn = closest(ev.target, 'button[data-copy]') || (fact && fact.querySelector('button[data-copy]'));
        if(btn) copyWithFeedback(btn, btn.getAttribute('data-copy'));
      });
      this.btnVvCopyNotas.addEventListener('click', () => handlers.copyNotes(currentId(), this.btnVvCopyNotas));
      this.btnVvLink.addEventListener('click', () => handlers.copyLink(currentId(), this.btnVvLink));
      this.btnVvToggle.addEventListener('click', () => handlers.toggle(currentId()));
      this.btnVvCopy.addEventListener('click', () => handlers.copy(currentId(), this.btnVvCopy));
      this.btnVvEdit.addEventListener('click', () => {
        const id = currentId();
        this.viewDlg.close();
        if(id) handlers.edit(id);
      });
    }

    /* ---------- Rejilla ---------- */

    query(){ return this.search.value.trim(); }

    clearSearch(){ this.search.value = ''; }

    /* Al bloquear o cambiar de proyecto no queda en la página nada de lo que había. */
    clear(){
      this.clearSearch();
      this.grid.innerHTML = '';
      this.live.textContent = '';
      this.meta.textContent = '';
      this.shown = {open:null, query:''};
    }

    /* De la ficha de un cliente a su cabecera y al revés. */
    morph(name, change){
      morph(() => this.grid.querySelector('.cl-hero') || this.grid.querySelector('[data-key="c-' + CSS.escape(name) + '"]'), change);
    }

    /* open: el cliente abierto, '' para lo que no tiene cliente o null en la portada. Al buscar se
       busca en todo, también desde un cliente. */
    render(vault, open){
      const query = this.query();
      const all = vault.items;
      const titled = Workhub.clientsEnabled !== false;
      const was = this.shown;
      const page = !query && open !== null;
      const turned = !query && !was.query && was.open !== open;
      if(was.open === null && !was.query && (page || query)) this.homeScroll = window.scrollY;
      const before = was.query !== query ? boxes(this.grid) : null;

      this.stateMsg.hidden = true;
      this.grid.hidden = false;
      this.dock.hidden = !all.length;
      this.btnClear.hidden = !this.search.value;
      /* En la página de un cliente y sin nada guardado, la acción principal está dentro. */
      this.btnNew.hidden = page || (!query && !all.length);
      const clients = new Set(all.map((v) => v.cliente).filter(Boolean)).size;
      this.meta.textContent = !all.length ? '' : t(plural(all.length, 'credencial', 'credenciales')) + (titled && clients ? ', ' + t(plural(clients, 'cliente', 'clientes')) : '');

      const found = query ? vault.filter(query) : [];
      const words = VaultModel.words(query);
      const cards = (list, opts) => '<ul class="cl-mosaic">' + list.map((v) => cardHtml(v, vault, opts)).join('') + '</ul>';
      keepFocus(this.grid, FOCUS_KEYS, () => {
        this.grid.innerHTML = query ? (found.length ? cards(found, {words:words, who:titled}) : '<p class="cl-nothing">' + esc(t('Ninguna credencial coincide con «{q}».', {q:query})) + '</p>')
          : page ? pageHtml(open, vault.filter('', open), cards)
          : !all.length && !titled ? emptyHtml(t('Guarda aquí las claves de tus correos, webs, servidores y VPN. Se cifran en tu navegador antes de guardarse.'))
          : !all.length ? emptyHtml(t('Guarda aquí las claves de tus clientes: correos, webs, servidores y VPN. Se cifran en tu navegador antes de guardarse.'))
          : !titled ? cards(vault.filter(''), {drag:true})
          : '<ul class="cl-mosaic">' + groupsOf(vault.filter('')).map(clientTile).join('') + '</ul>';
      });
      this.hint.hidden = !found.length;
      this.live.textContent = query ? t(plural(found.length, 'credencial', 'credenciales')) : '';
      this.shown = {open:open, query:query};

      slide(this.grid, before);
      if(query){
        if(was.query !== query) window.scrollTo(0, 0);
      } else if(page && turned){
        window.scrollTo(0, 0);
        this.grid.querySelector('h2').focus({preventScroll:true});
      } else if(!page && (turned || was.query)){
        window.scrollTo(0, this.homeScroll || 0);
        const tile = turned && this.grid.querySelector('.cl-tile-name[data-client="' + CSS.escape(was.open) + '"]');
        if(tile && document.activeElement !== this.search) tile.focus({preventScroll:true});
      }
    }

    showGridMessage(msg, hideGrid){
      this.stateMsg.hidden = false;
      if(hideGrid) this.grid.hidden = this.dock.hidden = true;
      this.stateMsg.textContent = msg;
    }

    /* Una contraseña (o las notas de una credencial): se borra sola del portapapeles al minuto.
       name: de qué credencial es la contraseña, para decirlo en el aviso. */
    copy(btn, text, name){
      return copySecret(btn, text, name && t('Contraseña de «{name}» copiada. Se borrará del portapapeles en 1 minuto.', {name:name}));
    }

    /* ---------- Ficha de solo lectura ---------- */

    openDetail(entry, vault){
      this.viewDlg.setAttribute('data-id', entry.id);
      this.vvCliente.textContent = entry.cliente || '';
      const engine = VaultModel.kindOf(entry) === 'bd' && DbLink.engineOf(entry);
      this.entry = entry;
      this.vvTipo.textContent = engine ? DbLink.ENGINES[engine.engine].name : VaultModel.typeLabel(entry);
      this.vvMark.innerHTML = typeIcon(entry);
      this.vvTitle.textContent = VaultModel.titleFor(entry);
      this.vvFields.innerHTML = VaultModel.factsOf(entry).map(factHtml).join('');
      this.renderDetailSecret(entry.id, vault);
      this.viewDlg.showModal();
    }

    /* La credencial que se está viendo, o null. */
    detailId(){ return this.viewDlg.open ? this.viewDlg.getAttribute('data-id') : null; }

    renderDetailSecret(id, vault){
      const visible = vault.isVisible(id);
      const data = vault.revealed[id];
      this.vvPassValue.textContent = vault.passwordText(id);
      this.vvPassValue.classList.toggle('is-shown', visible);
      this.btnVvToggle.innerHTML = visible ? EYE_OFF_ICON : EYE_ICON;
      this.btnVvToggle.title = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
      this.btnVvToggle.setAttribute('aria-label', this.btnVvToggle.title);
      /* Se enseña con la contraseña tapada hasta que se pide verla. */
      const link = VaultModel.kindOf(this.entry) === 'bd' ? DbLink.build(this.entry, visible && data ? data.password : '••••••••', !(visible && data)) : '';
      this.vvLinkWrap.hidden = !link;
      this.vvLink.textContent = link;
      const notas = data && data.notas ? data.notas : '';
      this.vvNotasWrap.hidden = !notas;
      this.vvNotas.textContent = notas;
    }

    /* ---------- Formulario ---------- */

    _pickType(tipo){
      this.tipo.value = TYPES[tipo] ? tipo : 'usuario';
      const type = TYPES[this.tipo.value];
      this.f.vMark.innerHTML = iconSpan(type.icon);
      this.f.vTypeBtn.querySelector('span').textContent = type.label;
      this.f.vTypeHint.textContent = type.hint;
      this.f.vTypes.innerHTML = Object.keys(TYPES).map((key) => {
        const on = key === this.tipo.value;
        return '<button type="button" class="ps-pill' + (on ? ' is-selected' : '') + '" role="radio" aria-checked="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-type="' + key + '">' + iconSpan(TYPES[key].icon) + esc(t(TYPES[key].label)) + '</button>';
      }).join('');
      const db = this.tipo.value === 'bd';
      this.f.vLinkField.hidden = !db;
      this.f.vLink.value = '';
      this._linkNote('');
      if(db && !DbLink.ENGINES[this.data.motor]) this.data.motor = 'mysql';
      this.f.vFields.innerHTML = (db ? engineField(this.data.motor) : '') + type.fields.map(([key, label, example, optional]) =>
        '<div class="field"><label for="v-' + key + '">' + esc(t(label)) + (optional ? ' <small>' + esc(t('opcional')) + '</small>' : '') + '</label>' +
        '<input id="v-' + key + '" data-field="' + key + '" maxlength="' + (key === 'web' ? 160 : key === 'puerto' ? 10 : 120) + '"' + (key === 'puerto' ? ' inputmode="numeric"' : key === 'correo' ? ' type="email"' : '') +
        ' autocomplete="off" autocapitalize="none" spellcheck="false" translate="no" placeholder="' + esc(t(example)) + '" value="' + esc(this.data[slot(key)] || '') + '"></div>').join('');
      if(db){
        Workhub.views.Dropdown.enhanceAll(this.f.vFields);
        this._paintEngine();
      }
      this.formError.hidden = true;
    }

    /* El puerto de ejemplo es el habitual del motor. */
    _paintEngine(){
      this.f.vFields.querySelector('#v-puerto').placeholder = DbLink.ENGINES[this.data.motor].port;
    }

    _linkNote(text){
      this.f.vLinkNote.textContent = text;
      this.f.vLinkNote.hidden = !text;
    }

    /* Reparte un enlace de conexión entre los campos y lo borra de donde se pegó: lleva la contraseña
       a la vista. Devuelve false si no lo es. */
    _fillFromLink(text){
      const link = DbLink.parse(text);
      if(!link) return false;
      this.data = {motor:link.engine, options:link.options, ip:link.ip, puerto:link.puerto, dominio:link.dominio, login:link.usuario, web:''};
      this._pickType('bd');
      if(link.password) this.f.vPass.value = link.password;
      /* Las opciones con pinta de secreto, a las notas: van cifradas. */
      if(link.extra && this.f.vNotas.value.indexOf(link.extra) === -1) this.f.vNotas.value = (this.f.vNotas.value + '\n' + link.extra).trim();
      this._linkNote(link.password ? 'Hecho: revisa los datos y guarda.' : 'Hecho. El enlace no llevaba contraseña: escríbela tú.');
      (link.password ? this.f.vLink : this.f.vPass).focus();
      return true;
    }

    /* Al crear se elige el tipo; al editar, solo si se pide. */
    _showTypes(on){
      this.f.vTypes.hidden = this.f.vTypeHint.hidden = !on;
      this.f.vTypeBtn.setAttribute('aria-expanded', String(on));
    }

    _open(title, editing){
      this.formTitle.textContent = title;
      this.formError.hidden = true;
      this.btnDelete.hidden = this.f.vTypeBtn.hidden = !editing;
      this._showTypes(!editing);
      this._showPassword(this.f.vPass, false);
      this.dlg.showModal();
    }

    openNew(clientNames, defaultCliente, tipo){
      this.form.reset();
      this.f.vId.value = '';
      this.data = {};
      this._pickType(tipo || 'usuario');
      this.cliente.reset(clientNames, defaultCliente);
      this._open('Nueva credencial', false);
    }

    openEdit(entry, secret, clientNames){
      const f = this.f;
      f.vId.value = entry.id;
      this.cliente.reset(clientNames, entry.cliente || '');
      f.vLabel.value = entry.label || '';
      this.data = {login:VaultModel.loginOf(entry), web:entry.web || '', ip:entry.ip || '', puerto:entry.puerto || '', dominio:entry.dominio || ''};
      const engine = VaultModel.kindOf(entry) === 'bd' && DbLink.engineOf(entry);
      if(engine) Object.assign(this.data, {web:'', motor:engine.engine, options:engine.options});
      this._pickType(VaultModel.kindOf(entry));
      f.vPass.value = secret.password || '';
      f.vNotas.value = secret.notas || '';
      this._open('Editar credencial', true);
    }

    /* Devuelve {meta, secret} con solo los campos del tipo elegido. */
    formValues(){
      const f = this.f;
      const meta = {
        tipo: this.tipo.value,
        cliente: this.cliente.value(),
        label: f.vLabel.value.trim(),
        correo: '', web: '', ip: '', usuario: '', puerto: '', dominio: ''
      };
      f.vFields.querySelectorAll('[data-field]').forEach((el) => { meta[el.getAttribute('data-field')] = el.value.trim(); });
      if(meta.tipo === 'bd') meta.web = DbLink.packEngine(this.data.motor, this.data.options);
      return {meta:meta, secret:{password:f.vPass.value, notas:f.vNotas.value}};
    }

    /* field (opcional): 'correo' o 'web', para llevar el foco al campo que hay que corregir. */
    showFormError(msg, field){
      showMessage(this.formError, msg);
      this.formError.scrollIntoView({block:'nearest'});
      const el = field && this.f.vFields.querySelector('[data-field="' + field + '"]');
      if(el) el.focus();
    }

    closeForm(){ this.dlg.close(); }
  }

  /* El usuario y el correo comparten sitio: al cambiar de tipo se conserva lo escrito. */
  function slot(key){ return key === 'usuario' || key === 'correo' ? 'login' : key; }

  function engineField(current){
    return '<div class="field"><label for="v-motor">' + esc(t('Motor')) + '</label><select id="v-motor">' + Object.keys(DbLink.ENGINES).map((key) =>
      '<option value="' + key + '"' + (key === current ? ' selected' : '') + '>' + esc(DbLink.ENGINES[key].name) + '</option>').join('') + '</select></div>';
  }

  /* Una dirección como se lee: sin el https:// ni la barra del final. */
  function shortUrl(value){ return String(value || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''); }

  /* Dirección a la que se puede ir, o '' si no lo es: solo http(s). */
  function webUrl(value){
    if(!value || !VaultModel.validWeb(value)) return '';
    return /^https?:\/\//i.test(value) ? value : 'https://' + value;
  }

  /* Un dato en la cabecera de la ficha: se copia al pulsarlo. */
  function factHtml(x){
    const url = x.key === 'web' ? webUrl(x.value) : '';
    const copy = esc(t('Copiar {name}', {name:t(x.label).toLowerCase()}));
    return '<div class="vs-fact"><span class="view-label">' + esc(t(x.label)) + '</span><span class="view-value" translate="no">' + esc(shortUrl(x.value)) + '</span><span class="vs-fact-acts">' +
      (url ? '<a class="icon-only is-sm" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(t('Abrir la web')) + '" title="' + esc(t('Abrir la web')) + '">' + OPEN_ICON + '</a>' : '') +
      '<button type="button" class="icon-only is-sm view-copy" data-copy="' + esc(x.value) + '" aria-label="' + copy + '" title="' + copy + '">' + COPY_ICON + '</button></span></div>';
  }

  const OPEN_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 16L18 6M9.5 6H18v8.5"/></svg>';
  const EYE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  const EYE_OFF_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.2 7.6A16.500 16.500 0 0 0 2.500 12S6 18.5 12 18.5a9.300 9.300 0 0 0 3.900-.9M9.900 9.900a2.800 2.800 0 0 0 4 4"/></svg>'.replace(/(\d)\.(\d)00\b/g, '$1.$2');
  const COPY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 5.5V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h.5"/></svg>';

  const PLUS_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const BACK_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  const NEW_BUTTON = () => '<button type="button" class="btn btn-primary" data-action="new">' + PLUS_ICON + esc(t('Nueva credencial')) + '</button>';
  const typeIcon = (v) => iconSpan(VaultModel.typeOf(v).icon);

  /* [{name, items}] por cliente, en orden alfabético y con las que no tienen cliente al final;
     dentro de cada uno se conserva el orden manual. */
  function groupsOf(entries){
    const by = new Map();
    entries.forEach((v) => {
      const name = v.cliente || '';
      if(!by.has(name)) by.set(name, []);
      by.get(name).push(v);
    });
    return Array.from(by, ([name, items]) => ({name:name, items:items}))
      .sort((a, b) => (!a.name - !b.name) || a.name.localeCompare(b.name, Workhub.i18n.locale, {sensitivity:'base'}));
  }

  const tint = (name) => (name ? '" style="' + colorStyle(clientColors.hueOf(name)) + '"' : ' is-orphans"');

  /* Ficha de un cliente en la portada: qué credenciales tiene, por su nombre y el icono de su tipo. */
  function clientTile(g){
    const rest = g.items.length - MAX_NAMES, icons = g.items.slice(0, MAX_ICONS);
    return '<li class="cl-tile vault-client' + tint(g.name) + ' data-key="c-' + esc(g.name) + '">' +
      '<button type="button" class="cl-tile-name" data-client="' + esc(g.name) + '"' + (g.name ? ' translate="no"' : '') + '>' + esc(g.name || t('Sin cliente')) + '</button>' +
      '<p class="vault-names"><span translate="no">' + esc(g.items.slice(0, MAX_NAMES).map((v) => VaultModel.titleFor(v)).join(', ')) + '</span>' +
        (rest > 0 ? ' ' + esc(t('y {n} más', {n:rest})) : '') + '</p>' +
      '<div class="vault-types" aria-hidden="true">' + icons.map((v) => '<i>' + typeIcon(v) + '</i>').join('') +
        (g.items.length > icons.length ? '<i>+' + (g.items.length - icons.length) + '</i>' : '') + '</div></li>';
  }

  /* Página de un cliente: su cabecera y sus credenciales. */
  function pageHtml(name, items, cards){
    return '<button type="button" class="cl-back" data-action="back">' + BACK_ICON + esc(t('Contraseñas')) + '</button>' +
      '<header class="cl-hero' + tint(name) + '><div class="cl-hero-top"><h2 tabindex="-1"' + (name ? ' translate="no"' : '') + '>' + esc(name || t('Sin cliente')) + '</h2>' +
      '<div class="cl-hero-actions">' + NEW_BUTTON() + '</div></div></header>' +
      (items.length ? cards(items, {drag:true}) : '<p class="cl-nothing">' + esc(t('Todavía no hay contraseñas de este cliente.')) + '</p>');
  }

  /* Sin nada guardado: un panel que lo explica y otro por cada tipo, que abre el formulario ya en él. */
  const STARTERS = [
    ['usuario', 'Paneles, tiendas y redes'],
    ['correo', 'Buzones y su acceso'],
    ['servidor', 'SSH, FTP o su panel'],
    ['rdp', 'Equipos con Windows'],
    ['vpn', 'La red de una empresa']
  ];
  function emptyHtml(text){
    return '<div class="vault-start"><div class="cl-empty">' + Workhub.views.sumi.svg({mood:'dormido', size:84, cls:'is-sleep'}) +
      '<h2>' + esc(t('Aún no hay contraseñas')) + '</h2><p>' + esc(text) + '</p>' + NEW_BUTTON() + '</div>' +
      STARTERS.map(([tipo, hint]) => '<button type="button" class="vault-starter" data-action="new-type" data-type="' + tipo + '">' +
        '<i aria-hidden="true">' + iconSpan(TYPES[tipo].icon) + '</i><b>' + esc(t(TYPES[tipo].label)) + '</b><span>' + esc(t(hint)) + '</span></button>').join('') + '</div>';
  }

  /* Una credencial: su tipo (o su cliente, al buscar), su nombre, su usuario y su dirección, que se
     copian al pulsarlos, y la contraseña. El resto está en la ficha.
     opts: {words (lo buscado), who (decir de qué cliente es), drag (se puede ordenar)}. */
  function cardHtml(v, vault, opts){
    const title = VaultModel.titleFor(v);
    const login = VaultModel.loginOf(v), host = VaultModel.addressOf(v);
    const user = VaultModel.kindOf(v) === 'rdp' && v.dominio ? v.dominio + '\\' + login : login;
    /* Sin etiqueta, el título ya es el correo, el usuario o la IP: no se repite debajo. */
    const line = (value, text, label) => (value && value !== title
      ? '<button type="button" class="cl-contact" data-user="' + esc(value) + '" translate="no" title="' + esc(t(label)) + '">' + highlight(text, opts.words) + '</button>' : '');
    const visible = vault.isVisible(v.id);
    const data = vault.revealed[v.id];
    const id = ' data-id="' + esc(v.id) + '"';
    const name = ': ' + esc(title);
    const color = Workhub.clientsEnabled === false ? '" style="' + colorStyle(hueFor(title)) + '"' : tint(v.cliente);
    return '<li class="cl-tile vault-card' + color + ' data-key="v-' + esc(v.id) + '"' + id + (opts.drag ? ' draggable="true"' : '') + '>' +
      '<div class="vault-type">' + typeIcon(v) + (opts.who && v.cliente ? '<span translate="no">' + highlight(v.cliente, opts.words) + '</span>' : '<span>' + esc(t(opts.who ? 'Sin cliente' : VaultModel.typeLabel(v))) + '</span>') + '</div>' +
      '<button type="button" class="cl-tile-name" data-action="open"' + id + ' translate="no">' + highlight(title, opts.words) + '</button>' +
      '<div class="cl-tile-info">' + line(user, user, 'Copiar usuario') + line(host, shortUrl(host), 'Copiar dirección') +
        '<span class="pass-value' + (visible ? ' is-shown" translate="no"' : '" aria-hidden="true"') + '>' + esc(vault.passwordText(v.id)) + '</span>' +
        (visible && data && data.notas ? '<div class="vault-notes" translate="no">' + esc(data.notas) + '</div>' : '') + '</div>' +
      '<div class="vault-actions">' +
        '<button type="button" class="vault-copy" data-action="copy"' + id + ' aria-label="' + esc(t('Copiar contraseña')) + name + '">' + esc(t('Copiar')) + '</button>' +
        '<button type="button" class="vault-eye" data-action="toggle"' + id + ' aria-label="' + esc(t(visible ? 'Ocultar contraseña' : 'Mostrar contraseña')) + name + '" title="' + esc(t(visible ? 'Ocultar' : 'Mostrar')) + '">' + (visible ? EYE_OFF_ICON : EYE_ICON) + '</button>' +
      '</div></li>';
  }

  /* Lo que comparten los archivos que completan esta vista. */
  Workhub.views.shared = Workhub.views.shared || {};
  Workhub.views.shared.vault = {LOCK_TEXT};

  Workhub.views.VaultView = VaultView;
})();
