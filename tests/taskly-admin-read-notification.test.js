'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createInternalGateway}=require('../server/services/professionalMailInternal');
const env={TASKLY_MAIL_PILOT_ENABLED:'true',TASKLY_MAIL_INTERNAL_ENABLED:'true',TASKLY_MAIL_READ_LINK_ENABLED:'true',PUBLIC_SITE_URL:'https://taskly.example.test'};
function fixture({role='artisan',enabled=true,optOut=false,deny=false,failQueue=false,failSMTP=false,failCommit=false}={}){
 const events=[],routes=new Map(),sent=[],address='person@'+role+'.taskly.dz';let notification,copy,commits=0,deliveries=0;
 const conn={beginTransaction:async()=>events.push('begin'),commit:async()=>{if(failCommit)throw Error('commit');commits++;events.push('commit');},rollback:async()=>events.push('rollback'),release(){},query:async(sql,p)=>{
  if(sql.startsWith('SELECT m.user_id,m.address'))return [deny?[]:[{user_id:7,address}]];
  if(sql.startsWith('INSERT INTO taskly_admin_mail_messages')){events.push('sent-copy');return [{}];}
  if(sql.startsWith('INSERT INTO taskly_professional_mail_messages')){events.push('inbox-copy');copy={message_id:p[1],to_address:p[2],from_address:'administration@taskly.dz',subject:p[3],body:p[4]};return [{}];}
  if(sql.startsWith('INSERT INTO taskly_mail_read_notifications')){assert.deepEqual(Array.from(p),[7,copy.message_id]);events.push('enqueue');if(failQueue)throw Error('queue');notification={status:'pending',attempts:0};return [{}];}
  if(sql.includes('SELECT m.*'))return [[{user_id:7,address,proposed_address:address,provider_id:'internal:'+'a'.repeat(64)}]];
  if(sql.startsWith('SELECT status,attempts'))return [[notification]];
  if(sql.startsWith('SELECT notify_email'))return [[{notify_email:optOut?0:1}]];
  if(sql.startsWith('SELECT * FROM taskly_professional_mail_messages'))return [[copy]];
  if(sql.includes("SET status='sending'")){notification.status='sending';return [{}];}
  if(sql.includes("SET status='sent'")){notification.status='sent';return [{}];}
  if(sql.includes("SET status='failed'")){notification.status='failed';return [{}];}
  if(sql.includes("SET status='cancelled'")){notification.status='cancelled';return [{}];}
  throw Error('Unexpected SQL '+sql);
 }};
 const g=createInternalGateway({transaction:async fn=>{const result=await fn(conn);return result;},profil:async(c,i)=>({id:i,email:'verified@example.test'}),correspond:()=>true,env,clientEnabled:true,enableNotifications:enabled,sendNotification:async(to,mail)=>{assert.equal(commits,1);events.push('smtp');deliveries++;sent.push({to,...mail});if(failSMTP)throw Error('smtp');}});
 const router={use(){},get(){},put(){},delete(){},post(p,...h){routes.set(p,h.at(-1));}};
 const db={getConnection:async()=>conn};
 const mocks={express:{Router:()=>router},'../middleware/authMiddleware':{},'../middleware/securityMiddleware':{limiter:()=>()=>{}},'../config/db':{promise:()=>db},'../services/professionalMailPreferences':{},'./professionalMailRoutes':g};
 vm.runInNewContext(fs.readFileSync('server/routes/tasklyAdminMailboxV10Routes.js','utf8'),{require:n=>mocks[n]||require(n),module:{exports:{}},process:{env},console:{error(){}}});
 const res={statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}};
 return {events,sent,res,get notification(){return notification;},get deliveries(){return deliveries;},run:()=>routes.get('/send')({body:{to:address,subject:'Sujet confidentiel',body:'Corps confidentiel'}},res)};
}
for(const role of ['client','artisan'])test('Admin secure link: '+role+' copy and queue committed before SMTP',async()=>{const f=fixture({role});await f.run();assert.equal(f.res.statusCode,201);assert.deepEqual(f.events,['begin','sent-copy','inbox-copy','enqueue','commit','smtp']);assert.equal(f.notification.status,'sent');assert.equal(f.sent[0].to,'verified@example.test');assert.match(f.sent[0].text,/consulter#[a-f0-9]{64}/);assert.doesNotMatch(f.sent[0].text,/Sujet confidentiel|Corps confidentiel/);assert.doesNotMatch(JSON.stringify(f.res.data),/verified@example/);});
test('Admin secure link: disabled notifications preserve internal send',async()=>{const f=fixture({enabled:false});await f.run();assert.equal(f.res.statusCode,201);assert.equal(f.notification,undefined);assert.equal(f.deliveries,0);});
test('Admin secure link: recipient opt-out respected',async()=>{const f=fixture({optOut:true});await f.run();assert.equal(f.res.statusCode,201);assert.equal(f.notification.status,'cancelled');assert.equal(f.deliveries,0);});
test('Admin secure link: SMTP failure does not undo committed mail',async()=>{const f=fixture({failSMTP:true});await f.run();assert.equal(f.res.statusCode,201);assert.equal(f.notification.status,'failed');assert.equal(f.deliveries,1);});
for(const opts of [{deny:true},{failQueue:true},{failCommit:true}])test('Admin secure link: no SMTP after '+Object.keys(opts)[0],async()=>{const f=fixture(opts);await f.run();assert.notEqual(f.res.statusCode,201);assert.equal(f.deliveries,0);assert.ok(f.events.includes('rollback'));});
