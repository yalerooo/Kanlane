/* Portada pública: el cliente que se elige en el mosaico, la demo en su ventana y la tarea que
   avanza en la cabecera. Sin dependencias, sin red (salvo la demo, al abrirla) y sin guardar nada.
   Textos en español o inglés según <html lang>.

   El movimiento solo existe con html.js-motion (lo decide landing-boot.js antes de pintar:
   hay IntersectionObserver y la persona no ha pedido menos movimiento). Sin esa clase todo
   el contenido está a la vista y los ejemplos siguen respondiendo a los clics. */
(function(){
  'use strict';
  var root = document.documentElement;
  var en = root.lang === 'en';
  var motion = root.classList.contains('js-motion');
  var byId = function(id){ return document.getElementById(id); };
  var all = function(sel, from){ return Array.prototype.slice.call((from || document).querySelectorAll(sel)); };

  /* ---------- Con sesión iniciada (se llega con «?portada»): nada de «Iniciar sesión» ni «Crear cuenta» ----------
     Los enlaces de registro pasan a abrir la aplicación y los de acceso sobran. Un invitado no
     tiene cuenta, así que a él se le siguen ofreciendo. */
  var session = false;
  try{ session = localStorage.getItem('workhub_session') === '1'; }catch(e){}
  if(session) all('a[href]').forEach(function(a){
    var m = /^((?:\.\.\/|\/)?app\/)(\?registro\b.*)?$/.exec(a.getAttribute('href'));
    if(!m) return;
    if(!m[2]){ a.parentNode.removeChild(a); return; }
    a.setAttribute('href', m[1]);
    a.firstChild.nodeValue = (en ? 'Open the app' : 'Abrir la aplicación') + (a.children.length ? ' ' : '');
  });

  var year = byId('year');
  if(year) year.textContent = String(new Date().getFullYear());

  /* ---------- La demo: pesa bastante más que la portada, así que solo se pide al abrirla ----------
     Los enlaces llevan a «demo/»: sin <dialog>, o al abrirlos en otra pestaña, funcionan igual. */
  var dialog = byId('demoDialog'), frame = byId('demoFrame');
  if(dialog && dialog.showModal){
    all('[data-demo]').forEach(function(link){
      link.addEventListener('click', function(e){
        if(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if(!frame.getAttribute('src')) frame.setAttribute('src', frame.getAttribute('data-src'));
        root.style.overflow = 'hidden';
        dialog.showModal();
      });
    });
    byId('demoClose').addEventListener('click', function(){ dialog.close(); });
    dialog.addEventListener('click', function(e){ if(e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', function(){ root.style.overflow = ''; });
  }

  /* ---------- Clientes de ejemplo: su ficha y, en el resto del mosaico, solo lo suyo ---------- */
  var clients = en ? {
    norte:{name:'North Studio', sector:'Design and communications', task:'Mock up the new homepage', status:'In progress', person:'Marta Ruiz', role:'Communications manager', meeting:'Design review', date:'Wednesday, 16:30', access:'Admin email'},
    costa:{name:'Coast Workshop', sector:'Retail and maintenance', task:'Prepare the quote', status:'Pending', person:'Lucas Costa', role:'Shop manager', meeting:'Maintenance plan', date:'Monday 12, 10:00', access:'Shop server'},
    aldea:{name:'Aldea House', sector:'Web and content', task:'Review the website copy', status:'In review', person:'Irene Vega', role:'Content coordinator', meeting:'Photo delivery', date:'Friday, 12:00', access:'Domain panel'}
  } : {
    norte:{name:'Estudio Norte', sector:'Diseño y comunicación', task:'Maquetar la nueva portada', status:'En proceso', person:'Marta Ruiz', role:'Responsable de comunicación', meeting:'Revisión del diseño', date:'Miércoles, 16:30', access:'Correo de administración'},
    costa:{name:'Taller Costa', sector:'Comercio y mantenimiento', task:'Preparar el presupuesto', status:'Pendiente', person:'Lucas Costa', role:'Responsable de la tienda', meeting:'Plan de mantenimiento', date:'Lunes 12, 10:00', access:'Servidor de la tienda'},
    aldea:{name:'Casa Aldea', sector:'Web y contenidos', task:'Revisar los textos de la web', status:'En revisión', person:'Irene Vega', role:'Coordinadora de contenidos', meeting:'Entrega de fotografías', date:'Viernes, 12:00', access:'Panel del dominio'}
  };
  var fields = {clientName:'name', clientSector:'sector', clientTask:'task', clientStatus:'status', clientPerson:'person', clientPersonRole:'role', clientMeeting:'meeting', clientDate:'date', clientAccess:'access'};
  var clientButtons = all('[data-client]');
  clientButtons.forEach(function(button){
    button.addEventListener('click', function(){
      var id = button.getAttribute('data-client'), client = clients[id];
      clientButtons.forEach(function(b){ b.setAttribute('aria-pressed', String(b === button)); });
      byId('clientes').className = 'panel tile t-client ' + id;
      byId('mosaic').setAttribute('data-focus', id);
      Object.keys(fields).forEach(function(f){ byId(f).textContent = client[fields[f]]; });
    });
  });

  /* ==========================================================================
     Sumi en la cabecera: la tarea avanza una vez de columna en columna y, al terminar, se alegra
     ========================================================================== */
  var win = byId('heroWin');
  if(!motion || !win) return;
  var mover = win.querySelector('.mc-move');
  var slots = all('[data-slot]', win);
  var counts = all('[data-count]', win).map(function(el, i){ return {el:el, base:+el.textContent - (i === 0 ? 1 : 0)}; });
  var pill = mover.querySelector('.mpill');

  function setPhase(phase){
    /* Se anotan las posiciones de todas las tarjetas: al cambiar de columna, las demás también
       se recolocan y deben deslizarse, no saltar ni pisarse. */
    var cards = all('.mc', win);
    var before = cards.map(function(c){ return c.getBoundingClientRect(); });
    slots[phase].appendChild(mover);
    win.setAttribute('data-phase', String(phase));
    counts.forEach(function(c, i){ c.el.textContent = String(c.base + (i === phase ? 1 : 0)); });
    if(phase === 2){
      mover.classList.add('is-done');
      pill.className = 'mpill ok';
      pill.textContent = en ? 'Today' : 'Hoy';
      var sumi = win.querySelector('.sumi');
      if(sumi){ window.KanlaneSumi.setMood(sumi, 'contento'); window.KanlaneSumi.play(sumi, 'wave'); }
    }
    cards.forEach(function(c, i){
      var to = c.getBoundingClientRect();
      var dx = before[i].left - to.left, dy = before[i].top - to.top;
      if(!dx && !dy) return;
      c.style.transition = 'none';
      c.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    });
    void win.offsetWidth;
    cards.forEach(function(c){ c.style.transition = ''; c.style.transform = ''; });
  }
  setTimeout(function(){ setPhase(1); }, 1600);
  setTimeout(function(){ setPhase(2); }, 3800);
})();
