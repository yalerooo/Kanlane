/* Logo de un proyecto: un icono de la lista ('i:cohete') o una imagen propia, reducida y guardada en el
   mismo documento del proyecto (data: URL). Sin logo se usan las iniciales del nombre.
   En un equipo lo escribe cualquier editor: aquí se comprueba siempre antes de pintarlo. */
(function(){
  /* Lado de la imagen guardada y tope de lo que ocupa (el documento se lee entero en cada arranque). */
  const SIDE = 128;
  const MAX = 60000;
  const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

  /* clave: [nombre, dibujo en una caja de 24]. La clave se guarda: no se cambia. */
  const ICONS = {
    maletin:['Maletín', '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12.5h18"/>'],
    edificio:['Edificio', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7.5h1.5M13.5 7.5H15M9 11.5h1.5M13.5 11.5H15M10 21v-4.5h4V21"/>'],
    casa:['Casa', '<path d="M4 11l8-7 8 7v7.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z"/><path d="M10 20v-6h4v6"/>'],
    tienda:['Tienda', '<path d="M4.5 4h15L21 9H3zM5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/>'],
    carrito:['Carrito', '<path d="M3 4h2.5l2.2 10.5h10L20 7.5H6.3"/><circle cx="9" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>'],
    camion:['Camión', '<path d="M3 6h11v11H3zM14 10h4l3 3.5V17h-7"/><circle cx="7.5" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'],
    herramienta:['Herramienta', '<path d="M14.5 6.5a4.5 4.5 0 0 1 5.8-1.3l-3 3 1.5 1.5 3-3a4.5 4.5 0 0 1-6 5.9L8.500 20a2.100 2.100 0 0 1-3-3l7.500-7.300a4.500 4.500 0 0 1 1.500-3.200z"/>'],
    codigo:['Código', '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>'],
    pantalla:['Pantalla', '<rect x="3" y="4" width="18" height="12.500" rx="2"/><path d="M12 16.500V20M8 20h8"/>'],
    movil:['Móvil', '<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>'],
    cohete:['Cohete', '<path d="M12 3c3.500 2.500 4.500 6.500 3.500 12h-7C7.500 9.500 8.500 5.500 12 3z"/><circle cx="12" cy="9.500" r="1.600"/><path d="M8.300 11.500L5 15v3l3.500-2M15.700 11.500L19 15v3l-3.500-2M12 18v3"/>'],
    bombilla:['Bombilla', '<path d="M9 17.500h6M10 20.500h4M8.500 14.500a6 6 0 1 1 7 0c-.6.500-.8 1.200-.8 3H9.300c0-1.800-.2-2.500-.8-3z"/>'],
    paleta:['Paleta', '<path d="M12 3a9 9 0 1 0 0 18c1.200 0 2-.9 2-2 0-1.300.7-2 2-2h1.500a3.500 3.500 0 0 0 3.500-3.500C21 7.700 17 3 12 3z"/><path d="M7.500 12h.01M9.500 7.800h.01M14.500 7.800h.01"/>'],
    camara:['Cámara', '<path d="M4 7.500h3.500L9 5h6l1.500 2.500H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.500a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.300"/>'],
    musica:['Música', '<path d="M9 17.500V5.500l11-2v12"/><circle cx="6.500" cy="17.500" r="2.500"/><circle cx="17.500" cy="15.500" r="2.500"/>'],
    megafono:['Megáfono', '<path d="M4 10v4h3l9 4.500v-13L7 10zM19 9.500a3.500 3.500 0 0 1 0 5M7 14l1.500 5.500H11L10 15.500"/>'],
    grafico:['Gráfico', '<path d="M4 4v16h16M8.500 16v-4M12.500 16V8M16.500 16v-6"/>'],
    libro:['Libro', '<path d="M12 6.500C10 5 7 4.500 3.500 4.500v13c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2v-13C17 4.500 14 5 12 6.500zM12 6.500v13"/>'],
    birrete:['Birrete', '<path d="M2.500 9.500L12 5l9.500 4.500L12 14zM6.500 11.500V16c1.500 1.500 3.500 2.200 5.500 2.200s4-.7 5.500-2.200v-4.500M21.500 9.500V15"/>'],
    corazon:['Corazón', '<path d="M12 20S4 15 4 9.200A4.200 4.200 0 0 1 12 7a4.200 4.200 0 0 1 8 2.200C20 15 12 20 12 20z"/>'],
    estrella:['Estrella', '<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z"/>'],
    hoja:['Hoja', '<path d="M5 19C4 10 9 4.500 20 4.500 20.500 15 15 20 8 18M5 20c1.500-4.500 4.500-7.500 9-9.500"/>'],
    mundo:['Mundo', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.500 2.500 3.700 5.500 3.700 9s-1.200 6.500-3.700 9c-2.500-2.500-3.700-5.500-3.700-9S9.500 5.500 12 3z"/>'],
    avion:['Avión', '<path d="M21 3L10.500 13.500M21 3l-6.500 18-4-7.500L3 9.500z"/>'],
    taza:['Taza', '<path d="M4 9h13v5.500a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10.500h1.500a2.500 2.500 0 0 1 0 5H17M8 3v2.500M12.500 3v2.500"/>'],
    escudo:['Escudo', '<path d="M12 3l7.500 3v5.500c0 4.500-3 7.700-7.500 9.500-4.500-1.800-7.500-5-7.500-9.500V6z"/><path d="M9 12l2.200 2.200L15.200 10"/>'],
    bandera:['Bandera', '<path d="M5 21V4.500c4-2 7 2 14 0v9c-7 2-10-2-14 0"/>']
  };

  const draw = (body) => '<svg class="project-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  const keyOf = (logo) => (typeof logo === 'string' && logo.slice(0, 2) === 'i:' ? logo.slice(2) : '');
  const has = (key) => Object.prototype.hasOwnProperty.call(ICONS, key);

  /* El logo si vale; si no, null (se pintan las iniciales). */
  function clean(logo){
    if(typeof logo !== 'string' || !logo) return null;
    if(has(keyOf(logo))) return logo;
    return logo.length <= MAX && IMAGE.test(logo) ? logo : null;
  }

  Workhub.models.ProjectLogo = {
    SIDE:SIDE,
    MAX:MAX,
    clean:clean,
    isImage:(logo) => IMAGE.test(clean(logo) || ''),
    /* [{logo, name, html}] para el selector. */
    icons:() => Object.keys(ICONS).map((k) => ({logo:'i:' + k, name:ICONS[k][0], html:draw(ICONS[k][1])})),

    /* Lo que va dentro del cuadrado del proyecto: imagen, icono o iniciales. */
    html(project){
      const logo = clean(project && project.logo);
      if(!logo) return Workhub.utils.html.esc(Workhub.utils.html.initials(project ? project.nombre : ''));
      if(has(keyOf(logo))) return draw(ICONS[keyOf(logo)][1]);
      return '<img class="project-logo" src="' + logo + '" alt="" draggable="false">';
    },

    /* Imagen elegida → data: URL pequeña. Se conserva la proporción (los logos no se recortan) y la
       transparencia. Se rechaza si el navegador no la puede leer. */
    fromFile(file){
      const bad = () => Object.assign(new Error('bad-image'), {code:'bad-image'});
      return new Promise((resolve, reject) => {
        if(!file || !/^image\//.test(file.type || '')){ reject(bad()); return; }
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onerror = () => { URL.revokeObjectURL(url); reject(bad()); };
        img.onload = () => {
          try{
            /* Un SVG sin medidas no dice cuánto ocupa: se toma como cuadrado. */
            const w = img.naturalWidth || SIDE, h = img.naturalHeight || SIDE;
            const k = SIDE / Math.max(w, h);
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(w * k));
            canvas.height = Math.max(1, Math.round(h * k));
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            let out = canvas.toDataURL('image/webp', 0.9);
            if(!clean(out)){
              /* Demasiado grande sin comprimir (navegadores sin WebP): JPEG sobre blanco. */
              ctx.globalCompositeOperation = 'destination-over';
              ctx.fillStyle = '#fff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              out = canvas.toDataURL('image/jpeg', 0.85);
            }
            if(clean(out)) resolve(out); else reject(bad());
          }catch(e){ reject(bad()); }
          URL.revokeObjectURL(url);
        };
        img.src = url;
      });
    }
  };
})();
