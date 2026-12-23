/* Portada pública: interacciones de los ejemplos y la tarea que avanza en la cabecera.
   Sin dependencias, sin red (salvo la demo, que se pide al acercarse) y sin guardar nada.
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

  /* ---------- Demo: pesa bastante más que la portada, se pide al acercarse ---------- */
  var frame = byId('demoFrame');
  if(frame){
    var load = function(){ if(!frame.getAttribute('src')) frame.setAttribute('src', frame.getAttribute('data-src')); };
    if('IntersectionObserver' in window){
      var near = new IntersectionObserver(function(entries){
        if(entries.some(function(e){ return e.isIntersecting; })){ load(); near.disconnect(); }
      }, {rootMargin:'400px 0px'});
      near.observe(frame);
    } else if(document.readyState === 'complete') load();
    else window.addEventListener('load', load, {once:true});
  }

  /* ---------- Ejemplos interactivos ---------- */
  function select(buttons, chosen){
    buttons.forEach(function(b){
      b.classList.toggle('is-active', b === chosen);
      b.setAttribute('aria-pressed', String(b === chosen));
    });
  }
  /* Clientes de ejemplo. */
  var clients = en ? {
    north:{c:'norte', initial:'N', name:'North Studio', sector:'Design and communications', task:'Mock up the new homepage', status:'In progress', person:'Marta Ruiz', role:'Communications manager', meeting:'Design review', date:'Wednesday, 16:30', access:'Website panel'},
    coast:{c:'costa', initial:'C', name:'Coast Workshop', sector:'Retail and maintenance', task:'Prepare the quote', status:'Pending', person:'Lucas Costa', role:'Shop manager', meeting:'Maintenance plan', date:'Thursday, 10:00', access:'Admin email'},
    house:{c:'aldea', initial:'A', name:'Aldea House', sector:'Web and content', task:'Review the website copy', status:'In review', person:'Irene Vega', role:'Content coordinator', meeting:'Photo delivery', date:'Friday, 12:00', access:'Content manager'}
  } : {
    north:{c:'norte', initial:'N', name:'Estudio Norte', sector:'Diseño y comunicación', task:'Maquetar la nueva portada', status:'En proceso', person:'Marta Ruiz', role:'Responsable de comunicación', meeting:'Revisión del diseño', date:'Miércoles, 16:30', access:'Panel de la web'},
    coast:{c:'costa', initial:'C', name:'Taller Costa', sector:'Comercio y mantenimiento', task:'Preparar el presupuesto', status:'Pendiente', person:'Lucas Costa', role:'Responsable de la tienda', meeting:'Plan de mantenimiento', date:'Jueves, 10:00', access:'Correo de administración'},
    house:{c:'aldea', initial:'A', name:'Casa Aldea', sector:'Web y contenidos', task:'Revisar los textos de la web', status:'En revisión', person:'Irene Vega', role:'Coordinadora de contenidos', meeting:'Entrega de fotografías', date:'Viernes, 12:00', access:'Gestor de contenidos'}
  };
  var clientButtons = all('[data-client]');
  var fields = {clientName:'name', clientSector:'sector', clientTask:'task', clientStatus:'status', clientPerson:'person', clientPersonRole:'role', clientMeeting:'meeting', clientDate:'date', clientAccess:'access'};
  clientButtons.forEach(function(button){
    button.addEventListener('click', function(){
      var client = clients[button.getAttribute('data-client')];
      select(clientButtons, button);
      byId('clientInitial').className = 'mono ' + client.c;
      byId('clientInitial').textContent = client.initial;
      Object.keys(fields).forEach(function(id){ byId(id).textContent = client[fields[id]]; });
    });
  });

  /* Plugins y color de acento del ejemplo. */
  var pluginButtons = all('[data-plugin]');
  pluginButtons.forEach(function(button){
    var panel = byId('plugin-' + button.getAttribute('data-plugin'));
    button.setAttribute('aria-controls', panel.id);
    button.addEventListener('click', function(){
      select(pluginButtons, button);
      all('.plugin-panel').forEach(function(other){ other.hidden = other !== panel; });
    });
  });
  var accents = {graphite:'#52525B', purple:'#4F46E5', green:'#0D8F6F'};
  var swatches = all('[data-accent]');
  swatches.forEach(function(button){
    button.addEventListener('click', function(){
      select(swatches, button);
      byId('appearanceExample').style.setProperty('--preview-accent', accents[button.getAttribute('data-accent')]);
    });
  });

  /* Calendario de ejemplo: mes, semana o día. */
  var calendar = byId('calendarPreview');
  if(calendar){
    var weekHtml = calendar.innerHTML;
    var captions = en
      ? {month:'October', week:'October 5 to 11', day:'Wednesday, October 7'}
      : {month:'Octubre', week:'Del 5 al 11 de octubre', day:'Miércoles 7 de octubre'};
    var calButtons = all('[data-calendar]');
    calButtons.forEach(function(button){
      button.addEventListener('click', function(){
        var mode = button.getAttribute('data-calendar');
        calendar.className = 'mweek' + (mode === 'week' ? '' : ' is-' + mode);
        calendar.innerHTML = weekHtml;
        if(mode === 'month'){
          /* Octubre de 2026 empieza en jueves: tres huecos antes del día 1 y uno después del 31. */
          var events = {};
          all('.mday', calendar).forEach(function(day){
            events[day.querySelector('b').textContent] = all('em', day).map(function(ev){ return ev.outerHTML; }).join('');
          });
          var html = '';
          for(var blank = 0; blank < 3; blank++) html += '<div class="mday empty" aria-hidden="true"></div>';
          for(var d = 1; d <= 31; d++) html += '<div class="mday' + (d === 7 ? ' now' : '') + ((d + 2) % 7 > 4 ? ' we' : '') + '"><b>' + d + '</b>' + (events[d] || '') + '</div>';
          html += '<div class="mday empty" aria-hidden="true"></div>';
          calendar.innerHTML = html;
        }
        calButtons.forEach(function(other){
          other.classList.toggle('on', other === button);
          other.setAttribute('aria-pressed', String(other === button));
        });
        byId('calendarCaption').textContent = captions[mode];
      });
    });
  }

  /* ---------- Sección actual en la navegación ---------- */
  if('IntersectionObserver' in window){
    var links = all('.nav-links a');
    var spots = links.map(function(a){ return byId(a.hash.slice(1)); });
    /* La última sección del menú que ya ha pasado por arriba. Antes de la primera no hay ninguna. */
    var mark = function(){
      var current = -1;
      spots.forEach(function(s, i){ if(s && s.getBoundingClientRect().top <= innerHeight * .3) current = i; });
      links.forEach(function(a, i){
        a.classList.toggle('is-current', i === current);
        if(i === current) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      });
    };
    var spy = new IntersectionObserver(mark, {rootMargin:'0px 0px -70% 0px'});
    all('main > section').forEach(function(s){ spy.observe(s); });
  }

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
