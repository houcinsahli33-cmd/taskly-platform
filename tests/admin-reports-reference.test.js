'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

async function initReports(requeteAPI) {
 const elements=new Map();
 const get=id=>{if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',hidden:true,listeners:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},addEventListener(type,fn){this.listeners[type]=fn;},querySelector(){return null;},querySelectorAll(){return [];}});return elements.get(id);};
 let ready;
 const events={};
 const context={document:{getElementById:get,querySelectorAll:()=>[],addEventListener(name,fn){if(name==='DOMContentLoaded')ready=fn;else events[name]=fn;},body:{dataset:{workspacePage:'reports'},classList:{add(){},remove(){}}}},window:{utilisateurCourant:{role:'admin'}},attendreSession:async()=>{},echapperHTML:String,formatDate:String,formatDateHeure:String,adminSignalements:[],setTimeout,clearTimeout,URLSearchParams,console,requeteAPI};
 vm.runInNewContext(fs.readFileSync('client/public/js/admin-reports-page.js','utf8'),context);
 await ready();await new Promise(setImmediate);
 return {get,events};
}

test('Empty reports provide a working reset and retain real counter/pagination values',async()=>{
 const calls=[];
 const {get}=await initReports(async url=>{
  calls.push(url);
  return {signalements:[],page:1,pages:1,total:0,compteurs:{total:0,nouveau:0,non_traite:0,en_cours:0,traite:0}};
 });
 assert.match(get('reports-table').innerHTML,/data-report-reset/);
 assert.equal(get('reports-total').textContent,'0');
 get('reports-priority').listeners.change({target:{value:'haute'}});
 await new Promise(setImmediate);
 assert.match(calls.at(-1),/priorite=haute/);
 get('reports-table').listeners.click({target:{closest:selector=>selector==='[data-report-reset]'?{}:null}});
 await new Promise(setImmediate);
 const params=new URL(calls.at(-1),'http://localhost').searchParams;
 assert.equal(params.get('priorite'),'toutes');assert.equal(params.get('statut'),'tous');assert.equal(params.get('page'),'1');
 assert.equal(get('reports-prev').disabled,true);assert.equal(get('reports-next').disabled,true);
});

test('Populated reports retain real status, actions and pagination',async()=>{
 const {get}=await initReports(async url=>{
  const page=Number(new URL(url,'https://taskly.test').searchParams.get('page'));
  return {signalements:[{id:page,motif:'Travaux incomplets',description:'Examen demandé',statut:'en_cours',priorite:'haute'}],page,pages:2,total:7,compteurs:{total:7,nouveau:2,non_traite:3,en_cours:1,traite:1}};
 });
 assert.equal(get('reports-total').textContent,'7');
 assert.equal(get('reports-en_cours').textContent,'1');
 assert.match(get('reports-table').innerHTML,/Travaux incomplets[\s\S]*En cours[\s\S]*data-report-examine="1"/);
 assert.equal(get('reports-table').tabIndex,0);
 assert.equal(get('reports-next').disabled,false);
 get('reports-next').listeners.click();
 await new Promise(setImmediate);
 assert.match(get('reports-table').innerHTML,/data-report-examine="2"/);
 assert.equal(get('reports-page-label').textContent,'Page 2 sur 2');
 assert.equal(get('reports-next').disabled,true);
});

test('Closing the report dialog while details load keeps it closed',async()=>{
 let livrerDetails;
 const attente=new Promise(resolve=>{livrerDetails=resolve;});
 const {get,events}=await initReports(async url=>url.endsWith('/1')?attente:{signalements:[]});
 get('reports-table').listeners.click({target:{closest:selector=>selector==='[data-report-examine]'?{dataset:{reportExamine:'1'}}:null}});
 assert.equal(get('reports-dialog-root').hidden,false);
 events.keydown({key:'Escape',preventDefault(){}});
 assert.equal(get('reports-dialog-root').hidden,true);
 livrerDetails({signalement:{id:1}});
 await new Promise(setImmediate);
 assert.equal(get('reports-dialog-root').hidden,true);
 assert.equal(get('reports-dialog-root').innerHTML,'');
});

test('Reports stylesheet targets the actual reports page and keeps modal and compact stats responsive',()=>{
 const css=fs.readFileSync('client/public/css/admin-reports-page.css','utf8');
 assert.doesNotMatch(css,/body\.admin-support-page/);
 for(const selector of ['.reports-counters','.reports-stat','.reports-dialog','.reports-empty','.reports-table','@media(max-width:700px)'])assert.ok(css.includes(selector),selector);
 assert.match(css,/min-height:104px/);
 assert.match(css,/#admin-reports\.active\{display:block\}/);
 assert.match(css,/\.reports-table-wrap\{[^}]*overflow-x:auto/);
 assert.match(css,/#reports-dialog-root\{[^}]*background:transparent/);
 assert.doesNotMatch(css,/backdrop-filter/);
});
