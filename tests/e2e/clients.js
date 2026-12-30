/* Clientes y contactos en el navegador, en modo local: el mosaico (datos, búsqueda y teclado),
   la página de cada cliente, ver un contacto, sus datos con reglas antiguas, renombrar y eliminar.
   Uso: node tests/e2e/clients.js   (necesita Chrome o Edge y las dependencias de tests/e2e) */
'use strict';
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const {spawn} = require('child_process');
const {chromium} = require('playwright');

const root = path.join(__dirname, '..', '..');
const port = 28717, url = 'http://localhost:' + port + '/app/';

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
    const page = await (await browser.newContext({viewport:{width:1300, height:900}, locale:'es-ES'})).newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.locator('#pNombre').fill('Pruebas');
    await page.locator('#pTypes [data-type="desarrollo"]').click();
    await page.locator('#btnSaveProject').click();
    await page.locator('#dlgProject').waitFor({state:'hidden'});
    await page.evaluate(() => { const c = document.querySelector('.consent [data-act="reject"]'); if(c) c.click(); Workhub.app.navigate('clients'); });

    /* Sin clientes: se crea el primero y se abre su ficha. */
    await page.locator('#clientsList [data-action="new-client"]').click();
    await page.locator('#clName').fill('Zeta');
    await page.locator('#clWeb').fill('zeta.es');
    await page.locator('#clEmail').fill('hola@zeta.es');
    await page.locator('#clTelefono').fill('943 555 000');
    await page.locator('#btnSaveClient').click();
    const detail = page.locator('#clientDetail'), dock = page.locator('#clientsDock'), search = page.locator('#searchClients');
    await detail.locator('h2', {hasText:'Zeta'}).waitFor();
    await detail.locator('a[href="https://zeta.es"]').waitFor();
    assert.equal(await page.locator('#btnNewClient').isVisible(), false, 'en la ficha manda «Nueva tarea»');
    assert.equal(await dock.isVisible(), false, 'el buscador es de la portada');

    await page.evaluate(async () => {
      const m = Workhub.app.models;
      const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      await Workhub.app.createClient('Alfa');
      await Workhub.app.createClient('Óptica Central');
      const S = Workhub.models.TaskModel.STATUS, open = S.find((s) => !s.done).key, done = S.find((s) => s.done).key;
      const task = (title, dueDate, status) => m.tasks.save('', {title, desc:'', cliente:'Zeta', contacto:'', dueDate, repeat:'', labels:[], status, checklist:[]});
      for(let i = 0; i < 9; i++) await task('Tarea ' + i, '', open);
      await task('Atrasada', day(-2), open);
      await task('Terminada', '', done);
      const contact = (cliente, nombre, email, telefono, notas) => m.contacts.save('', {cliente, nombre, email, telefono, notas});
      await contact('Zeta', 'Marta Ruiz', 'marta@zeta.es', '944 123 456', 'Compras');
      for(const n of ['Ana', 'Berta', 'Carla', 'Diana']) await contact('Zeta', n, '', '', '');
      await contact('Ya no existe', 'Suelto', '', '', '');
      const meet = (title, date) => m.meetings.save('', {title, cliente:'Zeta', date, start:'10:00', end:'11:00', desc:'', notes:'', participantes:''});
      await meet('Próxima', day(3)); await meet('Pasada', day(-3));
    });

    /* Página del cliente: una columna por etapa (la atrasada, delante; el resto, si se pide). */
    const lane = detail.locator('.cl-lane').first();
    await lane.locator('[data-action="more-tasks"]').waitFor();
    assert.equal(await detail.locator('.cl-lane').count(), await page.evaluate(() => Workhub.models.TaskModel.STATUS.length));
    assert.equal(await lane.locator('.cl-task').count(), 8);
    assert.match(await lane.locator('.cl-task').first().innerText(), /Atrasada[\s\S]*vencida/);
    await lane.locator('[data-action="more-tasks"]').click();
    assert.equal(await lane.locator('.cl-task').count(), 10);
    assert.match(await detail.locator('.cl-lane').last().innerText(), /Terminada/);
    const meetings = detail.locator('.cl-meetings .cl-task');
    await meetings.first().waitFor();
    assert.equal(await meetings.count(), 1);
    await detail.locator('[data-action="more-past"]').click();
    assert.equal(await meetings.count(), 2);
    assert.equal(await detail.locator('a[href="mailto:marta@zeta.es"]').count(), 1);
    assert.equal(await detail.locator('a[href="tel:944123456"]').count(), 1);
    await detail.locator('[data-action="open-contact"]', {hasText:'Marta Ruiz'}).click();
    assert.equal(await page.locator('#cvName').innerText(), 'Marta Ruiz');
    await page.locator('#btnCvClose').click();
    const active = () => page.evaluate(() => document.activeElement.innerText || document.activeElement.id);
    const until = (fn, arg) => page.waitForFunction(fn, arg);
    await detail.locator('[data-action="back"]').click();
    await dock.waitFor();
    await until(() => document.activeElement.innerText === 'Zeta');

    /* Mosaico: alfabético, sin tareas ni sombra; los contactos sin cliente, al final. */
    const names = () => page.locator('#clientsList .cl-tile-name').allInnerTexts();
    assert.deepEqual(await names(), ['Alfa', 'Óptica Central', 'Zeta']);
    const zeta = page.locator('.cl-tile', {has:page.locator('.cl-tile-name', {hasText:'Zeta'})});
    assert.match(await zeta.innerText(), /zeta\.es\s+hola@zeta\.es\s+943 555 000/);
    assert.match(await zeta.innerText(), /\+1/, 'cuatro personas y las que faltan');
    assert.doesNotMatch(await zeta.innerText(), /Tarea|Atrasada/);
    assert.equal(await zeta.evaluate((el) => getComputedStyle(el).boxShadow), 'none');
    assert.match(await page.locator('#clientsList .cl-tile').last().innerText(), /Sin cliente[\s\S]*Suelto/);

    /* Basta con escribir (también la «n», que en otras secciones crea una tarea). */
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.type('nadie');
    assert.equal(await search.inputValue(), 'nadie');
    await page.locator('.cl-nothing [data-action="new-client"]').click();
    assert.equal(await page.locator('#clName').inputValue(), 'nadie');
    await page.locator('#btnCancelClient').click();
    const found = async (q) => { await search.fill(q); return names(); };
    assert.deepEqual(await found('optica'), ['Óptica Central'], 'sin tildes');
    assert.equal(await page.locator('.cl-tile mark').first().innerText(), 'Óptica');
    assert.deepEqual(await found('943555'), ['Zeta'], 'teléfono sin espacios');
    assert.deepEqual(await found('mart'), ['Marta Ruiz']);
    assert.deepEqual(await found('compras'), ['Marta Ruiz'], 'por sus notas');
    await search.press('Enter');
    assert.equal(await page.locator('#cvName').innerText(), 'Marta Ruiz');
    await page.locator('#btnCvClose').click();
    await search.press('Escape');
    assert.equal(await search.inputValue(), '');
    assert.equal((await names()).length, 3);

    /* Flechas: del buscador a la primera ficha y de una a otra. Intro la abre. */
    await search.press('ArrowDown');
    assert.equal(await active(), 'Alfa');
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    assert.equal(await active(), 'Zeta');
    await page.keyboard.press('Enter');
    await detail.locator('h2', {hasText:'Zeta'}).waitFor();
    await until(() => !document.querySelector('#clientDetail .cl-hero').style.viewTransitionName);

    /* Una dirección que no es web no se convierte en enlace. */
    const edit = () => detail.locator('[data-action="edit-client"]').click();
    const saved = () => page.locator('#dlgClient').waitFor({state:'hidden'});
    await edit();
    await page.locator('#clWeb').fill('javascript:alert(1)');
    await page.locator('#btnSaveClient').click();
    await saved();
    await detail.locator('.cl-hero', {hasText:'javascript:alert(1)'}).waitFor();
    assert.equal(await detail.locator('a[href^="javascript"], a[href*="alert"]').count(), 0);

    /* Con las reglas antiguas publicadas (rechazan esos datos): se avisa y no se pierde lo escrito. */
    await page.evaluate(() => {
      const m = Workhub.app.models.clients;
      window.realSetContact = m.setContact;
      m.setContact = () => Promise.reject(Object.assign(new Error('denied'), {code:'permission-denied'}));
    });
    await edit();
    await page.locator('#clWeb').fill('nueva.es');
    await page.locator('#btnSaveClient').click();
    await page.locator('.toast.is-error').waitFor();
    assert.equal(await page.locator('#clWeb').inputValue(), 'nueva.es');
    await page.evaluate(() => { Workhub.app.models.clients.setContact = window.realSetContact; });
    await page.locator('#btnSaveClient').click();
    await saved();
    await detail.locator('a[href="https://nueva.es"]').waitFor();
    const tolerant = await page.evaluate(async () => {
      const tries = [];
      await Workhub.models.ClientModel.writeTolerant({nombre:'X', web:'x.es'}, (d) => { tries.push(d); return d.web ? Promise.reject({code:'permission-denied'}) : Promise.resolve(); });
      return tries;
    });
    assert.deepEqual(tolerant, [{nombre:'X', web:'x.es'}, {nombre:'X'}]);

    /* Renombrar conserva lo suyo; eliminar vuelve al mosaico. */
    await edit();
    await page.locator('#clName').fill('Omega');
    await page.locator('#btnSaveClient').click();
    await detail.locator('h2', {hasText:'Omega'}).waitFor();
    await saved();
    assert.equal(await detail.locator('.cl-person-name').count(), 5);
    assert.equal(await detail.locator('a[href="https://nueva.es"]').count(), 1);
    await edit();
    await page.locator('#btnDeleteClient').click();
    await page.locator('#btnConfirmDeleteClient').click();
    await dock.waitFor();
    assert.deepEqual(await names(), ['Alfa', 'Óptica Central']);

    /* En el móvil no se desborda y el buscador queda por encima de la navegación. */
    await page.setViewportSize({width:375, height:812});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await page.evaluate(() => document.getElementById('clientsDock').getBoundingClientRect().bottom <= document.querySelector('.tabs').getBoundingClientRect().top));
    /* Desde la paleta de comandos, «Nuevo cliente» abre su diálogo. */
    await page.evaluate(() => Workhub.app.controllers.command.actions().find((a) => a.title === 'Nuevo cliente').run());
    await page.locator('#dlgClient').waitFor();
    assert.deepEqual(errors, []);
    console.log('OK   Clientes: mosaico, búsqueda, teclado, página del cliente, datos, renombrar y eliminar');
  } catch(e){
    console.error(e);
    process.exitCode = 1;
  } finally {
    if(browser) await browser.close();
    server.kill();
  }
})();
