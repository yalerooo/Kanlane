/* Ajustes: muestras de color de acento, selector de tema y almacenamiento.
   También aplica acento y tema al documento (variables CSS y data-theme). */
(function(){
  const {esc, closest} = Workhub.utils.html;
  const $ = (id) => document.getElementById(id);

  class SettingsView {
    constructor(){
      this.swatches = $('accentSwatches');
      this.themeSegment = $('themeSegment');
      this.storageCard = $('storageCard');
      this.storageTitle = $('storageTitle');
      this.storageDesc = $('storageDesc');
      this.langSegment = $('langSegment');
      this.navSegment = $('navSegment');
      this.nav = $('settingsNav');
      this.bindIndex();
    }

    /* Índice de la izquierda: cada apartado es una página; se ve uno cada vez (antes iban todos
       seguidos en una sola página muy larga). Se empieza por el primero. */
    bindIndex(){
      if(!this.nav) return;
      this.sections = Array.from(this.nav.querySelectorAll('button[data-sec]'));
      this.nav.addEventListener('click', (ev) => {
        const b = closest(ev.target, 'button[data-sec]');
        if(b) this.showSection(b.getAttribute('data-sec'));
      });
      if(this.sections.length) this.showSection(this.sections[0].getAttribute('data-sec'));
    }

    /* id: 'setLook' | 'setRemind' | 'setIntegr' | 'setAccount' | 'setPrivacy'. */
    showSection(id){
      if(!this.sections || !$(id)) return;
      this.sections.forEach((b) => {
        const on = b.getAttribute('data-sec') === id;
        const group = $(b.getAttribute('data-sec'));
        if(on) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
        if(group) group.hidden = !on;
        /* En pantallas estrechas el índice es una fila que se desplaza: el elegido, a la vista. */
        if(on && b.scrollIntoView) b.scrollIntoView({block:'nearest', inline:'nearest'});
      });
    }

    bindNav(handler){
      this.navSegment.addEventListener('click', (ev) => {
        const b = closest(ev.target, 'button[data-nav-choice]');
        if(b) handler(b.getAttribute('data-nav-choice'));
      });
    }

    bindLang(handler){
      this.langSegment.addEventListener('click', (ev) => {
        const b = closest(ev.target, 'button[data-lang-choice]');
        if(b) handler(b.getAttribute('data-lang-choice'));
      });
    }

    bindAccent(handler){
      this.swatches.addEventListener('click', (ev) => {
        const b = closest(ev.target, '.swatch');
        if(b) handler(b.getAttribute('data-accent'));
      });
      Workhub.views.colorAny.bind(this.swatches, (color, done) => { if(done) handler(color); });
    }

    bindTheme(handler){
      this.themeSegment.addEventListener('click', (ev) => {
        const b = closest(ev.target, 'button[data-theme-choice]');
        if(b) Workhub.utils.ui.themeSwitch(b, () => handler(b.getAttribute('data-theme-choice')));
      });
    }

    applyAccent(a){
      const s = document.documentElement.style;
      s.setProperty('--acc-solid-l', a.solid);
      s.setProperty('--acc-ink-l', a.ink);
      s.setProperty('--acc-text-l', a.textL);
      s.setProperty('--acc-soft-l', a.softL);
      s.setProperty('--acc-solid-d', a.solidD || a.solid);
      s.setProperty('--acc-ink-d', a.inkD || a.ink);
      s.setProperty('--acc-text-d', a.textD);
      s.setProperty('--acc-soft-d', a.softD);
      /* Velo de color de las dos esquinas del fondo. */
      s.setProperty('--hue-a', a.hueA || a.solid);
      s.setProperty('--hue-b', a.hueB || a.hueA || a.solid);
    }

    /* 'side' (lateral, por defecto) | 'top' (barra arriba). Lo lee layout.css. */
    applyNav(nav){
      const root = document.documentElement;
      if(nav === 'top') root.setAttribute('data-nav', 'top');
      else root.removeAttribute('data-nav');
    }

    /* 'system' solo quita el atributo si lo ha pedido el usuario: al arrancar se
       respeta el que ya tuviera la página (p. ej. el que fija el visor de Claude). */
    applyTheme(choice, fromUser){
      const root = document.documentElement;
      if(choice === 'light' || choice === 'dark') root.setAttribute('data-theme', choice);
      else if(fromUser) root.removeAttribute('data-theme');
    }

    /* mode: 'local' | 'firebase' | 'claude' */
    render(accents, currentAccent, currentTheme, mode, currentNav){
      this.storageModeNow = mode;
      if(!this.watchingConnection){
        this.watchingConnection = true;
        const again = () => this.renderStorage(this.storageModeNow);
        window.addEventListener('online', again);
        window.addEventListener('offline', again);
      }
      this.swatches.innerHTML = accents.map((a) => {
        const sel = a.key === currentAccent;
        return '<button type="button" class="swatch" role="radio" aria-checked="' + (sel ? 'true' : 'false') + '" data-accent="' + a.key + '" style="--sw:' + a.solid + ';--sw-d:' + (a.solidD || a.solid) + '">' +
          '<span class="swatch-dot" aria-hidden="true"></span>' + esc(a.name) + '</button>';
      }).join('') + Workhub.views.colorAny.html((accents.find((a) => a.key === currentAccent) || {solid:currentAccent}).solid, Workhub.views.colorAny.isHex(currentAccent));
      this.langSegment.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-checked', b.getAttribute('data-lang-choice') === Workhub.i18n.lang ? 'true' : 'false');
      });
      this.themeSegment.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-checked', b.getAttribute('data-theme-choice') === currentTheme ? 'true' : 'false');
      });
      this.navSegment.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-checked', b.getAttribute('data-nav-choice') === (currentNav || 'side') ? 'true' : 'false');
      });
      this.renderStorage(mode);
    }

    renderStorage(mode){
      const info = Workhub.views.storageInfo(mode);
      this.storageCard.setAttribute('data-mode', info.mode);
      this.storageTitle.textContent = info.title;
      this.storageDesc.textContent = info.desc;
    }
  }

  Workhub.views.SettingsView = SettingsView;
})();
