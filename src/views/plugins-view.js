/* Plugins: instalados, catálogo oficial, añadir por enlace, el plugin abierto
   (su marco ocupa el área de contenido) y la ficha de cada plugin (instalar,
   aprobar permisos nuevos o ver detalles). */
(function(){
  const {esc, closest, hueFor} = Workhub.utils.html;
  const pluginHost = Workhub.services.pluginHost;
  const icons = Workhub.views.pluginIcons;
  const scenes = Workhub.views.pluginScenes;
  const $ = (id) => document.getElementById(id);
  const MORE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
  const VERIFIED = '<svg class="plugin-verified" viewBox="0 0 24 24" width="15" height="15" aria-label="Oficial" role="img"><path fill="currentColor" d="M12 1.5l2.4 1.8 3-.1 1 2.8 2.5 1.7-.9 2.9.9 2.9-2.5 1.7-1 2.8-3-.1L12 20.5l-2.4-1.8-3 .1-1-2.8L3.1 14.3l.9-2.9-.9-2.9L5.6 6.8l1-2.8 3 .1Z"/><path d="M8.5 11.8l2.3 2.3 4.7-4.7" fill="none" stroke="var(--accent-ink, #fff)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function hostOf(url){
    try{
      const u = new URL(url, Workhub.utils.urls.rootUrl());
      return u.protocol === 'file:' || u.origin === location.origin ? '' : u.host;
    }catch(e){ return ''; }
  }

  function hueOf(m){
    return typeof m.color === 'number' ? m.color : hueFor(m.id || m.name || '');
  }

  /* Icono del plugin sobre su color. */
  function tileHtml(m, cls, size){
    return '<span class="plugin-tile' + (cls ? ' ' + cls : '') + '" style="--h:' + hueOf(m) + '" aria-hidden="true">' + icons.ofPlugin(m, size) + '</span>';
  }

  function sourceText(url, official){
    if(official) return 'Oficial de Kanlane';
    return hostOf(url) || 'De terceros';
  }

  function dateText(ms){
    if(!ms) return '';
    return new Date(ms).toLocaleDateString(Workhub.i18n.locale, {day:'numeric', month:'long', year:'numeric'});
  }

  class PluginsView {
    constructor(){
      this.home = $('pluginsHome');
      this.installed = $('pluginsInstalled');
      this.official = $('pluginsOfficial');
      /* «Añadir con un enlace»: la pieza se convierte en el campo, y vuelve. */
      this.linkTile = $('pluginLinkTile');
      this.byLink = $('btnPluginByLink');
      this.byLink.addEventListener('click', () => this.showLink(true));
      $('btnPluginLinkCancel').addEventListener('click', () => this.showLink(false));
      this.linkTile.addEventListener('keydown', (ev) => {
        if(ev.key === 'Escape' && this.home.classList.contains('with-link')) this.showLink(false);
      });
      this.form = $('formPluginUrl');
      this.readonlyNotice = $('pluginsReadonlyNotice');
      this.urlInput = $('pluginUrl');
      this.formBtn = this.form.querySelector('button[type=submit]');
      this.formMsg = $('pluginUrlMsg');
      this.stage = $('pluginStage');
      this.stageTile = $('pluginStageTile');
      this.stageName = $('pluginStageName');
      this.stageMeta = $('pluginStageMeta');
      this.notice = $('pluginNotice');
      this.frameWrap = $('pluginFrameWrap');
      this.probeArea = $('pluginProbeArea');

      this.dlg = $('dlgPlugin');
      this.dlgBody = $('pluginDlgBody');
      this.dlgHead = $('pluginDlgHead');
      this.dlgTitle = $('pluginDlgTitle');
      this.dlgConfirm = $('btnPluginConfirm');
      this.dlgRemove = $('btnPluginRemove');
      this.dlgCancel = $('btnPluginCancel');
      this.dlgCancel.addEventListener('click', () => this.closeDialog());
      this.pendingRemove = false;

      window.addEventListener('resize', () => this.fitStage());

      /* Abierto como archivo (file://): los marcos aislados no pueden cargar
         nada del disco, así que los plugins no pueden funcionar. */
      if(location.protocol === 'file:'){
        $('pluginsFileNotice').hidden = false;
        this.urlInput.disabled = true;
        this.formBtn.disabled = true;
        this.fileMode = true;
      }
    }

    /* ---------- Eventos ---------- */

    bindAddUrl(handler){
      this.form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const url = this.urlInput.value.trim();
        if(url) handler(url);
      });
    }

    showLink(on){
      this.home.classList.toggle('with-link', on);
      this.byLink.setAttribute('aria-expanded', String(on));
      if(on) this.urlInput.focus();
      else {
        this.clearUrl();
        this.formMsg.hidden = true;
        this.byLink.focus();
      }
    }

    /* handlers: {open(id), details(id), install(officialIndex), officialDetails(officialIndex)}.
       Toda la pieza hace lo de su nombre; «…» e «Instalar», lo suyo. */
    bindCards(handlers){
      const onClick = (ev) => {
        const btn = closest(ev.target, '[data-plugin-action]');
        if(!btn) return;
        const tile = closest(btn, '.pg-tile');
        const id = tile.getAttribute('data-id');
        const index = +tile.getAttribute('data-index');
        switch(btn.getAttribute('data-plugin-action')){
          case 'open': handlers.open(id); break;
          case 'details': handlers.details(id); break;
          case 'install': handlers.install(index); break;
          case 'official-details': handlers.officialDetails(index); break;
        }
      };
      this.installed.addEventListener('click', onClick);
      this.official.addEventListener('click', onClick);
    }

    /* handlers: {back(), details(), review()} */
    bindStage(handlers){
      $('btnPluginBack').addEventListener('click', handlers.back);
      $('btnPluginManage').addEventListener('click', handlers.details);
      this.notice.addEventListener('click', (ev) => {
        if(closest(ev.target, '[data-review]')) handlers.review();
      });
    }

    /* handlers: {confirm(), remove()} (según el modo de la ficha) */
    bindDialog(handlers){
      this.dlgConfirm.addEventListener('click', () => handlers.confirm());
      this.dlgRemove.addEventListener('click', () => {
        if(!this.pendingRemove){
          this.pendingRemove = true;
          this.dlgRemove.textContent = 'Sí, quitar y borrar sus datos';
          return;
        }
        handlers.remove();
      });
    }

    /* ---------- Lista ---------- */

    setAdding(busy, msg, isError){
      this.formBtn.disabled = busy || this.fileMode;
      this.urlInput.disabled = busy || this.fileMode;
      Workhub.views.sumi.busyLabel(this.formBtn, busy, busy ? 'Comprobando…' : 'Añadir');
      this.formMsg.hidden = !msg;
      this.formMsg.textContent = msg || '';
      this.formMsg.classList.toggle('is-error', !!isError);
    }

    clearUrl(){ this.urlInput.value = ''; }

    /* opts: {official, tagline, action (lo que hace la pieza), data, button} */
    _tile(m, opts){
      const name = esc(m.name || '');
      return '<article class="pg-tile cl-tile' + (opts.action ? '' : ' is-off') + '" style="--h:' + hueOf(m) + '" ' + opts.data + '>' +
        scenes.html(m, opts.official) +
        '<div class="pg-info"><h3>' + (opts.action ? '<button type="button" class="pg-name" data-plugin-action="' + opts.action + '" translate="no">' + name + '</button>' : '<span class="pg-name" translate="no">' + name + '</span>') + '</h3>' +
          (opts.tagline || m.description ? '<p class="pg-tag">' + esc(opts.tagline || m.description) + '</p>' : '') +
          /* De quién es, solo si no es de Kanlane. */
          (opts.official ? '' : '<span class="pg-by">' + esc(Workhub.t('De {name}', {name:m.author || Workhub.t('autor desconocido')})) + '</span>') +
          (opts.install || '') + '</div>' + (opts.more || '') + '</article>';
    }

    /* installed: [{id, url, manifest, tagline, official}], official: [{url, manifest, tagline, installed}] */
    render(installed, official, canManage){
      const editable = canManage !== false;
      this.linkTile.hidden = !editable;
      this.readonlyNotice.hidden = editable;
      $('pluginsInstalledHead').hidden = !installed.length;
      this.home.classList.toggle('is-empty', !installed.length);
      this._fill(this.installed, installed.map((p) => {
        const label = esc(Workhub.t('Detalles de {name}', {name:(p.manifest || {}).name || ''}));
        return this._tile(p.manifest || {}, {
          official: p.official,
          tagline: p.tagline,
          action: this.fileMode ? 'details' : 'open',
          data: 'data-id="' + esc(p.id) + '"',
          more: '<button type="button" class="pg-details" data-plugin-action="details" aria-label="' + label + '" title="' + esc(Workhub.t('Detalles')) + '">' + MORE + '</button>'
        });
      }).join(''));

      /* Los oficiales ya instalados salen arriba: aquí, solo los que faltan (con su número de siempre). */
      $('pluginsOfficialHead').hidden = this.official.hidden = official.every((o) => o.installed);
      this._fill(this.official, official.map((o, i) => (o.installed ? '' : this._tile(o.manifest, {
        official: true,
        tagline: o.tagline,
        action: editable ? 'official-details' : '',
        data: 'data-index="' + i + '"',
        install: this.fileMode || !editable ? ''
          : '<button type="button" class="btn btn-primary btn-sm" data-plugin-action="install">Instalar</button>'
      }))).join(''));
    }

    /* Solo se vuelve a pintar si algo ha cambiado: si no, los dibujos empezarían otra vez. */
    _fill(box, html){
      if(box._html === html) return;
      box._html = html;
      box.innerHTML = html;
      scenes.watch(box);
    }

    /* ---------- Plugin abierto ---------- */

    showHome(){
      this.stage.hidden = true;
      this.home.hidden = false;
      this.syncOpenClass();
    }

    /* body.plugin-open: hay un plugin abierto y se está viendo (oculta la cabecera de la sección). */
    syncOpenClass(){
      document.body.classList.toggle('plugin-open', !this.stage.hidden && !document.getElementById('viewPlugins').hidden);
    }

    showStage(plugin){
      const m = plugin.manifest || {};
      this.home.hidden = true;
      this.stage.hidden = false;
      this.syncOpenClass();
      this.stageTile.outerHTML = tileHtml(m, '', 20).replace('<span class="plugin-tile', '<span id="pluginStageTile" class="plugin-tile');
      this.stageTile = $('pluginStageTile');
      this.stageName.innerHTML = esc(m.name) + (plugin.official ? VERIFIED : '');
      this.stageMeta.textContent = (m.author && !plugin.official ? m.author + ' · ' : '') + sourceText(plugin.url, plugin.official);
      this.setNotice(null);
      this.fitStage();
    }

    setNotice(html){
      this.notice.hidden = !html;
      this.notice.innerHTML = html || '';
      this.fitStage();
    }

    /* El marco ocupa hasta el final de la ventana, como el tablero. */
    fitStage(){
      if(this.stage.hidden || !this.stage.offsetParent) return;
      const top = this.frameWrap.getBoundingClientRect().top + window.scrollY;
      const main = this.stage.closest('.main');
      const bottom = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      this.frameWrap.style.setProperty('--stage-top', Math.round(top + bottom) + 'px');
    }

    /* ---------- Ficha del plugin ---------- */

    /* mode: 'install' (instalar), 'review' (aprobar permisos nuevos) o
       'details' (instalado). info: {manifest, url, official, granted?,
       extra?, installedAt?} */
    openDialog(mode, info){
      const m = info.manifest;
      const perms = mode === 'details' ? (info.granted || []) : (mode === 'review' ? info.extra : m.permissions);
      const host = hostOf(info.url);
      const homepage = Workhub.utils.urls.safeUrl(m.homepage || '');
      this.dlg.style.setProperty('--h', hueOf(m));
      this.dlgTitle.textContent = mode === 'install' ? 'Instalar plugin' : mode === 'review' ? 'Permisos nuevos' : 'Detalles del plugin';

      const facts = [['Versión', esc(m.version || '1.0.0')]];
      if(mode === 'details' && info.installedAt) facts.push(['Instalado', esc(dateText(info.installedAt))]);
      if(!info.official) facts.push(['Origen', esc(info.url)]);
      facts.push(['Identificador', esc(m.id)]);

      /* De quién es: en los de terceros, también de qué sitio viene. */
      const by = info.official ? esc(Workhub.t('Oficial de Kanlane'))
        : esc(m.author || Workhub.t('Autor desconocido')) + ' · ' + (homepage ? '<a href="' + esc(homepage) + '" target="_blank" rel="noopener noreferrer">' + esc(host || homepage) + '</a>' : esc(host || info.url));
      this.dlgHead.innerHTML =
        '<div class="vs-name"><span class="vs-mark" aria-hidden="true">' + icons.ofPlugin(m, 24) + '</span><div><h3 id="pluginDlgName"><span translate="no">' + esc(m.name) + '</span>' + (info.official ? VERIFIED : '') + '</h3><p>' + by + '</p></div></div>' +
        (m.description ? '<p class="pg-lead">' + esc(m.description) + '</p>' : '') +
        '<div class="pg-sheet-scene">' + (mode === 'install' ? scenes.html(m, info.official, 'b') : '') + '</div>';

      const permTitle = mode === 'install' ? 'Qué podrá hacer' : mode === 'review' ? 'Esta versión pide además' : 'Qué puede hacer';
      this.dlgBody.innerHTML =
        '<section class="ft-panel"><h4>' + permTitle + '</h4>' +
          (perms.length
            ? '<ul class="pg-perms">' + perms.map((p) => '<li><i>' + icons.svg((pluginHost.PERMISSION_INFO[p] || {icon:'puzzle'}).icon, 16) + '</i><span>' + esc(pluginHost.PERMISSIONS[p] || p) + '</span></li>').join('') + '</ul>'
            : '<p class="pg-none">Ningún permiso: no puede leer ni cambiar tus datos.</p>') +
          '<p class="pg-safe">Se ejecuta aislado: nunca puede ver tus contraseñas guardadas ni tu sesión.</p>' +
          '<details class="pg-facts"><summary>Más información</summary><dl>' + facts.map((f) => '<div><dt>' + f[0] + '</dt><dd translate="no">' + f[1] + '</dd></div>').join('') + '</dl></details>' +
        '</section>' +
        (info.official || mode === 'details' ? '' : '<section class="ft-panel pg-warn"><p>Instala solo plugins de personas en las que confíes.</p></section>') +
        /* A quien lo está programando, que puede tener su dibujo. */
        (mode === 'install' && !info.official && !m.scene && /^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? '<section class="ft-panel pg-warn"><p>Este plugin no trae dibujo propio y lleva uno hecho con su icono. Puedes diseñarlo con el campo «scene» del manifiesto.</p></section>' : '') +
        /* Proyecto con cifrado total: el plugin trabaja con los datos ya descifrados. */
        (info.encrypted ? '<section class="ft-panel pg-warn" id="pluginEncNote"><p>Este proyecto tiene cifrado total. El plugin recibirá sin cifrar los datos a los que le des permiso, y lo que guarde en el almacenamiento de tu cuenta no se cifra.</p></section>' : '');

      this.mode = mode;
      this.dlgConfirm.hidden = this.fileMode && mode === 'details';
      this.dlgConfirm.textContent = mode === 'install' ? 'Instalar' : mode === 'review' ? 'Permitir' : 'Abrir';
      this.dlgConfirm.disabled = false;
      this.dlgRemove.hidden = mode !== 'details' || !Workhub.views.team.canEdit();
      this.dlgRemove.disabled = false;
      this.pendingRemove = false;
      this.dlgRemove.textContent = 'Quitar plugin';
      this.dlgCancel.textContent = mode === 'details' ? 'Cerrar' : 'Cancelar';
      this.dlg.showModal();
      this.dlg.querySelector('.vs-scroll').scrollTop = 0;
      scenes.watch(this.dlgHead);
    }

    setDialogBusy(busy){
      this.dlgConfirm.disabled = busy;
      this.dlgRemove.disabled = busy;
    }

    closeDialog(){
      if(this.dlg.open) this.dlg.close();
    }
  }

  PluginsView.tileHtml = tileHtml;
  Workhub.views.PluginsView = PluginsView;
})();
