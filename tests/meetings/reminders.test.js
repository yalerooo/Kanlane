/* Avisos de las reuniones: varias antelaciones, cuál toca en cada momento, las propias de una
   reunión y qué pasa con unas reglas de Firestore que aún no admiten el campo.
   Uso: node tests/meetings/reminders.test.js */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = {};
const Workhub = {models:{TaskModel:{isDone:() => false}}, controllers:{}, i18n:{locale:'es-ES'},
  services:{preferences:{read:(k, d) => (k in store ? store[k] : d), write:(k, v) => { store[k] = v; }}},
  views:{toast:{}}, utils:{}, t:(text, data) => text.replace(/\{(\w+)\}/g, (m, k) => data[k])};
const ctx = vm.createContext({Workhub, Date, Promise, JSON, String, Math, Number, Object, Array, isNaN, console:{warn(){}},
  setInterval:() => 0, setTimeout, document:{addEventListener(){}, hidden:false}});
['core/emitter', 'utils/dates', 'utils/urls', 'models/collection-model', 'models/meeting-model', 'controllers/reminders-controller'].forEach((f) => {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src', f + '.js'), 'utf8'), ctx);
});
const {MeetingModel} = Workhub.models;
const ok = (name) => console.log('OK   ' + name);
const at = (text) => new Date(text);
const plain = (x) => JSON.parse(JSON.stringify(x));

(async () => {
  {
    const m = {date:'2027-01-15', start:'11:30'};
    const lead = (now, leads) => { const d = MeetingModel.dueReminder(m, leads || [1440, 10], at(now)); return d && d.lead; };
    assert.equal(lead('2027-01-13T23:59'), null);
    assert.equal(lead('2027-01-14T00:00'), 1440, 'la víspera, desde que empieza el día');
    assert.equal(lead('2027-01-15T11:19'), 1440, 'si la víspera no se abrió Kanlane, avisa al abrirlo');
    assert.equal(lead('2027-01-15T11:20'), 10);
    assert.equal(lead('2027-01-15T11:30:40'), 10, 'el minuto en que empieza');
    assert.equal(lead('2027-01-15T11:31'), null, 'ya ha empezado');
    assert.equal(lead('2027-01-14T12:00', [10]), null);
    assert.equal(lead('2027-01-15T11:25', []), null);
    assert.equal(lead('2027-01-08T09:00', [10080]), 10080);
    ok('qué antelación toca en cada momento');
  }
  {
    const day = {date:'2027-01-15', start:''};
    assert.equal(MeetingModel.dueReminder(day, [10], at('2027-01-15T09:00')), null);
    assert.deepEqual(plain(MeetingModel.dueReminder(day, [1440, 10], at('2027-01-14T09:00'))), {lead:1440, days:1, minutes:null});
    assert.deepEqual(plain(MeetingModel.dueReminder({date:'2027-01-15', start:'00:05'}, [10], at('2027-01-14T23:58'))), {lead:10, days:1, minutes:7}, 'cruza la medianoche');
    ok('reuniones sin hora y pasada la medianoche');
  }
  {
    assert.deepEqual(plain(MeetingModel.cleanLeads([1440, 10, 10, 7, '5'])), [10, 1440]);
    const base = {title:'x', date:'2027-01-15', start:'', end:'', notas:''};
    assert.ok(!('reminders' in MeetingModel.validate(Object.assign({reminders:null}, base)).body), 'sin tocar, sigue los Ajustes');
    assert.deepEqual(plain(MeetingModel.validate(Object.assign({reminders:[]}, base)).body.reminders), [], 'ninguno');
    ok('validación');
  }
  {
    /* Reglas antiguas: se repite sin el campo; un permiso denegado de verdad sigue fallando. */
    const writes = [];
    const old = new MeetingModel();
    old.col = {add:(d) => { writes.push(Object.keys(d).join()); return 'reminders' in d ? Promise.reject(Object.assign(new Error('x'), {code:'permission-denied'})) : Promise.resolve({id:'1'}); }};
    assert.equal((await old.add({title:'a', reminders:[10]})).id, '1');
    await old.add({title:'b', reminders:[10]});
    assert.deepEqual(writes, ['title,reminders', 'title', 'title']);
    assert.equal(old.remindersUnsupported, true);
    const viewer = new MeetingModel();
    viewer.col = {add:() => Promise.reject(Object.assign(new Error('x'), {code:'permission-denied'}))};
    await assert.rejects(viewer.add({title:'a', reminders:[10]}));
    assert.equal(viewer.remindersUnsupported, false);
    ok('reglas publicadas sin el campo');
  }
  {
    store.workhub_reminders = JSON.stringify({on:true, taskLead:1, meetLead:30});
    const said = [];
    Workhub.views.toast.success = (text) => said.push(text);
    const model = (items) => ({items, isReady:() => true, on(){}});
    const pad = (n) => (n < 10 ? '0' : '') + n;
    const day = new Date(); day.setDate(day.getDate() + 1);
    const tomorrow = day.getFullYear() + '-' + pad(day.getMonth() + 1) + '-' + pad(day.getDate());
    const app = {projectId:'p', models:{tasks:model([]), meetings:model([
      {id:'a', title:'Con la víspera', date:tomorrow, start:'23:59', reminders:[10, 1440]},
      {id:'b', title:'Como en Ajustes', date:tomorrow, start:'23:59'}
    ])}};
    const c = new Workhub.controllers.RemindersController(app, {bind(){}, render(){}});
    assert.deepEqual(plain(c.prefs), {on:true, taskLead:1, meetLeads:[30]}, 'la antelación única de antes se conserva');
    c.check();
    c.check();
    assert.deepEqual(said, ['«Con la víspera» es mañana a las 23:59'], 'solo la que lo pide, y una vez');
    ok('avisos: los propios de la reunión mandan sobre los Ajustes');
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
