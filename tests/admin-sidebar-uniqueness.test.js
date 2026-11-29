'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync, readdirSync} = require('node:fs');
const {createRequire} = require('node:module');
const path = require('node:path');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const viewDir = 'client/private/admin';
const views = readdirSync(path.join(root, viewDir)).filter(file => file.endsWith('.html')).sort();
const source = name => read(`${viewDir}/${name}.html`);

function loadRoutes(mailEnabled) {
  const filename = path.join(root, 'server/routes/workspacePages.js');
  const module = {exports: {}};
  runInNewContext(readFileSync(filename,'utf8'), {
    module, __dirname: path.dirname(filename), require: createRequire(filename),
    process: {env: {TASKLY_MAIL_PILOT_ENABLED: String(mailEnabled)}}
  }, {filename});
  return module.exports;
}

function sidebarCount(html) {
  return [...html.matchAll(/<[a-z][\w-]*\b[^>]*\sclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)]
    .filter(([, doubleQuoted, singleQuoted, unquoted]) =>
      (doubleQuoted ?? singleQuoted ?? unquoted).split(/\s+/).includes('admin-sidebar')).length;
}

test('Every enabled admin view uses one sidebar in the shell and zero in its rendered content', () => {
  for (const mailEnabled of [false, true]) {
    const routes = loadRoutes(mailEnabled);
    const enabled = Array.from(routes.pages.admin);
    assert.deepEqual(enabled.map(name => `${name}.html`).sort(), views.filter(file => mailEnabled || file !== 'taskly-mail.html'));
    const commonStyles = routes.preparerCadreAdmin(source('overview')).match(/<link\b[^>]*rel="stylesheet"[^>]*>/g);
    for (const page of enabled) {
      const original = source(page);
      const shell = routes.preparerCadreAdmin(original);
      const content = routes.preparerPageIntegree(original);
      assert.equal(sidebarCount(original), 0, `${page} source`);
      assert.equal(sidebarCount(shell), 1, `${page} shell`);
      assert.equal(sidebarCount(content), 0, `${page} iframe`);
      assert.equal((shell.match(/<iframe\b/g) || []).length, 1, page);
      assert.match(shell, /<main class="admin-layout"><aside\b[\s\S]*?<\/aside>\s*<div class="admin-main"><header class="admin-topbar" id="taskly-admin-topbar">[\s\S]*?<\/header>\s*<iframe id="taskly-admin-content-frame"[^>]*><\/iframe><\/div><\/main>/, page);
      assert.equal((shell.match(/id="taskly-admin-topbar"/g) || []).length, 1, page);
      assert.match(shell, /<a href="overview" id="taskly-admin-home">/, page);
      const titre=original.match(/<title>([^<]+) — Taskly<\/title>/)?.[1];
      assert.ok(titre && shell.includes(`id="taskly-admin-section" aria-current="location">${titre}</span>`), page);
      assert.deepEqual(shell.match(/<link\b[^>]*rel="stylesheet"[^>]*>/g), commonStyles, page);
      assert.match(shell, new RegExp(`aria-current="page" data-admin-tab="${page}"`), page);
      assert.equal((shell.match(/aria-current="page"/g) || []).length, 1, page);
      assert.equal(shell.includes('data-admin-tab="taskly-mail"'), mailEnabled, page);
      assert.doesNotMatch(content, /data-admin-tab=|id="taskly-admin-content-frame"/, page);
      assert.doesNotMatch(content, /id="taskly-admin-topbar"|class="(?:users-ref-topbar|support-topbar|tmv3-workspace-topbar)"/, page);
    }
  }
});

test('The shared sidebar preserves the original markup, icon references and order', () => {
  const sidebar = read('client/private/admin-sidebar.html');
  assert.equal(sidebarCount(sidebar), 1);
  const fingerprint = createHash('sha256').update(sidebar.replace(/\s+/g, ' ').trim()).digest('hex');
  assert.equal(fingerprint.slice(0,12), '4166dcc02dd0');
  const routes = loadRoutes(true);
  const shell = routes.preparerCadreAdmin(source('taskly-mail'));
  const tabs = [...shell.matchAll(/data-admin-tab="([a-z-]+)"/g)].map(([, tab]) => tab);
  assert.deepEqual(tabs, [
    'overview', 'users', 'reports', 'contacts', 'services', 'verification',
    'site', 'account', 'admins', 'taskly-mail'
  ]);
  assert.match(shell, /data-admin-tab="taskly-mail"[\s\S]*?<button\b[^>]*\bdata-logout/);
});

test('Mobile keeps its scrollable tabs and a dialog cannot expand the iframe over the common sidebar', () => {
  const shell = read('client/public/css/admin-navigation-stable.css');
  const sidebar = read('client/public/css/admin-users-page.css');
  const navigation = read('client/public/js/admin-navigation-stable.js');
  assert.match(sidebar, /grid-template-columns:242px minmax\(0,1fr\)/);
  assert.match(sidebar, /@media\(max-width:800px\)[\s\S]*?\.side-nav\.admin-nav\s*\{[^}]*overflow-x:auto/);
  assert.match(shell, /@media \(max-width: 800px\)[\s\S]*grid-template-rows: auto minmax\(0, 1fr\)/);
  assert.doesNotMatch(shell, /position:\s*fixed|taskly-modal-visible/);
  assert.doesNotMatch(navigation, /taskly-modal-visible|tasklyModal|\.innerHTML\s*=/);
  assert.doesNotMatch(read('client/public/css/admin-polish.css'), /data-workspace-page="taskly-mail"[^\n]*(admin-sidebar|admin-layout)/);
});
