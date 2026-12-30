/* Smart GP: horas por subtarea. En modo local, con el plugin oficial instalado: al completar una
   subtarea pide sus horas, quedan apuntadas a esa subtarea y se pueden registrar también desde
   la ficha; la opción del panel apaga la pregunta. Uso: node tests/e2e/smartgp.js */
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../..');
const port = 28671;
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
    await page.locator('#pNombre').fill('Horas');
    await page.locator('#pTypes [data-type="desarrollo"]').click();
    await page.locator('#btnSaveProject').click();
    await page.locator('#dlgProject').waitFor({state:'hidden', timeout:10000});
    await page.evaluate(() => { const b = document.querySelector('.consent [data-act="reject"]'); if(b) b.click(); });

    /* Una tarea con dos subtareas y el plugin instalado, ya conectado en segundo plano. */
    await page.evaluate(() => Workhub.app.models.tasks.save('', {title:'Lanzar la web', desc:'', cliente:'', contacto:'', dueDate:'', repeat:'', labels:[],
      status:Workhub.models.TaskModel.STATUS[0].key, checklist:[{id:'c1', text:'Maquetar', done:false}, {id:'c2', text:'Publicar', done:false}]}));
    await page.locator('.card').filter({hasText:'Lanzar la web'}).waitFor();
    await page.evaluate(async () => {
      const pc = Workhub.app.controllers.plugins;
      await pc.installOfficial(Workhub.services.officialPlugins.findIndex((p) => p.manifest.id === 'workhub.smartgp'));
      await pc.confirmDialog();
    });
    await page.waitForFunction(() => { const e = Workhub.app.controllers.plugins.bg.get('workhub.smartgp'); return !!e && e.frame.ready; }, null, {timeout:20000});
    assert.deepEqual(await page.evaluate(() => Workhub.pluginClean.cleanTask(Workhub.app.models.tasks.items[0]).checklist),
      [{id:'c1', text:'Maquetar', done:false, mine:true}, {id:'c2', text:'Publicar', done:false, mine:true}], 'el plugin recibe las subtareas');
    /* En un equipo, la que completó otra persona no es «mía» (no se le preguntan las horas). */
    assert.deepEqual(await page.evaluate(() => {
      const T = Workhub.views.team;
      T.set({team:true, role:'owner'}, [{uid:'yo', name:'Yo'}, {uid:'ana', name:'Ana'}], 'yo');
      const out = Workhub.pluginClean.cleanTask({id:'x', checklist:[{id:'a', text:'A', done:true, doneBy:'ana'}, {id:'b', text:'B', done:true, doneBy:'yo'}, {id:'c', text:'C', done:true}]}).checklist.map((c) => c.mine);
      T.set(null, [], '');
      return out;
    }), [false, true, true]);
    /* Que el plugin tenga ya la lista con las subtareas sin hacer. */
    await page.waitForTimeout(1500);
    await page.evaluate(() => Workhub.app.navigate('tasks'));

    /* Completar una subtarea desde la ficha: pide sus horas, con esa subtarea elegida. */
    await page.locator('.card').filter({hasText:'Lanzar la web'}).click();
    await page.locator('#dlgTaskView').waitFor({state:'visible'});
    await page.locator('#tvChecklist li[data-cid="c1"] input').check();
    const form = page.locator('#dlgPluginForm');
    await form.waitFor({state:'visible', timeout:15000});
    assert.equal(await page.locator('#pfSub').innerText(), 'Lanzar la web');
    assert.equal(await page.locator('#pfIntro').innerText(), 'Has completado esta subtarea. ¿Cuánto le has dedicado?');
    assert.equal(await page.evaluate(() => document.getElementById('pf_sub').value), 'c1');
    assert.deepEqual(await page.evaluate(() => Array.from(document.getElementById('pf_sub').options).map((o) => o.textContent)), ['La tarea entera', 'Maquetar', 'Publicar']);
    await page.locator('#pf_hours').fill('1.5');
    await page.locator('#pfNewName_project').fill('Web');
    await page.locator('#pfSubmit').click();
    await form.waitFor({state:'hidden'});

    /* «Registrar horas» de la ficha: la tarea entera por defecto, y avisa de lo que ya lleva. */
    await page.locator('#btnTvMore').click();
    await page.locator('#dlgTaskView').getByRole('button', {name:'Registrar horas'}).click();
    await form.waitFor({state:'visible', timeout:15000});
    assert.equal(await page.evaluate(() => document.getElementById('pf_sub').value), '_');
    assert.equal(await page.locator('#pfIntro').innerText(), 'Has terminado esta tarea. Ya lleva 1,5 h registradas: añade solo las que falten.');
    await page.locator('#pfCancel').click();
    await form.waitFor({state:'hidden'});

    /* «Proyecto de horas»: se fija uno nuevo en la tarea y, desde entonces, sus horas lo proponen
       aunque el último usado sea otro («Web»). */
    await page.locator('#btnTvMore').click();
    await page.locator('#dlgTaskView').getByRole('button', {name:'Proyecto de horas'}).click();
    await form.waitFor({state:'visible', timeout:15000});
    assert.equal(await page.evaluate(() => document.getElementById('pf_project').value), '_', 'sin fijar por defecto');
    await page.evaluate(() => { const s = document.getElementById('pf_project'); s.value = '__new__'; s.dispatchEvent(new Event('change', {bubbles:true})); });
    await page.locator('#pfNewName_project').fill('Portal');
    await page.locator('#pfSubmit').click();
    await form.waitFor({state:'hidden'});
    await page.locator('.toast').filter({hasText:'Proyecto fijado: Portal'}).waitFor();
    const chosen = () => page.evaluate(() => { const s = document.getElementById('pf_project'); return s.options[s.selectedIndex].textContent; });
    await page.locator('#btnTvMore').click();
    await page.locator('#dlgTaskView').getByRole('button', {name:'Registrar horas'}).click();
    await form.waitFor({state:'visible', timeout:15000});
    assert.equal(await chosen(), 'Portal');
    await page.locator('#pf_hours').fill('2');
    await page.locator('#pfSubmit').click();
    await form.waitFor({state:'hidden'});
    await page.waitForFunction(() => Workhub.views.extensions.badgesFor(Workhub.app.models.tasks.items[0].id).some((b) => b.text === '3,5 h · Portal'));
    /* Y no cambia el último usado, que es el que se propone para las demás. */
    await page.evaluate(() => { const x = Workhub.views.extensions; x.trigger('workhub.smartgp:add', {}); });
    await form.waitFor({state:'visible', timeout:15000});
    assert.equal(await chosen(), 'Web');
    await page.locator('#pfCancel').click();
    await form.waitFor({state:'hidden'});
    await page.keyboard.press('Escape');
    await page.locator('#dlgTaskView').waitFor({state:'hidden'});
    /* La tarjeta lleva el total de la tarea, con las horas de su subtarea (con «Tarjetas con todos los datos»). */
    await page.locator('#btnTasksMore').click();
    await page.locator('#btnCardsFull').click();
    await page.keyboard.press('Escape');
    await page.locator('.card').filter({hasText:'Lanzar la web'}).getByText('3,5 h · Portal').waitFor();

    /* Panel: el registro lleva el nombre de la subtarea, y la opción apaga la pregunta. */
    await page.evaluate(async () => { Workhub.app.navigate('plugins'); await Workhub.app.controllers.plugins.open('workhub.smartgp'); });
    await page.waitForFunction(() => { const x = Workhub.app.controllers.plugins.active; if(x && x.frame.iframe) x.frame.iframe.id = 'sgPanel'; return !!(x && x.frame.ready); }, null, {timeout:20000});
    const panel = page.frameLocator('#sgPanel');
    await panel.locator('.sg-day .sg-item').filter({hasText:'Lanzar la web · Maquetar'}).waitFor({timeout:20000});
    /* La letra de Kanlane también dentro del plugin (origen opaco: hace falta CORS en las fuentes). */
    assert.equal(await panel.locator('body').evaluate(async () => { await document.fonts.ready; return Array.from(document.fonts).some((f) => f.family.includes('Geist') && f.status === 'loaded'); }), true, 'Geist cargada');
    const view = (id) => panel.locator('[data-act="view"][data-id="' + id + '"]').click();
    assert.equal(await panel.locator('.sg-day .sg-item').filter({hasText:'Lanzar la web · Maquetar'}).locator('.num').innerText(), '1,5 h');
    /* El mismo mes, en columnas y en tabla; la elección se recuerda al volver a abrir. */
    assert.equal(await panel.locator('.sg-chart .is-today .sg-stack i').count(), 2, 'un bloque por proyecto en el día de hoy');
    await panel.locator('[data-act="focus"]').first().click();
    assert.equal(await panel.locator('[data-act="focus"]').first().getAttribute('aria-pressed'), 'true');
    await panel.locator('[data-act="layout"][data-id="table"]').click();
    await panel.locator('.sg-sheet').waitFor();
    /* Incidencias: también las fijas admiten cualquier color, que se guarda y se puede deshacer. */
    await view('absences');
    const vac = panel.locator('[data-row="VA"]');
    const vacDot = (color) => panel.locator('[data-row="VA"] .sg-swatch[style*="' + color + '"]').waitFor();
    await vacDot('#0E9AA7');
    await vac.locator('[data-act="pick"]').click();
    if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS + '/smartgp-incidencias.png'});
    /* Color personalizado: arrastrar, un código que no vale y uno que sí. */
    await vac.locator('[data-act="pick-tab"][data-id="fine"]').click();
    const hex = vac.locator('[data-act="hex"]');
    assert.equal(await hex.inputValue(), '#0E9AA7', 'empieza en el color que tenía');
    const sv = await vac.locator('.sg-sv').boundingBox();
    const box = await vac.locator('.sg-panel').boundingBox();
    assert.ok(box.x + box.width <= 1280, 'el selector de color cabe en la ventana');
    await page.mouse.move(sv.x + 20, sv.y + 20);
    await page.mouse.down();
    await page.mouse.move(sv.x + sv.width + 8, sv.y - 30, {steps:4});
    await page.mouse.up();
    assert.match(await hex.inputValue(), /^#00[0-9A-F]{2}FF$/, 'esquina: saturación y brillo al máximo');
    assert.equal(await panel.locator('.sg-fine').count(), 1, 'soltar fuera no cierra el panel');
    /* Escape descarta lo ajustado. */
    await page.keyboard.press('Escape');
    await vacDot('#0E9AA7');
    await vac.locator('[data-act="pick"]').click();
    await hex.fill('#12');
    await hex.press('Enter');
    assert.equal(await hex.getAttribute('aria-invalid'), 'true');
    if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS + '/smartgp-color.png'});
    await hex.fill('123456');
    /* Pulsar fuera lo guarda. */
    await panel.locator('h1').first().click();
    assert.equal(await panel.locator('.sg-panel').count(), 0);
    await vacDot('#123456');
    /* Al volver a abrir el plugin, sigue. */
    await page.waitForTimeout(500);
    await page.evaluate(() => Workhub.app.controllers.plugins.close());
    await page.evaluate(async () => { Workhub.app.navigate('plugins'); await Workhub.app.controllers.plugins.open('workhub.smartgp'); });
    await page.waitForFunction(() => { const x = Workhub.app.controllers.plugins.active; if(x && x.frame.iframe) x.frame.iframe.id = 'sgPanel'; return !!(x && x.frame.ready); }, null, {timeout:20000});
    await view('absences');
    await vacDot('#123456');
    await vac.locator('[data-act="pick"]').click();
    /* Un color a medida se abre en su pestaña. */
    await vac.locator('.sg-fine').waitFor();
    await vac.locator('[data-act="pick-tab"][data-id="grid"]').click();
    await vac.locator('.sg-tones [data-color="#0E9AA7"]').click();
    await vacDot('#0E9AA7');
    assert.equal(await panel.locator('.sg-panel').count(), 0, 'la paleta se cierra al elegir');
    /* También con Escape y al pulsar fuera. */
    await vac.locator('[data-act="pick"]').click();
    await panel.locator('.sg-panel button').first().press('Escape');
    assert.equal(await panel.locator('.sg-panel').count(), 0);
    await vac.locator('[data-act="pick"]').click();
    await panel.locator('h1').first().click();
    assert.equal(await panel.locator('.sg-panel').count(), 0);

    /* Proyectos: se añade, se cambia el nombre en su fila y se elimina con dos clics. */
    await view('projects');
    await panel.locator('[data-act="new-item"]').click();
    await panel.locator('#newProject').fill('Interno');
    /* Elegir el color no borra el nombre escrito. */
    await panel.locator('[data-row="new"] [data-act="pick"]').click();
    await panel.locator('.sg-panel [data-color="#7C5CFF"]').click();
    assert.equal(await panel.locator('#newProject').inputValue(), 'Interno');
    await panel.locator('#newProject').press('Enter');
    const own = panel.locator('.sg-item').filter({hasText:'Interno'});
    await own.waitFor();
    assert.match(await own.locator('.sg-swatch').getAttribute('style'), /#7C5CFF/);
    await own.locator('[data-act="edit-name"]').click();
    await panel.locator('[data-act="rename"]').fill('Oficina');
    await panel.locator('[data-act="rename"]').press('Enter');
    const office = panel.locator('.sg-item').filter({hasText:'Oficina'});
    await office.waitFor();
    await office.locator('[data-act="proj-del"]').click();
    await office.locator('[data-act="proj-del"]').click();
    await office.waitFor({state:'detached'});
    /* Días concretos: el 24 de diciembre a 4 h cada año manda sobre el periodo, y no deja pasarse. */
    const year = new Date().getFullYear();
    const eve = year + '-12-24';
    const setDates = async (dates) => {
      for(const d of dates){
        for(let i = 0; i < 24 && !(await page.locator('[data-pf-day="' + d + '"]').count()); i++) await page.locator('#pfDates_days [data-pf-nav="1"]').click();
        await page.locator('[data-pf-day="' + d + '"]').click();
      }
    };
    await view('schedule');
    await panel.locator('[data-act="rule-add"]').click();
    const period = panel.locator('.sg-item').filter({hasText:'Todo el año'});
    await period.waitFor();
    const week = () => period.locator('.sg-week .num').allTextContents();
    assert.deepEqual(await week(), ['8', '8', '8', '8', '8', '–', '–']);
    /* Los campos guardan al salir y no pierden el foco al pasar de un día a otro. */
    await period.locator('[data-d="4"]').fill('7');
    await period.locator('[data-d="4"]').press('Tab');
    assert.deepEqual(await week(), ['8', '8', '8', '8', '7', '–', '–']);
    assert.equal(await period.locator('[data-d="5"]').evaluate((el) => el === document.activeElement), true);
    /* Un segundo periodo se queda con el mes que se elige en él. */
    await panel.locator('[data-act="rule-add"]').click();
    await panel.locator('[data-act="month"][data-m="8"]').click();
    await panel.locator('.sg-item').filter({hasText:'enero – julio, septiembre – diciembre'}).waitFor();
    const august = panel.locator('.sg-item').filter({hasText:/^\s*agosto/i});
    await august.locator('[data-act="rule-del"]').click();
    await august.locator('[data-act="rule-del"]').click();
    await august.waitFor({state:'detached'});
    await panel.locator('[data-act="special-add"]').click();
    await form.waitFor({state:'visible'});
    await page.locator('#pf_hours').fill('4');
    await setDates([eve, year + '-12-31']);
    await page.evaluate(() => { const s = document.getElementById('pf_repeat'); s.value = 'year'; s.dispatchEvent(new Event('change', {bubbles:true})); });
    await page.locator('#pf_name').fill('Víspera');
    if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS + '/smartgp-dia-form.png'});
    await page.locator('#pfSubmit').click();
    await form.waitFor({state:'hidden'});
    const specials = panel.locator('.sg-item').filter({hasText:'Víspera'});
    await specials.nth(1).waitFor();
    assert.match(await specials.first().innerText(), /24 dic\s+Víspera\s+Cada año\s+4/);
    if(process.env.SHOTS){
      await specials.first().scrollIntoViewIfNeeded();
      await page.screenshot({path:process.env.SHOTS + '/smartgp-jornada.png'});
    }
    await specials.nth(1).locator('[data-act="special-del"]').click();
    await specials.nth(1).locator('[data-act="special-del"]').click();
    await specials.nth(1).waitFor({state:'detached'});
    await view('month');
    for(let i = 0; i < 12 && !(await panel.locator('th [data-date="' + eve + '"]').count()); i++){
      await panel.locator('[data-act="next"]').click();
      await page.waitForTimeout(150);
    }
    const cell = panel.locator('th [data-date="' + eve + '"]');
    const total = panel.locator('.is-total [data-date="' + eve + '"]');
    const limit = panel.locator('.is-limit [data-date="' + eve + '"]');
    assert.equal(await limit.locator('b').innerText(), '4');
    await cell.click();
    await panel.locator('[data-act="add"]').click();
    await form.waitFor({state:'visible'});
    await page.locator('#pf_title').fill('Guardia');
    await page.locator('#pf_hours').fill('5');
    await page.locator('#pfSubmit').click();
    await page.locator('#pfError').filter({hasText:'admite como máximo 4 h'}).waitFor();
    await page.locator('#pf_hours').fill('4');
    await page.locator('#pfSubmit').click();
    await form.waitFor({state:'hidden'});
    await total.filter({hasText:/^4$/}).waitFor();
    assert.match(await panel.locator('.sg-day header').innerText(), /Víspera · 4 de 4 h/);
    /* Desde el día se edita la misma jornada, ya rellena. */
    await panel.locator('[data-act="special-day"]').click();
    await form.waitFor({state:'visible'});
    assert.deepEqual(await page.evaluate(() => ['pf_hours', 'pf_repeat', 'pf_name'].map((id) => document.getElementById(id).value)), ['4', 'year', 'Víspera']);
    /* Al dejarla solo en esa fecha, el año siguiente vuelve a mandar el periodo. */
    await page.evaluate(() => { const s = document.getElementById('pf_repeat'); s.value = 'once'; s.dispatchEvent(new Event('change', {bubbles:true})); });
    await page.locator('#pf_hours').fill('6');
    await page.locator('#pfSubmit').click();
    await form.waitFor({state:'hidden'});
    await limit.filter({hasText:/^6$/}).waitFor();
    if(process.env.SHOTS){
      await cell.scrollIntoViewIfNeeded();
      await page.screenshot({path:process.env.SHOTS + '/smartgp-dia-calendario.png'});
      await page.setViewportSize({width:390, height:844});
      await cell.scrollIntoViewIfNeeded();
      await page.screenshot({path:process.env.SHOTS + '/smartgp-dia-movil.png'});
      await page.setViewportSize({width:1280, height:900});
    }
    for(let i = 0; i < 12; i++) await panel.locator('[data-act="next"]').click();
    const next = panel.locator('.is-limit [data-date="' + (year + 1) + '-12-24"]');
    await next.waitFor();
    assert.equal(await next.locator('b').count(), 0);

    await view('projects');
    const opt = panel.locator('.sg-opt input');
    assert.equal(await opt.isChecked(), true, 'preguntar al completar una subtarea viene activado');
    await opt.uncheck();
    await page.waitForTimeout(1200);
    await page.evaluate(() => Workhub.app.navigate('tasks'));
    await page.locator('.card').filter({hasText:'Lanzar la web'}).click();
    await page.locator('#dlgTaskView').waitFor({state:'visible'});
    await page.locator('#tvChecklist li[data-cid="c2"] input').check();
    await page.waitForTimeout(2500);
    assert.equal(await form.isVisible(), false, 'con la opción apagada no pregunta');

    assert.deepEqual(errors, [], 'sin excepciones JavaScript');
    console.log('OK   Smart GP: horas por subtarea, desde la ficha y con la pregunta al completarla; color de las incidencias; jornada de días concretos');
  }finally{
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => { server.kill(); });
