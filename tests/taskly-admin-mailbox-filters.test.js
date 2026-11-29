'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('Mailbox filters restore hidden rows and count real records independently of the current filter', () => {
  const source = fs.readFileSync('client/public/js/taskly-mail-v3-admin-design.js', 'utf8');
  const start = source.indexOf('function update(){queued=false;');
  const end = source.indexOf('function schedule()', start);
  assert.ok(start > 0 && end > start);
  const row = (profile, status, address) => ({nodeType: 1, textContent: address,
    dataset: {profile, mailStatus: status}, hidden: false,
    classList: {contains: name => ['tmv9-mailbox-row', 'tmv5-mailbox-card'].includes(name)},
    querySelector: () => null});
  const rows = [row('client', 'approved_pending_provider', 'client@client.taskly.dz'),
    row('artisan', 'approved_pending_provider', 'artisan@plomberie.taskly.dz'),
    row('artisan', 'pending_admin', 'pending@serrurerie.taskly.dz')];
  const counters = {all: {}, approved: {}, pending: {}};
  const ctx = {queued: false, mbHost: {children: rows}, mbSearch: {value: ''},
    mbFilter: {value: 'all'}, profileSelect: {value: 'client'},
    document: {querySelector: selector => counters[selector.match(/data-metric="([^"]+)"/)[1]]}};
  vm.createContext(ctx);
  vm.runInContext(source.slice(start, end) + ';update();', ctx);
  assert.deepEqual(rows.map(row => row.hidden), [false, true, true]);
  assert.equal(counters.all.textContent, '3');
  assert.equal(counters.approved.textContent, '2');
  assert.equal(counters.pending.textContent, '1');
  ctx.profileSelect.value = 'all'; ctx.update();
  assert.deepEqual(rows.map(row => row.hidden), [false, false, false]);
  ctx.mbFilter.value = 'pending'; ctx.update();
  assert.deepEqual(rows.map(row => row.hidden), [true, true, false]);
  ctx.mbFilter.value = 'all'; ctx.mbSearch.value = 'plomberie'; ctx.update();
  assert.deepEqual(rows.map(row => row.hidden), [true, false, true]);
  ctx.mbSearch.value = ''; ctx.update();
  assert.deepEqual(rows.map(row => row.hidden), [false, false, false]);
});
