'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// Small DOM fixture for the actual shared renderer, not a duplicate renderer.
class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; this.style = {}; this.attributes = {}; this.listeners = {}; this.isConnected = true; this.textContent = ''; }
  append(...nodes) { for (const node of nodes) { if (node && typeof node === 'object') node.parentElement = this; this.children.push(node); } }
  prepend(...nodes) { this.children.unshift(...nodes); }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  setAttribute(key, value) { this.attributes[key] = value; }
  removeAttribute(key) { delete this.attributes[key]; }
  addEventListener(key, fn) { this.listeners[key] = fn; }
  get classList() { return {add: (...names) => {this.className = [this.className || '', ...names].join(' ');}, remove() {}, toggle() {}}; }
  querySelectorAll(selector) { const result = []; const walk = node => {for (const child of node.children || []) {if (typeof child !== 'object') continue; if (selector.startsWith('.') && (child.className || '').split(' ').includes(selector.slice(1))) result.push(child); walk(child);}}; walk(this); return result; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  focus() {}
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(x => x !== this); }
}

test('Admin renders the actual client mailbox and maps its requests to the verified admin API', async () => {
  const host = new Element('section'), events = {}, calls = [];
  const document = {readyState: 'complete', createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag), getElementById: id => id === 'tmv6-admin-mail' ? host : null};
  const window = {utilisateurCourant: {prenom: 'Admin', role: 'admin'}, attendreSession: async () => {}, addEventListener: (name, fn) => {events[name] = fn;}};
  const api = async (url, options) => {calls.push([url, options]); if (url.includes('/messages?')) return {messages: []}; if (url.endsWith('/counts')) return {unread: 0}; if(url.endsWith('/preferences'))return {preferences:{}}; if(url.endsWith('/mailbox'))return {state:'active',address:'administration@taskly.dz',foldersEnabled:true,attachmentsEnabled:false}; throw Error('Unexpected API ' + url);};
  window.requeteAPI = api;
  const context = vm.createContext({window, document, requeteAPI: api, URLSearchParams, console, crypto: require('node:crypto').webcrypto});
  vm.runInContext(read('client/public/js/professional-mail-folders.js'), context);
  vm.runInContext(read('client/public/js/taskly-admin-mail-shared.js'), context);
  // Await the real async bootstrap and its read-only API calls.
  await new Promise(setImmediate);
  assert.equal(host.querySelectorAll('.tm-premium-v2').length, 1);
  assert.equal(host.querySelectorAll('.tm-list-panel').length, 1);
  assert.equal(host.querySelectorAll('.tm-reader-panel').length, 1);
  assert.ok(calls.some(([url]) => url === '/api/admin/taskly-mail-v10/messages?folder=inbox&q='));
  assert.ok(calls.every(([url]) => url.startsWith('/api/admin/taskly-mail-v10/')));
  events['taskly:admin-mail-visible']();
  assert.equal(host.querySelectorAll('.tm-premium-v2').length, 1);
});

test('Private conversation is restored; Support conversations are retired from the mail tabs', () => {
  const html = read('client/private/admin/taskly-mail.html');
  assert.match(html, /id="tmv3-tab-support" hidden disabled/);
  assert.match(html, /id="tmv3-tab-private-v17"/);
  assert.match(html, /id="apv17"/);
  assert.match(html, /taskly-admin-private-workspace-v17/);
  for (const part of ['tmv3-tab-support', 'tmv3-tab-mailboxes', 'tmv3-tab-admin-mail', 'professional-mail-folders.js', 'taskly-mail-compact-v32.css', 'taskly-mail-compose-v33.css', 'taskly-admin-mail-shared.js']) assert.ok(html.includes(part), part);
  assert.ok(read('client/private/client/messagerie.html').length > 0);
  assert.ok(read('client/private/artisan/messagerie.html').length > 0);
});

test('Admin private chat reuses artisan visual rules and preserves every controller element exactly once', () => {
  const html = read('client/private/admin/taskly-mail.html');
  const script = read('client/public/js/taskly-admin-private-workspace-v17.js');
  const required = new Set([...script.matchAll(/\$\("([^"]+)"\)/g)].map(match => 'apv17-' + match[1]));
  for (const id of required) assert.equal(html.split('id="' + id + '"').length - 1, 1, id);
  const original = read('client/public/css/taskly-pro-design-v2.css');
  const adapted = read('client/public/css/taskly-admin-private-reference.css');
  let expected = original.replaceAll('body[data-workspace-page="messagerie"] #chat-workspace', '#tmv3-view-private-v17 #apv17');
  for(const [from,to] of Object.entries({'cw-call-audio':'apv17-call-audio','cw-call-video':'apv17-call-video','cw-status':'apv17-status','cw-input':'apv17-message'})) expected=expected.replaceAll('#'+from,'#'+to);
  assert.ok(adapted.replace(/\r\n/g,'\n').endsWith(expected.replace(/\r\n/g,'\n')));
  for (const cls of ['cw-search', 'cw-filters', 'cw-thread-header', 'cw-input-wrap', 'cw-emoji-picker', 'cw-profile-row']) assert.ok(html.includes(cls), cls);
  assert.match(html, /<details class="apv17-security">/);
  assert.doesNotMatch(html, /<h2>Conversations<\/h2>/);
});

test('All administrative mail panels remain inside the actual content column, not under the sidebar', () => {
  const html=read('client/private/admin/taskly-mail.html'),stack=[],seen=new Set();
  const voidTags=new Set(['input','img','br','hr','meta','link','area','base','col','embed','param','source','track','wbr']);
  for(const match of html.matchAll(/<(\/?)([a-z][\w-]*)\b([^>]*)>/gi)){
    const [,closing,rawTag,attributes]=match,tag=rawTag.toLowerCase();
    if(closing){const index=stack.map(node=>node.tag).lastIndexOf(tag);if(index>=0)stack.length=index;continue;}
    const id=attributes.match(/\bid="([^"]+)"/)?.[1];
    if(['tmv3-view-admin-mail','tmv3-view-mailboxes','tmv3-view-private-v17','tmv6-admin-mail'].includes(id)){
      assert.ok(stack.some(node=>/\bclass="[^"]*\badmin-content\b/.test(node.attributes)),id+' must be in admin-content');seen.add(id);
    }
    if(!voidTags.has(tag)&&!attributes.trimEnd().endsWith('/'))stack.push({tag,attributes});
  }
  assert.equal(seen.size,4);
});

test('Client/artisan renderer retains the original endpoints and preferences without admin options', async () => {
  const section = new Element('section'), status = new Element('p'), calls = [];
  const api = async url => {calls.push(url); if (url.endsWith('/preferences')) return {preferences: {}}; if (url.includes('/copies?')) return {messages: []}; return {unread: 0};};
  const window = {utilisateurCourant: {prenom: 'Client'}};
  const document = {createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag)};
  const context = vm.createContext({window, document, requeteAPI: api, URLSearchParams, console, crypto: require('node:crypto').webcrypto});
  vm.runInContext(read('client/public/js/professional-mail-folders.js'), context);
  await window.afficherTasklyMailFolders(section, status, {address: 'client@client.taskly.dz'});
  assert.ok(calls.includes('/api/taskly-mail/mailbox/preferences'));
  assert.ok(calls.every(url => url.startsWith('/api/taskly-mail/mailbox/')));
  assert.equal(section.querySelectorAll('.tm-folder').length, 7);
  assert.equal(section.querySelectorAll('.tm-reader-panel').length, 1);
});

test('Admin adapter translates message IDs, read, actions, drafts and send without using client API', async () => {
  const host = new Element('section'), calls = [];
  let options;
  const window = {utilisateurCourant: {role: 'admin'}, attendreSession: async () => {}, addEventListener() {}, afficherTasklyMailFolders: async (_, __, ___, config) => {options = config;}, requeteAPI: async (url, config) => {
    calls.push([url, config]);
    if(url.endsWith('/mailbox'))return {state:'active',address:'administration@taskly.dz'};
    if (url.includes('/messages?')) return {messages: [{id: '42', isRead: 0, starred: 1}]};
    if (url.endsWith('/read')) return {message: {id: '42', trashed: 1}};
    return {ok: true};
  }};
  vm.runInNewContext(read('client/public/js/taskly-admin-mail-shared.js'), {window, document: {readyState: 'complete', getElementById: () => host, createElement: tag => new Element(tag)}});
  await new Promise(setImmediate);
  const list = await options.request('/copies?folder=inbox&q=hello');
  assert.equal(list.messages[0].copyId, '42'); assert.equal(list.messages[0].isRead, false); assert.equal(list.messages[0].starred, true);
  assert.equal((await options.request('/copies/42/read', 'POST', {})).message.trashed, true);
  await options.request('/copies/42/action', 'POST', {action: 'restore'});
  await options.request('/draft', 'PUT', {body: 'draft'});
  await options.request('/send', 'POST', {body: 'message'});
  assert.ok(calls.some(([url]) => url === '/api/admin/taskly-mail-v10/messages/42/action'));
  assert.ok(calls.some(([url, config]) => url.endsWith('/draft') && config.method === 'PUT'));
  assert.ok(calls.every(([url]) => url.startsWith('/api/admin/taskly-mail-v10/')));
});


test('Admin bootstrap waits for the session when deferred scripts run', async () => {
  const host = new Element('section'), events = {}, domEvents = {}, calls = [];
  const document = {readyState:'interactive', createElement:tag=>new Element(tag),
    getElementById:id=>id==='tmv6-admin-mail'?host:null,
    addEventListener:(name,fn)=>{domEvents[name]=fn;}};
  const window = {utilisateurCourant:null, tasklyAuthReady:null,
    attendreSession:()=>window.tasklyAuthReady || Promise.resolve(null),
    addEventListener:(name,fn)=>{events[name]=fn;},
    afficherTasklyMailFolders:async()=>{},
    requeteAPI:async url=>{calls.push(url);return {state:'active',address:'administration@taskly.dz'};}};
  vm.runInContext(read('client/public/js/taskly-admin-mail-shared.js'), vm.createContext({window,document,console}));
  events['taskly:admin-mail-visible']();
  assert.equal(host.children.length,0);
  assert.equal(calls.length,0);
  window.tasklyAuthReady=Promise.resolve().then(()=>{window.utilisateurCourant={role:'admin'};});
  await domEvents.DOMContentLoaded();
  assert.deepEqual(calls,['/api/admin/taskly-mail-v10/mailbox']);
  events['taskly:admin-mail-visible']();
  assert.equal(calls.length,1);
});
