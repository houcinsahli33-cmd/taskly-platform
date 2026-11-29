'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {localAdminReview:allowed}=require('../server/helpers/localAdminReview');
test('Local password-only review is opt-in, loopback-only, forbidden in production and Vercel',()=>{
 const old={NODE_ENV:process.env.NODE_ENV,VERCEL:process.env.VERCEL};
 const req={app:{locals:{localAdminPasswordOnly:true}},socket:{localAddress:'127.0.0.1',remoteAddress:'127.0.0.1'}};
 try{
  process.env.NODE_ENV='development';delete process.env.VERCEL;
  assert.equal(allowed(req),true);
  req.app.locals.localAdminPasswordOnly=false;assert.equal(allowed(req),false);
  req.app.locals.localAdminPasswordOnly=true;req.socket.remoteAddress='192.168.1.1';assert.equal(allowed(req),false);
  req.socket.remoteAddress='127.0.0.1';process.env.NODE_ENV='production';assert.equal(allowed(req),false);
  process.env.NODE_ENV='development';process.env.VERCEL='1';assert.equal(allowed(req),false);
 }finally{for(const [k,v]of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
