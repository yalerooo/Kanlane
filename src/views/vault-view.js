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

  /* Campos del formulario que se muestran según el tipo de credencial. */
  const TYPE_SECTIONS = {
    correo: 'camposCorreo',
    usuario: 'camposUsuario',
    servidor: 'camposServidor',
    rdp: 'camposRdp',
    vpn: 'camposVpn'
  };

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
      this.f = {};
      ['vId', 'vLabel', 'vCorreo', 'vWeb', 'vUserUsuario', 'vUserWeb', 'vIp', 'vUsuario',
        'vRdpHost', 'vRdpPuerto', 'vRdpUsuario', 'vRdpDominio', 'vVpnUsuario', 'vPass', 'vNotas']
        .forEach((id) => { this.f[id] = $(id); });

      /* Ficha */
      this.viewDlg = $('dlgVaultView');
      this.vvCliente = $('vvCliente');
      this.vvTipo = $('vvTipo');
      this.vvTitle = $('vvTitle');
      this.vvFields = $('vvFields');
      this.vvPassValue = $('vvPassValue');
      this.btnVvToggle = $('btnVvToggle');
      this.btnVvCopy = $('btnVvCopy');
      this.btnVvCopyNotas = $('btnVvCopyNotas');
      this.vvNotasWrap = $('vvNotasWrap');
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
      this.tipo.addEventListener('change', () => this._toggleTypeFields());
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
        const btn = closest(ev.target, 'button[data-copy]');
        if(btn) copyWithFeedback(btn, btn.getAttribute('data-copy'));
      });
      this.btnVvCopyNotas.addEventListener('click', () => handlers.copyNotes(currentId(), this.btnVvCopyNotas));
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
      this.vvTipo.textContent = VaultModel.typeLabel(entry.tipo);
      this.vvTitle.textContent = VaultModel.titleFor(entry);
      this.vvFields.innerHTML = fieldRowsHtml(entry);
      this.renderDetailSecret(entry.id, vault);
      this.viewDlg.showModal();
    }

    renderDetailSecret(id, vault){
      const visible = vault.isVisible(id);
      const data = vault.revealed[id];
      this.vvPassValue.textContent = vault.passwordText(id);
      this.btnVvToggle.textContent = visible ? 'Ocultar' : 'Mostrar';
      const notas = visible && data && data.notas ? data.notas : '';
      this.vvNotasWrap.hidden = !notas;
      this.vvNotas.textContent = notas;
    }

    /* ---------- Formulario ---------- */

    _toggleTypeFields(){
      const tipo = this.tipo.value;
      Object.keys(TYPE_SECTIONS).forEach((k) => { $(TYPE_SECTIONS[k]).hidden = k !== tipo; });
    }

    openNew(clientNames, defaultCliente, tipo){
      this.form.reset();
      this.f.vId.value = '';
      this.formTitle.textContent = 'Nueva credencial';
      this.formError.hidden = true;
      this.tipo.value = tipo || 'correo';
      this._toggleTypeFields();
      this.cliente.reset(clientNames, defaultCliente);
      this.btnDelete.hidden = true;
      this.dlg.showModal();
    }

    openEdit(entry, secret, clientNames){
      const f = this.f;
      f.vId.value = entry.id;
      this.formTitle.textContent = 'Editar credencial';
      this.formError.hidden = true;
      this.cliente.reset(clientNames, entry.cliente || '');
      f.vLabel.value = entry.label || '';
      this.tipo.value = entry.tipo || 'correo';
      this._toggleTypeFields();
      f.vCorreo.value = entry.correo || '';
      f.vWeb.value = entry.web || '';
      f.vUserUsuario.value = entry.usuario || '';
      f.vUserWeb.value = entry.web || '';
      f.vIp.value = entry.ip || '';
      f.vUsuario.value = entry.usuario || '';
      f.vRdpHost.value = entry.ip || '';
      f.vRdpPuerto.value = entry.puerto || '';
      f.vRdpUsuario.value = entry.usuario || '';
      f.vRdpDominio.value = entry.dominio || '';
      f.vVpnUsuario.value = entry.usuario || '';
      f.vPass.value = secret.password || '';
      f.vNotas.value = secret.notas || '';
      this.btnDelete.hidden = false;
      this.dlg.showModal();
    }

    /* Devuelve {cliente, meta, secret} con solo los campos del tipo elegido. */
    formValues(){
      const f = this.f;
      const tipo = this.tipo.value;
      const val = (el) => el.value.trim();
      const meta = {
        tipo: tipo,
        cliente: this.cliente.value(),
        label: val(f.vLabel),
        correo: '', web: '', ip: '', usuario: '', puerto: '', dominio: ''
      };
      if(tipo === 'correo'){
        meta.correo = val(f.vCorreo);
        meta.web = val(f.vWeb);
      } else if(tipo === 'usuario'){
        meta.usuario = val(f.vUserUsuario);
        meta.web = val(f.vUserWeb);
      } else if(tipo === 'servidor'){
        meta.ip = val(f.vIp);
        meta.usuario = val(f.vUsuario);
      } else if(tipo === 'rdp'){
        meta.ip = val(f.vRdpHost);
        meta.puerto = val(f.vRdpPuerto);
        meta.usuario = val(f.vRdpUsuario);
        meta.dominio = val(f.vRdpDominio);
      } else if(tipo === 'vpn'){
        meta.usuario = val(f.vVpnUsuario);
      }
      return {meta:meta, secret:{password:f.vPass.value, notas:f.vNotas.value}};
    }

    /* field (opcional): 'correo' o 'web', para llevar el foco al campo que hay que corregir. */
    showFormError(msg, field){
      showMessage(this.formError, msg);
      const el = field === 'web' ? (this.tipo.value === 'usuario' ? this.f.vUserWeb : this.f.vWeb) : field === 'correo' ? this.f.vCorreo : null;
      if(el) el.focus();
    }

    closeForm(){ this.dlg.close(); }
  }

  function viewRow(label, value){
    if(!value) return '';
    return '<div class="view-row"><span class="view-label">' + esc(label) + '</span><span class="view-value" translate="no">' + esc(value) + '</span>' +
      '<button type="button" class="icon-only is-sm view-copy" data-copy="' + esc(value) + '" aria-label="' + esc(Workhub.t('Copiar {name}', {name:Workhub.t(label).toLowerCase()})) + '" title="Copiar">' + COPY_ICON + '</button></div>';
  }

  function fieldRowsHtml(v){
    switch(v.tipo || 'correo'){
      case 'correo': return viewRow('Correo', v.correo) + viewRow('Web', v.web);
      case 'usuario': return viewRow('Usuario', v.usuario) + viewRow('Web', v.web);
      case 'servidor': return viewRow('IP / host', v.ip) + viewRow('Usuario', v.usuario);
      case 'rdp': return viewRow('IP / host', v.ip) + viewRow('Puerto', v.puerto) + viewRow('Usuario', v.usuario) + viewRow('Dominio', v.dominio);
      case 'vpn': return viewRow('Usuario', v.usuario);
      default: return '';
    }
  }

  const TYPE_ICON = {correo:'mail', usuario:'user', servidor:'server', rdp:'monitor', vpn:'link'};
  const EYE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  const EYE_OFF_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.2 7.6A16.500 16.500 0 0 0 2.500 12S6 18.5 12 18.5a9.300 9.300 0 0 0 3.900-.9M9.900 9.900a2.800 2.800 0 0 0 4 4"/></svg>'.replace(/(\d)\.(\d)00\b/g, '$1.$2');
  const COPY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 5.5V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h.5"/></svg>';

  const PLUS_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const BACK_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  const NEW_BUTTON = () => '<button type="button" class="btn btn-primary" data-action="new">' + PLUS_ICON + esc(t('Nueva credencial')) + '</button>';
  const typeIcon = (v) => iconSpan(TYPE_ICON[v.tipo || 'correo'] || 'link');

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
    ['correo', 'Correo', 'Cuentas y su acceso web'],
    ['usuario', 'Usuario y web', 'Paneles, tiendas y aplicaciones'],
    ['servidor', 'Servidor', 'Dirección y usuario'],
    ['rdp', 'Escritorio remoto', 'Equipos con Windows'],
    ['vpn', 'VPN', 'Acceso a la red']
  ];
  function emptyHtml(text){
    return '<div class="vault-start"><div class="cl-empty">' + Workhub.views.sumi.svg({mood:'dormido', size:84, cls:'is-sleep'}) +
      '<h2>' + esc(t('Aún no hay contraseñas')) + '</h2><p>' + esc(text) + '</p>' + NEW_BUTTON() + '</div>' +
      STARTERS.map(([tipo, name, hint]) => '<button type="button" class="vault-starter" data-action="new-type" data-type="' + tipo + '">' +
        '<i aria-hidden="true">' + iconSpan(TYPE_ICON[tipo]) + '</i><b>' + esc(t(name)) + '</b><span>' + esc(t(hint)) + '</span></button>').join('') + '</div>';
  }

  /* Una credencial: su tipo (o su cliente, al buscar), su nombre, su usuario y su dirección, que se
     copian al pulsarlos, y la contraseña. El resto está en la ficha.
     opts: {words (lo buscado), who (decir de qué cliente es), drag (se puede ordenar)}. */
  function cardHtml(v, vault, opts){
    const tipo = v.tipo || 'correo';
    const title = VaultModel.titleFor(v);
    const user = tipo === 'correo' ? v.correo : tipo === 'rdp' && v.dominio ? v.dominio + '\\' + (v.usuario || '') : v.usuario;
    const host = tipo === 'correo' || tipo === 'usuario' ? v.web : v.ip && v.puerto ? v.ip + ':' + v.puerto : v.ip;
    /* Sin etiqueta, el título ya es el correo, el usuario o la IP: no se repite debajo. */
    const line = (value, text, label) => (value && value !== title
      ? '<button type="button" class="cl-contact" data-user="' + esc(value) + '" translate="no" title="' + esc(t(label)) + '">' + highlight(text, opts.words) + '</button>' : '');
    const visible = vault.isVisible(v.id);
    const data = vault.revealed[v.id];
    const id = ' data-id="' + esc(v.id) + '"';
    const name = ': ' + esc(title);
    const color = Workhub.clientsEnabled === false ? '" style="' + colorStyle(hueFor(title)) + '"' : tint(v.cliente);
    return '<li class="cl-tile vault-card' + color + ' data-key="v-' + esc(v.id) + '"' + id + (opts.drag ? ' draggable="true"' : '') + '>' +
      '<div class="vault-type">' + typeIcon(v) + (opts.who && v.cliente ? '<span translate="no">' + highlight(v.cliente, opts.words) + '</span>' : '<span>' + esc(t(opts.who ? 'Sin cliente' : VaultModel.typeLabel(tipo))) + '</span>') + '</div>' +
      '<button type="button" class="cl-tile-name" data-action="open"' + id + ' translate="no">' + highlight(title, opts.words) + '</button>' +
      '<div class="cl-tile-info">' + line(user, user, 'Copiar usuario') + line(host, String(host || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''), 'Copiar dirección') +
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
