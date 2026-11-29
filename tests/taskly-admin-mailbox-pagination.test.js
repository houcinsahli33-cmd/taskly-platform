'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(request=async()=>({demandes:[],next:null})){
 class Node{
  constructor(){this.children=[];this.attributes={};this.listeners={};this.textContent='';}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=[...nodes];}
  setAttribute(key,value){this.attributes[key]=value;}
  addEventListener(key,fn){this.listeners[key]=fn;}
 }
 const footer=new Node(),count=new Node(),window={requeteAPI:request};
 vm.runInNewContext(fs.readFileSync('client/public/js/taskly-admin-mailbox-pagination.js','utf8'),{window,document:{querySelector:()=>footer,getElementById:()=>count,createElement:()=>new Node()},Set,Map});
 const nav=footer.children[0];
 return {pager:window.TasklyAdminMailboxPagination,count,nav,click:label=>{const b=nav.children.find(n=>n.attributes['aria-label']===label);assert.ok(b,label);assert.equal(b.disabled,false);b.listeners.click();}};
}
test('Eight mailboxes paginate 3/3/2 with accurate ranges, page buttons and boundary arrows',()=>{
 const f=fixture(),rows=Array.from({length:8},()=>({hidden:false}));
 f.pager.setRows(rows,'all');
 assert.equal(rows.filter(row=>!row.hidden).length,3);assert.equal(f.count.textContent,'Affichage de 1 à 3 sur 8 résultats');
 assert.equal(f.nav.children[0].disabled,true);
 f.click('Page 2');assert.equal(f.count.textContent,'Affichage de 4 à 6 sur 8 résultats');
 assert.deepEqual(rows.map(row=>!row.hidden),[false,false,false,true,true,true,false,false]);
 f.click('Page suivante');assert.equal(f.count.textContent,'Affichage de 7 à 8 sur 8 résultats');assert.equal(f.nav.children.at(-1).disabled,true);
 f.click('Page precedente');assert.equal(f.count.textContent,'Affichage de 4 à 6 sur 8 résultats');
 rows.forEach(row=>{row.hidden=true;});f.pager.setRows([rows[7]],'client');
 assert.equal(f.count.textContent,'Affichage de 1 à 1 sur 1 résultat');assert.equal(f.nav.children.at(-1).disabled,true);
 f.pager.setRows([],'empty');assert.equal(f.count.textContent,'Affichage de 0 à 0 sur 0 résultats');
});
test('Server cursor pages are combined without truncation and broken cursors are rejected',async()=>{
 const calls=[],f=fixture(async url=>{calls.push(url);return url.endsWith('=0')?{demandes:[{user_id:1},{user_id:2}],next:2}:{demandes:[{user_id:3}],next:null};});
 const result=await f.pager.loadAll('/api/admin/taskly-mail');
 assert.equal(result.demandes.length,3);assert.equal(result.next,null);assert.deepEqual(calls,['/api/admin/taskly-mail?after=0','/api/admin/taskly-mail?after=2']);
 const broken=fixture(async()=>({demandes:[],next:1}));await assert.rejects(broken.pager.loadAll('/api/admin/taskly-mail'),/Pagination/);
});
