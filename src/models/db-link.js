/* Enlace de conexión de una base de datos: lo separa en datos y lo vuelve a montar.
   - Entiende direcciones (postgresql://usuario:clave@servidor:5432/tienda?sslmode=require), las de
     JDBC y las cadenas de SQL Server y .NET (Server=…;Database=…;User Id=…;Password=…).
   - La contraseña sale aparte: el enlace no se guarda nunca, se monta al copiarlo.
   - El motor y sus opciones, que no son secretos, van en el campo `web` de la credencial
     («postgresql?sslmode=require»): así no hacen falta campos nuevos en las reglas. */
(function(){
  /* text: cómo se escribe el enlace; 'pairs' es el Clave=valor; de SQL Server. */
  const ENGINES = {
    mysql: {name:'MySQL', port:'3306'},
    mariadb: {name:'MariaDB', port:'3306'},
    postgresql: {name:'PostgreSQL', port:'5432'},
    sqlserver: {name:'SQL Server', port:'1433', text:'pairs'},
    mongodb: {name:'MongoDB', port:'27017'},
    'mongodb+srv': {name:'MongoDB Atlas', port:''},
    redis: {name:'Redis', port:'6379'},
    rediss: {name:'Redis (TLS)', port:'6379'}
  };
  const ALIAS = {postgres:'postgresql', pgsql:'postgresql', mysql2:'mysql', mysqlx:'mysql', mssql:'sqlserver'};
  const PAIR = {
    'server':'ip', 'data source':'ip', 'host':'ip', 'address':'ip', 'addr':'ip', 'network address':'ip', 'servername':'ip', 'port':'puerto', 'portnumber':'puerto',
    'database':'dominio', 'initial catalog':'dominio', 'databasename':'dominio',
    'user id':'usuario', 'uid':'usuario', 'user':'usuario', 'username':'usuario', 'password':'password', 'pwd':'password'
  };
  const SECRET = /pass|pwd|secret|token|credential|key/i;

  const decode = (text) => { try{ return decodeURIComponent(text); }catch(e){ return text; } };

  /* 'servidor:5432' → [servidor, puerto]. Varios servidores se quedan juntos, con sus puertos. */
  function splitPort(host, sign){
    const m = host.indexOf(',') === -1 || sign === ',' ? new RegExp('^(.+)' + sign + '\\s*(\\d{1,5})$').exec(host) : null;
    return m && (sign === ',' || m[1].indexOf(':') === -1 || /\]$/.test(m[1])) ? [m[1].trim(), m[2]] : [host, ''];
  }

  /* Las opciones se guardan sin cifrar: lo que parezca secreto se devuelve aparte. */
  function sortOptions(list, out){
    const plain = [], secret = [];
    list.forEach(([k, v]) => (SECRET.test(k) || SECRET.test(v) ? secret : plain).push(k + '=' + v));
    out.options = plain.join('&');
    out.extra = secret.join('\n');
    return out;
  }

  function parseUrl(engine, rest){
    /* Una contraseña sin codificar puede llevar @, / o ?: manda la última arroba. */
    let q = rest.indexOf('?');
    const last = rest.lastIndexOf('@');
    if(q !== -1 && last > q && (rest.slice(0, q).indexOf('@') === -1 || rest.slice(q, last).indexOf('=') === -1)) q = rest.indexOf('?', last);
    const main = (q === -1 ? rest : rest.slice(0, q)).replace(/#[^@]*$/, '');
    const at = main.lastIndexOf('@');
    const who = at === -1 ? '' : main.slice(0, at);
    const colon = who.indexOf(':');
    const where = main.slice(at + 1);
    const slash = where.indexOf('/');
    const [ip, puerto] = splitPort(slash === -1 ? where : where.slice(0, slash), ':');
    const out = {
      engine:engine, ip:decode(ip), puerto:puerto, dominio:slash === -1 ? '' : decode(where.slice(slash + 1)),
      usuario:decode(colon === -1 ? who : who.slice(0, colon)), password:colon === -1 ? '' : decode(who.slice(colon + 1))
    };
    const options = [];
    (q === -1 ? '' : rest.slice(q + 1).replace(/#.*$/, '')).split('&').filter(Boolean).forEach((part) => {
      const i = part.indexOf('='), k = i === -1 ? part : part.slice(0, i), v = i === -1 ? '' : part.slice(i + 1);
      /* JDBC lleva el usuario y la contraseña entre las opciones. */
      if(/^user(name)?$/i.test(k) && !out.usuario) out.usuario = decode(v);
      else if(/^password$/i.test(k) && !out.password) out.password = decode(v);
      else options.push([k, v]);
    });
    return sortOptions(options, out);
  }

  function parsePairs(engine, text, host){
    const out = {engine:engine, ip:'', puerto:'', dominio:'', usuario:'', password:''};
    if(host) [out.ip, out.puerto] = splitPort(host, ':');
    const options = [], keys = [];
    const re = /\s*([^=;]+?)\s*=\s*("(?:[^"]|"")*"|'(?:[^']|'')*'|\{[^}]*\}|[^;]*)\s*(?:;|$)/g;
    for(let m; (m = re.exec(text)) !== null;){
      const key = m[1].toLowerCase(), field = PAIR[key];
      let value = m[2].trim();
      const q = value[0];
      if(value.length > 1 && (q === '"' || q === "'") && value.slice(-1) === q) value = value.slice(1, -1).split(q + q).join(q);
      else if(q === '{' && value.slice(-1) === '}') value = value.slice(1, -1);
      keys.push(key);
      if(field) out[field] = value; else options.push([m[1], value]);
    }
    if(!engine){
      if(!out.ip || !(out.dominio || out.usuario)) return null;
      out.engine = keys.indexOf('host') !== -1 ? 'postgresql' : keys.indexOf('port') !== -1 ? 'mysql' : 'sqlserver';
    }
    if(out.engine === 'sqlserver'){
      out.ip = out.ip.replace(/^tcp:/i, '');
      const [ip, puerto] = splitPort(out.ip, ',');
      if(puerto){ out.ip = ip; out.puerto = puerto; }
    }
    return sortOptions(options, out);
  }

  /* {engine, ip, puerto, dominio, usuario, password, options, extra} o null si no es un enlace de
     conexión. extra: opciones con pinta de secreto, que solo pueden ir en las notas cifradas. */
  function parse(text){
    const s = String(text || '').trim().replace(/^jdbc:/i, '').replace(/^(["'])(.*)\1$/, '$2');
    const m = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(s);
    if(!m) return /=/.test(s) && !/:\/\//.test(s.split('=')[0]) ? parsePairs('', s) : null;
    let name = m[1].toLowerCase();
    /* postgresql+psycopg2://, mysql+pymysql://… */
    if(!ENGINES[name]) name = name.split('+')[0];
    name = ALIAS[name] || name;
    if(!ENGINES[name]) return null;
    const semi = m[2].indexOf(';');
    const out = name === 'sqlserver' && semi !== -1 && m[2].indexOf('@') === -1 ? parsePairs(name, m[2].slice(semi + 1), m[2].slice(0, semi)) : parseUrl(name, m[2]);
    return out.ip ? out : null;
  }

  /* Lo que guarda `web`: 'motor?opciones' ↔ {engine, options}. */
  function engineOf(v){
    const s = String(v && v.web || ''), i = s.indexOf('?');
    const engine = i === -1 ? s : s.slice(0, i);
    return ENGINES[engine] ? {engine:engine, options:i === -1 ? '' : s.slice(i + 1)} : null;
  }
  const packEngine = (engine, options) => (ENGINES[engine] ? engine + (options ? '?' + options : '') : '');

  /* El enlace de una credencial, o '' si no se sabe el motor o el servidor. password va tal cual
     se quiera ver; raw: sin codificarla, para enseñarla tapada. */
  function build(v, password, raw){
    const e = engineOf(v);
    if(!e || !v.ip) return '';
    if(ENGINES[e.engine].text === 'pairs'){
      const quote = (x) => (/^\s|\s$|[;'"={}]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x);
      const pair = (k, x) => (x ? k + '=' + quote(x) + ';' : '');
      return pair('Server', v.ip + (v.puerto ? ',' + v.puerto : '')) + pair('Database', v.dominio) + pair('User Id', v.usuario) +
        (password ? 'Password=' + (raw ? password : quote(password)) + ';' : '') + (e.options ? e.options.split('&').join(';') + ';' : '');
    }
    const enc = encodeURIComponent;
    const who = enc(v.usuario || '') + (password ? ':' + (raw ? password : enc(password)) : '');
    return e.engine + '://' + (who ? who + '@' : '') + v.ip + (v.puerto && e.engine !== 'mongodb+srv' ? ':' + v.puerto : '') +
      (v.dominio || e.options ? '/' + enc(v.dominio || '') : '') + (e.options ? '?' + e.options : '');
  }

  Workhub.models.DbLink = {ENGINES, parse, build, engineOf, packEngine};
})();
