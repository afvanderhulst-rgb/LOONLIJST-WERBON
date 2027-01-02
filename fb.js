/* © 2026 Arjan van der Hulst. Alle rechten voorbehouden. */
/* Firebase laden (moderne modules) voor MIT Werkbonnen en beheer.html.
   Inlog wordt in localStorage bewaard (geen verborgen iframe, geen service-worker-berichten),
   zodat inloggen niet kan blijven hangen. Geeft dezelfde vorm terug als de oude 'compat'-versie. */
(function(){
var EXT='https://www.gstatic.com/firebasejs/10.12.2/',P=null,BASE=EXT;
window.mitAppCheck='uit';
window.mitFBsrc='';
// eerst van het eigen adres (lib/firebase, gevuld bij het publiceren), anders van Google (gstatic)
async function mods(){var LOC=new URL('lib/firebase/',location.href).href;
 try{var m=await Promise.all([import(LOC+'firebase-app.js'),import(LOC+'firebase-auth.js'),import(LOC+'firebase-firestore.js')]);
  if(m[0].initializeApp&&m[1].initializeAuth&&m[2].getFirestore){window.mitFBsrc='eigen';BASE=LOC;return m}}catch(e){}
 var m2=await Promise.all([import(EXT+'firebase-app.js'),import(EXT+'firebase-auth.js'),import(EXT+'firebase-firestore.js')]);window.mitFBsrc='extern';return m2}
window.mitFB=function(){if(P)return P;P=(async function(){
 var C=window.MIT_FIREBASE;
 var m=await mods();
 var A=m[0],Au=m[1],Fs=m[2];
 var app=A.initializeApp(C);
 // App Check: alleen als appCheckKey is ingevuld; zelfde bron als firebase-app gebruiken.
 // appCheckEnterprise: true = reCAPTCHA Enterprise (Fraud Defense), anders reCAPTCHA v3.
 if(C.appCheckKey){try{var Ac=await import(BASE+'firebase-app-check.js'),Pv=C.appCheckEnterprise?Ac.ReCaptchaEnterpriseProvider:Ac.ReCaptchaV3Provider;Ac.initializeAppCheck(app,{provider:new Pv(C.appCheckKey),isTokenAutoRefreshEnabled:true});window.mitAppCheck='aan'}catch(e){window.mitAppCheck='fout';try{console.warn('App Check:',e)}catch(x){}}}
 var a=Au.initializeAuth(app,{persistence:Au.browserLocalPersistence});
 a.languageCode='nl';
 // v270: in de werkbon-app (MIT_FS_LOKAAL) bewaart Firestore een kopie op de telefoon (IndexedDB). Wat zonder bereik online
 // bewaard wordt, blijft dan bewaard als de app sluit en gaat mee zodra er weer internet is. Kantoor en beheer: alleen geheugen.
 var fs=null;window.mitFsCache='geheugen';
 // v291: gaf de kopie op de telefoon (IndexedDB) een fout 'failed-precondition' (komt voor op iPhone/Safari: de opslag raakt
 // in de war), dan zet de app 'mit:fsmem'. Bij de volgende start: zonder telefoonkopie, en de oude kopie één keer wissen.
 var fsMem=false;try{fsMem=!!localStorage.getItem('mit:fsmem')}catch(e){}
 if(fsMem){window.mitFsCache='geheugen (na fout)';try{if(!localStorage.getItem('mit:fsmemdel')&&window.indexedDB){var _pid=(C&&C.projectId)||'';indexedDB.deleteDatabase('firestore/[DEFAULT]/'+_pid+'/main');localStorage.setItem('mit:fsmemdel',String(Date.now()))}}catch(e){}}
 if(window.MIT_FS_LOKAAL&&!fsMem&&Fs.initializeFirestore&&Fs.persistentLocalCache){try{fs=Fs.initializeFirestore(app,{localCache:Fs.persistentLocalCache({tabManager:Fs.persistentMultipleTabManager()})});window.mitFsCache='telefoon'}catch(e){fs=null;try{console.warn('Firestore-kopie op de telefoon:',e)}catch(x){}}}
 if(!fs)fs=Fs.getFirestore(app);
 function snap(s){var ex=s.exists();return {id:s.id,exists:ex,data:function(){return s.data()},ref:doc(s.ref),metadata:{fromCache:!!(s.metadata&&s.metadata.fromCache)}}}
 function doc(r){return {id:r.id,
  set:function(o,opt){return Fs.setDoc(r,o,opt||{})},
  // v241: get({source:'server'}) = alleen van de server (zonder verbinding een fout i.p.v. een oude/lege kopie uit het geheugen)
  get:async function(o){return snap(await (o&&o.source==='server'?Fs.getDocFromServer(r):Fs.getDoc(r)))},
  delete:function(){return Fs.deleteDoc(r)},
  collection:function(n){return col(Fs.collection(r,n),[])}}}
 function col(c,cons){return {
  doc:function(id){return doc(Fs.doc(c,id))},
  orderBy:function(f,d){return col(c,cons.concat([Fs.orderBy(f,d||'asc')]))},
  limit:function(n){return col(c,cons.concat([Fs.limit(n)]))},
  where:function(f,op,v){return col(c,cons.concat([Fs.where(f,op,v)]))},
  get:async function(o){var Q=cons.length?Fs.query.apply(null,[c].concat(cons)):c,q=await (o&&o.source==='server'?Fs.getDocsFromServer(Q):Fs.getDocs(Q));var d=q.docs.map(snap);return {docs:d,size:d.length,metadata:{fromCache:!!(q.metadata&&q.metadata.fromCache)}}},
  onSnapshot:function(cb,err){return Fs.onSnapshot(cons.length?Fs.query.apply(null,[c].concat(cons)):c,function(q){var d=q.docs.map(snap);cb({docs:d,size:d.length})},err)}}}
 var db={collection:function(p){return col(Fs.collection(fs,p),[])},
  now:function(){return Fs.serverTimestamp()}, // servertijd (voor synchroniseren tussen apparaten)
  ts:function(ms){return Fs.Timestamp.fromMillis(ms)},
  // v270: de Firestore-kopie op de telefoon wissen (bij "Alles wissen" en als een ander account op dit toestel inlogt)
  wisCache:async function(){if(window.mitFsCache!=='telefoon')return;try{await Fs.terminate(fs)}catch(e){}try{await Fs.clearIndexedDbPersistence(fs)}catch(e){}}};
 var auth={
  get currentUser(){return a.currentUser},
  onAuthStateChanged:function(f){return Au.onAuthStateChanged(a,f)},
  createUserWithEmailAndPassword:function(e,p){return Au.createUserWithEmailAndPassword(a,e,p)},
  signInWithEmailAndPassword:function(e,p){return Au.signInWithEmailAndPassword(a,e,p)},
  signOut:function(){return Au.signOut(a)},
  sendPasswordResetEmail:function(e){return Au.sendPasswordResetEmail(a,e)},
  sendEmailVerification:function(u){return Au.sendEmailVerification(u||a.currentUser)},
  reauth:function(pw){var u=a.currentUser;return Au.reauthenticateWithCredential(u,Au.EmailAuthProvider.credential(u.email,pw))},
  deleteMe:function(){return Au.deleteUser(a.currentUser)}};
 return {auth:auth,db:db}})();
 P.catch(function(){P=null});return P};
})();
