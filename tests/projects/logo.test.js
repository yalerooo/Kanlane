/* Logo del proyecto: qué valores se admiten y que no se pierda al guardar. Uso: node tests/projects/logo.test.js */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const Workhub = {models:{}, utils:{}, t:(s) => s};
const ctx = vm.createContext({Workhub, console, setTimeout, URL, Date, document:{}, window:{}});
['src/utils/html.js', 'src/core/emitter.js', 'src/models/collection-model.js', 'src/models/project-templates.js',
  'src/models/project-logo.js', 'src/models/project-model.js']
  .forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', f), 'utf8'), ctx, {filename:f}));
const Logo = Workhub.models.ProjectLogo;
const IMG = 'data:image/webp;base64,AAAA';

(async () => {
  assert.equal(Logo.clean('i:cohete'), 'i:cohete');
  assert.equal(Logo.clean(IMG), IMG);
  ['', null, 7, {}, 'i:noexiste', 'i:constructor', 'https://ejemplo.com/a.png', 'data:image/svg+xml;base64,AAAA',
    'data:image/png;base64,AA" onerror="x', IMG + 'A'.repeat(Logo.MAX)].forEach((bad) => assert.equal(Logo.clean(bad), null, String(bad).slice(0, 40)));
  assert.match(Logo.html({nombre:'Ana <b>', logo:'"><script>'}), /^[^<]*$/, 'un logo que no vale deja las iniciales');
  assert.match(Logo.html({nombre:'Ana', logo:IMG}), /^<img /);
  assert.ok(Logo.icons().length > 20 && Logo.icons().every((i) => Logo.clean(i.logo) && i.name));
  console.log('OK   logo: solo iconos de la lista e imágenes pequeñas');

  const m = new Workhub.models.ProjectModel();
  let saved = null;
  m.items = [{id:'p', nombre:'Uno', logo:IMG, createdAt:1}];
  m.set = (id, data) => { saved = data; return Promise.resolve(); };
  await m.save('p', 'Dos', null, {tipo:'kanban'});
  assert.equal(saved.logo, IMG, 'cambiar otra cosa no lo quita');
  await m.save('p', 'Dos', null, {tipo:'kanban', logo:'i:hoja'});
  assert.equal(saved.logo, 'i:hoja');
  await m.save('p', 'Dos', null, {tipo:'kanban', logo:null});
  assert.equal('logo' in saved, false, 'null lo quita');
  console.log('OK   logo: se conserva al guardar y se puede quitar');
})().catch((err) => { console.error(err); process.exit(1); });
