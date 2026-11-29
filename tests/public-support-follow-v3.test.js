'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');

function load(file, mocks, globals = {}) {
  const module = { exports: {} };
  runInNewContext(read(file), { module, require: name => mocks[name] || require(name), ...globals }, { filename: file });
  return module.exports;
}

function testService() {
  const rows = new Map();
  let now = 100000;
  let smtpError;
  const mails = [];
  const lectures = [];
  const transaction = {
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
    async query(sql, params) {
      if (sql.startsWith('INSERT')) {
        if (!rows.has(params[0])) rows.set(params[0], { issuedAt: 0 });
        return [{}];
      }
      if (sql.includes('SET code_hash=?')) {
        assert.match(sql, /DATE_ADD\(NOW\(\), INTERVAL 3 MINUTE\)/);
        const row = rows.get(params[1]);
        const eligible = row && now - row.issuedAt >= params[2];
        if (eligible) Object.assign(row, { code_hash: params[0], issuedAt: now, attempts: 0, used: false });
        return [{ affectedRows: eligible ? 1 : 0 }];
      }
      const row = rows.get(params[0]);
      if (sql.includes('SET attempts=attempts+1')) {
        const eligible = row && !row.used && row.attempts < params[1] && now - row.issuedAt < 180;
        if (eligible) row.attempts++;
        return [{ affectedRows: eligible ? 1 : 0 }];
      }
      if (sql.includes('SELECT code_hash')) return [[row]];
      if (sql.includes('SET used_at')) { row.used = true; return [{ affectedRows: 1 }]; }
      throw Error('Unexpected SQL');
    }
  };
  const service = load('server/services/supportPublicFollow.js', {
    '../config/db': { promise: () => ({ getConnection: async () => transaction }) },
    '../models/contactModel': { lireSuiviPublic: async (conn, id, email) => {
      assert.equal(conn, transaction);
      assert.ok([...rows.values()].some(row => row.used));
      lectures.push({ id, email });
      return id === 42 ? { contact: { id } } : null;
    } },
    './emailService': { estConfigure: () => true, envoyerCode: async (...args) => {
      if (smtpError) throw smtpError;
      mails.push(args);
    } }
  }, { Buffer, process: { env: { SESSION_SECRET: 'secret-de-test-simulation-locale-32' } } });
  return { service, mails, lectures, avance: secondes => { now += secondes; }, panne: () => { smtpError = new Error('SMTP'); } };
}

const dossier = { contactId: '42', email: 'apercu@example.test' };

test('Le code ne déclenche aucune recherche du dossier avant vérification et résiste à la réutilisation', async () => {
  const { service, mails, lectures } = testService();
  await service.demanderCode({ ...dossier, email: ' APERCU@example.test ' });
  await service.demanderCode({ ...dossier, contactId: '98' });
  assert.equal(mails.length, 1);
  assert.equal(mails[0][0], dossier.email);
  assert.match(mails[0][1], /^\d{6}$/);
  assert.equal(mails[0][2], 'support_follow');
  assert.deepEqual(lectures, []);
  assert.equal(await service.verifierCode({ ...dossier, contactId: '98', code: mails[0][1] }), null);
  assert.deepEqual(lectures, []);
  const resultat = await service.verifierCode({ ...dossier, code: mails[0][1] });
  assert.equal(resultat.contact.id, 42);
  assert.equal(await service.verifierCode({ ...dossier, code: mails[0][1] }), null);
  assert.deepEqual(lectures, [{ id: 42, email: dossier.email }]);
});

test('Le quota, le délai de renvoi et l’expiration empêchent de lire ou de rejouer un code', async () => {
  const { service, mails, lectures, avance } = testService();
  await service.demanderCode(dossier);
  const fauxCode = mails[0][1] === '000000' ? '000001' : '000000';
  for (let i = 0; i < 3; i++) assert.equal(await service.verifierCode({ ...dossier, code: fauxCode }), null);
  assert.equal(await service.verifierCode({ ...dossier, code: mails[0][1] }), null);
  avance(60);
  await service.demanderCode(dossier);
  assert.equal(mails.length, 2);
  avance(180);
  assert.equal(await service.verifierCode({ ...dossier, code: mails[1][1] }), null);
  assert.equal(lectures.length, 0);
});

test('L’envoi est neutre pour un numéro inexistant et rejette les destinataires invalides', async () => {
  const { service, mails, lectures, panne } = testService();
  await assert.rejects(service.demanderCode({ ...dossier, email: 'apercu@example.test,autre' }), { status: 400 });
  await service.demanderCode({ ...dossier, contactId: '98' });
  assert.equal(lectures.length, 0);
  assert.equal(mails.length, 1);
  assert.equal(await service.verifierCode({ ...dossier, contactId: '98', code: mails[0][1] }), null);
  assert.equal(lectures.length, 1);
  panne();
  await assert.rejects(service.demanderCode({ ...dossier, email: 'second@example.test' }), /SMTP/);
});

test('La reconstruction publique ne sélectionne aucune note ni donnée du compte', async () => {
  const model = load('server/models/contactModel.js', { '../config/db': {} });
  const sql = [];
  const conn = { query: async (query, args) => {
    sql.push(query);
    assert.equal(args[0], 42);
    if (query.includes('SELECT id,sujet')) return [[{ id: 42, statut: 'traite' }]];
    if (query.includes('SELECT corps')) return [[{ corps: 'Texte public.', created_at: '2026-11-26' }]];
    if (query.includes('SELECT nouveau_statut')) return [[{ nouveau_statut: 'traite', created_at: '2026-11-26' }]];
    if (query.includes('public_email_verified_at=NOW()')) return [{ affectedRows: 1 }];
    throw Error('Unexpected read');
  } };
  const result = await model.lireSuiviPublic(conn, 42, dossier.email);
  assert.deepEqual(Object.keys(result).sort(), ['contact', 'historique', 'reponses']);
  assert.match(sql[0], /BINARY LOWER\(email\)=BINARY \? AND contexte='public'/);
  assert.match(sql[2], /AND public_visible=1/);
  assert.doesNotMatch(sql.join(' '), /SELECT \*|notes|admin_user_id|destination|motif|user_id/);
  assert.equal(result.reponses[0].corps, 'Texte public.');
});

test('Le GET historique exige une session client ou artisan et filtre par le propriétaire', async () => {
  const appels = [];
  const controller = load('server/controllers/contactController.js', {
    '../models/contactModel': { trouverMessageContactParIdEtEmail: async (...args) => { appels.push(args); return null; } },
    '../services/supportPublicFollow': {}
  });
  const res = { set() {}, status(code) { this.code = code; return this; }, json() {} };
  const req = { query: dossier };
  await controller.consulterMessageContact(req, res);
  assert.equal(res.code, 403);
  assert.deepEqual(appels, []);
  req.session = { utilisateur: { id: 8, role: 'artisan' } };
  await controller.consulterMessageContact(req, res);
  assert.equal(res.code, 404);
  assert.deepEqual(appels, [[42, dossier.email, 8]]);
  assert.match(read('server/routes/contactRoutes.js'), /router\.get\("\/suivi",.*verifierConnexion/);
});

function fixtureNavigateur(data) {
  class Node {
    constructor() {
      this.children = []; this.attributes = {}; this.dataset = {}; this.handlers = {};
      this.classList = { add() {}, toggle() {} }; this.value = ''; this.open = false;
    }
    append(...elements) { this.children.push(...elements); }
    replaceChildren(...elements) { this.children = elements; this.textContent = ''; }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(name, handler) { this.handlers[name] = handler; }
    querySelector() { return this.button ??= new Node(); }
    showModal() { this.open = true; }
    focus() { this.focused = true; }
  }
  const nodes = new Map();
  const get = id => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
  const trigger = new Node();
  const calls = [];
  const document = { getElementById: get, createElement: () => new Node(), createElementNS: () => new Node() };
  runInNewContext(read('client/public/js/public-support-follow.js'), {
    document, AbortController, formatDateHeure: value => value || 'Non précisée',
    requeteAPI: async (url, options) => {
      calls.push({ url, method: options.method, body: JSON.parse(options.body) });
      return url.endsWith('/code') ? { message: 'Code de consultation' } : data;
    }
  });
  return { get, trigger, calls };
}

for (const statut of ['nouveau', 'en_cours', 'traite']) test(`Fenêtre publique ${statut}, contenu réel et fermeture sans effacer le formulaire`, async () => {
  const date = '2026-11-26T12:00:00.000Z';
  const texte = '<img src=x onerror=alert(1)>\nMessage original';
  const reponses = statut === 'traite' ? [{ corps: 'Réponse publique', created_at: date }] : [];
  const contact = { id: 42, sujet: 'Sujet réel', message: texte, statut, created_at: date };
  const historique = statut === 'nouveau' ? [] : [{ nouveau_statut: statut, created_at: date }];
  const { get, trigger, calls } = fixtureNavigateur({ contact, reponses, historique });
  const event = { preventDefault() {}, submitter: trigger };
  get('follow-id').value = dossier.contactId;
  get('follow-email').value = dossier.email;
  get('follow-form').handlers.submit(event);
  await new Promise(setImmediate);
  assert.equal(get('public-follow-dialog').open, true);
  assert.equal(get('public-follow-code-form').hidden, false);
  get('public-follow-code').value = '123456';
  await get('public-follow-code-form').handlers.submit(event);
  assert.equal(get('public-follow-result').hidden, false);
  assert.equal(get('public-follow-progress').children.length, statut === 'nouveau' ? 1 : 2);
  assert.equal(get('public-follow-progress').children.at(-1).attributes['aria-current'], 'step');
  assert.equal(get('public-follow-messages').children[0].children[1].children[1].textContent, texte);
  assert.equal(get('public-follow-messages').children.length, 1 + reponses.length);
  assert.equal(get('public-follow-empty').hidden, reponses.length > 0);
  get('public-follow-dialog').open = false;
  get('public-follow-dialog').handlers.close();
  assert.equal(get('follow-id').value, dossier.contactId);
  assert.equal(get('follow-email').value, dossier.email);
  assert.equal(get('public-follow-messages').children.length, 0);
  assert.equal(trigger.focused, true);
  assert.deepEqual(calls.map(({ url, method }) => ({ url, method })), [
    { url: '/api/contact/suivi/code', method: 'POST' }, { url: '/api/contact/suivi/confirmation', method: 'POST' }
  ]);
});

test('La fenêtre indépendante conserve les panneaux d’origine et un arrière-plan transparent', () => {
  const html = read('client/public/follow-message.html');
  assert.match(html, /support-auth-aside-follow/);
  assert.match(html, /id="follow-form"/);
  assert.match(html, /<\/main>[\s\S]+<dialog id="public-follow-dialog" aria-labelledby="public-follow-title"/);
  assert.match(html, /<form method="dialog"/);
  assert.doesNotMatch(html, /id="follow-result"/);
  assert.match(read('client/public/css/public-support-follow.css'), /::backdrop \{ background: transparent; \}/);
  assert.doesNotMatch(read('client/public/js/public-support-follow.js'), /innerHTML/);
});
