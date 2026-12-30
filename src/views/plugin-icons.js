/* Iconos de plugins. Un plugin elige uno por nombre en su manifiesto
   ("icon": "chart") y un tono de color ("color": 0–359). Son trazos SVG del
   mismo estilo que el resto de la interfaz; así ningún plugin puede inyectar
   imágenes o marcado propio en Kanlane. */
(function(){
  const PATHS = {
    puzzle: '<path d="M19.4 11H18V7a1 1 0 0 0-1-1h-4V4.6a2.1 2.1 0 1 0-4 0V6H5a1 1 0 0 0-1 1v3.6h1.4a2.1 2.1 0 1 1 0 4H4V19a1 1 0 0 0 1 1h3.6v-1.4a2.1 2.1 0 1 1 4 0V20H17a1 1 0 0 0 1-1v-4h1.4a2.1 2.1 0 1 0 0-4Z"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 16v-4M12 16V8M17 16v-7"/>',
    trending: '<path d="M22 7l-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    pie: '<path d="M21.2 15.9A10 10 0 1 1 8 2.8"/><path d="M22 12A10 10 0 0 0 12 2v10Z"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4M12 2v3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    check: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    kanban: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 7v7M12 7v4M16 7v9"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 6L2 7"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5Z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z"/>',
    tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z"/><path d="M7 7h.01"/>',
    wallet: '<path d="M20 12V8H6a2 2 0 0 1-2-2c0-1.1.9-2 2-2h12v4"/><path d="M4 6v12c0 1.1.9 2 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    bolt: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
    sparkles: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2Z"/><path d="M19 3v4M21 5h-4"/>',
    code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
    star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>'
  };

  function has(name){
    return Object.prototype.hasOwnProperty.call(PATHS, name);
  }

  function svg(name, size){
    const d = PATHS[has(name) ? name : 'puzzle'];
    const s = size || 20;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }

  /* Icono de cada plugin oficial: su dibujo de la tienda (plugin-scenes.js) en pequeño, macizo y con
     dos tonos del mismo color. Va siempre sobre el color del plugin (.plugin-tile). */
  const LOW = ' opacity=".48"';
  const block = (x, y, w, h, r, extra) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '"' + (extra || '') + '/>';
  const MARKS = {
    'workhub.informe': block(3, 4.5, 11, 5.6, 1.8) + block(15.2, 4.5, 5.8, 5.6, 1.8, LOW) + block(3, 12.6, 18, 2.6, 1.3) + block(3, 17.2, 11, 2.6, 1.3, LOW),
    'workhub.temporizador': Array.from({length:12}, (_, i) => '<rect x="10.9" y="1.6" width="2.2" height="4.6" rx="1.1" transform="rotate(' + i * 30 + ' 12 12)"' + (i > 8 ? LOW : '') + '/>').join('') + block(9.3, 9, 1.9, 6, .8) + block(12.8, 9, 1.9, 6, .8),
    'workhub.apariencia': '<path d="M9.7 4.2H7a4 4 0 0 0-4 4v7.6a4 4 0 0 0 4 4h2.7Z"/><path d="M14.3 4.2H17a4 4 0 0 1 4 4v7.6a4 4 0 0 1-4 4h-2.7Z"' + LOW + '/>' + block(11.1, 2, 1.8, 20, .9),
    'workhub.smartgp': block(3, 4, 5, 6.6, 1.7, LOW) + block(3, 12, 5, 8, 1.7) + block(9.5, 4, 5, 10, 1.7) + block(9.5, 15.4, 5, 4.6, 1.7, LOW) + block(16, 4, 5, 4.2, 1.7) + block(16, 9.6, 5, 10.4, 1.7, LOW)
  };

  /* El icono de un plugin: el suyo si es oficial (nadie más puede usar «workhub.») o el que eligió. */
  function ofPlugin(m, size){
    if(!Object.prototype.hasOwnProperty.call(MARKS, m.id)) return svg(m.icon, size);
    const s = Math.round((size || 16) * 1.12);
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="currentColor" stroke="none" aria-hidden="true">' + MARKS[m.id] + '</svg>';
  }

  Workhub.views.pluginIcons = {ofPlugin, names: Object.keys(PATHS), has, svg};
})();
