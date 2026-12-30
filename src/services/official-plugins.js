/* Plugins oficiales: viven en este mismo repositorio (carpeta plugins/) y se
   publican junto a la app. Su manifiesto se repite aquí para poder mostrarlos
   en el catálogo sin cargarlos; al abrirlos, el plugin envía el suyo y tienen
   que coincidir el id y los permisos. `tagline` es la frase de la tienda; la descripción entera
   está en la ficha. */
Workhub.services.officialPlugins = [
  {
    url: 'plugins/informe/index.html',
    tagline: 'Cómo va el trabajo, por cliente y por estado.',
    manifest: {
      id: 'workhub.informe',
      name: 'Informe de trabajo',
      version: '2.0.0',
      description: 'El estado del trabajo de cada cliente: lo abierto, lo vencido y lo terminado en 7, 30 o 90 días. Cópialo como texto o descárgalo en CSV.',
      author: 'Kanlane',
      icon: 'chart',
      color: 238,
      permissions: ['tasks:read', 'ui:extend']
    }
  },
  {
    url: 'plugins/temporizador/index.html',
    tagline: 'Cuánto tiempo lleva cada tarea.',
    manifest: {
      id: 'workhub.temporizador',
      name: 'Temporizador',
      version: '2.0.0',
      description: 'Cronómetro para cada tarea, con lo que llevas hoy, la semana en columnas y el total de cada cliente. También puedes añadir o corregir tiempos a mano.',
      author: 'Kanlane',
      icon: 'timer',
      color: 24,
      permissions: ['tasks:read', 'storage', 'ui:extend']
    }
  },
  {
    url: 'plugins/apariencia/index.html',
    tagline: 'Cambia los colores, la letra y el fondo.',
    manifest: {
      id: 'workhub.apariencia',
      name: 'Apariencia',
      version: '3.0.0',
      description: 'Temas listos y ajustes de cada proyecto: color, fondo, esquinas, espacio, fichas, letra y menú.',
      author: 'Kanlane',
      icon: 'sparkles',
      color: 328,
      permissions: ['appearance', 'storage']
    }
  },
  {
    url: 'plugins/smartgp/index.html',
    tagline: 'Apunta tus horas y míralas en un calendario.',
    manifest: {
      id: 'workhub.smartgp',
      name: 'Smart GP',
      version: '3.0.0',
      description: 'Anota las horas de cada tarea y mira el mes entero en columnas, por día y por proyecto.',
      author: 'Kanlane',
      icon: 'clock',
      color: 172,
      permissions: ['tasks:read', 'storage', 'ui:extend']
    }
  }
];
