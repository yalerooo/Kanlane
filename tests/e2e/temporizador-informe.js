/* Temporizador e Informe de trabajo, en modo local: contar, ajustar, guardar, añadir a mano (con
   una hora mal escrita), corregir y eliminar tiempos; en el informe, filtrar por cliente y etapa,
   el periodo y el CSV. Uso: node tests/e2e/temporizador-informe.js */
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../..');
const port = 28673;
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
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(url, {waitUntil:'domcontentloaded', timeout:15000});
    await page.locator('#dlgProject').waitFor({state:'visible'});
    await page.locator('#pNombre').fill('Estudio');
    await page.locator('#pTypes [data-type="desarrollo"]').click();
    await page.locator('#btnSaveProject').click();
    await page.locator('#dlgProject').waitFor({state:'hidden', timeout:10000});
    await page.evaluate(() => { const b = document.querySelector('.consent [data-act="reject"]'); if(b) b.click(); });

    await page.evaluate(async () => {
      const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      const S = Workhub.models.TaskModel.STATUS, last = S[S.length - 1].key;
      const add = (title, cliente, status, dueDate) => Workhub.app.models.tasks.save('', {title, desc:'', cliente, contacto:'', dueDate, repeat:'', labels:[], status, checklist:[]});
      await add('Migrar el correo', 'Aceros', S[0].key, day(-2));
      await add('=Fórmula', 'Aceros', S[0].key, '');
      await add('Carta nueva', 'Hotel', S[0].key, day(0));
      await add('Logotipo', 'Hotel', last, '');
      const pc = Workhub.app.controllers.plugins;
      for(const id of ['workhub.temporizador', 'workhub.informe']){
        await pc.installOfficial(Workhub.services.officialPlugins.findIndex((p) => p.manifest.id === id));
        await pc.confirmDialog();
      }
    });
    await page.waitForFunction(() => ['workhub.temporizador', 'workhub.informe'].every((id) => { const e = Workhub.app.controllers.plugins.bg.get(id); return e && e.frame.ready; }), null, {timeout:20000});
    const clean = await page.evaluate(() => Workhub.app.models.tasks.items.map(Workhub.pluginClean.cleanTask));
    assert.ok(clean.every((t) => /^#[0-9a-f]{6}$/i.test(t.clienteColor) && t.statusAt > 0), 'el plugin recibe el color del cliente y cuándo llegó a su etapa');
    assert.equal(await page.evaluate(() => Workhub.pluginClean.cleanTask({id:'x'}).clienteColor), '');

    /* Abre un plugin y devuelve el marco de su panel (no el de segundo plano). */
    const open = async (id, sel) => {
      await page.evaluate((i) => Workhub.app.controllers.plugins.open(i), id);
      for(let n = 0; n < 80; n++){
        for(const f of page.frames()) if(f !== page.mainFrame() && await f.locator(sel).count().catch(() => 0)) return f;
        await page.waitForTimeout(100);
      }
      throw new Error('No se abrió ' + id);
    };

    /* ---------- Temporizador ---------- */
    const tp = await open('workhub.temporizador', '.tp-clock');
    const text = (sel) => tp.locator(sel).innerText();
    const until = (sel, value) => tp.waitForFunction(([s, v]) => { const e = document.querySelector(s); return e && e.textContent.includes(v); }, [sel, value]);
    assert.equal(await tp.locator('.tp-task').count(), 3, 'solo las tareas abiertas');
    await tp.locator('#q').fill('formula');
    assert.equal(await tp.locator('.tp-task').count(), 1, 'busca sin acentos');
    await tp.locator('#q').fill('hotel');
    await tp.locator('#q').press('Enter');
    await until('.tp-now h2', 'Carta nueva');
    await tp.locator('[data-act="plus"]').click();
    await until('#clock', '00:05:');
    await tp.locator('[data-act="less"]').click();
    await until('#clock', '00:00:');
    await tp.locator('[data-act="plus"]').click();
    await tp.locator('[data-act="stop"]').click();
    await until('.tp-now h2', 'Nada en marcha');
    assert.match(await text('.tp-client'), /Hotel\s+5 min/);

    /* Descartar pide un segundo clic y no guarda nada. */
    await tp.locator('.tp-task').filter({hasText:'Migrar'}).click();
    await until('.tp-now h2', 'Migrar el correo');
    await tp.locator('[data-act="discard"]').click();
    assert.equal(await text('[data-act="discard"]'), '¿Seguro?');
    await tp.locator('[data-act="discard"]').click();
    await until('.tp-now h2', 'Nada en marcha');
    assert.equal(await tp.locator('.tp-client').count(), 1);

    /* Añadir a mano, en la semana anterior (siempre pasada); la hora mal escrita se vuelve a pedir. */
    await tp.locator('[data-act="week"][data-id="-7"]').click();
    const form = page.locator('#dlgPluginForm');
    const field = (label) => form.getByLabel(label, {exact:false}).first();
    await tp.locator('[data-act="add"]').click();
    await form.waitFor({state:'visible'});
    await page.evaluate(() => { const s = document.querySelector('#dlgPluginForm select'); s.value = [...s.options].find((o) => o.textContent.includes('Migrar')).value; s.dispatchEvent(new Event('change', {bubbles:true})); });
    await field('Duración').fill('90');
    await field('Empezó a las').fill('25:00');
    await form.locator('button[type="submit"], #pfSubmit').first().click();
    await form.getByText('Escribe la hora así: 09:30').waitFor();
    assert.equal(await field('Duración').inputValue(), '90', 'conserva lo escrito');
    await field('Empezó a las').fill('9:15');
    await form.locator('button[type="submit"], #pfSubmit').first().click();
    await until('.tp-day', '09:15 – 10:45');
    assert.match(await text('.tp-day'), /1 h 30 min/);

    /* Corregir la duración mueve también el total; eliminar lo quita. */
    await tp.locator('.tp-day li').hover();
    await tp.locator('[data-act="edit"]').click();
    await form.waitFor({state:'visible'});
    await field('Duración').fill('60');
    await form.locator('button[type="submit"], #pfSubmit').first().click();
    await until('.tp-day', '09:15 – 10:15');
    assert.match(await tp.locator('.tp-client').filter({hasText:'Aceros'}).innerText(), /1 h/);
    const totals = () => page.evaluate(async () => { const pc = Workhub.app.controllers.plugins; return Object.values(await pc.api(pc.plugins.list().find((p) => p.id === 'workhub.temporizador'), 'storage.get', {key:'totals'})); });
    assert.ok((await totals()).includes(3600000), 'el total guardado es el corregido');
    await tp.locator('.tp-day li').hover();
    await tp.locator('[data-act="del"]').click();
    await tp.locator('.wh-sure').click();
    await until('.tp-day', 'Sin tiempos este día.');
    assert.equal(await tp.locator('.tp-client').count(), 1);

    /* ---------- Informe ---------- */
    const inf = await open('workhub.informe', '.in-top');
    const figs = () => inf.locator('.in-fig b').allInnerTexts();
    assert.deepEqual(await figs(), ['3', '1', '1', '1']);
    assert.equal(await inf.locator('.in-task').count(), 2, 'de entrada, lo vencido y lo de hoy');
    await inf.locator('.wh-tile').filter({hasText:'Hotel'}).click();
    assert.deepEqual(await figs(), ['1', '0', '1', '1']);
    assert.equal(await inf.locator('h1').innerText(), 'Hotel');
    await inf.locator('.in-fig').last().click();
    assert.match(await inf.locator('.in-task').innerText(), /Logotipo/);
    await inf.locator('[data-act="days"][data-id="90"]').click();
    assert.equal(await inf.locator('.wh-col').count(), 13, '90 días, por semanas');
    await inf.locator('h1 .wh-icon').click();
    assert.deepEqual(await figs(), ['3', '1', '1', '1']);
    const [file] = await Promise.all([page.waitForEvent('download'), inf.locator('[data-act="csv"]').click()]);
    const csv = fs.readFileSync(await file.path(), 'utf8');
    assert.equal(csv.split('\r\n').length, 5);
    assert.ok(csv.includes('"\'=Fórmula"'), 'un título que parece una fórmula no se ejecuta en la hoja');
    await inf.locator('.in-list [data-act="show"]').click();
    await inf.locator('.in-task').filter({hasText:'Migrar'}).click();
    await page.locator('#dlgTaskView').waitFor({state:'visible'});

    assert.deepEqual(errors, [], 'sin excepciones JavaScript');
    console.log('OK   Temporizador: contar, ajustar, añadir, corregir y eliminar; Informe: filtros, periodo y CSV');
  }finally{
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => { server.kill(); });
