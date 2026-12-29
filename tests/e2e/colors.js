/* Color libre: «Otro color» en las etapas de un proyecto, el proyecto, un cliente, una columna, la
   portada de una tarea, sus etiquetas y el acento. Lo elegido se guarda, se pinta y sobrevive a
   recargar. En modo local. Uso: node tests/e2e/colors.js */
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../..');
const port = 28672;
const url = 'http://localhost:' + port + '/app/';
const server = spawn(process.execPath, [path.join(root, 'scripts/dev/dev.js'), '--sin-recarga', '--puerto', String(port)], {cwd:root, stdio:['ignore', 'ignore', 'inherit']});
const chrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find((candidate) => fs.existsSync(candidate));

async function ready(){
  for(let i = 0; i < 80; i++){
    try{ if((await fetch(url)).ok) return; }catch(e){}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('El servidor local no inició');
}

(async () => {
  await ready();
  const browser = await chromium.launch({headless:true, ...(chrome ? {executablePath:chrome} : {})});
  try{
    const context = await browser.newContext({viewport:{width:1280,height:900}, locale:'es-ES'});
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shot = (name) => (process.env.SHOTS ? page.screenshot({path:process.env.SHOTS + '/' + name + '.png'}) : null);
    const pick = async (host, color) => {
      await page.locator(host + ' .color-any input').fill(color);
      await page.locator(host + ' .color-any.is-selected').waitFor();
    };
    const paint = (sel, prop) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el, p === 'dot' ? '::before' : null).backgroundColor, prop);

    /* Etapas al crear un proyecto a medida. */
    await page.goto(url, {waitUntil:'domcontentloaded', timeout:15000});
    await page.locator('#dlgProject').waitFor({state:'visible'});
    await page.locator('#pNombre').fill('Colores');
    await page.locator('#pTypes [data-type="personalizado"]').click();
    await page.locator('#pStages [data-act="color"]').first().click();
    await page.locator('#pStages [data-act="pick"][data-color="red"]').click();
    await pick('#pStages', '#123456');
    await shot('etapas');
    await page.locator('#pColorBtn').click();
    await pick('#pColors', '#7A4A21');
    if(!await page.locator('#pClients').isChecked()) await page.locator('#pClients').check();
    await page.locator('#btnSaveProject').click();
    await page.locator('#dlgProject').waitFor({state:'hidden', timeout:10000});
    await page.evaluate(() => { const b = document.querySelector('.consent [data-act="reject"]'); if(b) b.click(); });
    const project = () => page.evaluate(() => { const p = Workhub.app.models.projects.list().find((x) => x.nombre === 'Colores'); return {color:p.color, stage:Workhub.models.TaskModel.STATUS[0].color}; });
    assert.deepEqual(await project(), {color:'#7A4A21', stage:'#123456'});

    /* Cliente. */
    await page.evaluate(() => Workhub.app.navigate('clients'));
    await page.locator('#btnNewClient').click();
    await page.locator('#clName').fill('Panadería Sol');
    await pick('#clColors', '#FF00AA');
    await shot('cliente');
    await page.locator('#btnSaveClient').click();
    await page.waitForFunction(() => { const c = Workhub.app.models.clients.items[0]; return c && c.color === '#FF00AA'; });
    assert.equal(await page.evaluate(() => Workhub.pluginClean.cleanClient(Workhub.app.models.clients.items[0]).color), 320, 'los plugins reciben un tono');

    /* Columna, portada y etiqueta. */
    await page.evaluate(() => { Workhub.app.navigate('tasks'); return Workhub.app.models.tasks.save('', {title:'Hornear', desc:'', cliente:'Panadería Sol', contacto:'', dueDate:'', repeat:'', labels:[], checklist:[], status:Workhub.models.TaskModel.STATUS[0].key}); });
    await page.locator('.card').filter({hasText:'Hornear'}).waitFor();
    assert.equal(await paint('.card .client-dot'), 'rgb(255, 0, 170)');
    await page.evaluate(() => Workhub.app.controllers.tasks.openEdit(Workhub.app.models.tasks.items[0].id));
    await page.locator('#dlg').waitFor({state:'visible'});
    await pick('#fCover', '#00C2A8');
    await page.locator('[data-label-new]').click();
    await page.locator('#fLabelName').fill('Urgente');
    await pick('#fLabelColors', '#ABCDEF');
    await page.locator('#fLabelColors .color-any').scrollIntoViewIfNeeded();
    await shot('tarea');
    await page.locator('#fLabelAdd').click();
    await page.locator('#btnSave').click();
    await page.locator('#dlg').waitFor({state:'hidden'});
    await page.waitForFunction(() => { const c = document.querySelector('.card .card-cover'); return c && getComputedStyle(c).backgroundColor === 'rgb(0, 194, 168)'; });
    assert.equal(await page.evaluate(() => Workhub.views.labels.colorOf('Urgente')), 'abcdef');

    /* Acento. */
    await page.evaluate(() => Workhub.app.navigate('settings'));
    await page.evaluate(() => { const v = document.querySelector('#accentSwatches'); const p = v.closest('[data-settings-panel]'); if(p && p.hidden) document.querySelector('[data-settings="' + p.getAttribute('data-settings-panel') + '"]').click(); });
    await pick('#accentSwatches', '#8A1C7C');
    await shot('acento');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acc-solid-l')), '#8A1C7C');

    /* Todo sigue ahí al recargar. */
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => Workhub.app && Workhub.app.models.clients.items.length && Workhub.app.models.tasks.items.length);
    assert.deepEqual(await project(), {color:'#7A4A21', stage:'#123456'});
    assert.equal(await page.evaluate(() => Workhub.app.models.settings.accent), '#8A1C7C');
    await page.evaluate(() => Workhub.app.navigate('tasks'));
    await page.locator('.card .card-cover').waitFor();
    await shot('tablero');
    /* Editar la columna enseña su color propio como el elegido. */
    await page.evaluate(() => { const tc = Workhub.app.controllers.tasks; tc.columns.openEdit(Workhub.models.TaskModel.STATUS[0]); });
    await page.locator('#colColors .color-any.is-selected').waitFor();
    assert.equal(await page.locator('#colColors .color-any input').inputValue(), '#123456');
    await shot('columna');

    assert.deepEqual(errors, [], 'sin excepciones JavaScript');
    console.log('OK   Color libre: etapas, proyecto, cliente, columna, portada, etiqueta y acento');
  }finally{
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => { server.kill(); });
