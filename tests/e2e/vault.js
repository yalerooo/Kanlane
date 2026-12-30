/* Contraseñas en el navegador, en modo local: la pantalla de desbloqueo, el mosaico de clientes, la
   página de cada uno, el buscador (Intro copia), el orden, y un proyecto sin clientes.
   Uso: node tests/e2e/vault.js   (necesita Chrome o Edge y las dependencias de tests/e2e) */
'use strict';
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const {spawn} = require('child_process');
const {chromium} = require('playwright');

const root = path.join(__dirname, '..', '..');
const port = 28719, url = 'http://localhost:' + port + '/app/';

(async () => {
  const server = spawn(process.execPath, [path.join(root, 'scripts/dev/dev.js'), '--sin-recarga', '--puerto', String(port)], {cwd:root, stdio:['ignore', 'ignore', 'inherit']});
  let browser;
  try {
    for(let i = 0; i < 80; i++){
      try { if((await fetch(url)).ok) break; } catch(e){ /* aún no escucha */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
    browser = await chromium.launch(executablePath ? {executablePath} : {});
    const page = await (await browser.newContext({viewport:{width:1300, height:900}, locale:'es-ES', permissions:['clipboard-read', 'clipboard-write']})).newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.locator('#pNombre').fill('Pruebas');
    await page.locator('#pTypes [data-type="soporte"]').click();
    await page.locator('#btnSaveProject').click();
    await page.locator('#dlgProject').waitFor({state:'hidden'});
    await page.evaluate(() => { const c = document.querySelector('.consent [data-act="reject"]'); if(c) c.click(); Workhub.app.navigate('vault'); });

    /* Cofre nuevo: la trama de detrás no lleva ningún dato y desaparece al abrir. */
    const grid = page.locator('#vaultGrid'), dock = page.locator('#vaultDock'), search = page.locator('#searchVault'), dots = page.locator('.lock-dots');
    await page.locator('#masterPass2Wrap').waitFor();
    assert.equal(await dots.isVisible(), true);
    assert.equal(await dots.textContent(), '');
    await page.locator('#masterPass').fill('prueba-segura-123');
    await page.locator('#masterPass2').fill('prueba-segura-123');
    await page.locator('#btnUnlock').click();
    await page.locator('#recoveryConfirmChk').check();
    await page.locator('#recoveryCheck').fill((await page.locator('#recoveryKeyBox').textContent()).trim().split('-')[+(await page.locator('#recoveryCheckN').textContent()) - 1]);
    await page.locator('#btnRecoveryContinue').click();
    await grid.locator('.cl-empty').waitFor();
    assert.equal(await dots.isVisible(), false);
    assert.equal(await dock.isVisible(), false, 'sin nada que buscar');
    await grid.locator('[data-action="new"]').click();
    await page.locator('#dlgVault').waitFor();
    await page.locator('#btnCancelVault').click();
    /* Cada tipo abre el formulario ya en él. */
    await grid.locator('[data-type="vpn"]').click();
    assert.equal(await page.locator('#vTipo').inputValue(), 'vpn');
    await page.locator('#btnCancelVault').click();

    await page.evaluate(async () => {
      for(const n of ['Zeta', 'Óptica Central', 'Vacío']) await Workhub.app.createClient(n);
      const v = Workhub.app.models.vault;
      /* Dos en el mismo milisegundo empatarían en el orden. */
      const add = (cliente, tipo, label, extra, password, notas) => new Promise((r) => setTimeout(r, 3)).then(() => v.saveEntry('', Object.assign({tipo, cliente, label, correo:'', web:'', ip:'', usuario:'', puerto:'', dominio:''}, extra), {password, notas:notas || ''}));
      await add('Zeta', 'servidor', 'Archivos', {ip:'10.0.0.4', usuario:'admin'}, 'clave-archivos', 'Solo por la VPN');
      await add('Zeta', 'vpn', 'Oficina', {usuario:'zeta-vpn'}, 'clave-vpn');
      for(let i = 1; i < 6; i++) await add('Zeta', 'usuario', 'Web ' + i, {usuario:'u' + i, web:'https://www.zeta.es/' + i}, 'clave-' + i);
      await add('Óptica Central', 'rdp', '', {ip:'10.0.0.9', puerto:'3390', usuario:'caja', dominio:'TIENDA'}, 'clave-rdp');
      await add('', 'correo', '', {correo:'<b>suelto</b>@x.es'}, 'clave-suelta');
    });

    /* Portada: una ficha por cliente con contraseñas, sin sombra; lo que no tiene cliente, al final. */
    const names = () => grid.locator('.cl-tile-name').allInnerTexts();
    const until = (fn, arg) => page.waitForFunction(fn, arg);
    await until(() => document.querySelectorAll('#vaultGrid .cl-tile').length === 3);
    assert.deepEqual(await names(), ['Óptica Central', 'Zeta', 'Sin cliente']);
    const zeta = grid.locator('.cl-tile').nth(1);
    assert.match(await zeta.innerText(), /Archivos, Oficina, Web 1, Web 2, Web 3 y 2 más[\s\S]*\+2/);
    assert.doesNotMatch(await grid.innerText(), /clave-/);
    assert.match(await grid.locator('.cl-tile').last().innerText(), /<b>suelto<\/b>@x\.es/);
    assert.equal(await zeta.evaluate((el) => getComputedStyle(el).boxShadow), 'none');
    assert.equal(await page.locator('#vaultMeta').innerText(), '9 credenciales, 2 clientes');
    await page.locator('#btnVaultMore').click();
    assert.equal(await page.locator('#btnVaultPass').isVisible(), true);
    await page.keyboard.press('Escape');

    /* Un cliente: con el teclado, el foco va a su nombre y vuelve a su ficha. */
    await page.evaluate(() => document.activeElement.blur());
    await search.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await until(() => document.activeElement.matches('#vaultGrid .cl-hero h2') && !document.querySelector('.cl-hero').style.viewTransitionName);
    assert.equal(await grid.locator('.cl-hero h2').innerText(), 'Zeta');
    assert.equal(await page.locator('#btnNewVault').isVisible(), false, 'manda el botón de la cabecera');
    assert.equal((await names()).length, 7);

    /* Copiar el usuario, ver la contraseña con sus notas y ocultarla sin perder el foco. */
    const clip = (text) => until((x) => navigator.clipboard.readText().then((now) => now === x), text);
    const card = grid.locator('.vault-card', {hasText:'Archivos'});
    await card.locator('[data-user="admin"]').click();
    await clip('admin');
    assert.doesNotMatch(await card.innerText(), /clave-archivos/);
    await card.locator('[data-action="toggle"]').click();
    await card.getByText('clave-archivos').waitFor();
    assert.match(await card.innerText(), /Solo por la VPN/);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Ocultar contraseña: Archivos');
    await page.keyboard.press('Enter');
    await card.getByText('clave-archivos').waitFor({state:'detached'});
    await card.locator('[data-action="copy"]').click();
    await clip('clave-archivos');

    /* Pulsar la ficha la abre; la credencial nueva sale con el cliente puesto. */
    await card.click({position:{x:120, y:12}});
    await page.locator('#dlgVaultView').waitFor();
    assert.equal(await page.locator('#vvTitle').innerText(), 'Archivos');
    await page.locator('#dlgVaultView .dlg-close').click();
    await grid.locator('.cl-hero [data-action="new"]').click();
    assert.equal(await page.locator('#vCliente').inputValue(), 'Zeta');
    await page.locator('#btnCancelVault').click();

    /* Crear: al cambiar de tipo no se pierde lo escrito. Una «Correo / Web» de antes se edita como página
       web y se guarda ya así, con el mismo correo, la misma dirección y la misma contraseña. */
    await page.evaluate(() => Workhub.app.controllers.vault.openNew('Vacío'));
    await page.locator('#v-usuario').fill('raíz');
    await page.locator('#vTypes [data-type="bd"]').click();
    assert.equal(await page.locator('#v-usuario').inputValue(), 'raíz');
    await page.locator('#v-ip').fill('db.local');
    await page.locator('#v-dominio').fill('tienda');
    await page.locator('#vPass').fill('clave-bd');
    await page.locator('#btnSaveVault').click();
    await page.locator('#dlgVault').waitFor({state:'hidden'});
    const saved = (find) => page.evaluate((x) => { const v = Workhub.app.models.vault, e = v.items.find((i) => i.ip === x || i.label === x); return v.reveal(e.id).then((s) => [e.tipo, e.correo, e.usuario, e.web, e.ip, e.dominio, s.password]); }, find);
    assert.deepEqual(await saved('db.local'), ['bd', '', 'raíz', 'mysql', 'db.local', 'tienda', 'clave-bd']);
    /* Base de datos: el enlace pegado se reparte y se borra; al ver, se copia montado y con su contraseña. */
    await page.evaluate(() => Workhub.app.controllers.vault.openNew('Vacío', 'bd'));
    await page.locator('#vLink').fill('postgresql://ana:cl%40ve@pg.local:5433/erp?sslmode=require');
    assert.deepEqual(await page.evaluate(() => ['vLink', 'v-motor', 'v-ip', 'v-puerto', 'v-dominio', 'v-usuario', 'vPass'].map((x) => document.getElementById(x).value)), ['', 'postgresql', 'pg.local', '5433', 'erp', 'ana', 'cl@ve']);
    await page.locator('#btnSaveVault').click();
    await page.locator('#dlgVault').waitFor({state:'hidden'});
    assert.deepEqual(await saved('pg.local'), ['bd', '', 'ana', 'postgresql?sslmode=require', 'pg.local', 'erp', 'cl@ve'], 'la contraseña, solo cifrada');
    await page.evaluate(() => { const c = Workhub.app.controllers.vault, id = c.vault.items.find((i) => i.ip === 'pg.local').id; c.vault.forget(id); c.openDetail(id); });
    assert.equal(await page.locator('#vvLink').innerText(), 'postgresql://ana:••••••••@pg.local:5433/erp?sslmode=require');
    await page.locator('#btnVvLink').click();
    await clip('postgresql://ana:cl%40ve@pg.local:5433/erp?sslmode=require');
    await page.locator('#dlgVaultView .dlg-close').click();
    await page.evaluate(() => { const v = Workhub.app.models.vault; return v.saveEntry('', {tipo:'correo', cliente:'Vacío', label:'De antes', correo:'a@b.es', web:'b.es', ip:'', usuario:'', puerto:'', dominio:''}, {password:'clave-vieja', notas:''}); });
    await page.evaluate(() => { const c = Workhub.app.controllers.vault; c.openDetail(c.vault.items.find((i) => i.label === 'De antes').id); });
    assert.equal(await page.locator('#vvTipo').innerText(), 'Página web');
    assert.equal(await page.locator('#vvFields a').getAttribute('href'), 'https://b.es');
    await page.locator('#btnVvEdit').click();
    await page.locator('#dlgVault').waitFor();
    assert.equal(await page.locator('#vTypes').isVisible(), false, 'al editar, el tipo solo si se pide');
    await page.locator('#btnSaveVault').click();
    await page.locator('#dlgVault').waitFor({state:'hidden'});
    await until(() => Workhub.app.models.vault.items.find((i) => i.label === 'De antes').tipo === 'usuario');
    assert.deepEqual(await saved('De antes'), ['usuario', '', 'a@b.es', 'b.es', '', '', 'clave-vieja']);
    await page.evaluate(async () => { const v = Workhub.app.models.vault; for(const e of v.items.filter((i) => i.cliente === 'Vacío')) await v.removeEntry(e.id); });

    /* Ordenar arrastrando. */
    await grid.locator('.vault-card').nth(1).dragTo(grid.locator('.vault-card').nth(0), {sourcePosition:{x:120, y:12}, targetPosition:{x:120, y:12}});
    await until(() => document.querySelector('#vaultGrid .cl-tile-name').innerText === 'Oficina');
    assert.equal(await page.locator('#dlgVaultView').isVisible(), false, 'soltar no abre la ficha');

    /* Buscar: basta con escribir (también la «n»), en todos los clientes; Esc vuelve al que estaba. */
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.type('nada');
    assert.equal(await search.inputValue(), 'nada');
    await grid.locator('.cl-nothing').waitFor();
    const found = async (q) => { await search.fill(q); return names(); };
    assert.deepEqual(await found('optica'), ['10.0.0.9'], 'sin tildes y por su cliente');
    assert.equal(await grid.locator('mark').first().innerText(), 'Óptica');
    assert.deepEqual(await found('vpn'), ['Oficina'], 'por su tipo');
    assert.deepEqual(await found('web 3 zeta'), ['Web 3'], 'varias palabras en cualquier orden');
    await search.press('Enter');
    await clip('clave-3');
    await page.locator('.toast', {hasText:'Web 3'}).waitFor();
    await search.press('Escape');
    assert.equal(await search.inputValue(), '');
    assert.equal(await grid.locator('.cl-hero h2').innerText(), 'Zeta');
    await search.press('Escape');
    await until(() => document.querySelectorAll('#vaultGrid .cl-tile').length === 3 && !document.querySelector('#vaultGrid .cl-hero'));

    /* Al bloquear no queda nada en la página, y desde Clientes se llega a las de uno. */
    await page.locator('#btnLock').click();
    assert.equal(await grid.evaluate((el) => el.innerHTML), '');
    await page.evaluate(() => Workhub.app.controllers.clients.viewVault('Vacío'));
    await page.locator('#lockTitle', {hasText:'Desbloquear contraseñas'}).waitFor();
    await page.locator('#masterPass').fill('prueba-segura-123');
    await page.locator('#btnUnlock').click();
    await grid.getByText('Todavía no hay contraseñas de este cliente.').waitFor();
    assert.equal(await grid.locator('.cl-hero h2').innerText(), 'Vacío');
    await grid.locator('[data-action="back"]').click();

    /* En el móvil no se desborda y el buscador queda por encima de la navegación. */
    await page.setViewportSize({width:375, height:812});
    await dock.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await page.evaluate(() => document.getElementById('vaultDock').getBoundingClientRect().bottom <= document.querySelector('.tabs').getBoundingClientRect().top));

    /* Proyecto sin clientes: la portada son las credenciales. */
    await page.evaluate(() => { Workhub.clientsEnabled = false; Workhub.app.controllers.vault.render(); });
    assert.equal(await grid.locator('.vault-card').count(), 9);
    assert.doesNotMatch(await grid.innerText(), /Zeta|Sin cliente/);
    assert.deepEqual(errors, []);
    console.log('OK   Contraseñas: desbloqueo, mosaico, cliente, copiar, ver, ordenar, buscar y sin clientes');
  } catch(e){
    console.error(e);
    process.exitCode = 1;
  } finally {
    if(browser) await browser.close();
    server.kill();
  }
})();
