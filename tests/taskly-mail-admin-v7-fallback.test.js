'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('client/private/admin/taskly-mail.html','utf8');
const js=fs.readFileSync('client/public/js/taskly-mail-admin-validated-v6.js','utf8');
test('trois onglets distincts',()=>{for(const id of ['tmv3-tab-support','tmv3-tab-mailboxes','tmv3-tab-admin-mail'])assert.ok(html.includes('id="'+id+'"'));});
test('le troisième panneau contient sa maquette même sans Javascript',()=>{for(const key of ['tm-mail-shell','tm-premium-v2','tm-mail-nav','tm-mail-content','Chargement des dossiers'])assert.ok(html.includes(key),key);});
test('aucun message simulé, scripts conservés et remplacement idempotent',()=>{assert.match(js,/root\.replaceChildren\(kpis,grid,notice\)/);assert.match(html,/taskly-mail-v3-admin-design\.js/);assert.match(html,/professional-mail-pilot\.js/);assert.doesNotMatch(html,/sahli\.hocine@client\.taskly\.dz/);});
