/* Apariencia: el editor. En modo local, con el plugin oficial instalado: un tema de un clic, los
   controles, la vista en vivo, los temas propios y deshacer, y que todo llegue al resto de Kanlane.
   Uso: node tests/e2e/apariencia.js */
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
    await page.locator('#pNombre').fill('Aspecto');
    await page.locator('#pTypes [data-type="desarrollo"]').click();
    await page.locator('#btnSaveProject').click();
    await page.locator('#dlgProject').waitFor({state:'hidden', timeout:10000});
    await page.evaluate(() => { const b = document.querySelector('.consent [data-act="reject"]'); if(b) b.click(); });

    await page.evaluate(async () => {
      const pc = Workhub.app.controllers.plugins;
      await pc.installOfficial(Workhub.services.officialPlugins.findIndex((p) => p.manifest.id === 'workhub.apariencia'));
      await pc.confirmDialog();
    });
    await page.waitForFunction(() => { const e = Workhub.app.controllers.plugins.bg.get('workhub.apariencia'); return !!e && e.frame.ready; }, null, {timeout:20000});
    await page.evaluate(() => Workhub.app.controllers.plugins.open('workhub.apariencia'));
    const panel = page.frameLocator('#pluginFrameWrap iframe');
    await panel.locator('#stage').waitFor({timeout:20000});
    /* Lo que hay puesto en <html>, que es lo que ve el resto de Kanlane. */
    const has = (attr, value) => page.waitForFunction(([a, v]) => document.documentElement.getAttribute(a) === v, [attr, value]);

    await panel.locator('[data-theme-id="aurora"]').click();
    await has('data-theme', 'dark');
    await has('data-glass', 'strong');
    assert.equal(await panel.locator('[data-theme-id="aurora"]').getAttribute('aria-pressed'), 'true');

    /* Pulsar una parte de la vista abre su apartado. */
    await panel.locator('.pv-cta').click();
    assert.equal(await panel.locator('[aria-selected="true"]').getAttribute('data-tab'), 'color');
    await panel.locator('[data-set="tint"][data-value="strong"]').click();
    await has('data-tint', 'strong');
    assert.equal(await panel.locator('.pv-clients').isVisible(), true, 'al cambiar las fichas, la vista enseña los clientes');

    /* Tema propio: se guarda con su nombre, sin interpretarlo como HTML, y vuelve entero. */
    await panel.locator('[data-tab="themes"]').click();
    await panel.locator('#keep').click();
    await panel.locator('#themeName').fill('<b>Mío</b>');
    await panel.locator('#themeName').press('Enter');
    assert.equal(await panel.locator('.is-mine > button > span').last().innerText(), '<b>Mío</b>');
    await panel.locator('[data-theme-id="papel"]').click();
    await has('data-palette', 'warm');
    await panel.locator('.is-mine > button').first().click();
    await has('data-tint', 'strong');
    await has('data-palette', 'slate');

    await panel.locator('#undo').click();
    await has('data-palette', 'warm');
    await panel.locator('#reset').click();
    await has('data-palette', null);
    await has('data-tint', null);

    /* Al cerrar y volver a abrir, el tema propio sigue; y se puede quitar. */
    await page.locator('#btnPluginBack').click();
    await page.evaluate(() => Workhub.app.controllers.plugins.open('workhub.apariencia'));
    await panel.locator('.is-mine').waitFor({timeout:20000});
    await panel.locator('.is-mine').hover();
    await panel.locator('.drop').click();
    await panel.locator('.is-mine').waitFor({state:'detached'});

    /* En el móvil, el menú sigue abajo aunque se elija arriba. */
    await panel.locator('[data-tab="form"]').click();
    await panel.locator('[data-set="nav"][data-value="top"]').click();
    await has('data-nav', 'top');
    await page.setViewportSize({width:390, height:844});
    const tabs = await page.locator('.tabs').boundingBox();
    assert.ok(tabs.y > 600, 'el menú del móvil va abajo (' + tabs.y + ')');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'sin desbordamiento');

    assert.deepEqual(errors, [], 'sin excepciones JavaScript');
    console.log('OK   Apariencia: temas, vista en vivo, temas propios, deshacer y menú');
  }finally{
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => { server.kill(); });
