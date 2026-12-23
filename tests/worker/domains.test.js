/* Prueba el reparto de dominios del Worker (worker/index.js):
   kanlane.com (canónico), kanlane.yalero.net (espejo con noindex) y los nombres antiguos
   (workhub.yalero.net, www.kanlane.com), que redirigen al canónico. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const source = fs.readFileSync(path.join(__dirname, '../../worker/index.js'), 'utf8');
  const {default: worker} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const asset = () => new Response('<html>pagina</html>', {status: 200, headers: {'Content-Type': 'text/html'}});
  const env = (extra) => Object.assign({ASSETS: {fetch: async () => asset()}, REDIRECT_TARGET: 'https://kanlane.com', LEGACY_STATUS: '302'}, extra || {});
  const get = (u, e) => worker.fetch(new Request(u, {redirect: 'manual'}), env(e));
  const ok = (m) => console.log('OK   ' + m);

  /* Canónico: se sirve tal cual, sin cabecera noindex. */
  let r = await get('https://kanlane.com/');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('X-Robots-Tag'), null);
  ok('kanlane.com se sirve sin noindex');

  /* Espejo: se sirve, pero sin indexar. */
  r = await get('https://kanlane.yalero.net/app/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('X-Robots-Tag'), /noindex/);
  ok('kanlane.yalero.net se sirve con noindex');

  /* Las páginas de captación pasan por el Worker también en el espejo y los dominios antiguos. */
  const wrangler = fs.readFileSync(path.join(__dirname, '../../wrangler.jsonc'), 'utf8');

  /* Una dirección que no existe: 404 con página propia (y con enlace al inicio), no un cuerpo vacío.
     El enlace lleva «?portada»: sin él, quien tiene sesión acabaría en la aplicación (src/landing/landing-boot.js). */
  assert.match(wrangler, /"not_found_handling":\s*"404-page"/);
  for(const [file, home] of [['404.html', '/?portada'], ['web/en/404.html', '/en/?portada']]){
    const html = fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
    assert.ok(html.includes('<a class="nf-btn is-primary" href="' + home + '">'), file + ' enlaza al inicio');
    assert.match(html, /<meta name="robots" content="noindex/, file + ' no se indexa');
    assert.ok(!/(?:href|src)="(?!\/|https?:)/.test(html), file + ' solo usa rutas absolutas');
  }
  ok('las direcciones que no existen tienen página 404 propia');
  /* Con «404-page», lo que no es un archivo no llega al Worker: responde la página 404. Así que
     toda ruta que atiende el Worker tiene que pasar antes por él. Sin /__/auth/* el acceso con
     Google o GitHub acaba en la página 404 (pasó en producción el 7-oct-2026). */
  for(const route of ['/__/auth/*', '/__/firebase/*', '/__/kms/*']){
    assert.ok(wrangler.includes('"' + route + '"'), route + ' pasa antes por el Worker');
  }
  ok('las rutas del Worker (/__/auth, /__/firebase, /__/kms) pasan antes por él');
  for(const landing of ['alternativa-a-trello', 'gestion-de-proyectos', 'alternativa-a-asana', 'alternativa-a-notion', 'gestor-de-clientes', 'crm-para-autonomos', 'gestor-de-contrasenas-para-clientes', 'servidor-mcp', 'en', 'en/trello-alternative', 'en/asana-alternative', 'en/notion-alternative', 'en/project-management', 'en/client-manager', 'en/freelancer-crm', 'en/client-password-manager', 'en/mcp-server']){
    const top = landing.split('/')[0];
    assert.ok(wrangler.includes('"/' + top + '"'), top + ' sin barra final pasa por el Worker');
    assert.ok(wrangler.includes('"/' + top + '/*"'), landing + ' pasa por el Worker');
    r = await get('https://kanlane.yalero.net/' + landing + '/');
    assert.match(r.headers.get('X-Robots-Tag'), /noindex/);
    r = await get('https://www.kanlane.com/' + landing + '/');
    assert.equal(r.headers.get('Location'), 'https://kanlane.com/' + landing + '/');
  }
  ok('las páginas SEO respetan canónico y noindex del espejo');

  /* Dominios antiguos: redirección temporal que conserva ruta y parámetros. */
  r = await get('https://workhub.yalero.net/app/?registro=1');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('Location'), 'https://kanlane.com/app/?registro=1');
  r = await get('https://www.kanlane.com/legal/privacidad/');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('Location'), 'https://kanlane.com/legal/privacidad/');
  ok('los dominios antiguos redirigen al canónico con la misma ruta');

  /* Permanente cuando se decide. */
  r = await get('https://workhub.yalero.net/', {LEGACY_STATUS: '301'});
  assert.equal(r.status, 301);
  ok('LEGACY_STATUS=301 hace la redirección permanente');

  /* Marcha atrás: cambiar la variable lleva a los antiguos al espejo, y el espejo ya no lleva noindex. */
  r = await get('https://workhub.yalero.net/', {REDIRECT_TARGET: 'https://kanlane.yalero.net'});
  assert.equal(r.headers.get('Location'), 'https://kanlane.yalero.net/');
  r = await get('https://kanlane.yalero.net/', {REDIRECT_TARGET: 'https://kanlane.yalero.net'});
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('X-Robots-Tag'), null);
  ok('cambiando REDIRECT_TARGET se vuelve al espejo y este pasa a indexarse');

  /* Un dominio antiguo que fuera también el destino no se redirige a sí mismo (sin bucle). */
  r = await get('https://workhub.yalero.net/', {REDIRECT_TARGET: 'https://workhub.yalero.net'});
  assert.equal(r.status, 200);
  ok('sin bucles si el destino es el propio dominio');

  /* El acceso de Firebase (/__/) no se redirige en los dominios antiguos. */
  let proxied = false;
  const prev = globalThis.fetch;
  globalThis.fetch = async (u) => { proxied = String(u).startsWith('https://workhub-26f50.firebaseapp.com/__/auth/'); return new Response('ok'); };
  r = await get('https://workhub.yalero.net/__/auth/handler?x=1');
  globalThis.fetch = prev;
  assert.notEqual(r.status, 302);
  assert.ok(proxied, 'el acceso de Firebase se reenvía en el dominio antiguo');
  ok('el inicio de sesión en curso en un dominio antiguo no se rompe');

  /* Los enlaces de los correos (verificar, cambiar la contraseña) no se reenvían a Firebase: van
     a la app con `mode`, `oobCode` y `lang`, sin la clave de la API ni `continueUrl`. */
  let upstream = [];
  globalThis.fetch = async (u) => { upstream.push(String(u)); return new Response('firebase'); };
  try{
    for(const mode of ['verifyEmail', 'resetPassword']){
      r = await get('https://kanlane.com/__/auth/action?mode=' + mode + '&oobCode=AbC_123-xyz&apiKey=clave&lang=es&continueUrl=https%3A%2F%2Fmalo.example%2F');
      assert.equal(r.status, 302);
      assert.equal(r.headers.get('Location'), 'https://kanlane.com/app/?mode=' + mode + '&oobCode=AbC_123-xyz&lang=es');
      assert.equal(r.headers.get('Cache-Control'), 'no-store');
    }
    /* El espejo y las vistas previas se quedan en su dominio; un dominio antiguo va al canónico. */
    r = await get('https://kanlane.yalero.net/__/auth/action?mode=verifyEmail&oobCode=AbC_123-xyz');
    assert.equal(r.headers.get('Location'), 'https://kanlane.yalero.net/app/?mode=verifyEmail&oobCode=AbC_123-xyz');
    r = await get('https://workhub.yalero.net/__/auth/action?mode=verifyEmail&oobCode=AbC_123-xyz');
    assert.equal(r.headers.get('Location'), 'https://kanlane.com/app/?mode=verifyEmail&oobCode=AbC_123-xyz');
    assert.deepEqual(upstream, [], 'nada de esto llega a Firebase');
    ok('los enlaces de verificación y de cambio de contraseña abren la app');

    /* Lo demás de /__/auth/* se sigue reenviando: los modos que la app no atiende, un código
       con forma rara, y el acceso con Google y GitHub. */
    for(const rest of ['auth/action?mode=recoverEmail&oobCode=AbC_123-xyz', 'auth/action?mode=verifyEmail&oobCode=a%20b', 'auth/action', 'auth/handler?x=1', 'firebase/init.json']){
      upstream = [];
      r = await get('https://kanlane.com/__/' + rest);
      assert.equal(r.status, 200, rest);
      assert.deepEqual(upstream, ['https://workhub-26f50.firebaseapp.com/__/' + rest], rest + ' se reenvía a Firebase');
    }
    ok('el resto de /__/auth/* y /__/firebase/* se sigue reenviando a Firebase');
  }finally{
    globalThis.fetch = prev;
  }

  /* El service worker del dominio antiguo se desinstala solo. */
  r = await get('https://workhub.yalero.net/sw.js');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /unregister/);
  ok('el dominio antiguo entrega un service worker que se desinstala');

  /* En el dominio canónico, /sw.js es el de la app. */
  r = await get('https://kanlane.com/sw.js');
  assert.equal(r.status, 200);
  assert.doesNotMatch(await r.text(), /unregister/);
  ok('kanlane.com entrega el service worker de la app');
})().catch((error) => { console.error(error); process.exitCode = 1; });
