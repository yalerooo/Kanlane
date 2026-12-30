/* El dibujo de un plugin de terceros: solo piezas, colores y movimientos conocidos, con todo lo demás
   fuera, y nada que Firestore no pueda guardar. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');

const context = {Workhub:{services:{}, utils:{urls:{safeUrl:(u) => u}}}, console, Object, URL, setTimeout, clearTimeout, window:{addEventListener(){}}, document:{}, location:{}};
vm.createContext(context);
vm.runInContext(read('src/services/plugin-scene.js'), context);
vm.runInContext(read('src/services/plugin-host.js'), context);
const {pluginScene, pluginHost} = context.Workhub.services;
const plain = (v) => JSON.parse(JSON.stringify(v));

const bar = {type:'block', x:10, y:10, w:20, h:40, move:'grow'};
const error = (shapes) => pluginScene.validate({shapes}).error;

/* Correcto: se completan los valores y se descarta lo desconocido. */
const ok = plain(pluginScene.validate({shapes:[Object.assign({onclick:'alert(1)', style:'x'}, bar), {type:'line', points:[0, 0, 10, 10]}], html:'<b>'}));
assert.deepEqual(ok, {scene:{shapes:[
  {type:'block', x:10, y:10, w:20, h:40, r:8, color:'mid', move:'grow'},
  {type:'line', width:5, points:[0, 0, 10, 10], color:'mid', move:'none'}]}});

/* Incorrecto: se dice qué pieza y qué campo. */
[[Object.assign({}, bar, {x:900}), 'x'], [Object.assign({}, bar, {w:NaN}), 'w'], [Object.assign({}, bar, {x:'"><script>'}), 'x'],
  [Object.assign({}, bar, {color:'red'}), 'color'], [Object.assign({}, bar, {move:'boing'}), 'move'], [Object.assign({}, bar, {move:'draw'}), 'move'],
  [Object.assign({}, bar, {move:'slide', from:'"'}), 'from'], [{type:'constructor'}, 'type'], [{type:'image', src:'x'}, 'type'], [null, 'type'],
  [{type:'line', points:[[0, 0], [1, 1]]}, 'points'], [{type:'line', points:[0, 0, 1]}, 'points'], [{type:'text', x:1, y:1, text:'demasiado'}, 'text'],
  [{type:'icon', x:20, y:20, name:'<svg>'}, 'name']].forEach(([shape, field]) => {
  assert.match(error([bar, shape]), new RegExp('pieza 2: ' + field + '\\.$'), JSON.stringify(shape));
});
assert.match(error([bar]), /entre 2 y 24/);
assert.match(error(Array(25).fill(bar)), /entre 2 y 24/);
assert.match(error([Object.assign({}, bar, {move:'none'}), Object.assign({}, bar, {move:'none'})]), /tiene que moverse/);
assert.ok(pluginScene.validate(null).error && pluginScene.validate({shapes:'x'}).error);

/* En el manifiesto: sin dibujo no hay campo; mal hecho, impide instalar pero no abrir. */
const base = {id:'com.prueba.uno', name:'Uno'};
assert.equal('scene' in pluginHost.validateManifest(base, false, true).manifest, false);
assert.match(pluginHost.validateManifest(Object.assign({scene:{shapes:[]}}, base), false, true).error, /scene/);
const lenient = pluginHost.validateManifest(Object.assign({scene:{shapes:[]}}, base), false);
assert.ok(lenient.manifest && !('scene' in lenient.manifest));

/* La plantilla y el ejemplo de la guía dan el visto bueno. */
const template = {window:{}, document:{getElementById(){}}, WorkhubPlugin:{connect:() => new Promise(() => {})}};
vm.createContext(template);
const manifest = vm.runInContext(read('plugins/plantilla/plantilla.js') + '\n;MANIFEST', template);
const done = pluginHost.validateManifest(plain(manifest), false, true);
assert.ok(done.manifest.scene.shapes.length > 4, done.error);
const guide = /scene: (\{\r?\n  shapes: \[[\s\S]*?\r?\n\})\r?\n```/.exec(read('docs/PLUGINS.md'))[1];
assert.ok(pluginScene.validate(vm.runInNewContext('(' + guide + ')')).scene);

console.log('Dibujo de los plugins: correcto.');
