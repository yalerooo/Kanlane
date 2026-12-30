/* Dibujos animados de los plugins en la tienda: dicen qué hace cada uno de un vistazo. Toman el color
   del plugin (clases s-* de plugins.css).
   - Los oficiales tienen el suyo, con su propia coreografía.
   - Los de terceros pueden describir uno en su manifiesto (`scene`, ver plugin-scene.js); si no,
     reciben uno hecho con su icono, distinto para cada plugin.
   El dibujo quieto es siempre el final de la animación: sin Motion, sin conexión o con el movimiento
   reducido se ve completo. */
(function(){
  const icons = Workhub.views.pluginIcons;
  const {esc} = Workhub.utils.html;
  const MOTION_SRC = '../assets/vendor/motion-mini.js';

  /* Siempre enteros: valen igual en una pieza, en la ficha o en el móvil. `box`: lo justo del dibujo. */
  const svg = (name, inner, box) => '<span class="pg-scene is-' + name + '" data-scene="' + name + '" aria-hidden="true"><svg viewBox="' + (box || '0 0 320 160') + '" preserveAspectRatio="xMidYMid meet" focusable="false">' + inner + '</svg></span>';
  const rect = (x, y, w, h, r, cls, extra) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" class="' + cls + '"' + (extra || '') + '/>';
  const circle = (x, y, r, cls, extra) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" class="' + cls + '"' + (extra || '') + '/>';
  const path = (d, cls, width) => '<path d="' + d + '" class="' + cls + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round"/>';
  const text = (x, y, size, str, cls, anchor) => '<text x="' + x + '" y="' + y + '" font-size="' + size + '" class="' + cls + '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + str + '</text>';
  const group = (cls, inner) => '<g class="' + cls + '">' + inner + '</g>';

  /* ---------- Los oficiales ----------
     Cada uno es una miniatura de lo que hace el plugin, con datos que cuadran. */

  const DRAW = {
    /* La hoja del informe: el total, su reparto por cliente y la copia en CSV. */
    'workhub.informe'(){
      const parts = [[72, 82, 12, 's-full', 58], [157, 54, 8, 's-mid', 44], [214, 26, 4, 's-soft', 51]];
      return svg('informe', '<g transform="rotate(-5 160 84)">' + rect(58, 16, 204, 136, 18, 'a-back s-soft') + '</g>' +
        group('a-sheet', rect(54, 14, 206, 138, 18, 's-card') +
          text(72, 55, 34, '24', 'a-total s-ink') +
          parts.map((p) => rect(p[0], 68, p[1], 14, 5, 'a-part ' + p[3])).join('') +
          parts.map((p, i) => group('a-row', circle(77, 101 + i * 18, 4.5, p[3]) + rect(90, 97.5 + i * 18, p[4], 7, 3.5, 's-quiet') + text(240, 105.5 + i * 18, 12.5, p[2], 's-ink', 'end'))).join('')) +
        group('a-chip', rect(200, 26, 82, 32, 16, 's-full') + group('a-arrow', path('M219 35v11M214 41.5l5 5 5-5', 's-stroke is-card', 2.4)) + text(233, 47, 14, 'CSV', 's-card')), '46 4 242 158');
    },
    /* Una esfera de marcas que se encienden; a los lados, lo que lleva cada tarea (0:45 + 0:39). */
    'workhub.temporizador'(){
      const tick = (i, cls) => {
        const a = i * Math.PI / 30, r = i % 5 ? 65 : 61, p = (d) => (160 + Math.sin(a) * d).toFixed(1) + ' ' + (80 - Math.cos(a) * d).toFixed(1);
        return path('M' + p(r) + 'L' + p(73), cls, 3.2);
      };
      const all = Array.from({length:60}, (_, i) => i);
      const task = (cls, x, y, color, time) => group(cls, rect(x, y, 74, 34, 17, 's-card') + circle(x + 18, y + 17, 5, color) + text(x + 30, y + 22, 14, time, 's-ink'));
      return svg('temporizador', circle(160, 80, 54, 's-card') + all.map((i) => tick(i, 's-stroke is-soft')).join('') +
        all.slice(0, 42).map((i) => tick(i, 'a-tick s-stroke')).join('') +
        text(160, 85, 33, '1:24', 'a-time s-ink', 'middle') +
        group('a-pause', circle(160, 109, 12, 's-full') + rect(155.4, 104, 3.2, 10, 1.4, 's-card') + rect(161.4, 104, 3.2, 10, 1.4, 's-card')) +
        task('a-one', 4, 30, 's-full', '0:45') + task('a-two', 242, 96, 's-mid', '0:39'), '2 4 316 152');
    },
    /* Una ventana de Kanlane con dos temas a la vez y el tirador que los compara. */
    'workhub.apariencia'(key){
      const id = 'pg-half-' + key;
      const win = (c) => rect(46, 12, 228, 136, 16, '', ' fill="' + c.bg + '"') + rect(54, 20, 48, 120, 10, '', ' fill="' + c.panel + '"') +
        rect(62, 28, 14, 14, 5, '', c.main) + [52, 64, 76].map((y, i) => rect(62, y, [30, 24, 28][i], 5, 2.5, '', ' fill="' + c.line + '"')).join('') +
        [[110, 20, 48, 1], [110, 78, 34, 0], [166, 20, 34, 0], [166, 64, 48, 2], [222, 20, 58, 0], [222, 88, 34, 0]].map((b) => rect(b[0], b[1], 48, b[2], 9, '', b[3] === 1 ? c.main : ' fill="' + c.panel + '"') +
          rect(b[0] + 8, b[1] + 9, 26, 5, 2.5, '', ' fill="' + (b[3] === 1 ? 'rgb(255 255 255 / .9)' : c.line) + '"') + rect(b[0] + 8, b[1] + 19, 17, 5, 2.5, '', b[3] === 2 ? c.main : ' fill="' + (b[3] === 1 ? 'rgb(255 255 255 / .5)' : c.line) + '"')).join('');
      return svg('apariencia', '<defs><clipPath id="' + id + '"><rect class="a-half" x="160" y="0" width="320" height="160"/></clipPath></defs>' +
        group('a-window', win({bg:'#ececef', panel:'#ffffff', line:'#dcdce1', main:' fill="hsl(328 72% 52%)"'}) +
          '<g clip-path="url(#' + id + ')">' + win({bg:'#0c0c0f', panel:'#1d1d23', line:'#3a3a44', main:' fill="hsl(214 88% 62%)"'}) + '</g>' +
          group('a-grip', rect(158.75, 12, 2.5, 136, 1.2, '', ' fill="#fff"') + circle(160, 80, 13, '', ' fill="#fff"') + '<path d="M156.5 76l-4 4 4 4M163.5 76l4 4-4 4" fill="none" stroke="#17171b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>')) +
        group('a-type', rect(20, 92, 46, 46, 14, 's-full') + text(43, 122, 21, 'Aa', 's-card', 'middle')) +
        group('a-colors', rect(214, 22, 90, 30, 15, 's-float') + ['328 72% 52%', '38 90% 55%', '160 62% 42%', '214 88% 62%'].map((c, i) => circle(231 + i * 18.6, 37, 6.5, '', ' fill="hsl(' + c + ')"')).join('')), '18 8 288 144');
    },
    /* La semana: cada día se llena con los bloques de sus proyectos hasta la jornada (8 h). */
    'workhub.smartgp'(){
      const days = [[[3, 's-full'], [5, 's-mid']], [[4, 's-mid'], [4, 's-soft']], [[2, 's-soft'], [6, 's-full']], [[3, 's-mid'], [2, 's-full'], [3, 's-soft']], [[6, 's-mid'], [2, 's-full']]];
      const H = 15, base = 146;
      return svg('smartgp', days.map((d, i) => {
        const x = 30 + i * 43;
        let y = base;
        return rect(x - 3, base - 8 * H - 3, 40, 8 * H + 6, 12, 's-card') + d.map((b, j) => {
          const h = b[0] * H - (j < d.length - 1 ? 3 : 0);
          y -= b[0] * H;
          return rect(x, y + (j < d.length - 1 ? 3 : 0), 34, h, 9, (i === 4 && j === 1 ? 'a-last ' : 'a-block ') + b[1], ' data-day="' + i + '" data-n="' + j + '"');
        }).join('');
      }).join('') + group('a-tag', path('M247 41l-7 0', 's-stroke', 3) + rect(245, 24, 58, 34, 17, 's-full') + text(274, 46, 15.5, '+2 h', 's-card', 'middle')), '25 16 280 138');
    }
  };

  /* ---------- Los de terceros ---------- */

  /* Un icono del set como trazos que se pueden dibujar. */
  function iconShape(name, x, y, size, cls){
    return icons.svg(name, size).replace('<svg', '<svg x="' + (x - size / 2) + '" y="' + (y - size / 2) + '" class="' + cls + '"').replace(/<(path|circle|rect|line|polyline|ellipse)\b/g, '<$1 pathLength="1"');
  }

  /* El que describe su manifiesto. Los números y las listas ya vienen comprobados. */
  function custom(scene){
    const attrs = (s) => ' data-move="' + s.move + '"' + (s.from ? ' data-from="' + s.from + '"' : '');
    return svg('custom', '<g transform="translate(0 4)">' + scene.shapes.map((s) => {
      if(s.type === 'block') return rect(s.x, s.y, s.w, s.h, Math.min(s.r, s.w / 2, s.h / 2), 's-' + s.color, attrs(s));
      if(s.type === 'circle') return circle(s.x, s.y, s.r, 's-' + s.color, attrs(s));
      if(s.type === 'ring'){
        const part = s.value < 1;
        return (part ? circle(s.x, s.y, s.r, 's-track', ' stroke-width="' + s.width + '"') : '') + '<g transform="rotate(-90 ' + s.x + ' ' + s.y + ')">' +
          circle(s.x, s.y, s.r, 's-stroke is-' + s.color, attrs(s) + ' data-len="' + s.value + '" pathLength="1" stroke-linecap="round" stroke-width="' + s.width + '" stroke-dasharray="' + (part ? s.value : 1) + ' 1"') + '</g>';
      }
      if(s.type === 'line') return '<polyline class="s-stroke is-' + s.color + '"' + attrs(s) + ' data-len="1" pathLength="1" stroke-linecap="round" stroke-linejoin="round" stroke-width="' + s.width + '" points="' + s.points.join(' ') + '"/>';
      if(s.type === 'text') return '<text class="s-' + s.color + '"' + attrs(s) + ' x="' + s.x + '" y="' + s.y + '" font-size="' + s.size + '" text-anchor="middle" dominant-baseline="central">' + esc(s.text) + '</text>';
      return '<g class="is-' + s.color + '"' + attrs(s) + '>' + iconShape(s.name, s.x, s.y, s.size, 's-icon') + '</g>';
    }).join('') + '</g>');
  }

  /* Lo que ya hay en el tablero: una tarea, un gráfico, un reparto y una lista. */
  const GLYPHS = [
    (x, y) => circle(x - 13, y - 11, 6, 's-mid') + rect(x - 19, y + 4, 38, 6, 3, 's-soft') + rect(x - 19, y + 14, 24, 6, 3, 's-soft'),
    (x, y) => rect(x - 18, y + 1, 9, 17, 3.5, 's-soft') + rect(x - 4.5, y - 8, 9, 26, 3.5, 's-mid') + rect(x + 9, y - 16, 9, 34, 3.5, 's-soft'),
    (x, y) => circle(x, y, 13, 's-stroke is-soft', ' stroke-width="7"') + path('M' + x + ' ' + (y - 13) + 'A13 13 0 0 1 ' + (x + 13) + ' ' + y, 's-stroke is-mid', 7),
    (x, y) => [-12, 0, 12].map((d, i) => circle(x - 15, y + d, 3.5, i ? 's-soft' : 's-mid') + rect(x - 7, y + d - 3, [26, 19, 23][i], 6, 3, 's-soft')).join('')
  ];

  /* El de por defecto: su icono encaja en un hueco de la cuadrícula. Qué huecos están ocupados
     alrededor sale de su id: cada plugin, los suyos. */
  function generic(m){
    let seed = 2166136261;
    for(const c of String(m.id || m.name || '')) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const slots = [];
    let n = Math.floor(rnd() * GLYPHS.length);
    for(let row = -1; row <= 1; row++) for(let col = -2; col <= 2; col++){
      if(!row && !col) continue;
      const x = 160 + col * 70, y = 80 + row * 70, v = rnd(), at = ' data-c="' + col + '" data-r="' + row + '"';
      const kind = v < .3 ? 's-card' : v < .55 ? 's-soft' : 's-wash';
      const inside = kind === 's-card' ? GLYPHS[n++ % GLYPHS.length](x, y) : '';
      slots.push('<g class="a-slot"' + at + '>' + rect(x - 30, y - 30, 60, 60, 18, kind) + inside + '</g>');
    }
    return svg('generic', slots.join('') + rect(130, 50, 60, 60, 18, 's-wash') + group('a-tile', rect(125, 45, 70, 70, 21, 's-full') + iconShape(m.icon, 160, 80, 34, 'a-icon s-icon')));
  }

  /* ---------- Coreografías ----------
     Cada una dura menos de tres segundos y acaba en el dibujo quieto. `go(selector, fotogramas,
     opciones)` anima lo que haya de ese selector. */

  const T0 = 'translate(0px,0px) scale(1) rotate(0deg)';
  /* Un icono que se traza, línea a línea. */
  const trace = (go, M, target, startDelay) => {
    const delay = M.stagger(.16, {startDelay});
    go(target, {strokeDasharray:['1 2', '1 2'], strokeDashoffset:['1', '0'], opacity:[0, 1]}, {duration:.8, delay, ease:[.5, 0, .2, 1], opacity:{duration:.05, delay}});
  };
  /* Un texto que cuenta hasta su valor. */
  const count = (root, sel, to, delay, ms, show) => {
    const el = root.querySelector(sel), t0 = performance.now() + delay;
    const step = () => {
      const p = Math.min(1, Math.max(0, (performance.now() - t0) / ms));
      el.textContent = show(Math.round(to * (p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2)));
      if(p < 1 && el.isConnected) requestAnimationFrame(step);
    };
    step();
  };
  const PLAY = {
    informe(go, M, root){
      const spring = (bounce, duration, delay) => ({type:M.spring, bounce, duration, delay});
      go('.a-back', {transform:['translate(0px,10px) rotate(5deg)', T0]}, spring(.4, 1, .1));
      go('.a-sheet', {transform:['translate(0px,16px)', 'translate(0px,0px)']}, spring(.35, .8, 0));
      count(root, '.a-total', 24, 150, 1100, String);
      go('.a-part', {transform:['scaleX(0)', 'scaleX(1)']}, spring(.18, .8, M.stagger(.13, {startDelay:.25})));
      const late = M.stagger(.12, {startDelay:.6});
      go('.a-row', {transform:['translate(14px,0px)', 'translate(0px,0px)'], opacity:[0, 1]}, Object.assign(spring(.25, .7, late), {opacity:{duration:.25, delay:late}}));
      go('.a-chip', {transform:['scale(0) rotate(-14deg)', 'scale(1) rotate(0deg)']}, spring(.5, .8, 1.15));
      go('.a-arrow', {transform:['translateY(0px)', 'translateY(4px)', 'translateY(0px)', 'translateY(3px)', 'translateY(0px)']}, {duration:.9, delay:1.7, ease:'easeInOut'});
    },
    temporizador(go, M, root){
      go('.a-pause', {transform:['scale(1)', 'scale(.78)', 'scale(1)']}, {duration:.35, ease:'easeInOut'});
      /* Las marcas siguen el mismo paso que los números. */
      const at = (i) => { const p = i / 41; return .2 + 1.6 * (p < .5 ? Math.sqrt(p / 2) : 1 - Math.sqrt((1 - p) / 2)); };
      go('.a-tick', {opacity:[0, 1]}, {duration:.12, delay:at});
      count(root, '.a-time', 84, 200, 1600, (n) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'));
      const spring = (delay) => ({type:M.spring, bounce:.45, duration:.8, delay});
      go('.a-one', {transform:['translate(46px,14px) scale(0)', 'translate(0px,0px) scale(1)']}, spring(1.05));
      go('.a-two', {transform:['translate(-46px,-14px) scale(0)', 'translate(0px,0px) scale(1)']}, spring(1.75));
    },
    apariencia(go, M){
      const sweep = {duration:2.3, delay:.25, times:[0, .28, .72, 1], ease:[.5, 0, .2, 1]};
      const move = {transform:[0, 88, -78, 0].map((x) => 'translate(' + x + 'px,0px)')};
      go('.a-half', move, sweep);
      go('.a-grip', move, sweep);
      go('.a-type', {transform:['scale(0) rotate(-20deg)', 'scale(1) rotate(0deg)']}, {type:M.spring, bounce:.5, duration:.8, delay:.1});
      go('.a-colors', {transform:['translate(0px,-14px) scale(.6)', 'translate(0px,0px) scale(1)']}, {type:M.spring, bounce:.45, duration:.8, delay:.2});
      go('.a-colors circle', {transform:['scale(0)', 'scale(1)']}, {type:M.spring, bounce:.55, duration:.7, delay:M.stagger(.07, {startDelay:.3})});
    },
    smartgp(go, M, root){
      const drop = (delay) => ({type:M.spring, bounce:.28, duration:.7, delay, opacity:{duration:.12, delay}});
      root.querySelectorAll('.a-block').forEach((b) => {
        go(b, {transform:['translate(0px,-46px)', 'translate(0px,0px)'], opacity:[0, 1]}, drop(+b.getAttribute('data-day') * .1 + b.getAttribute('data-n') * .16));
      });
      go('.a-last', {transform:['translate(0px,-60px) rotate(-10deg)', 'translate(0px,0px) rotate(0deg)'], opacity:[0, 1]}, Object.assign(drop(1.15), {bounce:.45, duration:.9}));
      go('.a-tag', {transform:['translate(-16px,0px) scale(0)', 'translate(0px,0px) scale(1)']}, {type:M.spring, bounce:.5, duration:.8, delay:1.5});
    },
    generic(go, M, root){
      const LAND = .42;
      go('.a-tile', {transform:['translate(0px,-34px) scale(1.35) rotate(-10deg)', T0], opacity:[0, 1]}, {type:M.spring, bounce:.3, duration:.8, opacity:{duration:.2}});
      root.querySelectorAll('.a-slot').forEach((s) => {
        const c = +s.getAttribute('data-c'), r = +s.getAttribute('data-r'), far = Math.hypot(c, r), push = 9 / far;
        go(s, {transform:['translate(0px,0px)', 'translate(' + (c / far * push).toFixed(1) + 'px,' + (r / far * push).toFixed(1) + 'px)', 'translate(0px,0px)']}, {duration:.7, delay:LAND + (far - 1) * .12, times:[0, .3, 1], ease:'easeOut'});
      });
      trace(go, M, '.a-icon > *', .5);
    },
    custom(go, M, root){
      const OFF = {left:'-40px,0px', right:'40px,0px', up:'0px,-28px', down:'0px,28px'};
      root.querySelectorAll('[data-move]').forEach((s, i) => {
        const delay = i * .06, spring = {type:M.spring, bounce:.4, duration:.9, delay};
        const swing = (list, duration) => go(s, {transform:list}, {duration, delay, ease:'easeInOut'});
        switch(s.getAttribute('data-move')){
          case 'grow': go(s, {transform:['scaleY(0)', 'scaleY(1)']}, spring); break;
          case 'pop': go(s, {transform:['scale(0)', 'scale(1)']}, spring); break;
          case 'slide': go(s, {transform:['translate(' + OFF[s.getAttribute('data-from')] + ')', 'translate(0px,0px)'], opacity:[0, 1]}, Object.assign({opacity:{duration:.2, delay}}, spring)); break;
          case 'draw': {
            if(s.tagName === 'g'){ trace(go, M, s.querySelectorAll('.s-icon > *'), delay); break; }
            const len = s.getAttribute('data-len');
            go(s, {strokeDasharray:[len + ' 2', len + ' 2'], strokeDashoffset:[len, '0'], opacity:[0, 1]}, {duration:1.1, delay, ease:[.4, 0, .1, 1], opacity:{duration:.05, delay}});
            break;
          }
          case 'float': swing(['translateY(0px)', 'translateY(-7px)', 'translateY(0px)', 'translateY(-4px)', 'translateY(0px)'], 2.2); break;
          case 'pulse': swing(['scale(1)', 'scale(1.16)', 'scale(1)', 'scale(1.08)', 'scale(1)'], 1.5); break;
          case 'spin': swing(['rotate(0deg)', 'rotate(360deg)'], 1.6); break;
        }
      });
    }
  };

  /* ---------- Cuándo se mueven ---------- */

  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-motion') === 'reduced';

  let motion = null;
  function load(){
    if(!motion) motion = new Promise((resolve) => {
      if(window.Motion) return resolve(window.Motion);
      const s = document.createElement('script');
      s.src = MOTION_SRC;
      s.onload = () => resolve(window.Motion || null);
      s.onerror = () => { motion = null; resolve(null); };
      document.head.appendChild(s);
    });
    return motion;
  }

  /* Los retrasos escalonados, ya en segundos: Motion mínimo no los resuelve dentro de una propiedad. */
  function settle(opts, i, n){
    const o = Object.assign({}, opts);
    if(typeof o.delay === 'function') o.delay = o.delay(i, n);
    if(o.opacity) o.opacity = settle(o.opacity, i, n);
    return o;
  }

  /* Una pasada del dibujo; si ya está en marcha, se deja acabar. */
  const busy = new WeakSet();
  function play(root){
    if(busy.has(root) || calm()) return Promise.resolve();
    busy.add(root);
    return load().then((M) => {
      if(!M || !root.isConnected) return null;
      const jobs = [];
      PLAY[root.getAttribute('data-scene')]((target, frames, opts) => {
        const els = typeof target === 'string' ? root.querySelectorAll(target) : target instanceof Element ? [target] : target;
        Array.from(els).forEach((el, i) => jobs.push(M.animate(el, frames, settle(opts, i, els.length))));
      }, M, root);
      return Promise.all(jobs.map((j) => j.finished));
    }).catch((err) => { console.error('Dibujo del plugin', err); }).then(() => { busy.delete(root); });
  }

  /* Cada plugin se anima una sola vez, la primera que se ve en la tienda; después, solo al pasar por
     encima (o con el teclado). En la ficha (data-key="b"), una vez cada vez que se abre. */
  const played = new Set();
  const eye = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    let n = 0;
    entries.forEach((en) => {
      const s = en.target, id = s.getAttribute('data-for');
      if(!s.isConnected) return eye.unobserve(s);
      if(!en.isIntersecting) return;
      eye.unobserve(s);
      if(s.getAttribute('data-key') === 'a'){
        if(played.has(id)) return;
        played.add(id);
      }
      setTimeout(() => play(s), 110 * n++);
    });
  }, {threshold:.35}) : null;

  const wired = new WeakSet();
  /* Pone en marcha los dibujos de `box`. Se llama cada vez que cambia su contenido. */
  function watch(box){
    if(eye) box.querySelectorAll('.pg-scene').forEach((s) => eye.observe(s));
    if(wired.has(box)) return;
    wired.add(box);
    let over = null;
    const enter = (ev) => {
      const tile = ev.target.closest('.pg-tile');
      if(tile && tile !== over) play(tile.querySelector('.pg-scene'));
      over = tile;
    };
    box.addEventListener('pointerover', enter);
    box.addEventListener('focusin', enter);
    box.addEventListener('pointerleave', () => { over = null; });
  }

  Workhub.views.pluginScenes = {
    /* `key`: distinto en cada sitio donde salga el mismo dibujo. */
    html(m, official, key){
      const at = key || 'a';
      const drawing = official && Object.prototype.hasOwnProperty.call(DRAW, m.id) ? DRAW[m.id](at) : m.scene ? custom(m.scene) : generic(m);
      return drawing.replace('<span ', '<span data-for="' + esc(m.id) + '" data-key="' + at + '" ');
    },
    watch, play
  };
})();
