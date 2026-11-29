const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),express=require('express');
function load(file,mocks){const module={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{module,exports:module.exports,require:n=>n in mocks?mocks[n]:require(n),Buffer,Date,console,process});return module.exports;}
async function call(router,url,body,method='PUT',session={utilisateur:{id:99}}){const app=express();app.use(express.json());app.use((req,res,next)=>{req.session=session;next();});app.use(router);const response=await require('./helpers/request')(app,url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:response.status,data:await response.json()};}
for(const scenario of [{name:'activation avec e-mail en panne',statut:'approuve',docs:[{type_document:'certificat'}],sent:false,code:200},{name:'blocage avec motif',statut:'refuse',commentaire:'Certificat non conforme',docs:[],sent:true,code:200},{name:'activation sans pièce refusée',statut:'approuve',docs:[],sent:false,code:400},{name:'blocage sans motif refusé',statut:'refuse',docs:[],sent:false,code:400}])test(scenario.name,async()=>{
 const calls=[],conn={beginTransaction:async()=>calls.push(['begin']),commit:async()=>calls.push(['commit']),rollback:async()=>calls.push(['rollback']),release(){},query:async(sql,args)=>{calls.push([sql,args]);if(sql.includes('FOR UPDATE'))return [[{id:4,user_id:42,email:'test@example.com',prenom:'Test',verification_statut:'en_attente'}]];if(sql.includes('DISTINCT'))return [scenario.docs];return [{affectedRows:1,insertId:10}];}};
 const db={getConnection:async()=>conn};
 const router=load('server/routes/adminVerificationRoutes.js',{'../config/db':{promise:()=>db},'../middleware/authMiddleware':{verifierConnexion:(req,res,next)=>next(),verifierAdmin:(req,res,next)=>next()},'../middleware/documentUpload':{dossier:'.'},'../services/accountNotifications':{envoyer:async()=>{calls.push(['email']);return scenario.sent;}},'../middleware/securityMiddleware':{limiter:()=>((req,res,next)=>next())}});
 const rep=await call(router,'/artisans/4/decision',{statut:scenario.statut,commentaire:scenario.commentaire});assert.equal(rep.status,scenario.code);
 if(scenario.code===200){const userUpdate=calls.find(([s])=>s.startsWith('UPDATE users'));assert.equal(userUpdate[1][0],scenario.statut==='refuse'?'bloque':'actif');assert.ok(calls.some(([s])=>s.includes('account_notifications')));assert.ok(calls.findIndex(([s])=>s==='commit')<calls.findIndex(([s])=>s==='email'));assert.equal(rep.data.emailEnvoye,scenario.sent);}
 else assert.equal(calls.some(([s])=>s.startsWith('UPDATE users')),false);
});
test('notification déjà envoyée : aucun second envoi SMTP',async()=>{let sent=0;const service=load('server/services/accountNotifications.js',{'../config/db':{promise:()=>({query:async()=>[{affectedRows:0}]})},'./adminMailService':{envoyerCourrielAdmin:async()=>sent++}});assert.equal(await service.envoyer(1),false);assert.equal(sent,0);});
test('notification : échec SMTP enregistré pour nouvelle tentative',async()=>{const calls=[];const service=load('server/services/accountNotifications.js',{'../config/db':{promise:()=>({query:async(sql)=>{calls.push(sql);if(sql.startsWith('SELECT'))return [[{destinataire:'test@example.com',sujet:'Test',corps:'Test'}]];return [{affectedRows:1}];}})},'./adminMailService':{envoyerCourrielAdmin:async()=>{throw Error('Test SMTP indisponible');}}});assert.equal(await service.envoyer(1),false);assert.ok(calls.some(s=>s.includes("statut='failed'")));});

test('notification : une panne SQL après la décision ne transforme pas la décision en échec',async()=>{
 const service=load('server/services/accountNotifications.js',{'../config/db':{promise:()=>({query:async()=>{throw Object.assign(Error('Test database unavailable'),{code:'ECONNRESET'});}})},'./adminMailService':{envoyerCourrielAdmin:async()=>{throw Error('ne doit pas envoyer');}}});
 assert.equal(await service.envoyer(1),false);
});

test('vérification : une décision est interdite sans session administrateur vérifiée',async()=>{
  const auth=load('server/middleware/authMiddleware.js',{
    '../models/userModel':{trouverUtilisateurParId:async id=>({id,role:id===22?'client':'admin',statut_compte:'actif',email_verified:1,admin_session_version:0})}
  });
  let transactions=0;
  const router=load('server/routes/adminVerificationRoutes.js',{
    '../config/db':{promise:()=>({getConnection:async()=>{transactions++;throw Error('Transaction non autorisée');}})},
    '../middleware/authMiddleware':auth,
    '../middleware/documentUpload':{dossier:'.'},
    '../middleware/securityMiddleware':{limiter:()=>((req,res,next)=>next())}
  });
  const body={statut:'refuse',commentaire:'Certificat non conforme'};
  for(const [session,statut] of [[{},401],[{utilisateur:{id:22,role:'client'}},403],
    [{utilisateur:{id:99,role:'admin'},adminSessionVersion:0,adminVerified:false},403]]){
    const res=await call(router,'/artisans/4/decision',body,'PUT',session);
    assert.equal(res.status,statut);
  }
  assert.equal(transactions,0);
});
