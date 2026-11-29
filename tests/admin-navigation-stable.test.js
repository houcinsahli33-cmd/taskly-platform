'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const pages=['overview','users','reports','contacts','services','verification','account','admins','site'];
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const {pages:registered,preparerCadreAdmin,preparerPageIntegree}=require('../server/routes/workspacePages');
const script=read('client/public/js/admin-navigation-stable.js');
const css=read('client/public/css/admin-navigation-stable.css');
const embeddedCss=read('client/public/css/admin-navigation-embedded.css');
const route=read('server/routes/workspacePages.js');
const fromHtml=(html)=>html.match(/<aside\b[^>]*class="[^"]*admin-sidebar[^"]*"[^>]*>[\s\S]*?<\/aside>/i)?.[0];
test('Les neuf rubriques et les espaces utilisateur gardent les mêmes routes',()=>{
 assert.deepEqual(registered.admin,pages);
 assert.deepEqual(registered.artisan,['accueil','demandes','avis','profil','support']);
 assert.deepEqual(registered.client,['accueil','demandes','profil','support']);
});
test('Le menu commun indique la rubrique sélectionnée',()=>{
 for(const page of pages){
  const original=read(`client/private/admin/${page}.html`);
  const shell=preparerCadreAdmin(original);
  assert.match(fromHtml(shell),new RegExp(`aria-current="page" data-admin-tab="${page}"`),page);
  assert.match(shell,new RegExp(`data-workspace-page="${page}"`));
  assert.match(shell,/data-taskly-shell="1"/);
  assert.equal((shell.match(/id="taskly-admin-content-frame"/g)||[]).length,1);
  assert.ok(!shell.includes('<script defer src="/js/admin-services-page.js"></script>'), 'scripts metier non dupliques dans le menu');
 }
});
test('La rubrique occupe la colonne à droite du menu',()=>{
 assert.match(css,/\.admin-layout\s*\{[^}]*display:\s*grid/);
 assert.match(css,/#taskly-admin-content-frame\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%/);
 assert.doesNotMatch(css,/transform:\s*translateX|margin-left:\s*-|width:\s*calc/);
 assert.match(css,/overflow:\s*hidden/);
 assert.doesNotMatch(css,/\.admin-sidebar \{ position:relative/);
 assert.match(route,/preparerPageIntegree\(original\)/);
});
test('Les véritables scripts métier, fenêtres et CSS des pages ne sont pas remplacés',()=>{
 for(const page of pages){
  const html=read(`client/private/admin/${page}.html`);
  assert.match(html,/class="admin-content"/);
  assert.doesNotMatch(html,/class="admin-sidebar"|data-admin-tab=/);
  assert.doesNotMatch(html,/admin-navigation-stable\.(css|js)/);
 }
 assert.match(route,/preparerCadreAdmin\(original\)/);
 assert.doesNotMatch(route,/original\.replace\(['"]<\/head>/);
});
test('Chaque rubrique reste contrôlée par la session et les autorisations principales',()=>{
 assert.match(route,/dashboard\/:page',headersAdminPrive,verifierConnexion,verifierAdmin/);
 assert.match(route,/\['site','admins'\]\.includes\(page\)/);
 assert.match(route,/rows\[0\]\?\.niveau!=='principal'/);
 assert.match(route,/res\.set\('X-Frame-Options','SAMEORIGIN'\)/);
 assert.match(route,/frame-ancestors 'self'/);
 assert.match(route,/req\.get\('Sec-Fetch-Dest'\)==='iframe'/);
});
test('Le menu ne se recrée pas et la navigation gère retour et avance',()=>{
 assert.match(script,/iframe\.src = embedded\(url\)/);
 assert.match(script,/history\.pushState/);
 assert.match(script,/addEventListener\('popstate'/);
 assert.match(script,/querySelector\('\.admin-sidebar'\)/);
 assert.doesNotMatch(script,/outerHTML|document\.body\.innerHTML|\.admin-sidebar'\)\.remove/);
});
test('Les fenêtres restent dans le document de la rubrique',()=>{
 for(const [page, dialog] of [['reports','reports-dialog-root'],['contacts','support-dialog-root']]){
  const original=read(`client/private/admin/${page}.html`);
  const marker=new RegExp(`id="${dialog}"`);
  assert.match(preparerPageIntegree(original),marker);
  assert.doesNotMatch(preparerCadreAdmin(original),marker);
 }
 assert.doesNotMatch(script,/taskly-modal-visible|TasklyModal|MutationObserver/i);
 assert.doesNotMatch(css,/taskly-modal-visible|position:\s*fixed/);
});
test('Un lien externe, non administrateur ou une action modificatrice ne déclenche pas la navigation interne',()=>{
 assert.match(script,/target\.origin === location\.origin/);
 assert.match(script,/pages\.has\(match\)/);
 assert.match(script,/event\.ctrlKey \|\| event\.metaKey \|\| event\.altKey \|\| event\.shiftKey/);
 assert.match(script,/link\.hasAttribute\('download'\)/);
});
test('Clic réel simulé : même menu, scroll conservé, seul le cadre change',()=>{
 const vm=require('node:vm');
 const handlers={};const historyCalls=[];
 const loc={origin:'https://taskly.test',pathname:'/secret/dashboard/services',search:'',href:'https://taskly.test/secret/dashboard/services'};
 const state={};
 const makeLink=(tab)=>({dataset:{adminTab:tab},href:'https://taskly.test/secret/dashboard/'+tab,hasAttribute:()=>false,target:'',querySelector:()=>({textContent:tab}),classList:{toggle(active,value){if(active==='active')state[tab]=value;}},setAttribute(){},removeAttribute(){}});
 const links=[...pages,'taskly-mail'].map(makeLink);
 const sectionLabel={textContent:''};
 const home={...links[0],addEventListener(type,fn){handlers.homeClick=fn;}};
 const sidebar={scrollTop:172,addEventListener(type,fn){handlers.sidebarClick=fn;}};
 const doc={
  title:'Services — Taskly',documentElement:{},listeners:{},
  querySelector(selector){return selector.startsWith('main.admin-layout')?{}:null;},
  addEventListener(event,fn){this.listeners[event]=fn;}
 };
 const iframe={contentDocument:doc,
  contentWindow:{location:{href:'https://taskly.test/secret/dashboard/services?taskly_embed=1'}},
  addEventListener(type,fn){handlers[type]=fn;},src:''};
 const webDoc={title:'Taskly',body:{dataset:{}},getElementById(id){return {'taskly-admin-content-frame':iframe,'taskly-admin-section':sectionLabel,'taskly-admin-home':home}[id]||null;},
  querySelector(selector){return selector==='.admin-sidebar'?sidebar:null;},
  querySelectorAll(selector){return selector.includes('data-admin-tab')?links:[];}};
 const history={pushState(_state,_title,href){historyCalls.push(['push',href]);loc.pathname=href.split('?')[0];loc.href='https://taskly.test'+href;},replaceState(){}};
 const sandbox={URL,Set,document:webDoc,location:loc,history,addEventListener(n,fn){handlers[n]=fn;}};
 vm.runInNewContext(script,sandbox);
 assert.match(iframe.src,/services\?taskly_embed=1/);
 const initialNav=sidebar;
 iframe.contentWindow.location.href=iframe.src;
 handlers.load();
 for(const link of links){
  const tab=link.dataset.adminTab;
  const click={target:{closest:()=>link},button:0,preventDefault(){this.prevented=true;}};
  handlers.sidebarClick(click);
  assert.equal(click.prevented,true);
  assert.equal(iframe.src,`${link.href}?taskly_embed=1`);
  iframe.contentWindow.location.href=iframe.src;
  handlers.load();
  assert.equal(sidebar,initialNav);
  assert.equal(sidebar.scrollTop,172);
  assert.deepEqual(Object.keys(state).filter(key=>state[key]),[tab]);
  assert.equal(sectionLabel.textContent,tab);
 }
 loc.href='https://taskly.test/secret/dashboard/services';
 handlers.popstate();
 assert.equal(iframe.src,'https://taskly.test/secret/dashboard/services?taskly_embed=1');
 assert.equal(state.services,true);
 assert.equal(state.admins,false);
 assert.equal(sidebar.scrollTop,172);
 assert.equal(historyCalls.length,links.length);
 const retour={button:0,preventDefault(){this.prevented=true;}};
 handlers.homeClick(retour);
 assert.equal(retour.prevented,true);
 assert.equal(iframe.src,'https://taskly.test/secret/dashboard/overview?taskly_embed=1');
 assert.equal(sectionLabel.textContent,'overview');
 assert.equal(sidebar.scrollTop,172);
});

test('La rubrique embarquée contient son contenu sans seconde navigation',()=>{
 for(const page of pages){
  const original=read(`client/private/admin/${page}.html`);
  const embed=preparerPageIntegree(original);
  assert.equal(fromHtml(embed),undefined,page);
  assert.match(embed, /data-taskly-embed="1"/);
  assert.match(embed, /admin-navigation-embedded.css/);
  assert.match(embed, /class="admin-content"/);
 }
 assert.match(embeddedCss, /\.admin-layout\s*\{[^}]*display:\s*block/);
});
test('Accès Paramètres du site conservé dans le vrai menu et gestion des droits existante',()=>{
 const settings=read('client/public/js/admin-settings.js');
 assert.match(settings, /tab-site/);
 assert.match(settings, /principal/);
 assert.match(route, /verifierAdminPrincipal|admin_roles/);
 for(const page of pages){
  const original=read(`client/private/admin/${page}.html`);
  assert.match(fromHtml(preparerCadreAdmin(original)), /id="tab-site"/);
 }
});
