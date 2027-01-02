/* © 2026 Arjan van der Hulst. Alle rechten voorbehouden. */
/* v313: logboek per klant. Gebruikt door index.html (werkbon-app) en beheer.html (beheer en kantoor).
   Elke verstuurde werkbon komt vanzelf in logboek/{uid_bonid}: storing, werkzaamheden, monteur, bonnummer en gereed.
   Geen uren, handtekeningen, telefoonnummers of e-mailadressen.
   Klant = naam + postcode, dezelfde sleutel als in het klantenbestand (klanten/{id}).
   ks = klant|datum|document: daarop wordt gezocht en gesorteerd, zonder aparte index in Firestore.
   Wie het ziet staat in instellingen/app.logZicht: 'beheer' (standaard), 'kantoor' (ook kantoor) of 'monteurs' (ook de
   monteurs met een MIT-adres). De Firestore-regels controleren hetzelfde. */
(function(root){
var DOM='@mit-installatietechniek.com',PRE='mit-wr:',MERK='lb:gemeld',BLZ=50;
function tr(v){return String(v||'').replace(/\s+/g,' ').trim()}
function norm(v){return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'')}
function pcOf(pl){var m=/(\d{4})\s?([a-z]{2})\b/i.exec(pl||'');return m?(m[1]+m[2]).toLowerCase():norm(pl).slice(0,24)}
function kid(f){var n=norm(f&&f.naam).slice(0,80);return n?n+'_'+pcOf(f.plaats):''}
function ee(x){return String(x==null?'':x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function p2(n){return ('0'+n).slice(-2)}
function iso(t){var d=new Date(t);return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function nl(i){var p=String(i||'').split('-');return p.length===3?p[2]+'-'+p[1]+'-'+p[0]:''}
function dag(x){var m=/^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(x||'').trim());return m?m[3]+'-'+p2(m[2])+'-'+p2(m[1]):''}
function ksVan(kl,d,id){return kl+'|'+d+'|'+id}
function docId(uid,bon){return uid+'_'+String(bon).replace(/[^A-Za-z0-9_-]/g,'').slice(0,60)}
function isAdm(em){return String((root.MIT_FIREBASE||{}).adminEmail||'').toLowerCase().split(/[,;\s]+/).filter(Boolean).indexOf(String(em||'').toLowerCase())>=0}

/* ---------- opslaan: verstuurde werkbon -> regel in het logboek ---------- */
function regel(b,uid){var f=(b&&b.f)||{},y=(b&&b.yn)||{},kl=kid(f);if(!b||!b.id||!b.sentAt||!kl)return null;
 var D=(b.days||[]).map(function(d){return dag(d&&d.datum)}).filter(Boolean).sort(),v=D[0]||iso(b.sentAt),d=D[D.length-1]||v,id=docId(uid,b.id);
 var vs=(b.hist||[]).reduce(function(m,h){return Math.max(m,+(h&&h.t)||0)},+b.sentAt||0); // laatste keer verstuurd of gecorrigeerd
 return {id:id,o:{voor:uid,kl:kl,ks:ksVan(kl,d,id),d:d,v:v,naam:tr(f.naam).slice(0,120),plaats:tr(f.plaats).slice(0,80),mon:tr(f.monteur).slice(0,80),
  wb:tr(f.wo).slice(0,20),pr:tr(f.pr).slice(0,20),st:String(f.storing||'').trim().slice(0,2000),wk:String(f.werk||'').trim().slice(0,4000),
  ger:y.gereed==='ja'?'ja':y.gereed==='nee'?'nee':'',vs:vs,t:Date.now()}}}
/* Bijhouden wat al gemeld is, per account. Geweigerd (regels nog niet gepubliceerd, of kantoor heeft de regel aangepast en de bon is
   niet opnieuw verstuurd): hooguit 1 keer per dag en 3 keer in totaal opnieuw. */
var bezig=false;
async function meld(F,u){if(bezig||!F||!u)return;bezig=true;
 try{var M;try{M=JSON.parse(localStorage.getItem(MERK)||'null')}catch(e){}if(!M||M.u!==u.uid)M={u:u.uid,b:{}};
  var W=[],er={},vandaag=iso(Date.now());
  for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(!k||k.indexOf(PRE)!==0)continue;var b=null;try{b=JSON.parse(localStorage.getItem(k)||'null')}catch(e){}
   var r=regel(b,u.uid);if(!r)continue;er[r.id]=1;var g=M.b[r.id];
   if(g&&g.vs===r.o.vs&&(!g.n||g.n>=3||g.d===vandaag))continue;W.push(r)}
  if(!W.length)return;
  Object.keys(M.b).forEach(function(id){if(!er[id])delete M.b[id]}); // bon staat niet meer op dit toestel
  W.sort(function(a,b){return b.o.vs-a.o.vs});
  try{var ia=await F.db.collection('instellingen').doc('app').get(),T=ia.exists&&(ia.data()||{}).testAcc;
   if(Array.isArray(T)&&T.map(function(x){return String(x).toLowerCase()}).indexOf(String(u.email||'').toLowerCase())>=0)return}catch(e){return} // testaccount (demo): niet in het logboek
  for(var j=0;j<W.length&&j<40;j++){var x=W[j];
   try{await F.db.collection('logboek').doc(x.id).set(x.o);M.b[x.id]={vs:x.o.vs}}
   catch(e){if(!e||e.code!=='permission-denied')break;var h=M.b[x.id];M.b[x.id]={vs:x.o.vs,n:(h&&h.vs===x.o.vs&&h.n||0)+1,d:vandaag}}
   try{localStorage.setItem(MERK,JSON.stringify(M))}catch(e){}}}
 catch(e){}finally{bezig=false}}

/* ---------- wie mag het zien (de regels controleren hetzelfde) ---------- */
function zicht(o){var z=o&&o.logZicht;return z==='kantoor'||z==='monteurs'?z:'beheer'}
function mag(z,em,kantoor){em=String(em||'').toLowerCase();return isAdm(em)||(z!=='beheer'&&!!kantoor)||(z==='monteurs'&&em.slice(-DOM.length)===DOM)}

/* ---------- ophalen: nieuwste eerst, 50 per keer ---------- */
async function laad(db,ids,na,n){n=n||BLZ;var L=[],gez={},meer=false;
 for(var i=0;i<ids.length;i++){var kl=ids[i];if(!kl||gez['#'+kl])continue;gez['#'+kl]=1;
  var tot=kl+'|~';if(na)tot=kl+'|'+na; // na = datum|document van de laatste regel op het scherm
  var q=await db.collection('logboek').where('ks','>=',kl+'|').where('ks','<',tot).orderBy('ks','desc').limit(n+1).get();
  if(q.docs.length>n)meer=true;
  q.docs.forEach(function(d){var o=d.data()||{};o.id=d.id;if(!gez[o.id]){gez[o.id]=1;L.push(o)}})}
 L.sort(function(a,b){var x=a.d+'|'+a.id,y=b.d+'|'+b.id;return x<y?1:x>y?-1:0});
 if(L.length>n){L=L.slice(0,n);meer=true}
 var l=L[L.length-1];return {L:L,na:l?l.d+'|'+l.id:'',meer:meer}}

/* ---------- tonen ---------- */
var CSS='.lbz{width:100%;margin:8px 0}.lbr{padding:11px 0;border-top:1px solid var(--bd)}.lbr:first-child{border-top:0}.lbk{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--mu)}.lbk b{color:var(--tx)}.lbg{margin-left:auto;font-size:12px;font-weight:700;border-radius:999px;padding:1px 9px;background:#e3f5e8;color:#1b6e2f}.lbg.n{background:#fff1dc;color:#8a4f00}.lbt{font-weight:700;margin:3px 0 1px;white-space:pre-wrap;overflow-wrap:anywhere}.lbw{white-space:pre-wrap;overflow-wrap:anywhere}.lbm{font-size:13px;color:var(--mu);margin-top:3px}.lbr.weg{opacity:.65}.lbr textarea{width:100%;min-height:70px;font:inherit;color:var(--tx);background:var(--bg);border:1px solid var(--bd);border-radius:8px;padding:9px}.lba{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}';
function stijl(){if(document.getElementById('lbCss'))return;var s=document.createElement('style');s.id='lbCss';s.textContent=CSS;document.head.appendChild(s)}
function rij(o,bew){var g=o.ger==='ja'?'<span class="lbg">Gereed</span>':o.ger==='nee'?'<span class="lbg n">Niet gereed</span>':'';
 var wie=[o.mon,o.wb?'bon '+o.wb:o.pr?'project '+o.pr:''].filter(Boolean).join(', ');
 return '<div class="lbr'+(o.weg?' weg':'')+'" data-lb="'+ee(o.id)+'"><div class="lbk"><b>'+ee(o.v&&o.v!==o.d?nl(o.v)+' t/m '+nl(o.d):nl(o.d))+'</b>'+(o.weg?'<span class="lbg n">Uit het logboek gehaald</span>':g)+'</div>'+
  (o.st?'<div class="lbt">'+ee(o.st)+'</div>':'')+(o.wk?'<div class="lbw">'+ee(o.wk)+'</div>':'')+(!o.st&&!o.wk?'<div class="lbw">Geen omschrijving op de werkbon.</div>':'')+
  '<div class="lbm">'+ee(wie)+(o.ta?(wie?' · ':'')+'aangepast door kantoor':'')+'</div>'+
  (bew?'<div class="lba">'+(o.weg?'<button type="button" class="btn sm" data-lbt>Terugzetten</button>':'<button type="button" class="btn sm" data-lbe>Aanpassen</button><button type="button" class="btn sm" data-lbx>Uit logboek halen</button>')+'</div>':'')+'</div>'}
/* el = waar het komt, o = {db, ids, bew (mag aanpassen), door (e-mailadres)} */
async function toon(el,o){stijl();el.innerHTML='<p class="lbm">Logboek laden…</p>';
 var L=[],na='',meer=false,z='',beurt=0;
 var haal=async function(){var r=await laad(o.db,o.ids,na);L=L.concat(r.L);na=r.na||na;meer=r.meer};
 var fout=function(e){return e&&e.code==='permission-denied'?'Dit logboek is niet voor jou opengezet.':'Het logboek kon niet worden opgehaald. Controleer je internet en probeer het opnieuw.'};
 try{await haal()}catch(e){el.innerHTML='<p class="lbm">'+fout(e)+'</p>';return false}
 el.innerHTML='<input type="search" class="lbz" placeholder="Zoeken in dit logboek" aria-label="Zoeken in dit logboek"><div data-lbl></div><button type="button" class="btn" data-lbo>Oudere werkbonnen tonen</button>';
 var inp=el.querySelector('.lbz'),box=el.querySelector('[data-lbl]'),oud=el.querySelector('[data-lbo]');
 var teken=function(){var w=z.split(/\s+/).map(norm).filter(Boolean),V=L.filter(function(x){if(x.weg&&!o.bew)return false;var t=norm([x.st,x.wk,x.mon,x.wb,x.pr,nl(x.d)].join(' '));return w.every(function(q){return t.indexOf(q)>=0})});
  inp.hidden=L.length<4&&!z;oud.hidden=!meer;
  box.innerHTML=V.map(function(x){return rij(x,o.bew)}).join('')||'<p class="lbm">'+(z?'Niets gevonden.':'Er staat nog niets in dit logboek. Het vult zich vanzelf als er werkbonnen worden verstuurd.')+'</p>'};
 teken();
 inp.oninput=async function(){z=this.value.trim();teken();if(!z||!meer)return;
  // bij zoeken ook de oudere regels ophalen (hooguit 500)
  var b=++beurt;try{while(meer&&L.length<500&&b===beurt)await haal()}catch(e){}if(b===beurt)teken()};
 oud.onclick=async function(){oud.disabled=true;try{await haal();teken()}catch(e){oud.textContent='Ophalen lukte niet. Tik om opnieuw te proberen.'}oud.disabled=false};
 if(o.bew)box.onclick=async function(ev){var t=ev.target.closest('button');if(!t)return;var r=t.closest('[data-lb]'),x=L.filter(function(y){return y.id===r.dataset.lb})[0];if(!x)return;
  var zet=async function(w){t.disabled=true;w.door=String(o.door||'').toLowerCase();if('st' in w)w.ta=Date.now();
   try{await o.db.collection('logboek').doc(x.id).set(w,{merge:true});Object.assign(x,w);teken()}catch(e){t.disabled=false;var m=r.querySelector('.lbf');if(!m){m=document.createElement('div');m.className='lbm lbf';r.appendChild(m)}m.textContent='Opslaan lukte niet.'+(e&&e.code==='permission-denied'?' Je mag dit niet aanpassen.':' Controleer je internet en probeer het opnieuw.')}};
  if('lbx' in t.dataset)return zet({weg:true});if('lbt' in t.dataset)return zet({weg:false});if('lbc' in t.dataset)return teken();
  if('lbs' in t.dataset)return zet({st:r.querySelector('[data-f=st]').value.trim().slice(0,2000),wk:r.querySelector('[data-f=wk]').value.trim().slice(0,4000)});
  if('lbe' in t.dataset)r.innerHTML='<label>Storing of werkzaamheden</label><textarea data-f="st" maxlength="2000">'+ee(x.st)+'</textarea><label>Wat is er gedaan</label><textarea data-f="wk" maxlength="4000">'+ee(x.wk)+'</textarea><div class="lbm">De werkbon zelf verandert niet mee.</div><div class="lba"><button type="button" class="btn sm" data-lbs>Opslaan</button><button type="button" class="btn sm" data-lbc>Annuleren</button></div>'};
 return true}

/* klanten samengevoegd: regels van de dubbele klant naar de klant die blijft (alleen de beheerder) */
async function verplaats(db,van,naarId,door){var na='',n=0;for(;;){var r=await laad(db,[van],na);
 for(var i=0;i<r.L.length;i++){var o=r.L[i];await db.collection('logboek').doc(o.id).set({kl:naarId,ks:ksVan(naarId,o.d,o.id),door:door},{merge:true});n++}
 if(!r.meer||!r.L.length)return n;na=r.na}}

root.mitLB={kid:kid,regel:regel,meld:meld,zicht:zicht,mag:mag,laad:laad,toon:toon,verplaats:verplaats,ksVan:ksVan,docId:docId};
})(typeof window!=='undefined'?window:globalThis);
