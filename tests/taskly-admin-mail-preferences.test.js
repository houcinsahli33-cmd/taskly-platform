'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const preferences=require('../server/services/professionalMailPreferences');
function fixture(){
 const routes=new Map(),calls=[];
 const router={use(){},get(p,...h){routes.set('GET '+p,h.at(-1));},put(p,...h){routes.set('PUT '+p,h.at(-1));},post(){},delete(){}};
 const db={query:async(sql,args)=>{calls.push([sql,args]);return sql.startsWith('SELECT')?[[{...preferences.defaults,signature:'Admin',signature_enabled:1}]]:[{affectedRows:1}];}};
 const mocks={express:{Router:()=>router},'../middleware/authMiddleware':{},'../middleware/securityMiddleware':{limiter:()=>()=>{}},'../config/db':{promise:()=>db},'../services/professionalMailPreferences':preferences};
 vm.runInNewContext(fs.readFileSync('server/routes/tasklyAdminMailboxV10Routes.js','utf8'),{require:name=>mocks[name]||require(name),module:{exports:{}},process:{env:{}},console});
 const res={statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}};
 return {routes,calls,res};
}
test('Admin preferences read and save only the current admin settings, with shared validation',async()=>{
 const f=fixture();await f.routes.get('GET /preferences')({session:{utilisateur:{id:17}}},f.res);
 assert.equal(f.res.data.preferences.signature,'Admin');assert.equal(f.res.data.preferences.signature_enabled,true);
 const body={...preferences.defaults,signature:'My admin signature'};
 await f.routes.get('PUT /preferences')({session:{utilisateur:{id:17}},body},f.res);
 assert.equal(f.res.data.preferences.signature,body.signature);
 assert.ok(f.calls.every(([sql])=>sql.includes('taskly_admin_mail_preferences')));
 assert.equal(f.calls[1][1][0],17);
 const before=f.calls.length;await f.routes.get('PUT /preferences')({session:{utilisateur:{id:17}},body:{signature:123}},f.res);
 assert.equal(f.res.statusCode,400);assert.equal(f.calls.length,before);
});
