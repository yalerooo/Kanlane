/* Backend en la nube con Firebase: inicio de sesión (Firebase Authentication)
   y datos por usuario en Firestore bajo users/{uid}/…

   La app no sabe nada de Firebase: este servicio instala en window.claude la
   misma interfaz que ya usan los modelos (use('db'|'assets'|'downloads')).
   La API "compat" de Firestore tiene la misma forma (collection, doc, where,
   orderBy, onSnapshot, add, set, update, delete), así que la base de datos se
   entrega casi tal cual, solo acotada a la carpeta del usuario. */
(function(){
  /* La lista la da src/boot.js (que adelanta la descarga). OJO: lo de aquí es solo el respaldo
     para cuando boot.js no se ha cargado (las pruebas sin navegador); la versión debe ser la misma. */
  const SDK = window.WORKHUB_SDK || {
    base: 'https://www.gstatic.com/firebasejs/10.14.1/',
    files: ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'],
    appCheck: 'firebase-app-check-compat.js'
  };

  /* Imágenes de notas: se guardan comprimidas en Firestore como data: URL (máx. ~1 MiB
     por documento). Las reglas (firestore.rules, colección assets) aceptan como mucho
     900 000 caracteres en `data`; el cliente se queda en 880 000 (margen de 20 000) y
     mide la longitud REAL de la data: URL, no los bytes estimados, para no aceptar nunca
     una imagen que el servidor vaya a rechazar. tests/assets/limits.test.js comprueba
     que este número no supera el de las reglas. */
  const IMAGE_MAX_SIDE = 1600;
  const IMAGE_MAX_CHARS = 880000;
  const IMAGE_MAX_ATTEMPTS = 10;
  /* Los demás archivos adjuntos se reparten en trozos, cada uno en su documento de `assets`.
     640 000 bytes son 853 336 caracteres en base64: con su prefijo caben en IMAGE_MAX_CHARS. */
  const FILE_CHUNK_BYTES = 640000;
  const FILE_PREFIX = 'data:application/octet-stream;base64,';

  let fb = null;        /* espacio de nombres firebase */
  let auth = null;
  let firestore = null;
  /* Promesas de init(): el acceso listo (app + auth) y Firestore listo. */
  let authReady = null;
  let storeReady = null;
  /* Borrado de la caché local en curso (ver clearLocalCache). */
  let clearing = Promise.resolve();
  /* Acceso pendiente de unir a una cuenta: {credential, email}. Ver rememberPending. */
  let pendingLink = null;

  function config(){
    return window.WORKHUB_FIREBASE || {};
  }

  /* Solo si hay configuración, se sirve por http(s) (el acceso con Google y
     compañía no funciona en file://) y no estamos dentro de claude.ai. */
  function isEnabled(){
    const c = config();
    const insideClaude = window.claude && !window.__usingLocalStorageShim;
    return !!(c.apiKey && c.projectId) && /^https?:$/.test(location.protocol) && !insideClaude;
  }

  /* Dominio donde se completa el inicio de sesión.
     Si la web se sirve desde un dominio de hostingDomains (por ejemplo el de
     Cloudflare, que reenvía /__/auth/* a Firebase con worker/index.js), el acceso
     se completa en ese mismo dominio: así no depende del almacenamiento entre
     sitios, que Chrome, Safari o Firefox bloquean cada vez más. En el resto de
     casos (Firebase Hosting, localhost) se usa authDomain tal cual. */
  function resolveAuthDomain(c, host){
    return (c.hostingDomains || []).indexOf(host) !== -1 ? host : c.authDomain;
  }

  function loadScript(src){
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      /* Se bajan a la vez, pero se ejecutan en el orden en que se añaden. */
      s.async = false;
      s.onload = resolve;
      s.onerror = () => reject(new Error('sdk-load'));
      document.head.appendChild(s);
    });
  }

  /* Firebase llama «fallo de red» (auth/network-request-failed) a cualquier petición que no
     llega, también cuando la red funciona y es el servicio el que la rechaza (App Check con 403,
     un bloqueador, un filtro). Devuelve 'offline' si el navegador está sin red, 'blocked' si hay
     red y aun así no se llega al servicio, y null si el error es de otra clase. */
  const UNREACHABLE = ['auth/network-request-failed', 'sdk-load', 'unavailable'];
  function accessFailure(err, online){
    const code = String((err && (err.code || err.message)) || '');
    if(/app-?check/i.test(code)) return 'blocked';
    if(UNREACHABLE.indexOf(code) === -1) return null;
    return online === false ? 'offline' : 'blocked';
  }

  function isOnline(){
    return !(typeof navigator !== 'undefined' && navigator.onLine === false);
  }

  /* Carga el SDK e inicializa el proyecto. La promesa se cumple en cuanto el acceso está listo
     (app + auth): para saber si hay sesión y enseñar el formulario no hace falta Firestore, que
     es el archivo más pesado y se sigue cargando a la vez (storeReady). */
  function init(){
    if(authReady) return authReady;
    const c = config();
    const check = !!(c.appCheckSiteKey && !c.useEmulators);
    const load = (f) => loadScript(SDK.base + f);
    const emulated = c.useEmulators && /^(localhost|127.0.0.1)$/.test(location.hostname);
    const core = [load(SDK.files[0]), load(SDK.files[1])].concat(check ? [load(SDK.appCheck)] : []);
    const store = load(SDK.files[2]);
    authReady = Promise.all(core).then(() => {
      fb = window.firebase;
      fb.initializeApp({
        apiKey: c.apiKey, authDomain: resolveAuthDomain(c, location.host), projectId: c.projectId,
        storageBucket: c.storageBucket, messagingSenderId: c.messagingSenderId, appId: c.appId
      });
      /* Antes de inicializar Auth o Firestore: ambos deben incluir App Check
         cuando se active la protección en la consola. Nunca en emuladores. */
      if(check){
        fb.appCheck().activate(new fb.appCheck.ReCaptchaEnterpriseProvider(c.appCheckSiteKey), true);
      }
      auth = fb.auth();
      auth.languageCode = 'es';
      if(emulated) auth.useEmulator('http://127.0.0.1:' + (c.authEmulatorPort || 9099), {disableWarnings:true});
    });
    storeReady = Promise.all([authReady, store]).then(() => {
      firestore = fb.firestore();
      /* Firestore rechaza campos undefined; así se ignoran en vez de fallar. */
      firestore.settings({ignoreUndefinedProperties:true, merge:true});
      if(emulated) firestore.useEmulator('127.0.0.1', c.firestoreEmulatorPort || 8080);
    });
    /* Si falla, se entera quien lo espera (startSession); aquí solo se evita el aviso de la consola. */
    storeReady.catch(() => {});
    return authReady;
  }

  /* Sin sesión no debe quedar nada en el dispositivo: se borra la copia local
     de Firestore (la de la última cuenta que usó este navegador). Solo se puede
     antes de empezar a usar Firestore, por eso se hace al arrancar sin sesión y
     no al cerrar sesión (que recarga la página). Si otra pestaña la tiene
     abierta, falla sin más y se borrará en la próxima carga. */
  function clearLocalCache(){
    clearing = storeReady.then(() => firestore.clearPersistence()).catch(() => {});
    return clearing;
  }

  /* Al entrar: caché local (carga instantánea y aguanta cortes de conexión). */
  function startSession(){
    return clearing.then(() => storeReady).then(() => {
      firestore.enablePersistence({synchronizeTabs:true}).catch(() => {});
    });
  }

  /* Las cuentas de correo y contraseña tienen que verificar el correo antes
     de leer o guardar datos (lo exige firestore.rules). Google y GitHub no. */
  function needsVerification(user){
    const providers = (user.providerData || []).map((p) => p.providerId);
    return !user.emailVerified && providers.length > 0 && providers.every((id) => id === 'password');
  }

  /* Los correos de la cuenta los envía Kanlane (worker/account-mail.mjs, ruta /__/mail/v1), con su
     diseño y en el idioma en uso. → true si lo ha enviado; false si no puede (sin configurar, cupo
     agotado, sin Worker): entonces lo envía Firebase con su plantilla, como siempre. Si son
     demasiados para esa cuenta o ese correo, se rechaza como lo haría Firebase. */
  function workerMail(body, token){
    const headers = {'Content-Type':'application/json'};
    if(token) headers.Authorization = 'Bearer ' + token;
    const lang = Workhub.i18n ? Workhub.i18n.lang : 'es';
    return fetch('/__/mail/v1', {
      method:'POST', cache:'no-store', credentials:'omit', headers:headers, body:JSON.stringify(Object.assign({lang:lang}, body))
    }).then((res) => {
      if(res.status !== 429) return res.ok;
      const err = new Error('too-many-requests');
      err.code = 'auth/too-many-requests';
      throw err;
    }, () => false);
  }

  function sendVerification(){
    const user = auth.currentUser;
    if(!user) return Promise.resolve();
    return user.getIdToken().then((token) => workerMail({op:'verify'}, token), () => false)
      .then((sent) => (sent ? undefined : user.sendEmailVerification()));
  }

  /* Tras pulsar el enlace del correo: recarga el usuario y renueva el token
     (el servidor solo ve email_verified en un token nuevo). */
  function refreshVerification(){
    const user = auth.currentUser;
    if(!user) return Promise.resolve(false);
    return user.reload().then(() => {
      if(!auth.currentUser.emailVerified) return false;
      return auth.currentUser.getIdToken(true).then(() => true);
    });
  }

  function onAuthChange(cb){
    return auth.onAuthStateChanged(cb);
  }

  /* Errores de la vuelta de un inicio de sesión por redirección (móvil). */
  function redirectResult(){
    return auth.getRedirectResult();
  }

  function providerFor(key){
    switch(key){
      case 'google': {
        const p = new fb.auth.GoogleAuthProvider();
        p.setCustomParameters({prompt:'select_account'});
        return p;
      }
      case 'github': return new fb.auth.GithubAuthProvider();
      case 'microsoft': {
        const p = new fb.auth.OAuthProvider('microsoft.com');
        p.setCustomParameters({prompt:'select_account'});
        return p;
      }
      case 'apple': {
        const p = new fb.auth.OAuthProvider('apple.com');
        p.addScope('email');
        p.addScope('name');
        return p;
      }
      default: throw new Error('proveedor desconocido: ' + key);
    }
  }

  /* Unir dos formas de entrar a la MISMA cuenta (mismo uid, mismos datos).
     Firebase solo permite una cuenta por correo: si entras con GitHub y ese
     correo ya tiene cuenta de Google, falla con account-exists-with-different-
     credential. En ese caso se guarda la credencial de GitHub (rememberPending)
     y, cuando la persona entre con su método original (y así demuestre que la
     cuenta es suya), se une a ella (finishLink). Después ya puede entrar con
     cualquiera de los dos. Solo se une si el correo coincide. */
  function rememberPending(err){
    if(err && err.code === 'auth/account-exists-with-different-credential' && err.credential && err.email){
      pendingLink = {credential:err.credential, email:String(err.email).toLowerCase()};
    }
  }

  /* Tras un inicio de sesión correcto: si había un acceso pendiente y es la
     cuenta de ese correo, se une. Devuelve el resultado con linked = proveedor unido. */
  function finishLink(res){
    const pending = pendingLink;
    const user = res && res.user;
    if(!pending || !user) return res;
    pendingLink = null;
    if(!user.email || user.email.toLowerCase() !== pending.email) return res;
    return user.linkWithCredential(pending.credential).then(
      () => Object.assign({}, res, {linked:pending.credential.providerId || 'unknown'}),
      () => res
    );
  }

  /* Ventana emergente; si el navegador la bloquea, redirección. */
  function signInWith(key){
    /* Pulsado antes de que Firebase haya llegado (AuthView.takeEarly). Con él ya listo no se espera
       a nada: la ventana tiene que abrirse dentro de la propia pulsación. */
    if(!auth) return init().then(() => signInWith(key));
    const provider = providerFor(key);
    return auth.signInWithPopup(provider).catch((err) => {
      if(err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')){
        return auth.signInWithRedirect(provider);
      }
      throw err;
    }).then(finishLink, (err) => {
      rememberPending(err);
      throw err;
    });
  }

  /* Token de GitHub para la integración con GitHub Projects, sin que el usuario
     tenga que crearlo ni pegarlo: se abre el inicio de sesión de GitHub pidiendo
     el permiso «project» y se recoge el token de acceso que devuelve.

     Se hace con una segunda instancia de Firebase (con su propia sesión), para no
     tocar la cuenta con la que se ha entrado: no cambia sus métodos de acceso ni
     choca si esa cuenta usa otro proveedor con el mismo correo. La sesión temporal
     se cierra al terminar (y si era una cuenta nueva, se borra). El token no lo
     guarda Firebase; lo guarda la app solo en este navegador. */
  function githubToken(){
    return init().then(() => {
      const c = config();
      const NAME = 'gh-oauth';
      let app2 = fb.apps.find((a) => a.name === NAME);
      if(!app2){
        app2 = fb.initializeApp({apiKey:c.apiKey, authDomain:resolveAuthDomain(c, location.host), projectId:c.projectId, appId:c.appId}, NAME);
        if(c.useEmulators && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)){
          app2.auth().useEmulator('http://127.0.0.1:' + (c.authEmulatorPort || 9099), {disableWarnings:true});
        }
      }
      const auth2 = app2.auth();
      auth2.languageCode = 'es';
      const provider = new fb.auth.GithubAuthProvider();
      provider.addScope('project');
      return auth2.setPersistence(fb.auth.Auth.Persistence.NONE).catch(() => {}).then(() => auth2.signInWithPopup(provider)).then((res) => {
        const token = res.credential && res.credential.accessToken;
        const isNew = res.additionalUserInfo && res.additionalUserInfo.isNewUser && res.user;
        return Promise.resolve(isNew ? res.user.delete() : auth2.signOut()).catch(() => {}).then(() => {
          if(!token) throw new Error('no-token');
          return token;
        });
      }, (err) => {
        /* El correo de GitHub ya tiene cuenta con otro método: aun así GitHub ha dado su token. */
        if(err && err.code === 'auth/account-exists-with-different-credential' && err.credential && err.credential.accessToken){
          return err.credential.accessToken;
        }
        throw err;
      });
    });
  }

  /* El formulario se ve antes de que termine de cargar el SDK: si se envía en ese momento, se
     espera a que el acceso esté listo en vez de fallar. */
  function signInWithEmail(email, password){
    return init().then(() => auth.signInWithEmailAndPassword(email, password)).then(finishLink);
  }

  function signUpWithEmail(email, password, name){
    return init().then(() => auth.createUserWithEmailAndPassword(email, password)).then((cred) => {
      const profile = name && cred.user ? cred.user.updateProfile({displayName:name}) : Promise.resolve();
      /* Si el correo de verificación falla (p. ej. demasiados envíos), se puede
         reenviar desde la pantalla de verificación. */
      return profile.then(() => sendVerification().catch(() => {})).then(() => cred);
    });
  }

  function resetPassword(email){
    /* Se puede pedir antes de que Firebase haya llegado (AuthView.takeEarly): entonces se le espera. */
    return workerMail({op:'reset', email:email}).then((sent) => (sent ? undefined : init().then(() => auth.sendPasswordResetEmail(email))));
  }

  /* ---------- Enlaces de los correos (worker/index.js los manda a la app con su código) ---------- */

  /* El correo al que pertenece un código de verificación, sin gastarlo. */
  function checkAction(code){
    return auth.checkActionCode(code).then((info) => (info && info.data && info.data.email) || '');
  }

  /* Gasta el código: el correo queda verificado. */
  function applyAction(code){
    return auth.applyActionCode(code);
  }

  /* El correo al que pertenece un código de cambio de contraseña, sin gastarlo. */
  function checkResetCode(code){
    return auth.verifyPasswordResetCode(code);
  }

  function confirmReset(code, password){
    return auth.confirmPasswordReset(code, password);
  }

  function signOut(){
    return auth.signOut();
  }

  /* ---------- Gestión de la cuenta (Ajustes → «Tu cuenta») ---------- */

  const PROVIDER_KEYS = {'google.com':'google', 'github.com':'github', 'microsoft.com':'microsoft', 'apple.com':'apple'};

  function gone(){
    const err = new Error('no-user');
    err.code = 'auth/no-current-user';
    return Promise.reject(err);
  }

  /* ¿La cuenta tiene contraseña propia? (las que solo entran con Google, GitHub… no) */
  function hasPassword(user){
    return ((user || auth.currentUser || {}).providerData || []).some((p) => p.providerId === 'password');
  }

  function updateName(name){
    return auth.currentUser ? auth.currentUser.updateProfile({displayName:name}) : gone();
  }

  /* Cambiar la contraseña o eliminar la cuenta exigen haber demostrado hace poco que la cuenta es
     tuya: con la contraseña si la tiene, o con la ventana de su proveedor de acceso. */
  function reauthenticate(password){
    const user = auth.currentUser;
    if(!user) return gone();
    if(hasPassword(user)){
      if(!password){
        const err = new Error('missing-password');
        err.code = 'auth/missing-password';
        return Promise.reject(err);
      }
      return user.reauthenticateWithCredential(fb.auth.EmailAuthProvider.credential(user.email, password));
    }
    const key = (user.providerData || []).map((p) => PROVIDER_KEYS[p.providerId]).filter(Boolean)[0];
    if(!key) return gone();
    return user.reauthenticateWithPopup(providerFor(key));
  }

  function changePassword(current, next){
    return reauthenticate(current).then(() => auth.currentUser.updatePassword(next));
  }

  /* Elimina la cuenta de Firebase Authentication. Su contenido se borra antes (AccountModel.wipe):
     sin cuenta ya no habría permiso para hacerlo. */
  function deleteUser(){
    return auth.currentUser ? auth.currentUser.delete() : gone();
  }

  /* ---------- Interfaz que usa la app (window.claude) ---------- */

  /* Base de datos acotada a un documento: db.collection('tasks'),
     db.doc('vault_meta/check'), etc. */
  function scopedDb(root){
    return {
      collection: (path) => {
        const parts = path.split('/').filter(Boolean);
        let ref = root.collection(parts[0]);
        for(let i = 1; i + 1 < parts.length; i += 2) ref = ref.doc(parts[i]).collection(parts[i + 1]);
        return ref;
      },
      doc: (path) => {
        const parts = path.split('/').filter(Boolean);
        let ref = root;
        for(let i = 0; i + 1 < parts.length; i += 2) ref = ref.collection(parts[i]).doc(parts[i + 1]);
        return ref;
      }
    };
  }

  /* Datos de la cuenta que ha entrado (para los miembros de un equipo). */
  function profileOf(user){
    const email = String(user.email || '').toLowerCase();
    const photo = Workhub.utils.urls.safeUrl(user.photoURL);
    return {
      uid: user.uid,
      email: email,
      name: String(user.displayName || (email ? email.split('@')[0] : 'Usuario')).slice(0, 80),
      photo: photo && photo.indexOf('https:') === 0 ? photo : ''
    };
  }

  /* Base de datos acotada a users/{uid}. Además da acceso a los proyectos de
     equipo (teams/{id}), que no cuelgan de ningún usuario: team(tid) es la base
     de datos de uno, y teams tiene sus consultas y las invitaciones. */
  function userDb(user){
    const uid = user.uid;
    const me = profileOf(user);
    const db = scopedDb(firestore.collection('users').doc(uid));
    db.me = me;
    /* ID token de la sesión, para el servidor de claves del modo gestionado (worker/index.js). */
    db.idToken = () => (auth.currentUser || user).getIdToken();
    db.team = (tid) => scopedDb(firestore.collection('teams').doc(tid));
    /* Reglas por fecha que ejecuta el servidor (worker/automations.mjs): una copia por proyecto. */
    db.jobs = {doc: (id) => firestore.collection('automation_jobs').doc(id)};
    db.teams = {
      /* Equipos de los que soy miembro. */
      query: () => firestore.collection('teams').where('memberIds', 'array-contains', uid),
      doc: (tid) => firestore.collection('teams').doc(tid),
      newId: () => firestore.collection('teams').doc().id,
      /* Invitaciones que ha recibido mi correo. */
      invitesForMe: () => firestore.collection('invites').where('email', '==', me.email),
      /* Las que he enviado yo desde un equipo. */
      invitesFrom: (tid) => firestore.collection('invites').where('teamId', '==', tid).where('invitedByUid', '==', uid),
      invite: (id) => firestore.collection('invites').doc(id),
      /* Equipos con cifrado total: la clave del proyecto envuelta con el código de acceso de una
         invitación, y la clave envuelta de un miembro (para escribirla en el lote de aceptar). */
      inviteKey: (id) => firestore.collection('invites').doc(id).collection('key').doc('wrap'),
      cryptoDoc: (tid, who) => firestore.collection('teams').doc(tid).collection('crypto').doc(who),
      serverTimestamp: () => fb.firestore.FieldValue.serverTimestamp(),
      /* Cambios de campos secretos en un equipo cifrado: leer, mezclar y escribir sin pisar a otro. */
      runTransaction: (fn) => firestore.runTransaction(fn),
      FieldValue: fb.firestore.FieldValue,
      batch: () => firestore.batch()
    };
    return db;
  }

  function readAsDataUrl(blob){
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }

  /* ¿Cabe esta data: URL en un documento de imagen según las reglas? */
  function imageFits(dataUrl){
    return typeof dataUrl === 'string' && dataUrl.length <= IMAGE_MAX_CHARS;
  }

  function imageError(code){
    const err = new Error(code);
    err.code = code;
    return err;
  }

  /* Busca la primera versión de la imagen que cabe. Es una función pura: `render(w, h,
     quality)` devuelve la data: URL de la imagen a ese tamaño y calidad (en el navegador,
     con un canvas). Cada intento baja la calidad JPEG (0,85 → 0,55) y después reduce el
     lado un 25 %. Si ninguna versión cabe lanza `image-too-large`; si el navegador no
     sabe dibujarla (data: URL vacía o que no es de imagen), `image-unreadable`. */
  function fitImage(width, height, render){
    if(!(width > 0) || !(height > 0)) throw imageError('image-unreadable');
    let side = IMAGE_MAX_SIDE;
    let quality = 0.85;
    for(let attempt = 0; attempt < IMAGE_MAX_ATTEMPTS; attempt++){
      const scale = Math.min(1, side / Math.max(width, height));
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      const out = render(w, h, quality);
      if(typeof out !== 'string' || out.indexOf('data:image/') !== 0) throw imageError('image-unreadable');
      if(imageFits(out)) return out;
      if(quality > 0.6) quality = Math.round((quality - 0.1) * 100) / 100;
      else side = Math.round(side * 0.75);
    }
    throw imageError('image-too-large');
  }

  /* Reduce la imagen (lado máximo y calidad JPEG) hasta que quepa en un documento. */
  function compressImage(file){
    return readAsDataUrl(file).then((dataUrl) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          resolve(fitImage(img.naturalWidth, img.naturalHeight, (w, h, quality) => {
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            return canvas.toDataURL('image/jpeg', quality);
          }));
        } catch(err){
          reject(err);
        }
      };
      img.onerror = () => reject(imageError('image-unreadable'));
      img.src = dataUrl;
    }));
  }

  /* Imágenes de las notas. En un proyecto de equipo (window.__teamId, que fija
     la app al abrirlo) van a teams/{id}/assets para que las vean todos los
     miembros; en el resto, a las del usuario. */
  function userAssets(uid){
    const own = firestore.collection('users').doc(uid).collection('assets');
    const shared = () => window.__teamId ? firestore.collection('teams').doc(window.__teamId).collection('assets') : null;
    const cache = {};
    const b64 = Workhub.services.crypto;
    const JPEG_PREFIX = 'data:image/jpeg;base64,';
    /* Proyecto con cifrado total: window.__assetCipher (lo fija la app al abrirlo, como __teamId)
       cifra los bytes de la imagen antes de subirla y los descifra al leerla. */
    const read = (col, id) => col.doc(id).get().then((snap) => {
      const data = snap.exists ? snap.data() : null;
      if(data && data.ev){
        const cipher = window.__assetCipher;
        if(!cipher) return null;
        return cipher.openBytes(id, data).then((bytes) => JPEG_PREFIX + b64.b64encode(bytes));
      }
      return data && data.data ? data.data : null;
    }).catch(() => null);
    /* Bytes de un documento de `assets` (un trozo de archivo, o una imagen): para descargar. */
    const readBytes = (col, id) => col.doc(id).get().then((snap) => {
      const data = snap.exists ? snap.data() : null;
      if(data && data.ev){
        const cipher = window.__assetCipher;
        return cipher ? cipher.openBytes(id, data) : null;
      }
      return data && typeof data.data === 'string' ? b64.b64decode(data.data.slice(data.data.indexOf(',') + 1)) : null;
    }).catch(() => null);
    window.__assetBytes = (id) => {
      const team = shared();
      return (team ? readBytes(team, id) : Promise.resolve(null)).then((bytes) => bytes || readBytes(own, id));
    };
    window.__assetUrl = (id) => {
      if(cache[id]) return Promise.resolve(cache[id]);
      const team = shared();
      const first = team ? read(team, id) : Promise.resolve(null);
      return first.then((url) => url || read(own, id)).then((url) => {
        if(url) cache[id] = url;
        return url;
      });
    };
    return {
      upload: (file) => compressImage(file).then((dataUrl) => {
        const cipher = window.__assetCipher;
        if(cipher){
          /* El id va en la AAD del cifrado: se genera antes de escribir. */
          const ref = (shared() || own).doc();
          const bytes = b64.b64decode(dataUrl.slice(dataUrl.indexOf(',') + 1));
          return cipher.sealBytes(ref.id, bytes).then((sealed) => {
            return ref.set(Object.assign({createdAt:Date.now()}, sealed));
          }).then(() => {
            cache[ref.id] = dataUrl;
            return {id:ref.id, url:dataUrl, contentType:'image/jpeg'};
          });
        }
        return (shared() || own).add({data:dataUrl, contentType:'image/jpeg', createdAt:Date.now()}).then((ref) => {
          cache[ref.id] = dataUrl;
          return {id:ref.id, url:dataUrl, contentType:'image/jpeg'};
        });
      }),
      /* Un archivo cualquiera, sin tocar: se parte en trozos y devuelve sus ids en orden. Si un
         trozo falla, se borran los que ya estaban subidos. */
      uploadFile: (file) => file.arrayBuffer().then((buffer) => {
        const bytes = new Uint8Array(buffer);
        const col = shared() || own;
        const cipher = window.__assetCipher;
        const refs = [];
        const put = (at) => {
          const chunk = bytes.slice(at, at + FILE_CHUNK_BYTES);
          const ref = col.doc();
          refs.push(ref);
          const body = cipher
            ? cipher.sealBytes(ref.id, chunk).then((sealed) => Object.assign({createdAt:Date.now()}, sealed))
            : Promise.resolve({data:FILE_PREFIX + b64.b64encode(chunk), contentType:'application/octet-stream', createdAt:Date.now()});
          return body.then((doc) => ref.set(doc)).then(() => (at + FILE_CHUNK_BYTES < bytes.length ? put(at + FILE_CHUNK_BYTES) : null));
        };
        return put(0).then(() => ({parts:refs.map((r) => r.id)}),
          (err) => Promise.all(refs.map((r) => r.delete().catch(() => null))).then(() => { throw err; }));
      }),
      delete: (id) => (shared() || own).doc(id).delete().then(() => { delete cache[id]; return {deleted:true}; })
    };
  }

  const downloads = {
    save: (req) => new Promise((resolve) => {
      const blob = req.data instanceof Blob ? req.data : new Blob([req.data], {type:'text/plain'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = req.filename || 'archivo';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      resolve({status:'saved'});
    })
  };

  /* Sustituye el almacén local por el de este usuario. */
  function install(user){
    const db = userDb(user);
    const assets = userAssets(user.uid);
    window.__workhubBackend = 'firebase';
    window.__usingLocalStorageShim = false;
    window.claude = {
      use: (name) => {
        if(name === 'db') return Promise.resolve(db);
        if(name === 'assets') return Promise.resolve(assets);
        if(name === 'downloads') return Promise.resolve(downloads);
        return Promise.resolve(null);
      }
    };
  }

  Workhub.services.firebase = {
    isEnabled, init, githubToken, resolveAuthDomain, onAuthChange, redirectResult, signInWith, signInWithEmail, signUpWithEmail,
    resetPassword, checkAction, applyAction, checkResetCode, confirmReset, signOut, hasPassword, updateName, reauthenticate, changePassword, deleteUser, install, clearLocalCache, startSession, needsVerification, sendVerification, refreshVerification,
    accessFailure, isOnline,
    currentUser: () => auth.currentUser,
    providers: () => (config().providers || ['google']).slice(),
    /* false oculta "Crear una cuenta" (solo entran cuentas ya creadas). */
    allowSignup: () => config().allowSignup !== false,
    /* Límite de las imágenes de las notas (lo prueba tests/assets/limits.test.js). */
    imageLimits: {maxChars: IMAGE_MAX_CHARS, maxSide: IMAGE_MAX_SIDE, maxAttempts: IMAGE_MAX_ATTEMPTS, fits: imageFits, fit: fitImage},
    /* Trozos de los archivos adjuntos: cada uno tiene que caber en un documento de `assets`. */
    fileLimits: {chunkBytes: FILE_CHUNK_BYTES, prefix: FILE_PREFIX}
  };
})();
