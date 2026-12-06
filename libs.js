/* Externe onderdelen: eerst van het eigen adres (lib/, gevuld bij het publiceren naar Firebase Hosting),
   lukt dat niet dan automatisch van de oude externe plek (terugval).
   v253: pdf.js 6.5 (legacy-build) is een module: wordt met import() geladen en als window.pdfjsLib gezet. */
(function(){
var L={
 pdfjs:{n:'pdf.js 6.5.438 (PDF lezen)',l:'lib/pdfjs/pdf.min.js',c:'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.min.mjs',g:'pdfjsLib',mod:1},
 pdfworker:{n:'pdf.js worker',l:'lib/pdfjs/pdf.worker.min.js',c:'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.worker.min.mjs',wk:1},
 jspdf:{n:'jsPDF (PDF maken)',l:'lib/jspdf.umd.min.js',c:'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',g:'jspdf'},
 pdflib:{n:'pdf-lib (invulvelden, samenvoegen)',l:'lib/pdf-lib.min.js',c:'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js',g:'PDFLib'},
 jszip:{n:'JSZip (zip-bestand)',l:'lib/jszip.min.js',c:'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',g:'JSZip'},
 tesseract:{n:'Tesseract (bon scannen)',l:'lib/tesseract/tesseract.min.js',c:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',g:'Tesseract'}
};
var USED={},P={};
function tag(src){return new Promise(function(ok,no){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){s.remove();no(new Error(src))};document.head.appendChild(s)})}
// pdf.js als module: de bewerkingen die de app gebruikt blijven onder window.pdfjsLib. getDocument krijgt een kopie van de
// gegevens, want pdf.js geeft het buffer door aan de worker (daarna is het origineel leeg).
function pdfMod(url){return import(url).then(function(m){if(!m||!m.getDocument)throw new Error('leeg');var o=Object.assign({},m);
 o.getDocument=function(src){try{if(src&&src.data&&typeof src.data!=='string'){var c=new Uint8Array(src.data.byteLength);c.set(new Uint8Array(src.data.buffer||src.data,src.data.byteOffset||0,src.data.byteLength));src=Object.assign({},src,{data:c})}}catch(e){}return m.getDocument(src)};
 window.pdfjsLib=o})}
function wkSrc(){return USED.pdfjs==='extern'?L.pdfworker.c:new URL(L.pdfworker.l,location.href).href}
window.mitLoad=function(n){var d=L[n];if(!d)return Promise.reject(new Error('onbekend onderdeel '+n));
 if(d.wk){return window.mitLoad('pdfjs').then(function(){USED[n]=USED.pdfjs;try{window.pdfjsLib.GlobalWorkerOptions.workerSrc=wkSrc()}catch(e){}})}
 if(d.g&&window[d.g]){if(!USED[n])USED[n]='eigen';return Promise.resolve()}
 if(P[n])return P[n];
 var ld=d.mod?function(u){return pdfMod(new URL(u,location.href).href)}:tag;
 P[n]=ld(d.l).then(function(){if(d.g&&!window[d.g])throw new Error('leeg');USED[n]='eigen'})
  .catch(function(){return ld(d.c).then(function(){USED[n]='extern'})});
 P[n].catch(function(){P[n]=null});return P[n]};
window.mitLibs={list:L,used:USED,local:function(n){return USED[n]==='eigen'},abs:function(p){return new URL(p,location.href).href},workerSrc:wkSrc};
})();
