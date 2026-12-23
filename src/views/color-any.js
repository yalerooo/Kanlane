/* «Otro color»: el botón que acompaña a las muestras de color en toda la app y abre el selector
   del navegador para elegir cualquiera. */
(function(){
  const {esc, closest} = Workhub.utils.html;
  const HEX = /^#[0-9a-f]{6}$/i;

  /* Hexadecimal de un color guardado: #RRGGBB o la variable del tema de una muestra. */
  function toHex(color){
    const name = /^var\((--[\w-]+)\)$/.exec(color || '');
    const value = name ? getComputedStyle(document.documentElement).getPropertyValue(name[1]).trim() : String(color || '');
    return HEX.test(value) ? value : '#3B82F6';
  }

  Workhub.views.colorAny = {
    isHex(color){ return HEX.test(color || ''); },

    /* color: por dónde empieza el selector. selected: el color elegido no es ninguna muestra. */
    html(color, selected){
      const hex = toHex(color);
      const label = esc(Workhub.t('Otro color'));
      return '<label class="color-any' + (selected ? ' is-selected' : '') + '" style="--c:' + hex + '"><i aria-hidden="true"></i><span>' + label + '</span>' +
        '<input type="color" value="' + hex + '" aria-label="' + label + '"></label>';
    },

    /* onPick(color, done): mientras se arrastra (done = false) no hay que repintar las muestras,
       porque se cerraría el selector; al terminar (done = true), sí. */
    bind(host, onPick){
      const read = (ev, done) => {
        const input = closest(ev.target, '.color-any input');
        if(!input) return;
        ev.stopPropagation();
        const color = input.value.toUpperCase();
        const box = input.parentNode;
        box.classList.add('is-selected');
        box.style.setProperty('--c', color);
        onPick(color, done);
        if(!done) return;
        const now = host.querySelector('.color-any input');
        if(now && now !== input) now.focus();
      };
      host.addEventListener('input', (ev) => read(ev, false));
      host.addEventListener('change', (ev) => read(ev, true));
    }
  };
})();
