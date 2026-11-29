'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {preparerCadreAdmin}=require('../server/routes/workspacePages');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const page=read('client/private/admin/verification.html');
const js=read('client/public/js/admin-verification.js');
const css=read('client/public/css/admin-verification-page.css');
const routes=read('server/routes/adminVerificationRoutes.js');

test('Vérification : barre latérale exactement identique à Signalements, onglet actif adapté',()=>{
  const other=read('client/private/admin/reports.html');
  const aside=x=>preparerCadreAdmin(x).match(/<aside class="admin-sidebar"[\s\S]*?<\/aside>/)?.[0];
  const sansActif=x=>x.replace(/class="active" aria-current="page" /g,'');
  assert.equal(sansActif(aside(page)),sansActif(aside(other)));
  assert.match(aside(page),/class="active" aria-current="page" data-admin-tab="verification"/);
  assert.match(page,/class="dashboard-page admin-users-page admin-verification-page"/);
  assert.match(css,/body\.admin-verification-page/);
});

test('Vérification : statistiques, cinq filtres, tri, tableau réel et modale présents',()=>{
  for(const id of ['verify-total','verify-pending','verify-complement','verify-reviewed',
    'admin-verification-list','admin-verification-search','admin-verification-status',
    'admin-verification-sort','admin-verification-pagination','admin-verification-details']){
    assert.ok(page.includes(`id="${id}"`),id);
  }
  assert.equal((page.match(/data-verify-filter=/g)||[]).length,5);
  assert.match(js,/requeteAPI\(`\/api\/admin-verification\/artisans\?/);
  assert.match(js,/DOSSIERS_PAR_PAGE = 8/);
  assert.match(js,/limite:String\(DOSSIERS_PAR_PAGE\)/);
  assert.match(js,/data-examine-artisan/);
  assert.match(js,/Dossier de/);
  assert.match(js,/admin-decision-form/);
  assert.doesNotMatch(page,/@taskly\.test|Données de démonstration/);
});

function chargerRoutes(){
  const routesMap=new Map(),queries=[];
  const router={use(){},get:(url,fn)=>routesMap.set('GET '+url,fn),put:(url,fn)=>routesMap.set('PUT '+url,fn),post:(url,...fn)=>routesMap.set('POST '+url,fn.at(-1))};
  const db={query:async(sql,params)=>{
    queries.push({sql,params});
    if(sql.includes('COUNT(*) AS total') && sql.includes('JOIN services'))return [[{total:21}]];
    if(sql.includes('COALESCE(SUM(a.verification_statut'))return [[{total:55,en_attente:12,a_completer:6,approuve:35,refuse:2}]];
    if(sql.includes('SELECT a.id,a.verification_statut'))return [[{id:1,nom:'Exemple',date_inscription:'2026-10-11'}]];
    return [[]];
  }};
  const sandbox={module:{exports:{}},console,process,Number,String,Array,Date,Math,Set,Buffer,
    require:name=>({express:{Router:()=>router},'../config/db':{promise:()=>db},'../middleware/authMiddleware':{verifierConnexion(){},verifierAdmin(){}},'../middleware/documentUpload':{dossier:'.'},'../middleware/securityMiddleware':{limiter:()=>()=>{}}})[name]||require(name)};
  vm.runInNewContext(routes,sandbox);
  return {routesMap,queries};
}
function response(){
  const r={statusCode:200,headers:{},set(k,v){r.headers[k]=v;return r;},status(code){r.statusCode=code;return r;},json(data){r.data=data;return r;}};
  return r;
}
test('Vérification : pagination et tri serveur validés et paramétrés',async()=>{
  const {routesMap,queries}=chargerRoutes();
  const handler=routesMap.get('GET /artisans');
  const res=response();
  await handler({query:{page:'2',limite:'8',statut:'a_completer',tri:'ancien',recherche:'Plomberie'}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.data.total,21);
  const req=queries.find(x=>x.sql.includes('SELECT a.id,a.verification_statut'));
  assert.match(req.sql,/ORDER BY a\.created_at ASC,a\.id ASC LIMIT \? OFFSET \?/);
  assert.match(req.sql,/u\.created_at AS date_inscription/);
  assert.equal(req.params.at(-2),8);
  assert.equal(req.params.at(-1),8);
  assert.ok(req.params.includes('%Plomberie%'));
  assert.ok(req.params.includes('a_completer'));
  assert.equal(res.headers['Cache-Control'],'no-store');
  const bad=response();
  await handler({query:{tri:'x ASC; DROP TABLE users'}},bad);
  assert.equal(bad.statusCode,400);
  const examined=response();
  await handler({query:{statut:'examines'}},examined);
  assert.ok(queries.some(x=>x.sql.includes("IN ('approuve','refuse')")));
});

test('Vérification : seuls PDF/PNG/JPEG en prévisualisation ; téléchargements protégés',()=>{
  assert.match(routes,/router\.use\(verifierConnexion, verifierAdmin\)/);
  assert.match(routes,/SELECT id,type_document,original_name,media_type,taille,created_at/);
  assert.match(routes,/\['application\/pdf','image\/png','image\/jpeg'\]/);
  assert.match(routes,/req\.query\?\.afficher==='1'/);
  assert.match(routes,/Content-Security-Policy/);
  assert.match(routes,/nosniff/);
  assert.match(js,/rel="noopener noreferrer"/);
});

test('Vérification : choix notification relié à la décision et conservant l’ancien comportement',()=>{
  assert.match(js,/name="notifier" checked/);
  assert.match(js,/JSON\.stringify\(\{statut,commentaire,notifier\}\)/);
  assert.match(routes,/const notifier=req\.body\?\.notifier!==false/);
  assert.match(routes,/if\(notifier\)\{/);
  assert.match(routes,/await conn\.commit\(\)/);
  assert.match(routes,/\!notifier\?'Décision enregistrée sans notification e-mail\.'/);
});

function simulerDecision({compte = {}, derniereDecision = null, documents = ['diplome'], emailEnvoye = true}={}){
  const all=[],params=[],routesMap=new Map(),envois=[];
  const decisionAt = new Date('2026-10-11T10:00:00Z');
  const conn={
    beginTransaction:async()=>all.push('begin'),commit:async()=>all.push('commit'),rollback:async()=>all.push('rollback'),release(){},
    query:async(sql,values=[])=>{
      all.push(sql);
      params.push({sql,values});
      if(sql.includes('FOR UPDATE'))return [[{id:14,user_id:42,verification_statut:'en_attente',email:'artisan@example.org',prenom:'Exemple',statut_compte:'actif',decision_at:decisionAt,...compte}]];
      if(sql.includes('SELECT DISTINCT type_document'))return [documents.map(type_document=>({type_document}))];
      if(sql.includes('SELECT nouveau_statut,commentaire,created_at'))return [derniereDecision?[derniereDecision]:[]];
      return [{insertId:10,affectedRows:1}];
    }
  };
  const db={getConnection:async()=>conn};
  const router={use(){},get(){},post(){},put:(url,fn)=>routesMap.set(url,fn)};
  const module={exports:{}};
  vm.runInNewContext(routes,{module,exports:module.exports,console,process,Date,Buffer,Number,Array,Set,String,
    require:name=>({express:{Router:()=>router},'../config/db':{promise:()=>db},
      '../middleware/authMiddleware':{verifierConnexion(){},verifierAdmin(){}},
      '../middleware/documentUpload':{dossier:'.'},
      '../middleware/securityMiddleware':{limiter:()=>()=>{}},
      '../services/accountNotifications':{envoyer:async id=>{envois.push({id,apresCommit:all.includes('commit')});return emailEnvoye;}}})[name]||require(name)});
  return {all,params,envois,decisionAt,async executer(body){
    const res=response();
    await routesMap.get('/artisans/:id/decision')({params:{id:'14'},session:{utilisateur:{id:9}},body},res);
    return res;
  }};
}

test('Vérification : décision sans notification est persistée sans créer ni envoyer un e-mail',async()=>{
  const {all,envois,executer}=simulerDecision();
  const res=await executer({statut:'a_completer',commentaire:'Merci de compléter les pièces manquantes.',notifier:false});
  assert.equal(res.statusCode,200);
  assert.equal(res.data.emailEnvoye,false);
  assert.match(res.data.message,/sans notification/);
  assert.ok(all.some(sql=>sql.includes('verification_audit')));
  assert.ok(all.includes('commit'));
  assert.ok(!all.some(sql=>sql.includes('INSERT INTO account_notifications')));
  assert.deepEqual(envois,[]);
});

test('Vérification : diplôme requis, motifs contrôlés et refus audité avec l’administrateur réel',async()=>{
  const sansDiplome=simulerDecision({documents:['identite']});
  assert.equal((await sansDiplome.executer({statut:'approuve'})).statusCode,400);
  assert.ok(sansDiplome.all.includes('rollback'));
  assert.ok(!sansDiplome.all.includes('commit'));
  for(const statut of ['a_completer','refuse']){
    const sansMotif=simulerDecision();
    assert.equal((await sansMotif.executer({statut,commentaire:'   '})).statusCode,400);
    assert.deepEqual(sansMotif.all,[]);
  }
  const refus=simulerDecision();
  const commentaire='Diplôme non conforme';
  const res=await refus.executer({statut:'refuse',commentaire,notifier:false});
  assert.equal(res.data.statutCompte,'bloque');
  const audit=refus.params.find(x=>x.sql.includes('INSERT INTO verification_audit'));
  assert.deepEqual(Array.from(audit.values),[14,9,'en_attente','refuse',commentaire,refus.decisionAt]);
  const compte=refus.params.find(x=>x.sql.includes('UPDATE users'));
  assert.deepEqual(Array.from(compte.values),['bloque',commentaire,refus.decisionAt,42]);
});

test('Vérification : une décision ne lève jamais un blocage dont l’origine indépendante est établie',async()=>{
  const cas=simulerDecision({compte:{statut_compte:'bloque',verification_statut:'refuse',motif_blocage:'Blocage indépendant',date_blocage:'2026-10-10T12:00:00Z'},
    derniereDecision:{nouveau_statut:'refuse',commentaire:'Pièce manquante',created_at:'2026-10-08T12:00:00Z'},emailEnvoye:false});
  const res=await cas.executer({statut:'approuve'});
  assert.equal(res.statusCode,200);
  assert.equal(res.data.statutCompte,'bloque');
  assert.ok(!cas.all.some(sql=>sql.includes('UPDATE users')));
  assert.match(res.data.message,/blocage du compte est conservé/);
  assert.match(res.data.message,/E-mail en attente/);
  assert.equal(res.data.emailEnvoye,false);
  const notification=cas.params.find(x=>x.sql.includes('INSERT INTO account_notifications'));
  assert.match(notification.values[3],/blocage de votre compte reste en vigueur/);
  assert.deepEqual(cas.envois,[{id:10,apresCommit:true}]);
});

test('Vérification : un dossier approuvé peut lever son propre blocage antérieur',async()=>{
  const motif='Pièce manquante',date='2026-10-08T12:00:00Z';
  const cas=simulerDecision({compte:{statut_compte:'bloque',verification_statut:'refuse',motif_blocage:motif,date_blocage:date},
    derniereDecision:{nouveau_statut:'refuse',commentaire:motif,created_at:date}});
  const res=await cas.executer({statut:'approuve'});
  assert.equal(res.data.statutCompte,'actif');
  const compte=cas.params.find(x=>x.sql.includes('UPDATE users'));
  assert.deepEqual(Array.from(compte.values),['actif',null,null,42]);
  assert.equal(res.data.emailEnvoye,true);
});

test('Vérification : fenêtre transparente, défilement interne et trois radios de taille normale',()=>{
  assert.match(css,/\.admin-review-backdrop\{[^}]*background:transparent\}/);
  assert.doesNotMatch(css,/backdrop-filter/);
  assert.match(css,/\.admin-review-dialog-content\{overflow:auto;overscroll-behavior:contain/);
  assert.match(css,/input\[type=radio\][^\n]*\n[^}]*width:18px;height:18px/);
  assert.equal((js.match(/type="radio" name="statut"/g)||[]).length,3);
  assert.match(js,/window\.confirm/);
});
