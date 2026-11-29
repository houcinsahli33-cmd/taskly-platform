'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

// Exercise the real button handlers, using a small DOM fixture and an in-memory API.
function fixture(rows) {
  class Element extends EventTarget {
    constructor(tagName) {
      super();
      this.tagName = tagName;
      this.children = [];
      this.className = '';
      this.attributes = {};
      this.dataset = {};
      this.disabled = false;
      this.value = '';
      this.classList = {toggle() {}};
    }
    set textContent(value) { this.text = value; }
    get textContent() { return (this.text || '') + this.children.map(child => child.textContent).join(''); }
    get isConnected() { return this === body || Boolean(this.parent?.isConnected); }
    setAttribute(key, value) { this.attributes[key] = value; }
    append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
    replaceChildren(...nodes) { for (const node of this.children) node.parent = null; this.children = []; this.append(...nodes); }
    remove() { this.parent.children = this.parent.children.filter(node => node !== this); this.parent = null; }
    focus() { document.activeElement = this; }
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatchEvent(new Event('close')); }
    reportValidity() { return true; }
  }

  function find(node, predicate) {
    if (predicate(node)) return node;
    for (const child of node.children) {
      const match = find(child, predicate);
      if (match) return match;
    }
  }

  const body = new Element('body');
  const root = new Element('section'); root.id = 'mail-pilot-content';
  const status = new Element('p'); status.id = 'mail-pilot-status';
  const add = new Element('button'); add.id = 'tmv6-manual-add';
  body.append(root, status, add);
  const document = {body, createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag),
    getElementById: id => find(body, node => node.id === id), addEventListener: (_, fn) => { document.ready = fn; }};
  const window = new EventTarget();
  window.utilisateurCourant = {role:'admin'};
  window.confirm = () => true;
  add.addEventListener('click', () => window.dispatchEvent(new Event('taskly:open-manual-mail')));
  const calls = [];
  const read = file => readFileSync(join(__dirname, '../client/public/js', file), 'utf8');
  const scope = vm.createContext({window, document, attendreSession: async()=>{}, requeteAPI: async (url, options) => {
    if (options?.method === 'POST') { calls.push([url, JSON.parse(options.body)]); return {message:'Opération terminée'}; }
    return {demandes: rows, adminActionsV10: true, manualMailEnabled: true, autoInternal: true};
  }});
  vm.runInContext(read('taskly-admin-mailbox-dialogs.js'), scope);
  vm.runInContext(read('professional-mail-pilot.js'), scope);
  return {add, calls, document, ready: document.ready,
    dialog: () => find(body, node => node.tagName === 'dialog' && node.open),
    action: name => find(root, node => node.attributes['aria-label']?.startsWith(name)),
    find, click: node => { assert.ok(node && !node.disabled); node.dispatchEvent(new Event('click')); }};
}

const active = {user_id: 1, status: 'approved_pending_provider', proposed_address: 'client@example.test',
  mailbox_state: 'active', requested_at: '2026-11-20T00:34:00Z', decided_at: '2026-11-20T00:35:00Z'};
const eligible = {...active, user_id: 2, proposed_address: 'eligible@example.test',
  confirmed_at: '2026-11-20T00:34:30Z', mailbox_state: 'waiting_provider'};
const settle = () => new Promise(resolve => setImmediate(resolve));

test('Add, View, Edit and the red action open their distinct modal and use the existing endpoints', async () => {
  const ui = fixture([active, eligible, {...eligible,user_id:3,confirmed_at:null}]);
  await ui.ready();
  ui.click(ui.add);
  const addDialog = ui.dialog();
  assert.equal(addDialog.id, 'tmv3-create-mail-dialog');
  const addSelect = ui.document.getElementById('tmv3-create-mail-request');
  assert.deepEqual(addSelect.children.map(option => option.value), ['', '2']);
  const addForm = ui.find(addDialog, node => node.tagName === 'form');
  addForm.dispatchEvent(new Event('submit'));
  assert.equal(ui.calls.length, 0);
  addSelect.value = '2'; addSelect.dispatchEvent(new Event('change'));
  addForm.dispatchEvent(new Event('submit'));
  await settle();
  assert.deepEqual(ui.calls.pop(), ['/api/admin/taskly-mail/2/manual-provision', {}]);

  const view = ui.action('Voir');
  ui.click(view);
  assert.match(ui.dialog().textContent, /Détails de la boîte.*Date de demande.*Boîte active/);
  ui.dialog().close();
  assert.equal(ui.document.activeElement, view);

  ui.click(ui.action('Modifier'));
  assert.match(ui.dialog().textContent, /Modifier la boîte de messagerie.*Historique/);
  const access = ui.document.getElementById('tmv3-box-access');
  access.value = 'suspended'; access.dispatchEvent(new Event('change'));
  ui.find(ui.dialog(), node => node.tagName === 'form').dispatchEvent(new Event('submit'));
  await settle();
  assert.deepEqual(ui.calls.pop(), ['/api/admin/taskly-mail/1/access', {action:'suspend'}]);

  ui.click(ui.action('Désactiver'));
  assert.match(ui.dialog().textContent, /Les messages et l’historique sont conservés/);
  ui.click(ui.find(ui.dialog(), node => node.tagName === 'button' && node.textContent === 'Annuler'));
  assert.equal(ui.calls.length, 0);
  ui.click(ui.action('Désactiver'));
  ui.click(ui.find(ui.dialog(), node => node.tagName === 'button' && node.textContent === 'Désactiver la boîte'));
  await settle();
  assert.deepEqual(ui.calls.pop(), ['/api/admin/taskly-mail/1/access', {action:'suspend'}]);
  assert.equal(ui.dialog(), undefined);
});

test('Add opens with a clear empty state when all approved mailboxes already exist', async () => {
  const ui = fixture([active]);
  await ui.ready();
  ui.click(ui.add);
  assert.match(ui.dialog().textContent, /Aucune demande approuvée et confirmée/);
  assert.equal(ui.find(ui.dialog(), node => node.type === 'submit').disabled, true);
});

test('Suspended mailboxes use the reactivation dialog and restore action', async () => {
  const ui = fixture([{...active,mailbox_state:'suspended'}]);
  await ui.ready();
  ui.click(ui.action('Réactiver'));
  assert.match(ui.dialog().textContent, /Réactiver la boîte de messagerie/);
  ui.click(ui.find(ui.dialog(), node => node.tagName === 'button' && node.textContent === 'Réactiver la boîte'));
  await settle();
  assert.deepEqual(ui.calls, [['/api/admin/taskly-mail/1/access', {action:'restore'}]]);
});
