/* Plugin oficial "Apariencia": personaliza el aspecto de Kanlane en el proyecto abierto.
   Permisos: appearance, storage.
   - En segundo plano: aplica la apariencia guardada al abrir Kanlane.
   - En el panel: un editor. A la izquierda, un Kanlane en pequeño que se pinta con lo elegido y en el
     que se pulsa la parte que se quiere cambiar; a la derecha, los controles por apartados. Los
     cambios se ven también al momento en el resto de Kanlane.
   Se guarda en storage ('look') del proyecto abierto; los temas propios, en storage.user ('themes'),
   comunes a todos los proyectos. */
(function(){
  var MANIFEST = {
    id: 'workhub.apariencia',
    name: 'Apariencia',
    version: '3.0.0',
    description: 'Temas listos y ajustes de cada proyecto: color, fondo, esquinas, espacio, fichas, letra y menú.',
    author: 'Kanlane',
    icon: 'sparkles',
    color: 328,
    permissions: ['appearance', 'storage']
  };

  var ACCENTS = ['#2563EB', '#4F46E5', '#9B4DFF', '#DB2777', '#E5484D', '#E0492D', '#B45309', '#0D8F6F', '#0EA5A4', '#0B84C6', '#475569', '#71717A'];
  var ACCENT_NAMES = ['Azul', 'Añil', 'Violeta', 'Rosa', 'Rojo', 'Naranja', 'Ámbar', 'Verde', 'Turquesa', 'Celeste', 'Pizarra', 'Gris'];
  var THEMES = ['default', 'system', 'light', 'dark'];
  var PALETTES = ['default', 'warm', 'cool', 'slate', 'sage', 'rose'];
  var GLASSES = ['solid', 'soft', 'normal', 'strong'];
  var WASHES = ['none', 'soft', 'normal', 'strong'];
  var NAVS = ['default', 'side', 'top'];
  var FONTS = ['default', 'system', 'serif', 'mono'];
  var TEXT_SIZES = ['small', 'normal', 'large'];
  var RADII = ['sharp', 'normal', 'round'];
  var DENSITIES = ['compact', 'normal', 'comfortable'];
  var MOTIONS = ['normal', 'reduced'];
  var TINTS = ['none', 'normal', 'strong'];
  /* Parejas de colores para el velo del fondo (una por esquina). */
  var VEILS = {
    aurora: ['#9B4DFF', '#0EA5A4'],
    atardecer: ['#E0492D', '#DB2777'],
    oceano: ['#2563EB', '#0EA5A4'],
    bosque: ['#0D8F6F', '#B45309'],
    orquidea: ['#DB2777', '#4F46E5']
  };
  var VEIL_NAMES = {aurora:'Aurora', atardecer:'Atardecer', oceano:'Océano', bosque:'Bosque', orquidea:'Orquídea'};
  /* Temas listos: cada uno fija el aspecto entero de una vez. No tocan el menú, el tamaño de la
     letra ni las animaciones. */
  var PRESET_KEYS = ['theme', 'palette', 'accent', 'veil', 'glass', 'wash', 'font', 'radius', 'density', 'tint'];
  var PRESETS = [
    {id:'kanlane', name:'Kanlane', set:{theme:'default', palette:'default', accent:null, veil:'accent', glass:'solid', wash:'none', font:'default', radius:'normal', density:'normal', tint:'normal'}},
    {id:'aurora', name:'Aurora', set:{theme:'dark', palette:'slate', accent:'#9B4DFF', veil:'aurora', glass:'strong', wash:'strong', font:'default', radius:'round', density:'normal', tint:'normal'}},
    {id:'medianoche', name:'Medianoche', set:{theme:'dark', palette:'cool', accent:'#0B84C6', veil:'oceano', glass:'normal', wash:'normal', font:'default', radius:'normal', density:'normal', tint:'strong'}},
    {id:'atardecer', name:'Atardecer', set:{theme:'light', palette:'rose', accent:'#E0492D', veil:'atardecer', glass:'normal', wash:'strong', font:'default', radius:'round', density:'comfortable', tint:'strong'}},
    {id:'bosque', name:'Bosque', set:{theme:'light', palette:'sage', accent:'#0D8F6F', veil:'bosque', glass:'solid', wash:'soft', font:'default', radius:'round', density:'normal', tint:'normal'}},
    {id:'papel', name:'Papel', set:{theme:'light', palette:'warm', accent:'#B45309', veil:'accent', glass:'solid', wash:'none', font:'serif', radius:'sharp', density:'comfortable', tint:'none'}},
    {id:'terminal', name:'Terminal', set:{theme:'dark', palette:'sage', accent:'#0D8F6F', veil:'accent', glass:'solid', wash:'none', font:'mono', radius:'sharp', density:'compact', tint:'none'}},
    {id:'sobrio', name:'Sobrio', set:{theme:'default', palette:'slate', accent:null, veil:'accent', glass:'solid', wash:'none', font:'default', radius:'normal', density:'compact', tint:'none'}}
  ];
  /* Fondo, panel y tinta de cada tema y tono (los mismos de appearance.css), para las muestras. */
  var TONES = {
    light: {'default':['#EBEBED', '#FFFFFF'], warm:['#ECE6DC', '#FFFDFA'], cool:['#E2E9F1', '#FFFFFF'], slate:['#DFE2EA', '#FFFFFF'], sage:['#E3EAE2', '#FDFFFC'], rose:['#F0E3E6', '#FFFDFD']},
    dark: {'default':['#08080A', '#17171B'], warm:['#0F0C0A', '#1C1815'], cool:['#080B10', '#141920'], slate:['#0D0E12', '#181A20'], sage:['#080C09', '#141A16'], rose:['#0F090B', '#1D1518']}
  };
  var CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var FROM_SETTINGS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>';

  var tr = WorkhubPlugin.translations({en:{
    'Apariencia':'Appearance',
    'Guardando…':'Saving…',
    'Guardado':'Saved',
    'No se pudo guardar':'Could not save',
    'No se pudo guardar: {error}':'Could not save: {error}',
    'Volver al original':'Back to original',
    'Deshacer':'Undo',
    'Apartados':'Sections',
    'Forma':'Shape',
    'Guardar este tema':'Save this theme',
    'Al azar':'Surprise me',
    'Nombre del tema':'Theme name',
    'Guardar':'Save',
    'Cancelar':'Cancel',
    'Mi tema':'My theme',
    'Quitar {name}':'Remove {name}',
    'Vista en vivo':'Live view',
    'Tareas':'Tasks',
    'Clientes':'Clients',
    'Tablero':'Board',
    'Lista':'List',
    'Nueva tarea':'New task',
    'Nuevo cliente':'New client',
    'Pendiente':'To do',
    'En proceso':'In progress',
    'Completada':'Done',
    'Renovar el dominio':'Renew the domain',
    'Caduca esta semana.':'Expires this week.',
    'Fotos de la carta':'Menu photos',
    'Migrar el correo':'Move the email',
    'Avisar antes al equipo.':'Tell the team first.',
    'Maquetar la portada':'Lay out the home page',
    'Revisar los textos':'Review the copy',
    'Logotipo en negativo':'Reversed logo',
    'Cambiar el horario':'Update opening hours',
    'Los sábados abren.':'They open on Saturdays.',
    'Pasarela de pago':'Payment gateway',
    'Copia de seguridad':'Backup',
    'Hoy':'Today',
    '2 ene':'Jan 2',
    '8 ene':'Jan 8',
    '22 dic':'Dec 22',
    'Temas':'Themes',
    'Aurora':'Aurora',
    'Medianoche':'Midnight',
    'Atardecer':'Sunset',
    'Bosque':'Forest',
    'Papel':'Paper',
    'Terminal':'Terminal',
    'Sobrio':'Plain',
    'Océano':'Ocean',
    'Orquídea':'Orchid',
    'Kanlane':'Kanlane',
    'Color':'Color',
    'Tema':'Theme',
    'Acento':'Accent',
    'El de Ajustes':'From Settings',
    'Ajustes':'Settings',
    'Claro':'Light',
    'Oscuro':'Dark',
    'Sistema':'System',
    'Azul':'Blue',
    'Añil':'Indigo',
    'Violeta':'Violet',
    'Rosa':'Pink',
    'Rojo':'Red',
    'Naranja':'Orange',
    'Ámbar':'Amber',
    'Verde':'Green',
    'Turquesa':'Teal',
    'Celeste':'Sky',
    'Pizarra':'Slate',
    'Gris':'Gray',
    'Otro color':'Other color',
    'Fondo':'Background',
    'Tono':'Tone',
    'Cálido':'Warm',
    'Frío':'Cool',
    'Salvia':'Sage',
    'Rosado':'Rose',
    'Luz de color':'Colored light',
    'Sin luz':'None',
    'Del acento':'From accent',
    'Dos colores':'Two colors',
    'Esquina superior':'Top corner',
    'Esquina inferior':'Bottom corner',
    'Intensidad':'Strength',
    'Suave':'Soft',
    'Normal':'Normal',
    'Fuerte':'Strong',
    'Cristal':'Glass',
    'No':'Off',
    'Esquinas':'Corners',
    'Rectas':'Sharp',
    'Normales':'Normal',
    'Redondas':'Round',
    'Espacio':'Spacing',
    'Compacto':'Compact',
    'Amplio':'Roomy',
    'Fichas':'Tiles',
    'Sin color':'No color',
    'Vivas':'Vivid',
    'Suaves':'Soft',
    'Letra':'Font',
    'Del equipo':'System',
    'Clásica':'Serif',
    'De código':'Monospaced',
    'Tamaño':'Size',
    'Pequeña':'Small',
    'Mediana':'Medium',
    'Grande':'Large',
    'Menú':'Menu',
    'Al lado':'Side',
    'Arriba':'Top',
    'Animaciones':'Animations',
    'Conectando con Kanlane…':'Connecting to Kanlane…',
    'Este plugin se abre desde Kanlane (sección Plugins).':'This plugin opens from Kanlane (Plugins section).',
    'No se pudo conectar con Kanlane: {error}':'Could not connect to Kanlane: {error}'
  }});

  var app = document.getElementById('app');
  document.getElementById('status').textContent = tr('Conectando con Kanlane…');
  var wh = null;
  var look = norm({});
  var persisted = null;
  var writeVersion = 0;
  var lastState = 'saved';
  var tab = 'themes';
  var page = 'board';
  var past = [];      /* aspectos anteriores, para deshacer */
  var mine = [];      /* temas propios: [{id, name, set}] */
  var last = null;    /* lo último que se mandó guardar */
  var naming = false; /* se está poniendo nombre a un tema */

  function hex(v, fallback){
    return /^#[0-9a-fA-F]{6}$/.test(v || '') ? v.toUpperCase() : fallback;
  }
  function pick(list, v, fallback){
    return list.indexOf(v) !== -1 ? v : fallback;
  }

  /* Lo guardado puede venir de una versión anterior (sin cristal, velo ni movimiento). Hasta la
     2.0 «normal» era lo de serie y se guardaba siempre: sin la marca rev, pasa a lo de serie de
     ahora (sólido y sin velo), salvo el velo de quien eligió sus propios colores. */
  function norm(v){
    v = v && typeof v === 'object' ? v : {};
    var old = v.rev !== 2;
    var ownVeil = !!v.veil && v.veil !== 'accent';
    return {
      theme: pick(THEMES, v.theme, 'default'),
      palette: pick(PALETTES, v.palette, 'default'),
      accent: hex(v.accent, null),
      veil: v.veil === 'custom' || VEILS[v.veil] ? v.veil : 'accent',
      veilA: hex(v.veilA, '#9B4DFF'),
      veilB: hex(v.veilB, '#0EA5A4'),
      rev: 2,
      glass: old && v.glass === 'normal' ? 'solid' : pick(GLASSES, v.glass, 'solid'),
      wash: old && v.wash === 'normal' && !ownVeil ? 'none' : pick(WASHES, v.wash, 'none'),
      nav: pick(NAVS, v.nav, 'default'),
      font: pick(FONTS, v.font, 'default'),
      textSize: pick(TEXT_SIZES, v.textSize, 'normal'),
      radius: pick(RADII, v.radius, 'normal'),
      density: pick(DENSITIES, v.density, 'normal'),
      motion: pick(MOTIONS, v.motion, 'normal'),
      tint: pick(TINTS, v.tint, 'normal')
    };
  }

  function veilColors(l){
    if(l.veil === 'custom') return [l.veilA, l.veilB];
    return VEILS[l.veil] || null;
  }

  function apply(){
    return wh.ui.setAppearance({
      theme: look.theme === 'default' ? null : look.theme,
      palette: look.palette,
      accent: look.accent,
      veil: veilColors(look),
      glass: look.glass,
      wash: look.wash,
      nav: look.nav === 'default' ? null : look.nav,
      font: look.font,
      textSize: look.textSize,
      radius: look.radius,
      density: look.density,
      motion: look.motion,
      tint: look.tint
    });
  }

  function same(a, b){ return JSON.stringify(a) === JSON.stringify(b); }

  /* undo: es un paso atrás, así que no se apunta como cambio. */
  function save(focusKey, undo){
    look = norm(look);
    if(same(look, persisted) && lastState === 'saved'){ draw(focusKey); return; }
    if(!undo && last && !same(last, look)) past = past.concat(last).slice(-40);
    last = look = norm(look);
    var next = look;
    var version = ++writeVersion;
    lastState = 'saving';
    draw(focusKey);
    wh.storage.set('look', next).then(function(){
      persisted = next;
      if(version === writeVersion) setStatus('saved');
    }).catch(function(err){
      if(version === writeVersion){ last = look = norm(persisted); lastState = 'error'; draw(); }
      wh.ui.toast(tr('No se pudo guardar: {error}', {error:err.message}), {type:'error'});
    });
  }

  function statusText(state){
    return tr(state === 'saving' ? 'Guardando…' : state === 'error' ? 'No se pudo guardar' : 'Guardado');
  }

  function setStatus(state){
    lastState = state;
    var el = document.getElementById('saveStatus');
    if(el){ el.textContent = statusText(state); el.className = 'save-status' + (state === 'error' ? ' is-error' : ''); }
  }

  /* ---------- Piezas ---------- */

  function esc(s){
    return String(s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]; });
  }

  function scheme(theme){
    return theme === 'light' || theme === 'dark' ? theme : document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  /* Un ajuste con su nombre y, enfrente, lo elegido (o el control que se le pase). */
  function field(name, value, body, side){
    return '<div class="field" role="group" aria-label="' + tr(name) + '"><div class="field-head"><h3>' + tr(name) + '</h3>' + (side || '<span class="now">' + tr(value) + '</span>') + '</div>' + (body || '') + '</div>';
  }

  function attrs(name, value, label){
    var on = look[name] === value;
    return 'type="button" data-set="' + name + '" data-value="' + value + '" aria-pressed="' + on + '"' + (label ? ' aria-label="' + tr(label) + '" title="' + tr(label) + '"' : '');
  }

  function seg(name, title, options){
    return '<div class="seg" role="group" aria-label="' + tr(title) + '">' + options.map(function(o){
      return '<button ' + attrs(name, o[0]) + '>' + tr(o[1]) + '</button>';
    }).join('') + '</div>';
  }

  /* Opciones que se eligen viéndolas: un dibujo y su nombre. */
  function tiles(name, options, draw){
    return '<div class="tiles">' + options.map(function(o){
      return '<button class="tile" ' + attrs(name, o[0]) + '><span class="tile-art" aria-hidden="true">' + draw(o[0]) + '</span><span>' + tr(o[1]) + '</span></button>';
    }).join('') + '</div>';
  }

  /* Miniatura de Kanlane con un aspecto: el menú, la cabecera y tres fichas. */
  function mini(set){
    var s = scheme(set.theme), tone = TONES[s][set.palette], ink = s === 'dark' ? '#F4F4F5' : '#18181B';
    var light = VEILS[set.veil] || [set.accent || '#71717A', set.accent || '#71717A'];
    return '<span class="mini is-' + set.font + '" aria-hidden="true" style="--m-bg:' + tone[0] + ';--m-panel:' + tone[1] + ';--m-ink:' + ink + ';--m-acc:' + (set.accent || ink) +
      ';--m-l1:' + light[0] + ';--m-l2:' + light[1] + ';--m-wash:' + {none:0, soft:22, normal:40, strong:62}[set.wash] + '%;--m-r:' + {sharp:2, normal:6, round:10}[set.radius] +
      'px;--m-gap:' + {compact:4, normal:6, comfortable:9}[set.density] + 'px;--m-tint:' + {none:0, normal:16, strong:36}[set.tint] + '%;--m-glass:' + {solid:100, soft:88, normal:70, strong:48}[set.glass] + '%">' +
      '<span class="mini-side"><i></i><i></i><i></i></span><span class="mini-main"><span class="mini-head">Aa<i></i></span><span class="mini-tiles"><i></i><i></i><i></i></span></span></span>';
  }

  function pickKeys(from){
    var set = {};
    PRESET_KEYS.forEach(function(k){ set[k] = from[k]; });
    return set;
  }

  /* Los temas propios recuerdan también sus dos colores de luz. */
  function isActive(t){
    return PRESET_KEYS.every(function(k){ return look[k] === t.set[k]; }) &&
      (t.set.veil !== 'custom' || (look.veilA === t.set.veilA && look.veilB === t.set.veilB));
  }

  function themes(){
    var known = PRESETS.concat(mine).some(isActive);
    var tile = function(t, own){
      return '<div class="theme' + (own ? ' is-mine' : '') + '"><button type="button" data-theme-id="' + esc(t.id) + '" aria-pressed="' + isActive(t) + '">' + mini(t.set) + '<span>' + (own ? esc(t.name) : tr(t.name)) + '</span></button>' +
        (own ? '<button type="button" class="drop" data-drop="' + esc(t.id) + '" aria-label="' + esc(tr('Quitar {name}', {name:t.name})) + '">' + ICONS.close + '</button>' : '') + '</div>';
    };
    var foot = naming
      ? '<form class="naming" id="naming"><input id="themeName" maxlength="24" autocomplete="off" aria-label="' + tr('Nombre del tema') + '" value="' + esc(tr('Mi tema')) + '"><button class="btn is-main">' + tr('Guardar') + '</button><button type="button" class="btn" id="namingCancel">' + tr('Cancelar') + '</button></form>'
      : '<div class="theme-tools"><button type="button" class="btn" id="random">' + ICONS.dice + tr('Al azar') + '</button>' + (known || mine.length >= 12 ? '' : '<button type="button" class="btn" id="keep">' + ICONS.plus + tr('Guardar este tema') + '</button>') + '</div>';
    return foot + '<div class="themes">' + mine.map(function(t){ return tile(t, true); }).join('') + PRESETS.map(function(t){ return tile(t); }).join('') + '</div>';
  }

  /* Un aspecto al azar que combine: el acento manda y lo demás sale de listas que le van bien. */
  function shuffle(){
    var any = function(list){ return list[Math.floor(Math.random() * list.length)]; };
    var FIT = {'#2563EB':['cool', 'oceano'], '#4F46E5':['slate', 'orquidea'], '#9B4DFF':['slate', 'aurora'], '#DB2777':['rose', 'orquidea'], '#E5484D':['rose', 'atardecer'], '#E0492D':['warm', 'atardecer'], '#B45309':['warm', 'bosque'], '#0D8F6F':['sage', 'bosque'], '#0EA5A4':['sage', 'oceano'], '#0B84C6':['cool', 'oceano']};
    var accent = any(Object.keys(FIT).filter(function(c){ return c !== look.accent; }));
    look.accent = accent;
    look.theme = any(['light', 'light', 'dark']);
    look.palette = FIT[accent][0];
    look.veil = any([FIT[accent][1], 'accent']);
    look.wash = any(['none', 'soft', 'normal', 'strong']);
    look.glass = look.wash === 'none' ? 'solid' : any(['solid', 'soft', 'normal']);
    look.font = any(['default', 'default', 'default', 'system', 'serif']);
    look.radius = any(RADII);
    look.density = any(['compact', 'normal', 'normal', 'comfortable']);
    look.tint = any(TINTS);
  }

  function dot(on, attr, label, style, inner, cls){
    return '<button type="button" class="dot' + (cls ? ' ' + cls : '') + '" ' + attr + ' aria-pressed="' + on + '" aria-label="' + tr(label) + '" title="' + tr(label) + '" style="' + style + '">' + (on ? CHECK : inner || '') + '</button>';
  }

  function accents(){
    var own = !!look.accent && ACCENTS.indexOf(look.accent) === -1;
    return '<div class="dots">' + dot(!look.accent, 'data-accent=""', 'El de Ajustes', '', FROM_SETTINGS, 'is-plain') +
      ACCENTS.map(function(c, i){ return dot(look.accent === c, 'data-accent="' + c + '"', ACCENT_NAMES[i], '--c:' + c); }).join('') +
      '<label class="dot is-any' + (own ? ' is-on' : '') + '" title="' + tr('Otro color') + '"' + (own ? ' style="--c:' + look.accent + '"' : '') + '>' + (own ? CHECK : '') + '<input type="color" id="customAccent" aria-label="' + tr('Otro color') + '" value="' + (look.accent || '#2563EB') + '"></label></div>';
  }

  function accentName(){
    var i = ACCENTS.indexOf(look.accent);
    return !look.accent ? 'El de Ajustes' : i === -1 ? look.accent : ACCENT_NAMES[i];
  }

  var TONE_NAMES = {'default':'Gris', warm:'Cálido', cool:'Frío', slate:'Pizarra', sage:'Salvia', rose:'Rosado'};
  function tones(){
    var set = TONES[scheme(look.theme)];
    return '<div class="dots">' + PALETTES.map(function(k){
      return dot(look.palette === k, 'data-set="palette" data-value="' + k + '"', TONE_NAMES[k], '--t1:' + set[k][0] + ';--t2:' + set[k][1], '', 'is-tone');
    }).join('') + '</div>';
  }

  /* La luz son dos ajustes guardados (wash, cuánta; veil, de qué color) que aquí se eligen juntos. */
  function lightName(){
    return look.wash === 'none' ? 'Sin luz' : look.veil === 'accent' ? 'Del acento' : look.veil === 'custom' ? 'Dos colores' : VEIL_NAMES[look.veil];
  }
  function lights(){
    var has = look.wash !== 'none', acc = look.accent || 'var(--accent-solid)';
    var one = function(key, label, c1, c2){ return dot(has && look.veil === key, 'data-light="' + key + '"', label, '--c1:' + c1 + ';--c2:' + c2, '', 'is-duo'); };
    var html = '<div class="dots">' + dot(!has, 'data-light=""', 'Sin luz', '', '', 'is-none') + one('accent', 'Del acento', acc, 'var(--surface)') +
      Object.keys(VEILS).map(function(k){ return one(k, VEIL_NAMES[k], VEILS[k][0], VEILS[k][1]); }).join('') + one('custom', 'Dos colores', look.veilA, look.veilB) + '</div>';
    if(has && look.veil === 'custom'){
      html += '<div class="pair">' + [['veilA', 'Esquina superior'], ['veilB', 'Esquina inferior']].map(function(v){
        return '<label><span class="dot" style="--c:' + look[v[0]] + '"><input type="color" id="' + v[0] + '" value="' + look[v[0]] + '"></span>' + tr(v[1]) + '</label>';
      }).join('') + '</div>';
    }
    return html;
  }

  function bars(n){ return Array(n + 1).join('<i></i>'); }

  var svg = function(d){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var ICONS = {
    themes: svg('<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
    color: svg('<path d="M12 3.5s6.5 6.6 6.5 11a6.5 6.5 0 0 1-13 0c0-4.400 6.500-11 6.500-11Z"/>'),
    bg: svg('<rect x="3.500" y="4.500" width="17" height="15" rx="3.500"/><path d="M4 16.500 9 12l4 3.500 3-2.500 4.200 3.700"/><circle cx="15.500" cy="8.800" r="1.200"/>'),
    form: svg('<path d="M4 20v-7a9 9 0 0 1 9-9h7"/><path d="M10.500 20v-5a4.500 4.500 0 0 1 4.500-4.500h5"/>'),
    font: svg('<path d="M4 18.500 9 5.500l5 13M5.700 14.200h6.600"/><path d="M20.300 12.500v6"/><circle cx="17.800" cy="15.500" r="2.500"/>'),
    undo: svg('<path d="M8.500 5 4 9.500 8.500 14"/><path d="M4.500 9.500H14a5.500 5.500 0 0 1 0 11h-3"/>'),
    dice: svg('<path d="M3.500 7h3.200c1.300 0 2.400.700 3.100 1.800l3.900 6.400A3.600 3.600 0 0 0 16.800 17h3.700M3.500 17h3.200c1.300 0 2.400-.700 3.100-1.800M13.700 8.800A3.600 3.600 0 0 1 16.800 7h3.700"/><path d="m18 4.500 2.500 2.500L18 9.500M18 14.500l2.500 2.500-2.500 2.500"/>'),
    plus: svg('<path d="M12 5.500v13M5.500 12h13"/>'),
    close: svg('<path d="m7.500 7.500 9 9M16.500 7.500l-9 9"/>'),
    board: svg('<rect x="4" y="4.500" width="16" height="15" rx="2.500"/><path d="M9.500 4.500v15M14.700 4.500v15"/>'),
    clients: svg('<rect x="3.500" y="7.500" width="17" height="12" rx="2.500"/><path d="M9 7.500V6a1.500 1.500 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 6v1.500M3.500 12.500h17"/>')
  };
  var TABS = [['themes', 'Temas'], ['color', 'Color'], ['bg', 'Fondo'], ['form', 'Forma'], ['font', 'Letra']];

  /* ---------- Vista en vivo ----------
     Se monta una vez; después solo cambian sus variables, y así las transiciones se ven. data-go: el
     apartado que se abre al pulsar esa parte. Con el teclado se llega a todo por los apartados. */
  function go(where, name){ return ' data-go="' + where + '" data-tip="' + tr(name) + '"'; }

  function stage(){
    var card = function(hue, who, what, note, when, late){
      return '<div class="pv-card"' + go('form', 'Forma') + '><small><i style="--h:' + hue + '"></i>' + who + '</small><b>' + tr(what) + '</b>' + (note ? '<p>' + tr(note) + '</p>' : '') + '<em' + (late ? ' class="is-late"' : '') + '>' + tr(when) + '</em></div>';
    };
    var col = function(name, n, color, cards){ return '<div class="pv-col"><h5><i style="background:' + color + '"></i>' + tr(name) + '<span>' + n + '</span></h5>' + cards + '</div>'; };
    var client = function(hue, name, web, mail, people){
      return '<div class="pv-tile"' + go('color', 'Fichas') + ' style="--h:' + hue + '"><b>' + name + '</b><span>' + web + '</span><span>' + mail + '</span><div>' + people.map(function(p){ return '<u>' + p + '</u>'; }).join('') + '</div></div>';
    };
    var link = function(key, name){ return '<button type="button" data-page="' + key + '">' + ICONS[key] + '<span>' + tr(name) + '</span></button>'; };
    return '<section class="stage" id="stage" aria-label="' + tr('Vista en vivo') + '"' + go('bg', 'Fondo') + '>' +
      '<div class="pv-side"' + go('form', 'Menú') + '><strong><i></i>Kanlane</strong><nav>' + link('board', 'Tareas') + link('clients', 'Clientes') + '</nav></div>' +
      '<div class="pv-main"><header><h4' + go('font', 'Letra') + '><span data-view="board">' + tr('Tareas') + '</span><span data-view="clients">' + tr('Clientes') + '</span></h4>' +
        '<span class="pv-seg" data-view="board"><i>' + tr('Tablero') + '</i><i>' + tr('Lista') + '</i></span>' +
        '<span class="pv-cta"' + go('color', 'Acento') + '><span data-view="board">' + tr('Nueva tarea') + '</span><span data-view="clients">' + tr('Nuevo cliente') + '</span></span></header>' +
      '<div class="pv-board" data-view="board" aria-hidden="true">' +
        col('Pendiente', 3, '#8B8B94', card(92, 'Aceros del Norte', 'Renovar el dominio', 'Caduca esta semana.', 'Hoy', true) + card(24, 'Hotel Miramar', 'Fotos de la carta', '', '8 ene') + card(212, 'Clínica Sonrisa', 'Cambiar el horario', 'Los sábados abren.', '8 ene')) +
        col('En proceso', 3, '#2F7BFF', card(328, 'Bodegas Larrañaga', 'Migrar el correo', 'Avisar antes al equipo.', '2 ene') + card(265, 'Estudio Arce', 'Maquetar la portada', '', '8 ene') + card(172, 'Óptica Central', 'Pasarela de pago', '', '8 ene')) +
        col('Completada', 3, '#1FA855', card(212, 'Clínica Sonrisa', 'Revisar los textos', '', '22 dic') + card(172, 'Óptica Central', 'Logotipo en negativo', '', '22 dic') + card(92, 'Aceros del Norte', 'Copia de seguridad', '', '22 dic')) + '</div>' +
      '<div class="pv-clients" data-view="clients" aria-hidden="true">' +
        client(92, 'Aceros del Norte', 'acerosnorte.es', '943 000 101', ['Iker', 'Marta']) + client(328, 'Bodegas Larrañaga', 'larranaga.wine', '945 000 202', ['Jon']) +
        client(212, 'Clínica Sonrisa', 'sonrisa.es', '944 000 303', ['Ana']) + client(24, 'Hotel Miramar', 'miramar.com', '971 000 505', ['Carlos']) +
        client(265, 'Estudio Arce', 'estudioarce.com', '948 000 707', ['Elena']) + client(172, 'Óptica Central', 'opticacentral.es', '948 000 606', ['Rosa']) + '</div></div></section>';
  }

  var FONTS_CSS = {'default':"'Geist',sans-serif", system:'system-ui,sans-serif', serif:'Georgia,serif', mono:"'Geist Mono',monospace"};

  /* Pinta la vista en vivo con el aspecto (los mismos valores que appearance.css y panels.css). */
  function paint(){
    var el = document.getElementById('stage'), s = scheme(look.theme), tone = TONES[s][look.palette];
    var acc = look.accent || 'var(--accent-solid)', light = veilColors(look) || [look.accent || '#71717A', look.accent || '#71717A'];
    var vars = {
      bg:tone[0], panel:tone[1], ink:s === 'dark' ? '#EDEDF0' : '#17181C', acc:acc, on:look.accent ? onAccent(look.accent) : 'var(--accent-ink)',
      l1:light[0], l2:light[1], wash:{none:0, soft:9, normal:18, strong:34}[look.wash] + '%',
      solid:{solid:100, soft:86, normal:62, strong:34}[look.glass] + '%', r:{sharp:6, normal:16, round:25}[look.radius] + 'px', rs:{sharp:3, normal:9, round:14}[look.radius] + 'px',
      gap:{compact:6, normal:11, comfortable:18}[look.density] + 'px', pad:{compact:8, normal:12, comfortable:17}[look.density] + 'px',
      tint:{none:0, normal:10, strong:25}[look.tint] + '%', l:s === 'dark' ? '62%' : '52%', ts:{small:.93, normal:1, large:1.1}[look.textSize], font:FONTS_CSS[look.font], late:s === 'dark' ? '#FF5C5C' : '#DC2626'
    };
    Object.keys(vars).forEach(function(k){ el.style.setProperty('--p-' + k, vars[k]); });
    el.className = 'stage is-' + page + (look.nav === 'top' ? ' is-top' : '') + (look.motion === 'reduced' ? ' is-still' : '');
    each('[data-page]', function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-page') === page); });
  }

  /* Tinta que se lee sobre un acento (como SettingsModel.customAccent). */
  function onAccent(c){
    var n = [1, 3, 5].map(function(i){ return parseInt(c.slice(i, i + 2), 16); });
    return (0.299 * n[0] + 0.587 * n[1] + 0.114 * n[2]) / 255 > 0.62 ? '#0A0A0C' : '#FFFFFF';
  }

  /* ---------- Controles ---------- */

  function section(){
    if(tab === 'color') return field('Tema', '', tiles('theme', [['default', 'Ajustes'], ['light', 'Claro'], ['dark', 'Oscuro'], ['system', 'Sistema']], function(v){ return v === 'default' ? FROM_SETTINGS : '<b class="a-theme is-' + v + '">' + bars(2) + '</b>'; }), ' ') +
      field('Acento', accentName(), accents()) +
      field('Fichas', '', tiles('tint', [['none', 'Sin color'], ['normal', 'Suaves'], ['strong', 'Vivas']], function(v){ return '<b class="a-tint is-' + v + '">' + bars(2) + '</b>'; }), ' ');
    if(tab === 'bg') return field('Tono', TONE_NAMES[look.palette], tones()) + field('Luz de color', lightName(), lights()) +
      (look.wash === 'none' ? '' : field('Intensidad', '', seg('wash', 'Intensidad', [['soft', 'Suave'], ['normal', 'Normal'], ['strong', 'Fuerte']]), ' ')) +
      field('Cristal', '', seg('glass', 'Cristal', [['solid', 'No'], ['soft', 'Suave'], ['normal', 'Normal'], ['strong', 'Fuerte']]), ' ');
    if(tab === 'form') return field('Esquinas', '', tiles('radius', [['sharp', 'Rectas'], ['normal', 'Normales'], ['round', 'Redondas']], function(v){ return '<b class="a-corner is-' + v + '"></b>'; }), ' ') +
      field('Espacio', '', tiles('density', [['compact', 'Compacto'], ['normal', 'Normal'], ['comfortable', 'Amplio']], function(v){ return '<b class="a-gap is-' + v + '">' + bars(4) + '</b>'; }), ' ') +
      field('Menú', '', tiles('nav', [['default', 'Ajustes'], ['side', 'Al lado'], ['top', 'Arriba']], function(v){ return v === 'default' ? FROM_SETTINGS : '<b class="a-nav is-' + v + '">' + bars(2) + '</b>'; }), ' ') +
      field('Animaciones', '', '', '<button type="button" class="switch" role="switch" id="motion" aria-label="' + tr('Animaciones') + '" aria-checked="' + (look.motion === 'normal') + '"><i></i></button>');
    if(tab === 'font') return '<div class="fonts">' + [['default', 'Kanlane'], ['system', 'Del equipo'], ['serif', 'Clásica'], ['mono', 'De código']].map(function(o){
      return '<button class="font a-font is-' + o[0] + '" ' + attrs('font', o[0]) + '><b>Aa</b><span>' + tr(o[1]) + '</span></button>';
    }).join('') + '</div>' + field('Tamaño', '', seg('textSize', 'Tamaño', [['small', 'Pequeña'], ['normal', 'Mediana'], ['large', 'Grande']]), ' ');
    return themes();
  }

  function show(where, focus){
    tab = where; naming = false;
    var body = document.querySelector('.controls');
    draw(focus ? '[data-tab="' + where + '"]' : '');
    if(body) document.querySelector('.controls').scrollTop = 0;
  }

  /* Primera vez: el armazón. */
  function render(){
    app.innerHTML = '<h1 class="sr">' + tr('Apariencia') + '</h1><div class="editor">' + stage() + '<section class="inspector" id="inspector"></section></div>';
    var el = document.getElementById('stage');
    el.addEventListener('click', function(ev){
      var link = ev.target.closest('[data-page]'), part = ev.target.closest('[data-go]');
      if(link){ page = link.getAttribute('data-page'); paint(); return; }
      if(part) show(part.getAttribute('data-go'));
    });
    el.addEventListener('pointerover', function(ev){
      var part = ev.target.closest('[data-go]');
      if(part) el.setAttribute('data-label', part.getAttribute('data-tip'));
    });
    /* «Ajustes» y «Sistema» dependen del tema de Kanlane, que llega después. */
    new MutationObserver(function(){ if(!naming) draw(); }).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
    draw();
  }

  function draw(focusKey){
    paint();
    var box = document.getElementById('inspector'), old = box.querySelector('.controls'), top = old ? old.scrollTop : 0;
    var original = same(look, norm({}));
    box.innerHTML = '<div class="tabs" role="tablist" aria-label="' + tr('Apartados') + '">' + TABS.map(function(t){
        var on = t[0] === tab;
        return '<button type="button" role="tab" id="tab-' + t[0] + '" data-tab="' + t[0] + '" aria-selected="' + on + '" aria-controls="controls" tabindex="' + (on ? 0 : -1) + '">' + ICONS[t[0]] + '<span>' + tr(t[1]) + '</span></button>';
      }).join('') + '</div><div class="controls" id="controls" role="tabpanel" aria-labelledby="tab-' + tab + '">' + section() + '</div>' +
      '<footer><span class="save-status' + (lastState === 'error' ? ' is-error' : '') + '" id="saveStatus" role="status">' + statusText(lastState) + '</span>' +
      (original ? '' : '<button type="button" class="btn" id="reset">' + tr('Volver al original') + '</button>') +
      '<button type="button" class="btn is-icon" id="undo" aria-label="' + tr('Deshacer') + '" title="' + tr('Deshacer') + '"' + (past.length ? '' : ' disabled') + '>' + ICONS.undo + '</button></footer>';
    box.querySelector('.controls').scrollTop = top;
    wire();
    /* Al repintar se conserva el foco en el control que se acaba de usar (teclado). */
    if(focusKey){
      var again = document.querySelector(focusKey);
      if(again) again.focus({preventScroll:true});
    }
  }

  function byId(id, event, fn){
    var el = document.getElementById(id);
    if(el) el[event] = fn;
  }

  function saveMine(next){
    var before = mine;
    mine = next; naming = false;
    draw();
    wh.storage.user.set('themes', next).catch(function(err){
      mine = before; draw();
      wh.ui.toast(tr('No se pudo guardar: {error}', {error:err.message}), {type:'error'});
    });
  }

  function wire(){
    each('[data-tab]', function(b){
      b.onclick = function(){ show(b.getAttribute('data-tab'), true); };
      b.onkeydown = function(ev){
        var step = {ArrowRight:1, ArrowLeft:-1}[ev.key], at = TABS.map(function(t){ return t[0]; }).indexOf(tab);
        if(step){ ev.preventDefault(); show(TABS[(at + step + TABS.length) % TABS.length][0], true); }
      };
    });
    each('[data-theme-id]', function(b){
      b.onclick = function(){
        var id = b.getAttribute('data-theme-id'), t = PRESETS.concat(mine).filter(function(x){ return x.id === id; })[0];
        look = norm(look);
        Object.keys(t.set).forEach(function(k){ look[k] = t.set[k]; });
        save('[data-theme-id="' + id + '"]');
      };
    });
    each('[data-drop]', function(b){
      b.onclick = function(){ var id = b.getAttribute('data-drop'); saveMine(mine.filter(function(t){ return t.id !== id; })); };
    });
    byId('random', 'onclick', function(){ look = norm(look); shuffle(); save('#random'); });
    byId('keep', 'onclick', function(){ naming = true; draw('#themeName'); document.getElementById('themeName').select(); });
    byId('namingCancel', 'onclick', function(){ naming = false; draw('#keep'); });
    byId('naming', 'onsubmit', function(ev){
      ev.preventDefault();
      var set = pickKeys(look);
      if(set.veil === 'custom'){ set.veilA = look.veilA; set.veilB = look.veilB; }
      saveMine([{id:'mine-' + Date.now().toString(36), name:document.getElementById('themeName').value.trim() || tr('Mi tema'), set:set}].concat(mine));
    });
    byId('undo', 'onclick', function(){ if(past.length){ look = past[past.length - 1]; past = past.slice(0, -1); save('#undo', true); } });
    byId('motion', 'onclick', function(){ look = norm(look); look.motion = look.motion === 'normal' ? 'reduced' : 'normal'; save('#motion'); });
    each('[data-accent]', function(b){
      b.onclick = function(){ look = norm(look); look.accent = b.getAttribute('data-accent') || null; save('[data-accent="' + (look.accent || '') + '"]'); };
    });
    each('[data-set]', function(b){
      b.onclick = function(){
        var name = b.getAttribute('data-set'), value = b.getAttribute('data-value');
        look = norm(look);
        look[name] = value;
        if(name === 'tint') page = 'clients';
        else if(name === 'density') page = 'board';
        save('[data-set="' + name + '"][data-value="' + value + '"]');
      };
    });
    each('[data-light]', function(b){
      b.onclick = function(){
        var key = b.getAttribute('data-light');
        look = norm(look);
        if(!key) look.wash = 'none';
        else { look.veil = key; if(look.wash === 'none') look.wash = 'normal'; }
        save('[data-light="' + key + '"]');
      };
    });
    /* Mientras se arrastra en el selector de color solo se pinta la vista; se guarda al soltar. */
    [['customAccent', 'accent'], ['veilA', 'veilA'], ['veilB', 'veilB']].forEach(function(c){
      byId(c[0], 'oninput', function(ev){ look = norm(look); look[c[1]] = ev.target.value.toUpperCase(); paint(); });
      byId(c[0], 'onchange', function(ev){ look = norm(look); look[c[1]] = ev.target.value.toUpperCase(); save('#' + c[0]); });
    });
    byId('reset', 'onclick', function(){ look = norm({}); save('#undo'); });
  }

  function each(selector, fn){
    Array.prototype.forEach.call(document.querySelectorAll(selector), fn);
  }

  WorkhubPlugin.connect(MANIFEST).then(function(client){
    wh = client;
    return wh.storage.get('look');
  }).then(function(saved){
    look = norm(saved);
    persisted = last = look;
    if(wh.isBackground){
      apply().catch(function(err){ wh.ui.toast(tr('No se pudo conectar con Kanlane: {error}', {error:err.message}), {type:'error'}); });
      /* El panel guardó cambios: aplicarlos. */
      wh.on('storage', function(ev){
        if(ev.scope === 'project' && ev.key === 'look') wh.storage.get('look').then(function(v){ look = norm(v); return apply(); }).catch(function(err){ wh.ui.toast(tr('No se pudo conectar con Kanlane: {error}', {error:err.message}), {type:'error'}); });
      });
    } else {
      render();
      return wh.storage.user.get('themes').then(function(v){
        mine = (Array.isArray(v) ? v : []).filter(function(t){ return t && t.id && t.set; }).slice(0, 12).map(function(t){
          var full = norm(Object.assign({rev:2}, t.set)), set = pickKeys(full);
          if(set.veil === 'custom'){ set.veilA = full.veilA; set.veilB = full.veilB; }
          return {id:String(t.id), name:String(t.name || ''), set:set};
        });
        if(mine.length && !naming) draw();
      }).catch(function(){ /* sin temas propios se sigue igual */ });
    }
  }).catch(function(err){
    var status = document.getElementById('status');
    if(!status){ console.error(err); return; }
    status.textContent = err.message === 'not-in-workhub'
      ? tr('Este plugin se abre desde Kanlane (sección Plugins).')
      : tr('No se pudo conectar con Kanlane: {error}', {error:err.message});
  });
})();
