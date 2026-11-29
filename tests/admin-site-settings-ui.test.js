'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const read = file => readFileSync(join(__dirname, '../client/public/js', file), 'utf8');

function element() {
  return {
    children: [], attributes: {}, textContent: '', listeners: {},
    classList: {add() {}, remove() {}},
    addEventListener(type, listener) { this.listeners[type] = listener; },
    setAttribute(name, value) { this.attributes[name] = value; },
    removeAttribute(name) { delete this[name]; },
    append(child) { this.children.push(child); },
    replaceChildren() { this.children = []; }
  };
}

test('Le formulaire affiche, valide et recharge les paramètres enregistrés', async () => {
  const saved = { email:'support@example.test', facebook:'https://www.facebook.com/taskly',
    instagram:'', twitter:'', linkedin:'' };
  const fields = Object.fromEntries(Object.keys(saved).map(key => [key, {
    value: '', message: '', setCustomValidity(value) { this.message=value; }
  }]));
  const form = element();
  const fieldset = {disabled:true};
  form.elements = {namedItem: key=>fields[key]};
  form.querySelector = () => fieldset;
  form.reportValidity = () => Boolean(fields.email.value) && Object.values(fields).every(f=>!f.message);
  const status = element(), contact = element(), social = element(), reload = element();
  const elements = {'site-settings-form':form,'site-settings-status':status,'t-preview-email':contact,
    't-preview-social':social,'site-settings-reload':reload,'t-admin-year':element()};
  const startup = [], calls = [];
  let surveiller;
  const context = {
    URL, window:{utilisateurCourant:{role:'admin'}}, attendreSession: async()=>{},
    MutationObserver: class { constructor(callback) { surveiller=callback; } observe() {} },
    document:{
      body:{dataset:{workspacePage:'site'}}, getElementById:id=>elements[id]||null,
      createElement:element, addEventListener:(_,callback)=>startup.push(callback)
    },
    async requeteAPI(url, options) {
      calls.push([url,options?.method]);
      if(url.endsWith('/me')) return {compte:{niveau:'principal'}};
      if(options?.method==='PUT') Object.assign(saved,JSON.parse(options.body));
      return {parametres:{...saved},message:'Coordonnées enregistrées.'};
    }
  };
  for(const file of ['site-settings.js','admin-three-pages.js'])runInNewContext(read(file),context);
  await Promise.all(startup.map(fn=>fn()));
  surveiller();
  assert.equal(contact.textContent,'support@example.test');
  assert.equal(contact.href,'mailto:support@example.test');
  assert.equal(social.children.length,1);
  assert.equal(social.children[0].children[0].src,'/images/icons/facebook.png');
  fields.facebook.value='';
  fields.instagram.value='http://instagram.com/taskly';
  fields.twitter.value='https://identifiants@x.com/taskly';
  form.listeners.input();
  assert.equal(social.children[0].textContent,'Liens à renseigner');
  assert.ok(fields.instagram.message && fields.twitter.message);
  await form.listeners.submit({preventDefault(){}});
  assert.equal(calls.filter(([,method])=>method==='PUT').length,0);
  fields.instagram.value='https://www.instagram.com/taskly';
  fields.twitter.value='';
  fields.email.value='adresse-invalide';
  form.listeners.input();
  assert.ok(fields.email.message);
  assert.equal(contact.href,undefined);
  fields.email.value='nouveau@example.test';
  form.listeners.input();
  assert.equal(contact.textContent,'nouveau@example.test');
  assert.equal(saved.email,'support@example.test');
  await form.listeners.submit({preventDefault(){}});
  surveiller();
  assert.equal(saved.email,'nouveau@example.test');
  assert.equal(status.textContent,'Coordonnées enregistrées.');
  fields.email.value='brouillon@example.test';
  form.listeners.input();
  await reload.listeners.click();
  assert.equal(contact.textContent,'nouveau@example.test');
  assert.equal(calls.at(-1)[0],'/api/admin-settings/site');
  assert.equal(social.children[0].children[0].src,'/images/icons/instagram.png');
  assert.equal(calls.filter(([,method])=>method==='PUT').length,1);
});
