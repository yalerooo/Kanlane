/* Dibujo que un plugin de terceros puede llevar en la tienda (campo `scene` del manifiesto). No es
   una imagen ni marcado: es una lista de piezas nuestras, con colores y movimientos de una lista
   cerrada, que dibuja y anima Kanlane (src/views/plugin-scenes.js). Así cada plugin tiene el suyo y
   ninguno puede desentonar ni meter nada propio en la página. Guía: docs/PLUGINS.md. */
(function(){
  const W = 320, H = 152, MAX = 24;
  const COLORS = ['card', 'soft', 'mid', 'full', 'ink'];
  const MOVES = ['none', 'grow', 'pop', 'slide', 'draw', 'float', 'pulse', 'spin'];
  const FROM = ['left', 'right', 'up', 'down'];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  /* Campos de cada pieza: [mínimo, máximo, por defecto]. Sin valor por defecto, es obligatorio. */
  const X = [0, W], Y = [0, H];
  const TYPES = {
    block: {x:X, y:Y, w:[2, W], h:[2, H], r:[0, 40, 8]},
    circle: {x:X, y:Y, r:[2, 76]},
    ring: {x:X, y:Y, r:[6, 72], width:[2, 20, 8], value:[0.02, 1, 1]},
    line: {width:[2, 14, 5]},
    text: {x:X, y:Y, size:[10, 44, 24]},
    icon: {x:X, y:Y, size:[14, 72, 32]}
  };

  const fail = (msg) => ({error:msg});
  const bad = (i, field) => fail('El dibujo del plugin (scene) tiene un error en la pieza ' + (i + 1) + ': ' + field + '.');
  const num = (v) => typeof v === 'number' && isFinite(v);
  const round = (v) => Math.round(v * 100) / 100;

  function pick(raw, list, def){
    if(raw === undefined) return def;
    return list.indexOf(raw) === -1 ? null : raw;
  }

  /* Devuelve {scene} con solo lo conocido, o {error}. Sin undefined ni listas dentro de listas:
     se guarda tal cual en Firestore. */
  function validate(raw){
    const shapes = raw && typeof raw === 'object' ? raw.shapes : null;
    if(!Array.isArray(shapes) || shapes.length < 2 || shapes.length > MAX) return fail('El dibujo del plugin (scene) necesita entre 2 y ' + MAX + ' piezas.');
    const out = [];
    for(let i = 0; i < shapes.length; i++){
      const s = shapes[i];
      if(!s || typeof s !== 'object' || typeof s.type !== 'string' || !own(TYPES, s.type)) return bad(i, 'type');
      const o = {type:s.type};
      const fields = TYPES[s.type];
      for(const k of Object.keys(fields)){
        const [min, max, def] = fields[k];
        const v = s[k] === undefined ? def : s[k];
        if(!num(v) || v < min || v > max) return bad(i, k);
        o[k] = round(v);
      }
      if(s.type === 'line'){
        const p = s.points;
        if(!Array.isArray(p) || p.length < 4 || p.length > 24 || p.length % 2 || p.some((v, j) => !num(v) || v < 0 || v > (j % 2 ? H : W))) return bad(i, 'points');
        o.points = p.map(round);
      }
      if(s.type === 'text'){
        if(typeof s.text !== 'string' || !s.text.trim() || s.text.trim().length > 6) return bad(i, 'text');
        o.text = s.text.trim();
      }
      if(s.type === 'icon'){
        if(typeof s.name !== 'string' || !/^[a-z]{2,20}$/.test(s.name)) return bad(i, 'name');
        o.name = s.name;
      }
      o.color = pick(s.color, COLORS, s.type === 'text' ? 'ink' : 'mid');
      if(!o.color) return bad(i, 'color');
      o.move = pick(s.move, MOVES, 'none');
      if(!o.move || (o.move === 'draw' && ['ring', 'line', 'icon'].indexOf(s.type) === -1)) return bad(i, 'move');
      if(o.move === 'slide'){
        o.from = pick(s.from, FROM, 'down');
        if(!o.from) return bad(i, 'from');
      }
      out.push(o);
    }
    if(out.every((o) => o.move === 'none')) return fail('El dibujo del plugin (scene) tiene que moverse: pon «move» en alguna pieza.');
    return {scene:{shapes:out}};
  }

  Workhub.services.pluginScene = {validate, W, H, TYPES:Object.keys(TYPES), COLORS, MOVES};
})();
