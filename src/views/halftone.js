/* Fondo de puntos de semitono, como el de una trama de imprenta (Workhub.views.halftone).
   La idea es la de «Halftone Dots» de Paper (shaders.paper.design/halftone-dots); aquí está escrito
   aparte y sin dependencias: en vez de una imagen, la trama dibuja unos pliegues que se mueven
   despacio. Cada punto es un vértice y su tamaño se calcula una vez, no por píxel, así que cuesta poco.
   - attach(canvas): empieza a pintar cuando el lienzo se ve y para cuando se oculta.
   El color es el `color` del lienzo en CSS. Con movimiento reducido, o sin tarjeta gráfica, se pinta
   una sola imagen; sin WebGL el lienzo queda vacío y se ve el fondo del CSS. */
(function(){
  const STEP = 11;        /* separación entre puntos, en px */
  const FRAME = 1000 / 30;

  const VERT = `
    attribute vec2 aPos;
    uniform vec2 uSize;
    uniform float uTime, uDpr, uStep;
    varying float vR;
    void main(){
      vec2 p = (aPos - .5 * uSize) / 430.;
      p += .55 * sin(p.yx * vec2(1.3, 1.7) + uTime * vec2(.16, -.12) + vec2(.4, 2.1));
      p += .24 * sin(p.yx * vec2(3.1, 2.6) + uTime * vec2(-.13, .19) + vec2(1.7, .3));
      float fold = p.x * 2.1 + p.y * 1.5;
      /* Un pliegue: sube poco a poco y cae de golpe, como una tela con la luz de lado. */
      float a = sin(fold + .55 * sin(fold + .8));
      float tone = smoothstep(-.95, 1., a) * (.78 + .22 * sin(p.y * 1.9 - p.x + uTime * .1));
      vR = mix(.07, .55, tone * tone) * uStep * uDpr;
      gl_Position = vec4((aPos / uSize * 2. - 1.) * vec2(1., -1.), 0., 1.);
      gl_PointSize = 2. * vR + 2.;
    }`;
  const FRAG = `
    precision mediump float;
    uniform vec3 uColor;
    varying float vR;
    void main(){
      float d = length(gl_PointCoord - .5) * (2. * vR + 2.);
      float a = clamp(vR + .5 - d, 0., 1.);
      gl_FragColor = vec4(uColor * a, a);
    }`;

  /* getComputedStyle da rgb(…) o, si sale de color-mix, color(srgb …) de 0 a 1. */
  function rgb(css){
    const n = (css.match(/[\d.]+(e-?\d+)?/g) || []).slice(0, 3).map(Number);
    return n.length < 3 ? [.5, .5, .5] : css.indexOf('color(') === 0 ? n : n.map((v) => v / 255);
  }

  /* Centros de los puntos, al tresbolillo y algo más allá del borde. */
  function lattice(w, h){
    const out = [], dy = STEP * Math.sqrt(3) / 2;
    for(let row = 0, y = 0; y < h + STEP; row++, y += dy){
      for(let x = row % 2 ? STEP / 2 : 0; x < w + STEP; x += STEP) out.push(x, y);
    }
    return new Float32Array(out);
  }

  function attach(canvas){
    const root = document.documentElement;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let gl = null, u = null, software = false, count = 0, width = 0, height = 0, raf = 0, last = 0, time = 0;

    function setup(){
      gl = gl || canvas.getContext('webgl', {alpha:true, antialias:false, depth:false, powerPreference:'low-power'});
      if(!gl) return false;
      const prog = gl.createProgram();
      [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(([type, src]) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        gl.attachShader(prog, sh);
      });
      gl.linkProgram(prog);
      if(!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
      gl.useProgram(prog);
      u = {};
      ['uSize', 'uTime', 'uDpr', 'uStep', 'uColor'].forEach((k) => { u[k] = gl.getUniformLocation(prog, k); });
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      const at = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      software = /swiftshader|llvmpipe|software|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
      return true;
    }

    const calm = () => software || still.matches || root.getAttribute('data-motion') === 'reduced';

    function paint(){
      if(!u || !width || gl.isContextLost()) return;
      gl.uniform3fv(u.uColor, rgb(getComputedStyle(canvas).color));
      gl.uniform1f(u.uTime, time);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, count);
    }

    function tick(now){
      raf = 0;
      if(!width || calm()) return;
      raf = requestAnimationFrame(tick);
      if(now - last < FRAME - 2) return;
      /* Al volver de otra pestaña sigue por donde iba, sin saltos. */
      time += Math.min(now - last, 100) / 1000;
      last = now;
      paint();
    }

    function wake(){
      paint();
      if(!raf && u && width && !calm()) raf = requestAnimationFrame(tick);
    }

    /* Oculto mide 0: el mismo aviso sirve para empezar, parar y cambiar de tamaño. */
    function resize(){
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if(!width || !height){ width = 0; return; }
      if(!u && !setup()) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const dots = lattice(width, height);
      count = dots.length / 2;
      gl.bufferData(gl.ARRAY_BUFFER, dots, gl.STATIC_DRAW);
      gl.uniform2f(u.uSize, width, height);
      gl.uniform1f(u.uDpr, dpr);
      gl.uniform1f(u.uStep, STEP);
      wake();
    }

    new ResizeObserver(resize).observe(canvas);
    canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); u = null; });
    canvas.addEventListener('webglcontextrestored', resize);
    /* Tema, paleta, acento y movimiento se cambian en atributos de <html>. */
    new MutationObserver(wake).observe(root, {attributes:true});
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', wake);
    still.addEventListener('change', wake);
  }

  Workhub.views.halftone = {attach};
})();
