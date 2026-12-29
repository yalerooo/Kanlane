/* Alta de cuenta, verificación y cofre con Auth/Firestore emulados. */
const assert = require('node:assert/strict');
const openTab = require('./open-tab');
const path = require('node:path');
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../..');
const port = 28638;
const url = 'http://localhost:' + port + '/app/';
const authUrl = 'http://127.0.0.1:9197';
const server = spawn(process.execPath, [path.join(root, 'scripts/dev/dev.js'), '--emulador', '--sin-recarga', '--puerto', String(port)], {cwd:root, stdio:['ignore', 'ignore', 'inherit']});
const chrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find((candidate) => fs.existsSync(candidate));

async function ready(){
  for(let i = 0; i < 300; i++){
    try{ if((await fetch(url)).ok && (await fetch(authUrl)).status < 500) return; }catch(e){}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('No arrancaron el servidor y el emulador de Authentication');
}

async function verify(email){
  let code;
  for(let i = 0; i < 50; i++){
    const response = await fetch(authUrl + '/emulator/v1/projects/demo-workhub/oobCodes');
    const data = await response.json();
    code = (data.oobCodes || []).find((item) => item.email === email && item.requestType === 'VERIFY_EMAIL');
    if(code) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(code, 'el emulador recibió el correo de verificación');
  const response = await fetch(authUrl + '/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({oobCode:code.oobCode})
  });
  assert.equal(response.status, 200, 'la cuenta se verifica');
}

/* Con Firebase tardando en llegar, el formulario ya se usa: lo que se elige, se escribe o se envía
   mientras tanto no se pierde ni vuelve a «Inicia sesión», y cada envío se atiende una sola vez. */
async function slowStart(browser){
  const context = await browser.newContext({viewport:{width:1280,height:850}, locale:'es-ES'});
  await context.route('**/firebasejs/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    if(!route.request().url().includes('firebase-auth')) return route.continue();
    /* La ventana de Google no se abre de verdad: solo se cuenta que se ha pedido. */
    const res = await route.fetch();
    return route.fulfill({response:res, body:(await res.text()) +
      '\n;firebase.auth.Auth.prototype.signInWithPopup = function(){ window.__popups = (window.__popups || 0) + 1; return new Promise(function(){}); };'});
  });
  let byWorker = 0, byFirebase = 0;
  context.on('request', (r) => {
    if(r.method() !== 'POST') return;
    if(r.url().endsWith('/__/mail/v1')) byWorker++;
    if(r.url().includes('accounts:sendOobCode')) byFirebase++;
  });
  const open = async () => {
    const page = await context.newPage();
    await page.goto(url, {waitUntil:'domcontentloaded', timeout:15000});
    await page.locator('#authPanel').waitFor({state:'visible', timeout:30000});
    const no = page.locator('.consent [data-act="reject"]');
    if(await no.isVisible()) await no.click();
    assert.equal(await page.evaluate(() => typeof window.firebase), 'undefined', 'Firebase aún no ha llegado');
    return page;
  };
  /* Firebase ha contestado que no hay sesión y el acceso ya es el definitivo. */
  const settled = async (page) => {
    await page.waitForFunction(() => window.firebase && window.firebase.apps && window.firebase.apps.length, null, {timeout:30000});
    await page.waitForTimeout(1500);
  };

  const askReset = async () => {
    byWorker = byFirebase = 0;
    const page = await open();
    await page.locator('#authForgot').click();
    await page.locator('#authEmail').fill('nadie-lento-' + Date.now() + '@example.test');
    await page.locator('#authSubmit').click();
    await settled(page);
    await page.locator('#authSent').waitFor({state:'visible'});
    assert.equal(await page.locator('#authTitle').textContent(), 'Revisa tu correo');
    await page.close();
  };
  await askReset();
  assert.deepEqual([byWorker, byFirebase], [1, 0], 'el enlace de la contraseña se pide una sola vez');
  /* Si el Worker no puede mandarlo lo hace Firebase, aunque aún no hubiera llegado. */
  await context.route('**/__/mail/v1', (route) => route.fulfill({status:503, body:''}));
  await askReset();
  assert.deepEqual([byWorker, byFirebase], [1, 1], 'sin Worker lo manda Firebase, una sola vez');

  const signup = await open();
  await signup.locator('#authSwitchLink').click();
  await signup.locator('#authName').fill('Persona rápida');
  await signup.locator('#authPass').fill('contraseña-prueba-123');
  await settled(signup);
  assert.equal(await signup.locator('#authTitle').textContent(), 'Crea tu cuenta', 'sigue en «Crear cuenta»');
  assert.equal(await signup.locator('#authName').inputValue(), 'Persona rápida');
  assert.equal(await signup.locator('#authPass').inputValue(), 'contraseña-prueba-123', 'y no se vacía la contraseña');

  /* El emulador solo ofrece correo y contraseña: aquí se le añade Google. */
  await context.route('**/src/config/firebase-config.js', async (route) => {
    const res = await route.fetch();
    return route.fulfill({response:res, body:(await res.text()) + ';window.WORKHUB_FIREBASE.providers = ["google", "password"];'});
  });
  const google = await open();
  await google.locator('[data-provider="google"]').click();
  await settled(google);
  assert.equal(await google.evaluate(() => window.__popups), 1, 'el acceso con Google pulsado antes de tiempo se abre, una sola vez');
  await context.close();
  console.log('OK   acceso con Firebase lento: se conserva lo elegido, lo escrito y lo enviado');
}

(async () => {
  await ready();
  const browser = await chromium.launch({headless:true, ...(chrome ? {executablePath:chrome} : {})});
  try{
    await slowStart(browser);
    const context = await browser.newContext({viewport:{width:1280,height:850}, locale:'es-ES'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(url, {waitUntil:'domcontentloaded', timeout:15000});
    if(await page.locator('.consent [data-act="reject"]').isVisible()) await page.locator('.consent [data-act="reject"]').click();
    await page.locator('#authPanel').waitFor({state:'visible', timeout:30000});
    /* El idioma cambia en vivo, sin recargar la página, y al volver queda como estaba. Después
       de eso la app se recarga una vez al entrar (lo comprueba el resto de la prueba). */
    await page.evaluate(() => { window.__samePage = true; });
    await page.locator('#authLang [data-lang-choice="en"]').click();
    await page.locator('#authTitle', {hasText:'Sign in'}).waitFor({state:'visible'});
    assert.equal(await page.locator('#authEmail').getAttribute('placeholder'), 'Email');
    await page.locator('#authLang [data-lang-choice="es"]').click();
    await page.locator('#authTitle', {hasText:'Inicia sesión'}).waitFor({state:'visible'});
    assert.equal(await page.locator('#authEmail').getAttribute('placeholder'), 'Correo electrónico');
    assert.equal(await page.evaluate(() => window.__samePage), true, 'cambiar de idioma no recarga la página');
    /* Un correo mal escrito se avisa en su campo, sin llegar al servidor. */
    await page.locator('#authEmail').fill('no-es-un-correo');
    await page.locator('#authSubmit').click();
    await page.locator('#authEmailErr').waitFor({state:'visible'});
    assert.equal(await page.locator('#authEmail').getAttribute('aria-invalid'), 'true');
    /* Pedir el enlace de la contraseña lleva al paso «Revisa tu correo», aunque no haya cuenta. */
    await page.locator('#authForgot').click();
    await page.locator('#authEmail').fill('nadie-' + Date.now() + '@example.test');
    await page.locator('#authSubmit').click();
    await page.locator('#authSent').waitFor({state:'visible'});
    assert.equal(await page.locator('#authEmailForm').isVisible(), false);
    assert.equal(await page.locator('#authSentResend').isDisabled(), true, 'reenviar descansa unos segundos');
    await page.locator('#authSentBack').click();
    await page.locator('#authPass').waitFor({state:'visible'});
    await page.locator('#authSwitchLink').click();
    /* Al crear la cuenta, el medidor acompaña a la contraseña. */
    await page.locator('#authPass').fill('corta');
    assert.equal(await page.locator('#authMeter').getAttribute('data-level'), 'short');
    const email ='test-' + Date.now() + '@example.test';
    await page.locator('#authName').fill('Persona de prueba');
    await page.locator('#authEmail').fill(email);
    await page.locator('#authPass').fill('contraseña-prueba-123');
    await page.locator('#authSubmit').click();
    await page.locator('.auth-loading.is-verify').waitFor({state:'visible'});
    await verify(email);
    await page.getByRole('button', {name:'Ya lo he verificado'}).click();
    await page.locator('#dlgProject').waitFor({state:'visible', timeout:30000});
    await page.locator('#pNombre').fill('Proyecto en Firebase');
    await page.locator('#pTypes [data-type="desarrollo"]').click();
    await page.locator('#btnSaveProject').click();
    /* Paso de privacidad del asistente: «Solo contraseñas» viene elegido. */
    await page.locator('#pStep2').waitFor({state:'visible'});
    await page.locator('#btnSaveProject').click();
    await page.locator('#dlgProject').waitFor({state:'hidden'});

    await page.locator('#tabVault').click();
    await page.locator('#masterPass2Wrap').waitFor({state:'visible'});
    await page.locator('#masterPass').fill('maestra-prueba-123');
    await page.locator('#masterPass2').fill('maestra-prueba-123');
    await page.locator('#btnUnlock').click();
    await page.locator('#recoveryReveal').waitFor({state:'visible'});
    await page.locator('#recoveryCheck').fill((await page.locator('#recoveryKeyBox').textContent()).trim().split('-')[+(await page.locator('#recoveryCheckN').textContent()) - 1]);
    await page.locator('#recoveryConfirmChk').check();
    await page.locator('#btnRecoveryContinue').click();
    await page.locator('#vaultContent').waitFor({state:'visible'});
    await page.locator('#btnLock').click();
    await page.locator('#masterPass').fill('maestra-prueba-123');
    await page.locator('#btnUnlock').click();
    await page.locator('#vaultContent').waitFor({state:'visible'});
    await page.locator('#tabTasks').click();
    await page.locator('#btnNew').click();
    await page.locator('#fTitle').fill('Tarea guardada en la nube');
    await page.locator('#btnSave').click();
    await page.locator('.card').filter({hasText:'Tarea guardada en la nube'}).waitFor();
    await openTab(page, '#tabData');
    await page.locator('#cloudBackupHead').waitFor({state:'visible'});
    await page.locator('#btnEnableCloudBackup').click();
    await page.locator('#cloudBackupKeyWrap').waitFor({state:'visible'});
    const recoveryKey = await page.locator('#cloudBackupKey').inputValue();
    assert.equal(recoveryKey.length, 43, 'clave de recuperación de 256 bits');
    await page.locator('#cloudBackupHistory .backup-version').waitFor({state:'visible', timeout:30000});
    const storedChunk = await page.evaluate(async () => {
      const id = document.querySelector('#cloudBackupHistory .backup-version button').dataset.id;
      const snap = await Workhub.app.rootDb.collection('backup_versions/' + id + '/chunks').doc('0').get();
      return snap.data().data;
    });
    assert.ok(!storedChunk.includes('Tarea guardada en la nube'), 'Firestore solo recibe contenido cifrado');
    await page.evaluate(async () => {
      const app = Workhub.app;
      const copy = await app.models.backup.build('Proyecto eliminado');
      await Workhub.services.cloudBackup.save(app.rootDb, 'proyecto-eliminado', copy,
        Workhub.services.cloudBackup.getKey(app.rootDb.me.uid));
    });

    /* Otra sesión y otro almacenamiento local: la copia se recupera solo con
       la clave guardada por la persona usuaria. */
    const secondContext = await browser.newContext({viewport:{width:1280,height:850}, locale:'es-ES', acceptDownloads:true});
    const second = await secondContext.newPage();
    await second.goto(url, {waitUntil:'domcontentloaded', timeout:15000});
    if(await second.locator('.consent [data-act="reject"]').isVisible()) await second.locator('.consent [data-act="reject"]').click();
    await second.locator('#authEmail').fill(email);
    await second.locator('#authPass').fill('contraseña-prueba-123');
    await second.locator('#authSubmit').click();
    await second.locator('#tabTasks').waitFor({state:'visible', timeout:30000});
    await openTab(second, '#tabData');
    await second.locator('#cloudBackupSetup').waitFor({state:'visible'});
    await second.locator('#cloudBackupImportKey').fill('A'.repeat(43));
    await second.locator('#btnUseCloudBackupKey').click();
    await second.locator('#dataError').getByText('La clave no es válida o no abre las copias de esta cuenta.').waitFor();
    await second.locator('#cloudBackupImportKey').fill(recoveryKey);
    await second.locator('#btnUseCloudBackupKey').click();
    await second.locator('#cloudBackupHistory .backup-version').first().waitFor({state:'visible'});
    await second.locator('#cloudBackupHistory .backup-version').filter({hasText:'Otro proyecto'}).waitFor();
    const downloadPromise = second.waitForEvent('download');
    await second.locator('#cloudBackupHistory .backup-version').filter({hasText:'Otro proyecto'})
      .locator('[data-cloud-action="download"]').click();
    const download = await downloadPromise;
    const saved = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    assert.equal(saved.tasks[0].title, 'Tarea guardada en la nube');
    await second.setViewportSize({width:390,height:844});
    assert.equal(await second.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false,
      'copias cifradas sin desbordamiento horizontal en móvil');
    await secondContext.close();
    /* ---------- automatizaciones: se guardan con el proyecto, se ejecutan una vez y dejan registro ---------- */
    await page.locator('#tabTasks').click();
    const auto = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const app = Workhub.app, c = app.controllers.automations, tasks = app.models.tasks, A = Workhub.models.Automations;
      const stages = c.ctx().stages;
      await c.load(true);
      c.rules = A.normalizeAll([{name:'Prueba de regla', trigger:{type:'moved', stage:stages[1].key}, actions:[{type:'subtask', text:'Revisar'}, {type:'due', days:3}]}]);
      await c.saveRules();
      const ref = await tasks.save(null, {title:'Tarea automática', desc:'', status:stages[0].key, cliente:'', contacto:'', dueDate:'', labels:[], checklist:[]});
      await sleep(600);
      tasks.move(ref.id, stages[1].key);
      await sleep(2500);
      /* Ir y volver a la misma columna no la ejecuta otra vez: no cambiaría nada. */
      tasks.move(ref.id, stages[0].key);
      await sleep(600);
      tasks.move(ref.id, stages[1].key);
      await sleep(2500);
      const task = tasks.find(ref.id);
      const notes = await tasks.notes(ref.id).get();
      /* Como al abrir en otro dispositivo: lo guardado vuelve del servidor. */
      c.rules = [];
      await c.load(true);
      return {uid:app.rootDb.me.uid, checklist:(task.checklist || []).map((x) => x.text), due:!!task.dueDate,
        log:notes.docs.map((d) => d.data().kind + ':' + d.data().text), saved:c.rules.map((r) => r.name), canManage:c.canManage()};
    });
    assert.equal(auto.canManage, true);
    assert.deepEqual(auto.checklist, ['Revisar'], 'la regla añade su subtarea una sola vez');
    assert.equal(auto.due, true, 'y pone la fecha límite');
    assert.equal(auto.log.length, 1, 'una sola línea en la actividad: ' + JSON.stringify(auto.log));
    assert.match(auto.log[0], /^activity:Automatización «Prueba de regla»: añadió la subtarea «Revisar», puso la fecha límite el /);
    assert.deepEqual(auto.saved, ['Prueba de regla'], 'las reglas sobreviven a volver a cargarlas');
    await page.locator('#btnTasksMore').click();
    await page.locator('#btnAutomations').click();
    await page.locator('#autoBody .auto-rule').filter({hasText:'Prueba de regla'}).waitFor();
    await page.locator('#btnAutoClose').click();
    assert.deepEqual(errors, [], 'sin excepciones JavaScript');
    await context.close();
    console.log('OK   Firebase emulado: alta, verificación, proyecto, cofre y automatizaciones');
  }finally{
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => { server.kill(); });
