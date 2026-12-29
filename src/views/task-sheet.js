/* Lo que comparten la ficha de una tarea y su formulario: el tono del cliente y la transición con
   la que la tarjeta crece hasta ser la ficha y vuelve a su sitio al cerrarla. El aspecto está en
   task-sheet.css. La demo también lo usa. */
(function(){
  const {paintColor} = Workhub.utils.html;
  const root = document.documentElement;
  const COLOR_VARS = ['--h', '--cc', '--cf', '--cb'];
  /* Lo que en pantalla puede representar a una tarea, en cualquier sección. */
  const ORIGINS = '#board .card, .tl-row, .cl-task, .agenda-item[data-kind="task"], .cal-chip[data-kind="task"]';

  let busy = false;
  let running = null;
  let pressed = null;
  document.addEventListener('pointerdown', (ev) => {
    pressed = ev.target.closest ? ev.target.closest(ORIGINS) : null;
  }, true);

  const calm = () => !document.startViewTransition || document.hidden || root.getAttribute('data-motion') === 'reduced' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function onScreen(el){
    if(!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  }

  /* De dónde sale (o a dónde vuelve) la ficha de una tarea: lo último que se pulsó si es de ella;
     si no, su tarjeta o su fila. null si no está a la vista. */
  function origin(id){
    const mine = (el) => el.getAttribute('data-id') === id && onScreen(el);
    if(pressed && mine(pressed)) return pressed;
    return Array.from(document.querySelectorAll(ORIGINS)).find(mine) || null;
  }

  /* Convierte `from` en lo que devuelva to() después de change(). swap: de ver a editar y al revés,
     sin que los paneles de debajo vuelvan a entrar. Devuelve false (y no hace nada) si no se puede
     animar: quien llama hace el cambio a su manera. */
  function morph(from, change, to, swap){
    if(busy || !from || calm()) return false;
    busy = true;
    from.setAttribute('data-vt', '');
    if(swap) root.classList.add('sheet-swap');
    let after = null;
    const vt = document.startViewTransition(() => {
      from.removeAttribute('data-vt');
      change();
      after = to();
      if(after) after.setAttribute('data-vt', '');
    });
    const end = () => {
      if(after) after.removeAttribute('data-vt');
      root.classList.remove('sheet-swap');
      busy = false;
    };
    running = vt;
    vt.ready.catch(() => {});
    vt.finished.then(end, end);
    return true;
  }

  /* Mientras dura la transición, el navegador entrega los clics a <html> y se perderían. Al pulsar se
     salta lo que quede de animación y el clic se repite sobre lo que haya debajo. El segundo clic de
     un doble clic no cuenta: abriría algo de la ficha que acaba de salir. */
  let last = {at:0, x:0, y:0};
  let caught = null;
  document.addEventListener('pointerdown', (ev) => {
    const again = ev.timeStamp - last.at < 500 && Math.hypot(ev.clientX - last.x, ev.clientY - last.y) < 8;
    last = {at:ev.timeStamp, x:ev.clientX, y:ev.clientY};
    caught = null;
    if(!busy || !running || ev.target !== root || ev.button !== 0 || again) return;
    caught = running;
    caught.skipTransition();
  }, true);
  document.addEventListener('click', (ev) => {
    const vt = caught;
    caught = null;
    if(!vt || ev.target !== root) return;
    const send = () => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      if(!el || el === root) return;
      const at = {bubbles:true, cancelable:true, composed:true, view:window, detail:1, clientX:ev.clientX, clientY:ev.clientY};
      el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, at, {isPrimary:true, pointerType:ev.pointerType || 'mouse'})));
      const field = el.closest('input, textarea, select, button, a[href], [tabindex]');
      if(field) field.focus({preventScroll:true});
      el.dispatchEvent(new MouseEvent('click', at));
    };
    vt.finished.then(send, send);
  }, true);

  /* Tiñe un elemento con el color de un cliente; sin cliente, lo deja neutro. */
  function tint(el, cliente){
    const on = !!cliente && cliente !== 'Sin cliente' && cliente.indexOf('__') !== 0 && Workhub.clientsEnabled !== false;
    COLOR_VARS.forEach((v) => el.style.removeProperty(v));
    if(on) paintColor(el, Workhub.views.clientColors.hueOf(cliente));
    el.classList.toggle('is-tinted', on);
    el.classList.toggle('is-plain', !on);
  }

  /* Diálogos que son de un cliente: siguen al que diga `source` (un desplegable o un texto). */
  function follow(dialogId, sourceId){
    const dlg = document.getElementById(dialogId);
    const source = document.getElementById(sourceId);
    if(!dlg || !source) return;
    const paint = () => { if(dlg.open) tint(dlg, 'value' in source ? source.value : source.textContent.trim()); };
    new MutationObserver(paint).observe(dlg, {attributes:true, attributeFilter:['open']});
    source.addEventListener('change', paint);
  }
  [['dlgMeeting', 'mCliente'], ['dlgMeetingView', 'mvCliente'], ['dlgContact', 'cCliente'], ['dlgContactView', 'cvCliente'],
    ['dlgVault', 'vCliente'], ['dlgVaultView', 'vvCliente']].forEach((x) => follow(x[0], x[1]));

  /* Un clic fuera de los paneles cierra. Tiene que empezar y acabar fuera: soltar el ratón fuera
     tras seleccionar texto dentro no cuenta. */
  function closeOutside(dlg, close){
    const gap = (t) => t === dlg || t.matches('.dlg-inner, .tv-scroll, .tf-scroll, .ft-panels');
    let down = null;
    dlg.addEventListener('pointerdown', (ev) => { down = gap(ev.target) ? ev.target : null; });
    dlg.addEventListener('click', (ev) => {
      const out = down && down === ev.target;
      down = null;
      if(out && ev.detail) close();
    });
  }

  Workhub.views.taskSheet = {origin, morph, tint, closeOutside};
})();
