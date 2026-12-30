/* Enlaces de conexión de bases de datos (src/models/db-link.js): leerlos, volver a montarlos y no
   dejar secretos entre las opciones, que se guardan sin cifrar.
   Uso: node tests/vault/db-link.test.js */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Workhub = {models:{}};
new Function('Workhub', fs.readFileSync(path.join(__dirname, '../../src/models/db-link.js'), 'utf8'))(Workhub);
const {parse, build, packEngine, engineOf} = Workhub.models.DbLink;
const ok = (msg) => console.log('OK   ' + msg);
const flat = (x) => x && [x.engine, x.usuario, x.password, x.ip, x.puerto, x.dominio, x.options, x.extra];
const entry = (x) => ({web:packEngine(x.engine, x.options), ip:x.ip, puerto:x.puerto, dominio:x.dominio, usuario:x.usuario});

const CASES = [
  ['postgresql://ana:cl%40ve@db.local:5432/tienda?sslmode=require', ['postgresql', 'ana', 'cl@ve', 'db.local', '5432', 'tienda', 'sslmode=require', '']],
  ['postgres://ana@db.local/tienda', ['postgresql', 'ana', '', 'db.local', '', 'tienda', '', '']],
  ['postgresql+psycopg2://ana:x@db/t', ['postgresql', 'ana', 'x', 'db', '', 't', '', '']],
  ['mysql://root:a@b/c?d@10.0.0.4:3307/web', ['mysql', 'root', 'a@b/c?d', '10.0.0.4', '3307', 'web', '', '']],
  ['mysql://u:100%@h/d', ['mysql', 'u', '100%', 'h', '', 'd', '', '']],
  ['jdbc:mysql://h:3306/d?user=ana&password=p%26q&useSSL=true', ['mysql', 'ana', 'p&q', 'h', '3306', 'd', 'useSSL=true', '']],
  ['mongodb+srv://u:p@c0.abc.mongodb.net/app?retryWrites=true&w=majority', ['mongodb+srv', 'u', 'p', 'c0.abc.mongodb.net', '', 'app', 'retryWrites=true&w=majority', '']],
  ['mongodb://u:p@a:27017,b:27018/app?replicaSet=rs0', ['mongodb', 'u', 'p', 'a:27017,b:27018', '', 'app', 'replicaSet=rs0', '']],
  ['redis://:clave@cache:6379/0', ['redis', '', 'clave', 'cache', '6379', '0', '', '']],
  ['postgresql://u:p@[::1]:5432/d', ['postgresql', 'u', 'p', '[::1]', '5432', 'd', '', '']],
  ['jdbc:sqlserver://sql.local:1433;databaseName=erp;user=sa;password={a;b};encrypt=true', ['sqlserver', 'sa', 'a;b', 'sql.local', '1433', 'erp', 'encrypt=true', '']],
  ['Server=tcp:sql.local,1433;Initial Catalog=erp;User Id=sa;Password="a;""b";Encrypt=True;', ['sqlserver', 'sa', 'a;"b', 'sql.local', '1433', 'erp', 'Encrypt=True', '']],
  ['Server=h;Port=3306;Database=d;Uid=u;Pwd=p=q;', ['mysql', 'u', 'p=q', 'h', '3306', 'd', '', '']],
  ['Host=h;Username=u;Password=p;Database=d', ['postgresql', 'u', 'p', 'h', '', 'd', '', '']],
  ['postgresql://u:p@h/d?sslmode=require&sslpassword=oculta', ['postgresql', 'u', 'p', 'h', '', 'd', 'sslmode=require', 'sslpassword=oculta']]
];
CASES.forEach(([link, want]) => assert.deepEqual(flat(parse(link)), want, link));
['', 'hola', 'https://kanlane.com/?a=b', 'db.local', 'a=b', 'postgresql://', 'Server=h'].forEach((x) => assert.equal(parse(x), null, x));
ok('lee direcciones, JDBC y cadenas de .NET; lo que no es un enlace, no');

CASES.forEach(([link]) => {
  const a = parse(link);
  const b = parse(build(entry(a), a.password));
  assert.deepEqual(flat(b), flat(Object.assign({}, a, {extra:''})), link);
});
assert.equal(build({web:'postgresql?sslmode=require', ip:'db.local', puerto:'5432', dominio:'mi tienda', usuario:'ana@x'}, 'p@/:#ñ'), 'postgresql://ana%40x:p%40%2F%3A%23%C3%B1@db.local:5432/mi%20tienda?sslmode=require');
assert.equal(build({web:'mysql', ip:'h', usuario:'u'}, '••••', true), 'mysql://u:••••@h');
assert.equal(build({web:'', ip:'h'}, 'x'), '', 'sin motor no hay enlace');
assert.equal(build({web:'mysql', ip:''}, 'x'), '', 'sin servidor, tampoco');
assert.equal(engineOf({web:'https://x.es'}), null);
ok('al montarlo sale el mismo enlace, con la contraseña codificada');
