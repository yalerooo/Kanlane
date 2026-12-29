/* Mosaico de fichas: lo que comparten Clientes y Contraseñas (Workhub.views.mosaic).
   - highlight: texto escapado con lo buscado resaltado.
   - keepFocus: volver a pintar sin perder el foco.
   - moveFocus: flechas de una ficha a otra y del buscador al mosaico.
   - boxes / slide: al buscar, cada ficha se desliza a su sitio nuevo.
   - morph: la ficha pulsada crece hasta ser la cabecera de la página, y al revés.
   Los estilos comunes (.cl-mosaic, .cl-tile, .cl-dock, .cl-hero) están en views/clients.css. */
(function(){
  const {esc, closest} = Workhub.utils.html;
  const TILE = '.cl-tile';
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-motion') === 'reduced';

  /* q: uno o varios textos ya pasados por ClientModel.fold. Se marca el primero que aparezca, sin
     distinguir tildes ni mayúsculas. */
  function highlight(text, q){
    const {fold, matches} = Workhub.models.ClientModel;
    const s = String(text || '');
    const hit = [].concat(q || []).find((w) => matches(s, w));
    if(!hit) return esc(s);
    /* Posición en el original de cada carácter del texto sin tildes. */
    let plain = '';
    const from = [];
    for(let i = 0; i < s.length; i++){
      const c = fold(s[i]);
      for(let k = 0; k < c.length; k++) from.push(i);
      plain += c;
    }
    const at = plain.indexOf(hit);
    /* Un teléfono escrito con otros espacios: se marca entero. */
    if(at === -1) return '<mark>' + esc(s) + '</mark>';
    const start = from[at], end = from[at + hit.length - 1] + 1;
    return esc(s.slice(0, start)) + '<mark>' + esc(s.slice(start, end)) + '</mark>' + esc(s.slice(end));
  }

  /* Al volver a pintar, el foco sigue en el mismo botón (cuando llega un cambio de otra persona,
     por ejemplo). attrs: atributos que identifican un botón, por orden; se usan todos los que tenga. */
  function keepFocus(root, attrs, paint){
    const el = document.activeElement;
    const keys = root.contains(el) ? attrs.filter((k) => el.hasAttribute(k)) : [];
    const sel = keys.length ? el.tagName + keys.map((k) => '[' + k + '="' + CSS.escape(el.getAttribute(k)) + '"]').join('') : '';
    paint();
    const next = sel && root.querySelector(sel);
    if(next) next.focus({preventScroll:true});
  }

  /* names: el botón principal de cada ficha, en orden. */
  function moveFocus(ev, names, search){
    if(!/^Arrow/.test(ev.key)) return;
    const vertical = ev.key === 'ArrowDown' || ev.key === 'ArrowUp';
    if(ev.target === search){
      if(vertical && names[0]){ ev.preventDefault(); names[0].focus(); }
      return;
    }
    const i = names.indexOf(document.activeElement);
    if(i === -1) return;
    ev.preventDefault();
    if(!vertical){
      const side = names[i + (ev.key === 'ArrowRight' ? 1 : -1)];
      if(side) side.focus();
      return;
    }
    const box = (el) => closest(el, TILE).getBoundingClientRect();
    const here = box(names[i]), dir = ev.key === 'ArrowDown' ? 1 : -1;
    const near = names.map((el) => ({el:el, b:box(el)})).filter((x) => (x.b.top - here.top) * dir > 8)
      .sort((a, b) => Math.abs(a.b.top - here.top) - Math.abs(b.b.top - here.top) || Math.abs(a.b.left - here.left) - Math.abs(b.b.left - here.left))[0];
    (near ? near.el : search).focus();
  }

  /* Dónde está cada ficha (por su data-key), para deslizarla después de pintar. Con menos
     movimiento, null. */
  function boxes(list){
    if(calm()) return null;
    const out = {};
    list.querySelectorAll(TILE).forEach((el) => { out[el.getAttribute('data-key')] = el.getBoundingClientRect(); });
    return out;
  }

  function slide(list, before){
    if(!before) return;
    list.querySelectorAll(TILE).forEach((el) => {
      const a = before[el.getAttribute('data-key')], b = el.getBoundingClientRect();
      if(b.top > window.innerHeight && (!a || a.top > window.innerHeight)) return;
      el.animate(a
        ? [{transform:'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px)'}, {transform:'none'}]
        : [{opacity:0, transform:'scale(.96)'}, {opacity:1, transform:'none'}],
      {duration:240, easing:'cubic-bezier(.2,.8,.2,1)'});
    });
  }

  /* piece(): la ficha o la cabecera que hay ahora; change() vuelve a pintar. Sin esa función del
     navegador, cambia sin más. */
  function morph(piece, change){
    const before = piece();
    if(!document.startViewTransition || !before || calm()){ change(); return; }
    before.style.viewTransitionName = 'cl-hero';
    let after = null;
    const vt = document.startViewTransition(() => {
      before.style.viewTransitionName = '';
      change();
      after = piece();
      if(after) after.style.viewTransitionName = 'cl-hero';
    });
    const end = () => { if(after) after.style.viewTransitionName = ''; };
    vt.ready.catch(() => {});
    vt.finished.then(end, end);
  }

  Workhub.views.mosaic = {highlight, keepFocus, moveFocus, boxes, slide, morph};
})();
