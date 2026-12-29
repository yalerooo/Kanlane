/* Menús «…»: el de la barra de Tareas (seleccionar, archivados, campos, automatizaciones y botones de
   los plugins), el de Contraseñas (contraseña maestra y dos pasos) y el de la ficha de una tarea (duplicar, archivar…). Cada opción conserva su botón y su
   id, así que quien la atiende escucha su clic como siempre; aquí solo se abre, se coloca y se cierra.
   Al final, «Más» de la barra lateral. */
(function(){
  const OPTION = '.dd-option, .ext-btn';

  function menuOf(btn, menu){
    if(!btn || !menu) return;
    const supportsPopover = typeof menu.showPopover === 'function';
    if(!supportsPopover) menu.hidden = true;

    const isOpen = () => (supportsPopover ? menu.matches(':popover-open') : !menu.hidden);
    const items = () => Array.from(menu.querySelectorAll(OPTION)).filter((b) => !b.hidden);

    function open(){
      if(supportsPopover) menu.showPopover();
      else menu.hidden = false;
      const r = btn.getBoundingClientRect();
      const width = Math.min(232, window.innerWidth - 16);
      Object.assign(menu.style, {
        left:Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)) + 'px',
        top:(r.bottom + 6) + 'px',
        width:width + 'px'
      });
      btn.setAttribute('aria-expanded', 'true');
      const first = items()[0];
      if(first) first.focus();
    }

    function close(){
      btn.setAttribute('aria-expanded', 'false');
      if(!isOpen()) return;
      if(supportsPopover) menu.hidePopover();
      else menu.hidden = true;
    }

    /* Al pulsar el botón con el menú abierto, el navegador ya lo ha cerrado cuando llega el clic. */
    let wasOpen = false;
    btn.addEventListener('pointerdown', () => { wasOpen = isOpen(); });
    btn.addEventListener('click', () => {
      if(isOpen() || wasOpen) close();
      else open();
      wasOpen = false;
    });
    if(supportsPopover){
      menu.addEventListener('toggle', (ev) => { if(ev.newState === 'closed') btn.setAttribute('aria-expanded', 'false'); });
    } else {
      document.addEventListener('pointerdown', (ev) => { if(isOpen() && !menu.contains(ev.target) && !btn.contains(ev.target)) close(); });
    }

    /* Se cierra antes de que la opción actúe, con el foco en el botón: es a donde vuelve al cerrar
       el diálogo que se abra. */
    menu.addEventListener('click', (ev) => {
      if(!ev.target.closest(OPTION)) return;
      close();
      btn.focus();
    }, true);

    menu.addEventListener('keydown', (ev) => {
      if(ev.key === 'Escape' || ev.key === 'Tab'){
        ev.preventDefault();
        ev.stopPropagation();
        close();
        btn.focus();
        return;
      }
      const list = items();
      const at = list.indexOf(document.activeElement);
      const next = {ArrowDown:(at + 1) % list.length, ArrowUp:(at - 1 + list.length) % list.length, Home:0, End:list.length - 1}[ev.key];
      if(next === undefined) return;
      ev.preventDefault();
      list[next].focus();
    });
    window.addEventListener('resize', close);
  }

  const $ = (id) => document.getElementById(id);
  menuOf($('btnTasksMore'), $('tasksMenu'));
  menuOf($('btnTvMore'), $('tvMenu'));
  menuOf($('btnVaultMore'), $('vaultMenu'));

  /* «Más» de la barra lateral: plugins, copia de seguridad y ajustes, a un clic. */
  const more = $('tabMore');
  const nav = document.querySelector('.tabs');
  function setMore(on){
    nav.classList.toggle('is-more', on);
    more.setAttribute('aria-expanded', String(on));
  }
  more.addEventListener('click', () => setMore(!nav.classList.contains('is-more')));
  Workhub.views.sideMore = {set:setMore};
})();
