'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {manquants,verifier,attendus,statuts}=require('../scripts/check-support-schema');
const {optionsSMTP,verifierSMTP}=require('../scripts/check-smtp');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const fullSchema=()=>Object.entries(attendus).flatMap(([TABLE_NAME,cols])=>cols.map(COLUMN_NAME=>({TABLE_NAME,COLUMN_NAME,COLUMN_TYPE:COLUMN_NAME==='statut'&&statuts[TABLE_NAME]?`enum(${statuts[TABLE_NAME].map(x=>`'${x}'`).join(',')})`:'varchar(255)'})));
const env={SMTP_HOST:'smtp.example.test',SMTP_PORT:'587',SMTP_SECURE:'false',SMTP_USER:'test',SMTP_PASS:'fake',MAIL_FROM:'test@example.test'};
const key='176760e2-052f-44b2-9fb6-8854b25e4dc5';
function controller(model,send){const module={exports:{}};vm.runInNewContext(read('server/controllers/adminSupportController.js'),{module,require:n=>({'../models/adminSupportModel':model,'../services/adminMailService':{envoyerCourrielAdmin:send}})[n],console:{error(){}},process:{env:{MAIL_FROM:'support@example.test'}}});return module.exports;}
function response(){return {code:200,body:null,status(n){this.code=n;return this;},json(x){this.body=x;return this;}};}
function req(email=false){return {params:{id:'4',reponseId:'10'},body:{sujet:'Reponse',corps:'Bonjour',cle:key,email},session:{utilisateur:{id:1}}};}
test('Prépublication : migrations support V3 enregistrées, dans l’ordre, jamais au démarrage',()=>{
 const scripts=JSON.parse(read('package.json')).scripts;
 assert.match(scripts['db:migrate:support-v3'],/migrate-support-admin\.js && node scripts\/migrate\.js migration_support_administration_v3\.sql && node scripts\/migrate\.js migration_taskly_public_support_codes_v3\.sql && node scripts\/check-support-schema\.js/);
 const migration=read('scripts/migrate.js');
 for(const name of ['migration_support_administration_v3.sql','migration_taskly_public_support_codes_v3.sql']){assert.ok(migration.includes(`'${name}'`));assert.ok(fs.existsSync(path.join(root,'database',name)));}
 assert.ok(migration.indexOf('Migration inconnue.')<migration.indexOf('getConnection()'));
 assert.doesNotMatch(scripts.start,/migrate/);assert.doesNotMatch(scripts.local,/migrate/);assert.doesNotMatch(read('index.js'),/migrate/);
});
test('Prépublication : diagnostic du schéma complet et détection des colonnes/statuts manquants, lecture seule',async()=>{
 assert.deepEqual(manquants(fullSchema()),[]);
 const rows=fullSchema().filter(r=>r.TABLE_NAME!=='support_public_follow_codes'&&!(r.TABLE_NAME==='contacts_support'&&r.COLUMN_NAME==='public_email_verified_at'));
 rows.find(r=>r.TABLE_NAME==='support_reponses'&&r.COLUMN_NAME==='statut').COLUMN_TYPE="enum('sending','sent','failed')";
 const errors=await verifier({query:async sql=>{assert.match(sql,/^SELECT .*information_schema\.COLUMNS/);return [rows];}});
 assert.ok(errors.includes('support_public_follow_codes.code_hash'));
 assert.ok(errors.includes('contacts_support.public_email_verified_at'));
 assert.ok(errors.includes('support_reponses.statut : unknown'));
});
test('Prépublication : SMTP vérifié sous TLS, sans envoi ni secret affiché',async()=>{
 let verified=0,closed=0;const nm={createTransport:o=>{assert.equal(o.requireTLS,true);assert.equal(o.secure,false);return {verify:async()=>{verified++;},close:()=>{closed++;},sendMail:()=>{throw Error('Envoi interdit');}};}};
 await verifierSMTP(env,nm);assert.equal(verified,1);assert.equal(closed,1);
 const secure=optionsSMTP({...env,SMTP_PORT:'465',SMTP_SECURE:'true'});assert.equal(secure.secure,true);assert.equal(secure.requireTLS,false);
 assert.throws(()=>optionsSMTP({...env,SMTP_PASS:''}),{code:'CONFIG_SMTP_PASS'});
 assert.throws(()=>optionsSMTP({...env,SMTP_PORT:'465'}),{code:'CONFIG_SMTP_TLS'});
});
test('Prépublication : échec authentification SMTP remonte et ferme le transport',async()=>{
 let closed=false;
 await assert.rejects(verifierSMTP(env,{createTransport:()=>({verify:async()=>{throw Object.assign(new Error('auth'),{code:'EAUTH'});},close:()=>{closed=true;}})}),{code:'EAUTH'});assert.equal(closed,true);
});
test('Support V3 : réponse publique anonyme enregistrée une seule fois sans SMTP',async()=>{
 let n=0;const model={idValide:Number,enregistrerReponse:async x=>{assert.equal(x.email,false);return {id:10,nouvelle:++n===1,statut:'not_required',public_visible:1};}};
 const c=controller(model,async()=>{assert.fail('SMTP non demandé');});
 let r=response();await c.repondreInterne(req(),r);assert.equal(r.code,201);assert.equal(r.body.suiviPublic,true);assert.equal(r.body.email,'not_required');
 r=response();await c.repondreInterne(req(),r);assert.equal(r.code,200);assert.equal(r.body.id,10);
});
for(const [name,error,expected] of [['succès',null,'sent'],['refus authentification',{code:'EAUTH'},'failed'],['coupure ambiguë',{code:'ETIMEDOUT'},'unknown']])test(`Support V3 : réponse conservée et état SMTP ${name}, aucun doublon`,async()=>{
 let sends=0,attempts=0,stored=0;let status='pending';
 const model={idValide:Number,enregistrerReponse:async()=>({id:10,nouvelle:++stored===1,statut:status,public_visible:1}),reserverTentative:async()=>{attempts++;return {reponse:{destination:'verified@example.test',sujet:'Reponse',corps:'Bonjour'},tentativeId:5};},terminerTentative:async(t,id,s)=>{assert.equal(t,5);assert.equal(id,10);status=s;}};
 const c=controller(model,async(to,sujet,corps)=>{sends++;assert.equal(to,'verified@example.test');assert.equal(corps,'Bonjour');if(error)throw error;});
 let r=response();await c.repondreInterne(req(true),r);assert.equal(r.code,201);assert.equal(r.body.email,expected);assert.equal(r.body.suiviPublic,true);
 r=response();await c.repondreInterne(req(true),r);assert.equal(r.code,200);assert.equal(r.body.email,expected);assert.equal(sends,1);assert.equal(attempts,1);
});
test('Support : ancien envoi refuse explicitement une adresse de compte non vérifiée',async()=>{
 const c=controller({idValide:Number,detail:async()=>({message:{compte_id:2,compte_role:'client',compte_email:'test@example.test',compte_email_verifie:0}}),preparerReponse:async()=>assert.fail('Réservation interdite')},async()=>assert.fail('SMTP interdit'));
 const r=response();await c.repondre(req(),r);assert.equal(r.code,403);
});
test('Prépublication : le lanceur exécute les deux migrations SQL sur une connexion, sans modifier les données de test',async()=>{
 for(const file of ['migration_support_administration_v3.sql','migration_taskly_public_support_codes_v3.sql']){
  const queries=[];let released=false,ended=false;const state={argv:['node','migrate.js',file],exitCode:0};
  const pool={promise:()=>({getConnection:async()=>({query:async sql=>{queries.push(sql);return [[]];},release:()=>{released=true;}}),end:async()=>{ended=true;}})};
  await vm.runInNewContext(read('scripts/migrate.js'),{require:n=>({'dotenv':{config(){}},'path':path,'fs':fs,'../server/config/db':pool})[n],__dirname:path.join(root,'scripts'),process:state,console:{log(){},error(){assert.fail('Migration refusée');}}});
  const expected=read('database/'+file).replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
  assert.deepEqual(queries,expected);assert.equal(released,true);assert.equal(ended,true);assert.equal(state.exitCode,0);
 }
});
